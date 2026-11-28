import type { Dirent } from "node:fs";
import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parseInlineIgnore } from "@arx-hq/contracts";

const ALWAYS_IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  ".next",
  "coverage",
  ".arx",
]);

export function toPosix(filePath: string): string {
  return filePath.replace(/\\/g, "/");
}

function globToRegex(pattern: string): RegExp {
  const normalized = toPosix(pattern).replace(/^\.\//, "");
  let regex = "^";
  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];
    const next = normalized[i + 1];
    if (ch === "*" && next === "*") {
      if (normalized[i + 2] === "/") {
        regex += "(?:.*/)?";
        i += 2;
      } else {
        regex += ".*";
        i += 1;
      }
      continue;
    }
    if (ch === "*") {
      regex += "[^/]*";
      continue;
    }
    if (ch === "?") {
      regex += "[^/]";
      continue;
    }
    if (ch && /[.+^${}()|[\]\\]/.test(ch)) {
      regex += `\\${ch}`;
      continue;
    }
    regex += ch ?? "";
  }
  regex += "$";
  return new RegExp(regex);
}

export function createIgnoreMatcher(
  ignorePaths: readonly string[],
): (relPosixPath: string) => boolean {
  const regexes = ignorePaths.map((pattern) => globToRegex(pattern));
  return (relPosixPath: string) => {
    const clean = toPosix(relPosixPath).replace(/^\.\//, "");
    return regexes.some((rx) => rx.test(clean));
  };
}

export async function walkProjectFiles(options: {
  readonly rootDir: string;
  readonly ignorePaths: readonly string[];
  readonly extensions?: ReadonlySet<string>;
  readonly includeBuildDirs?: boolean;
}): Promise<string[]> {
  const isIgnored = createIgnoreMatcher(options.ignorePaths);
  const results: string[] = [];

  async function visit(currentDir: string): Promise<void> {
    let entries: Dirent[];
    try {
      entries = await readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const absPath = path.join(currentDir, entry.name);
      const relPosix = toPosix(path.relative(options.rootDir, absPath));

      if (entry.isDirectory()) {
        if (entry.name === ".git" || entry.name === "node_modules") {
          continue;
        }
        if (
          !options.includeBuildDirs &&
          (ALWAYS_IGNORED_DIRS.has(entry.name) ||
            isIgnored(relPosix) ||
            isIgnored(`${relPosix}/`))
        ) {
          continue;
        }
        await visit(absPath);
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }
      if (!options.includeBuildDirs && isIgnored(relPosix)) {
        continue;
      }
      if (options.extensions) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!options.extensions.has(ext)) {
          continue;
        }
      }
      results.push(relPosix);
    }
  }

  await visit(options.rootDir);
  return results;
}

export async function pathExists(absPath: string): Promise<boolean> {
  try {
    await access(absPath);
    return true;
  } catch {
    return false;
  }
}

export async function readTextIfExists(
  absPath: string,
): Promise<string | null> {
  try {
    return await readFile(absPath, "utf8");
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: unknown }).code === "ENOENT"
    ) {
      return null;
    }
    throw error;
  }
}

export function isSuppressedAtLine(
  lines: readonly string[],
  oneBasedLine: number,
  metricId: string,
): boolean {
  const current = lines[oneBasedLine - 1];
  const previous = oneBasedLine > 1 ? lines[oneBasedLine - 2] : undefined;
  for (const candidate of [current, previous]) {
    if (!candidate) {
      continue;
    }
    const directive = parseInlineIgnore(candidate);
    if (directive && directive.metricId === metricId) {
      return true;
    }
  }
  return false;
}
