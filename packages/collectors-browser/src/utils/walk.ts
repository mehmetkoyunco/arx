import type { Dirent } from "node:fs";
import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import {
  ALWAYS_IGNORED_DIRS,
  ALWAYS_IGNORED_PREFIXES,
  createPathIgnoreMatcher,
  parseInlineIgnore,
  toPosixPath,
} from "@arx-hq/contracts";

export function toPosix(filePath: string): string {
  return toPosixPath(filePath);
}

export function createIgnoreMatcher(
  ignorePaths: readonly string[],
  gitignoreContent?: string,
): (relPosixPath: string, isDir?: boolean) => boolean {
  return createPathIgnoreMatcher(ignorePaths, gitignoreContent);
}

function isWorktreeOrVcsDir(entryName: string, relPosix: string): boolean {
  if (
    entryName === ".git" ||
    entryName === "node_modules" ||
    entryName === ".worktrees"
  ) {
    return true;
  }
  return ALWAYS_IGNORED_PREFIXES.some(
    (prefix) => relPosix === prefix || relPosix.startsWith(`${prefix}/`),
  );
}

export async function walkProjectFiles(options: {
  readonly rootDir: string;
  readonly ignorePaths: readonly string[];
  readonly extensions?: ReadonlySet<string>;
  readonly includeBuildDirs?: boolean;
}): Promise<string[]> {
  const gitignoreContent = options.includeBuildDirs
    ? undefined
    : ((await readTextIfExists(path.resolve(options.rootDir, ".gitignore"))) ??
      undefined);
  const isIgnored = createPathIgnoreMatcher(
    options.ignorePaths,
    gitignoreContent,
  );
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
        if (isWorktreeOrVcsDir(entry.name, relPosix)) {
          continue;
        }
        if (
          !options.includeBuildDirs &&
          (ALWAYS_IGNORED_DIRS.has(entry.name) || isIgnored(relPosix, true))
        ) {
          continue;
        }
        await visit(absPath);
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }
      if (!options.includeBuildDirs && isIgnored(relPosix, false)) {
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
