import { describe, expect, it } from "vitest";
import {
  createPathIgnoreMatcher,
  DEFAULT_IGNORE_PATHS,
  isAlwaysIgnoredPath,
} from "../src/index.js";

describe("shared path ignore and .gitignore matcher", () => {
  it("ignores AI coding agent worktrees and build/test output directories by default", () => {
    expect(
      isAlwaysIgnoredPath(
        ".claude/worktrees/design-82292f/test/guards.test.ts",
      ),
    ).toBe(true);
    expect(isAlwaysIgnoredPath(".worktrees/feature-a/src/index.ts")).toBe(true);
    expect(isAlwaysIgnoredPath(".test-dist/hook.js")).toBe(true);
    expect(isAlwaysIgnoredPath(".claude/settings.json")).toBe(false);
    expect(isAlwaysIgnoredPath("src/index.ts")).toBe(false);
  });

  it("matches .gitignore directories, globs, anchored paths, and negation rules", () => {
    const gitignore = [
      "# build & temp outputs",
      ".test-dist/",
      "*.generated.ts",
      "/scratch-output",
      "tmp/*.js",
      "!tmp/keep.js",
    ].join("\n");

    const isIgnored = createPathIgnoreMatcher(DEFAULT_IGNORE_PATHS, gitignore);

    expect(isIgnored(".claude/worktrees/design-1", true)).toBe(true);
    expect(isIgnored(".claude/worktrees/design-1/src/app.ts", false)).toBe(
      true,
    );
    expect(isIgnored(".test-dist", true)).toBe(true);
    expect(isIgnored(".test-dist/nested/a.js", false)).toBe(true);
    expect(isIgnored("src/schema.generated.ts", false)).toBe(true);
    expect(isIgnored("scratch-output/file.ts", false)).toBe(true);
    expect(isIgnored("nested/scratch-output/file.ts", false)).toBe(false);
    expect(isIgnored("tmp/drop.js", false)).toBe(true);
    expect(isIgnored("tmp/keep.js", false)).toBe(false);
    expect(isIgnored("src/real-source.ts", false)).toBe(false);
  });
});
