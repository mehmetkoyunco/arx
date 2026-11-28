import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { defineArxConfig, type ExecutionContext } from "@arx-hq/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { createCodeDeadCollector } from "../src/collectors/code-dead.js";
import {
  parseBiomeTextOutput,
  parseEslintJsonOutput,
} from "../src/collectors/code-lint.js";
import { scanSourceForAiSlop } from "../src/collectors/code-slop.js";
import {
  createCodeTypecheckCollector,
  parseTscDiagnostics,
} from "../src/collectors/code-typecheck.js";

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

describe("CODE collectors (CODE-01, CODE-02, CODE-04, CODE-05)", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("CODE-01 parses tsc diagnostics and passes clean vs catches broken TS projects", async () => {
    const parsed = parseTscDiagnostics(
      "src/app.ts(12,5): error TS2322: Type 'string' is not assignable to type 'number'.",
      "/repo",
    );
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.id).toBe("CODE-01");
    expect(parsed[0]?.evidence.line).toBe(12);

    const cleanDir = await mkdtemp(path.join(os.tmpdir(), "arx-tsc-clean-"));
    const brokenDir = await mkdtemp(path.join(os.tmpdir(), "arx-tsc-broken-"));
    tempDirs.push(cleanDir, brokenDir);

    const tsconfig = JSON.stringify({
      compilerOptions: { strict: true, noEmit: true, target: "ES2022" },
      include: ["src"],
    });
    await mkdir(path.join(cleanDir, "src"), { recursive: true });
    await writeFile(path.join(cleanDir, "tsconfig.json"), tsconfig, "utf8");
    await writeFile(
      path.join(cleanDir, "src/index.ts"),
      "export const ok: number = 42;\n",
      "utf8",
    );

    await mkdir(path.join(brokenDir, "src"), { recursive: true });
    await writeFile(path.join(brokenDir, "tsconfig.json"), tsconfig, "utf8");
    await writeFile(
      path.join(brokenDir, "src/index.ts"),
      'export const broken: number = "oops";\n',
      "utf8",
    );

    const collector = createCodeTypecheckCollector();
    expect(await collector.run(makeExecCtx(cleanDir))).toEqual([]);

    const brokenFindings = await collector.run(makeExecCtx(brokenDir));
    expect(brokenFindings.length).toBeGreaterThanOrEqual(1);
    expect(brokenFindings[0]?.id).toBe("CODE-01");
  });

  it("CODE-02 parses Biome and ESLint diagnostic formats cleanly", () => {
    const biomeFindings = parseBiomeTextOutput(
      "src/app.ts:4:10 lint/suspicious/noExplicitAny  ━━━━━━━━",
      "/repo",
    );
    expect(biomeFindings).toHaveLength(1);
    expect(biomeFindings[0]?.id).toBe("CODE-02");

    const eslintFindings = parseEslintJsonOutput(
      JSON.stringify([
        {
          filePath: "/repo/src/app.ts",
          messages: [
            {
              ruleId: "no-unused-vars",
              severity: 2,
              message: "'x' is defined but never used",
              line: 3,
              column: 7,
            },
          ],
        },
      ]),
      "/repo",
    );
    expect(eslintFindings).toHaveLength(1);
    expect(eslintFindings[0]?.severity).toBe("high");
  });

  it("CODE-04 detects explicit any, empty catch, and TODO comments while ignoring clean code and arx-ignore", () => {
    const cleanCode = [
      "export function add(a: number, b: number): number {",
      ["  const tpl = `sum=$", "{a + b}`;"].join(""),
      '  const note = "zero `// TODO` inside string after template literal";',
      "  return a + b + tpl.length + note.length;",
      "}",
    ].join("\n");
    expect(scanSourceForAiSlop("src/clean.ts", cleanCode, 400)).toEqual([]);

    const sloppyCode = [
      "export function risky(input: any): void {",
      "  // TO" + "DO: implement validation",
      "  try {",
      "    void input;",
      "  } catch {}",
      "}",
    ].join("\n");
    const findings = scanSourceForAiSlop("src/sloppy.ts", sloppyCode, 400);
    expect(findings.map((f) => f.id)).toEqual([
      "CODE-04",
      "CODE-04",
      "CODE-04",
    ]);

    const suppressed = [
      '// arx-ignore CODE-04 --reason "interop boundary"',
      "export const raw: any = 1;",
    ].join("\n");
    expect(scanSourceForAiSlop("src/suppressed.ts", suppressed, 400)).toEqual(
      [],
    );
  });

  it("CODE-05 detects unreferenced internal files and ignores imported files", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-dead-"));
    tempDirs.push(dir);
    await mkdir(path.join(dir, "src"), { recursive: true });
    await writeFile(
      path.join(dir, "src/index.ts"),
      'export { used } from "./used.js";\n',
      "utf8",
    );
    await writeFile(
      path.join(dir, "src/used.ts"),
      "export const used = 1;\n",
      "utf8",
    );
    await writeFile(
      path.join(dir, "src/orphan.ts"),
      "export const orphan = 2;\n",
      "utf8",
    );

    const collector = createCodeDeadCollector();
    const findings = await collector.run(makeExecCtx(dir));
    expect(findings).toHaveLength(1);
    expect(findings[0]?.id).toBe("CODE-05");
    expect(findings[0]?.evidence.file).toBe("src/orphan.ts");
  });
});
