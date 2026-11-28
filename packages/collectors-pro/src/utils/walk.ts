import type { Dirent } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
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

export async function walkFiles(options: {
  readonly rootDir: string;
  readonly ignorePaths: readonly string[];
  readonly extensions?: ReadonlySet<string>;
}): Promise<string[]> {
  const regexes = options.ignorePaths.map((p) => globToRegex(p));
  const isIgnored = (rel: string): boolean => {
    const clean = toPosix(rel).replace(/^\.\//, "");
    return regexes.some((rx) => rx.test(clean));
  };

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
        if (
          ALWAYS_IGNORED_DIRS.has(entry.name) ||
          isIgnored(relPosix) ||
          isIgnored(`${relPosix}/`)
        ) {
          continue;
        }
        await visit(absPath);
        continue;
      }

      if (!entry.isFile() || isIgnored(relPosix)) {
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

const SQL_IGNORE_REGEX =
  /--\s*arx-ignore\s+([A-Z]+-\d{2})\s+--reason\s+"([^"]+)"/;

export function isSuppressedAtLine(
  lines: readonly string[],
  oneBasedLine: number,
  metricId: string,
): boolean {
  const candidates = [
    lines[oneBasedLine - 1],
    oneBasedLine > 1 ? lines[oneBasedLine - 2] : undefined,
    lines[0],
  ];

  for (const line of candidates) {
    if (!line) {
      continue;
    }
    const jsDir = parseInlineIgnore(line);
    if (jsDir && jsDir.metricId === metricId) {
      return true;
    }
    const sqlMatch = SQL_IGNORE_REGEX.exec(line);
    if (sqlMatch?.[1] === metricId && sqlMatch[2]?.trim()) {
      return true;
    }
  }
  return false;
}

export const TS_JS_EXT = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs"]);
export const SQL_EXT = new Set([".sql"]);
