import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { defineArxConfig, type ExecutionContext } from "@arx-hq/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { createArchCircularCollector } from "../src/collectors/arch-circular.js";
import { createArchDocLintCollector } from "../src/collectors/arch-doc-lint.js";
import { createCodeDeadCollector } from "../src/collectors/code-dead.js";

function makeExecCtx(rootDir: string): ExecutionContext {
  return {
    rootDir,
    config: defineArxConfig({ profile: "cli", mode: "production" }),
    stacks: ["ts-node"],
    packageManager: "pnpm",
    hasGit: false,
    tier: "T2",
    tiersToRun: ["T1", "T2"],
    ci: false,
  };
}

describe("ARCH collectors (ARCH-02, ARCH-03, ARCH-04, ARCH-05)", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("tracks CommonJS edges and excludes type-only edges from runtime cycles", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-dependency-edges-"));
    tempDirs.push(dir);
    const files = {
      "index.cjs": "require('./runtime.cjs');",
      "runtime.cjs": "require('./index.cjs');",
      "types.ts":
        "import type { Other } from './other'; export type Data = Other;",
      "other.ts": "export type { Data as Other } from './types';",
    };
    await Promise.all(
      Object.entries(files).map(([file, content]) =>
        writeFile(path.join(dir, file), content),
      ),
    );
    const ctx = makeExecCtx(dir);
    const cycles = await createArchCircularCollector().run(ctx);
    expect(cycles.map((finding) => finding.evidence.snippet)).toEqual([
      "index.cjs -> runtime.cjs -> index.cjs",
    ]);
    expect(await createCodeDeadCollector().run(ctx)).toEqual([]);
    await writeFile(path.join(dir, "runtime.cjs"), "module.exports = 1;");
    expect(await createArchCircularCollector().run(ctx)).toEqual([]);
  });

  it("ARCH-03/04/05 passes valid docs and catches oversized STATUS/AGENTS + broken ARCHITECTURE links", async () => {
    const cleanDir = await mkdtemp(path.join(os.tmpdir(), "arx-doc-clean-"));
    const brokenDir = await mkdtemp(path.join(os.tmpdir(), "arx-doc-broken-"));
    tempDirs.push(cleanDir, brokenDir);

    await mkdir(path.join(cleanDir, "docs"), { recursive: true });
    await mkdir(path.join(cleanDir, "src"), { recursive: true });
    await writeFile(path.join(cleanDir, "AGENTS.md"), "# Rules\n", "utf8");
    await writeFile(
      path.join(cleanDir, "docs/STATUS.md"),
      "# Status\n",
      "utf8",
    );
    await writeFile(
      path.join(cleanDir, "docs/ARCHITECTURE.md"),
      "See [src](../src) and [status](./STATUS.md).\n",
      "utf8",
    );

    const collector = createArchDocLintCollector();
    expect(await collector.run(makeExecCtx(cleanDir))).toEqual([]);

    await mkdir(path.join(brokenDir, "docs"), { recursive: true });
    await writeFile(
      path.join(brokenDir, "AGENTS.md"),
      Array.from({ length: 210 }, (_, i) => `line ${i}`).join("\n"),
      "utf8",
    );
    await writeFile(
      path.join(brokenDir, "docs/STATUS.md"),
      Array.from({ length: 65 }, (_, i) => `status ${i}`).join("\n"),
      "utf8",
    );
    await writeFile(
      path.join(brokenDir, "docs/ARCHITECTURE.md"),
      "Broken link: [ghost](../packages/does-not-exist).\n",
      "utf8",
    );

    const brokenFindings = await collector.run(makeExecCtx(brokenDir));
    expect(brokenFindings.map((f) => f.id).sort()).toEqual([
      "ARCH-03",
      "ARCH-04",
      "ARCH-05",
    ]);
  });

  it("ARCH-02 passes acyclic imports and detects circular dependencies", async () => {
    const cleanDir = await mkdtemp(path.join(os.tmpdir(), "arx-cyc-clean-"));
    const brokenDir = await mkdtemp(path.join(os.tmpdir(), "arx-cyc-broken-"));
    tempDirs.push(cleanDir, brokenDir);

    await mkdir(path.join(cleanDir, "src"), { recursive: true });
    await writeFile(
      path.join(cleanDir, "src/a.ts"),
      'export { b } from "./b.js";\n',
      "utf8",
    );
    await writeFile(
      path.join(cleanDir, "src/b.ts"),
      "export const b = 1;\n",
      "utf8",
    );

    await mkdir(path.join(brokenDir, "src"), { recursive: true });
    await writeFile(
      path.join(brokenDir, "src/a.ts"),
      'import { b } from "./b.js"; export const a = b + 1;\n',
      "utf8",
    );
    await writeFile(
      path.join(brokenDir, "src/b.ts"),
      'import { a } from "./a.js"; export const b = a + 1;\n',
      "utf8",
    );

    const collector = createArchCircularCollector();
    expect(await collector.run(makeExecCtx(cleanDir))).toEqual([]);

    const brokenFindings = await collector.run(makeExecCtx(brokenDir));
    expect(brokenFindings).toHaveLength(1);
    expect(brokenFindings[0]?.id).toBe("ARCH-02");
  });
});
