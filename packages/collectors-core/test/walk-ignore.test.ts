import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DEFAULT_IGNORE_PATHS } from "@arx-hq/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { TS_JS_EXTENSIONS, walkFiles } from "../src/utils/files.js";

describe("walkFiles worktree and .gitignore filtering", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("excludes .claude/worktrees, .worktrees, .test-dist, and custom .gitignore paths while keeping real source files", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "arx-walk-ignore-"));
    tempDirs.push(root);

    await mkdir(path.join(root, "src"), { recursive: true });
    await mkdir(path.join(root, ".claude/worktrees/design-1/src"), {
      recursive: true,
    });
    await mkdir(path.join(root, ".worktrees/feat-a/src"), { recursive: true });
    await mkdir(path.join(root, ".test-dist"), { recursive: true });
    await mkdir(path.join(root, "custom-gen"), { recursive: true });

    await writeFile(
      path.join(root, ".gitignore"),
      "custom-gen/\n*.tmp.ts\n",
      "utf8",
    );
    await writeFile(path.join(root, "src/app.ts"), "export const a = 1;\n");
    await writeFile(
      path.join(root, "src/scratch.tmp.ts"),
      "export const x = 1;\n",
    );
    await writeFile(
      path.join(root, ".claude/worktrees/design-1/src/dup.ts"),
      "export const dup = 1;\n",
    );
    await writeFile(
      path.join(root, ".worktrees/feat-a/src/dup2.ts"),
      "export const dup2 = 1;\n",
    );
    await writeFile(
      path.join(root, ".test-dist/compiled.js"),
      "export const compiled = 1;\n",
    );
    await writeFile(
      path.join(root, "custom-gen/generated.ts"),
      "export const gen = 1;\n",
    );

    const files = await walkFiles({
      rootDir: root,
      ignorePaths: DEFAULT_IGNORE_PATHS,
      extensions: TS_JS_EXTENSIONS,
    });

    expect(files).toEqual(["src/app.ts"]);
  });
});
