export const ALWAYS_IGNORED_DIRS: ReadonlySet<string> = new Set([
  ".git",
  "node_modules",
  "dist",
  ".next",
  ".nuxt",
  ".svelte-kit",
  ".turbo",
  ".vercel",
  ".cache",
  ".test-dist",
  "coverage",
  ".arx",
  ".worktrees",
]);

export const ALWAYS_IGNORED_PREFIXES: readonly string[] = [".claude/worktrees"];

export function toPosixPath(filePath: string): string {
  return filePath.replace(/\\/g, "/");
}

function globBodyToRegex(pattern: string): string {
  let regex = "";
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i];
    const next = pattern[i + 1];
    if (ch === "*" && next === "*") {
      if (pattern[i + 2] === "/") {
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
  return regex;
}

export function globToRegex(pattern: string): RegExp {
  const normalized = toPosixPath(pattern).replace(/^\.\//, "");
  return new RegExp(`^${globBodyToRegex(normalized)}$`);
}

export interface GitignoreRule {
  readonly negated: boolean;
  readonly dirOnly: boolean;
  readonly exactRegex: RegExp;
  readonly descendantRegex: RegExp;
}

export function parseGitignoreRules(content: string): GitignoreRule[] {
  const rules: GitignoreRule[] = [];

  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    let negated = false;
    let pattern = trimmed;
    if (pattern.startsWith("!")) {
      negated = true;
      pattern = pattern.slice(1);
    } else if (pattern.startsWith("\\#") || pattern.startsWith("\\!")) {
      pattern = pattern.slice(1);
    }

    if (!pattern) {
      continue;
    }

    const dirOnly = pattern.endsWith("/");
    if (dirOnly) {
      pattern = pattern.slice(0, -1);
    }

    const leadingSlash = pattern.startsWith("/");
    if (leadingSlash) {
      pattern = pattern.slice(1);
    }
    pattern = toPosixPath(pattern).replace(/^\.\//, "");

    if (!pattern) {
      continue;
    }

    const anchored = leadingSlash || pattern.includes("/");
    const body = globBodyToRegex(pattern);
    const prefix = anchored ? "^" : "(?:^|/)";

    rules.push({
      negated,
      dirOnly,
      exactRegex: new RegExp(`${prefix}${body}$`),
      descendantRegex: new RegExp(`${prefix}${body}/.*$`),
    });
  }

  return rules;
}

export function isAlwaysIgnoredPath(relPosixPath: string): boolean {
  const clean = toPosixPath(relPosixPath)
    .replace(/^\.\//, "")
    .replace(/\/+$/, "");
  if (!clean) {
    return false;
  }

  for (const prefix of ALWAYS_IGNORED_PREFIXES) {
    if (clean === prefix || clean.startsWith(`${prefix}/`)) {
      return true;
    }
  }

  const segments = clean.split("/");
  return segments.some((seg) => ALWAYS_IGNORED_DIRS.has(seg));
}

export function createPathIgnoreMatcher(
  ignorePaths: readonly string[],
  gitignoreContent?: string,
): (relPosixPath: string, isDir?: boolean) => boolean {
  const globMatchers = ignorePaths.map((pattern) => globToRegex(pattern));
  const gitignoreRules = gitignoreContent
    ? parseGitignoreRules(gitignoreContent)
    : [];

  return (relPosixPath: string, isDir = false): boolean => {
    const clean = toPosixPath(relPosixPath)
      .replace(/^\.\//, "")
      .replace(/\/+$/, "");
    if (!clean) {
      return false;
    }

    for (const prefix of ALWAYS_IGNORED_PREFIXES) {
      if (clean === prefix || clean.startsWith(`${prefix}/`)) {
        return true;
      }
    }

    if (globMatchers.some((rx) => rx.test(clean) || rx.test(`${clean}/`))) {
      return true;
    }

    if (gitignoreRules.length === 0) {
      return false;
    }

    let ignored = false;
    for (const rule of gitignoreRules) {
      const matched = rule.dirOnly
        ? (isDir && rule.exactRegex.test(clean)) ||
          rule.descendantRegex.test(clean)
        : rule.exactRegex.test(clean) || rule.descendantRegex.test(clean);
      if (matched) {
        ignored = !rule.negated;
      }
    }

    return ignored;
  };
}
