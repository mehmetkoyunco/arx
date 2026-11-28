import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { defineArxConfig, type ExecutionContext } from "@arx-hq/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { createOpsBuildCollector } from "../src/collectors/ops-build.js";
import { createOpsEnvExampleCollector } from "../src/collectors/ops-env-example.js";
import {
  createTestRunnerCollector,
  parseTestFailures,
} from "../src/collectors/test-runner.js";

function makeExecCtx(rootDir: string): ExecutionContext {
  return {
    rootDir,
    config: defineArxConfig({ profile: "cli", mode: "production" }),
    stacks: ["ts-node"],
    packageManager: "npm",
    hasGit: false,
    tier: "T2",
    tiersToRun: ["T1", "T2"],
    ci: false,
  };
}

describe("TEST and OPS collectors (TEST-01, OPS-01, OPS-02)", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("TEST-01 passes green test script and detects failing test script", async () => {
    expect(parseTestFailures("FAIL src/math.test.ts\nnot ok 1 - adds")).toEqual(
      ["src/math.test.ts", "adds"],
    );

    const passDir = await mkdtemp(path.join(os.tmpdir(), "arx-test-pass-"));
    const failDir = await mkdtemp(path.join(os.tmpdir(), "arx-test-fail-"));
    tempDirs.push(passDir, failDir);

    await writeFile(
      path.join(passDir, "package.json"),
      JSON.stringify({
        name: "pass-pkg",
        scripts: { test: 'node -e "process.exit(0)"' },
      }),
      "utf8",
    );
    await writeFile(
      path.join(failDir, "package.json"),
      JSON.stringify({
        name: "fail-pkg",
        scripts: {
          test: "node -e \"console.log('FAIL broken.test.ts'); process.exit(1)\"",
        },
      }),
      "utf8",
    );

    const collector = createTestRunnerCollector();
    expect(await collector.run(makeExecCtx(passDir))).toEqual([]);

    const findings = await collector.run(makeExecCtx(failDir));
    expect(findings).toHaveLength(1);
    expect(findings[0]?.id).toBe("TEST-01");
    expect(findings[0]?.title).toContain("broken.test.ts");
  });

  it("OPS-01 passes clean build script and flags broken build as blocker", async () => {
    const passDir = await mkdtemp(path.join(os.tmpdir(), "arx-build-pass-"));
    const failDir = await mkdtemp(path.join(os.tmpdir(), "arx-build-fail-"));
    tempDirs.push(passDir, failDir);

    await writeFile(
      path.join(passDir, "package.json"),
      JSON.stringify({
        name: "b-pass",
        scripts: { build: 'node -e "process.exit(0)"' },
      }),
      "utf8",
    );
    await writeFile(
      path.join(failDir, "package.json"),
      JSON.stringify({
        name: "b-fail",
        scripts: { build: 'node -e "process.exit(1)"' },
      }),
      "utf8",
    );

    const collector = createOpsBuildCollector();
    expect(await collector.run(makeExecCtx(passDir))).toEqual([]);

    const findings = await collector.run(makeExecCtx(failDir));
    expect(findings).toHaveLength(1);
    expect(findings[0]?.id).toBe("OPS-01");
    expect(findings[0]?.severity).toBe("blocker");
  });

  it("OPS-02 matches process.env.* keys against .env.example", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-envex-"));
    tempDirs.push(dir);
    await mkdir(path.join(dir, "src"), { recursive: true });
    await writeFile(
      path.join(dir, "src/env.ts"),
      "export const db = process.env.DATABASE_URL; export const port = process.env.PORT;\n",
      "utf8",
    );
    await writeFile(path.join(dir, ".env.example"), "PORT=3000\n", "utf8");

    const collector = createOpsEnvExampleCollector();
    const missing = await collector.run(makeExecCtx(dir));
    expect(missing).toHaveLength(1);
    expect(missing[0]?.id).toBe("OPS-02");
    expect(missing[0]?.title).toContain("DATABASE_URL");

    await writeFile(
      path.join(dir, ".env.example"),
      "PORT=3000\nDATABASE_URL=postgres://localhost/app\n",
      "utf8",
    );
    expect(await collector.run(makeExecCtx(dir))).toEqual([]);
  });
});
