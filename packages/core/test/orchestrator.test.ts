import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  type CollectorPlugin,
  CollectorUnavailableError,
  createFindingFingerprint,
  defineArxConfig,
  EXIT_CODES,
} from "@arx-hq/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { loadArxConfig } from "../src/config-loader.js";
import { resolveTiersToRun, runOrchestrator } from "../src/orchestrator.js";
import {
  readLatestScorecard,
  readScorecardHistory,
} from "../src/state-store.js";

describe("@arx-hq/core orchestrator, state persistence & config loader", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("filters collectors by tier and persists scorecard/last-check/history", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "arx-orch-"));
    tempDirs.push(tempDir);

    const t1Collector: CollectorPlugin = {
      name: "mock-t1",
      pillar: "ARCH",
      tier: "T1",
      supportedStacks: ["*"],
      detect: async () => true,
      run: async () => [],
    };
    const t2Collector: CollectorPlugin = {
      name: "mock-t2",
      pillar: "SEC",
      tier: "T2",
      supportedStacks: ["ts-node"],
      detect: async () => true,
      run: async () => [
        {
          id: "SEC-01",
          fingerprint: createFindingFingerprint({
            id: "SEC-01",
            collector: "mock-t2",
            file: "src/secret.ts",
          }),
          pillar: "SEC",
          tier: "T2",
          severity: "blocker",
          title: "Fake leaked token",
          plainSummary: "Secret found in source file.",
          evidence: { file: "src/secret.ts", line: 1 },
          autoFixable: false,
          repairHint: "Move secret to environment variable.",
          collector: "mock-t2",
        },
      ],
    };

    expect(resolveTiersToRun("T1")).toEqual(["T1"]);
    expect(resolveTiersToRun("T2")).toEqual(["T1", "T2"]);

    const project = {
      rootDir: tempDir,
      config: defineArxConfig({ profile: "cli", mode: "production" }),
      stacks: ["ts-node"],
      packageManager: "pnpm" as const,
      hasGit: false,
    };

    const t1Result = await runOrchestrator({
      project,
      collectors: [t1Collector, t2Collector],
      tier: "T1",
      persistState: true,
    });
    expect(t1Result.exitCode).toBe(EXIT_CODES.GREEN);
    expect(t1Result.executedCollectors).toEqual(["mock-t1"]);
    expect(t1Result.skippedCollectors).toEqual(["mock-t2"]);

    const t2Result = await runOrchestrator({
      project,
      collectors: [t1Collector, t2Collector],
      tier: "T2",
      persistState: true,
    });
    expect(t2Result.exitCode).toBe(EXIT_CODES.RED);
    expect(t2Result.scorecard.blocked).toBe(true);

    const latest = await readLatestScorecard(tempDir);
    expect(latest?.blocked).toBe(true);
    const history = await readScorecardHistory(tempDir);
    expect(history).toHaveLength(2);
  });

  it("loads arx.config.ts even without local @arx-hq/contracts in target node_modules", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "arx-cfg-"));
    tempDirs.push(tempDir);

    await writeFile(
      path.join(tempDir, "arx.config.ts"),
      [
        'import { defineArxConfig } from "@arx-hq/contracts";',
        "",
        "export default defineArxConfig({",
        '  profile: "backend-api",',
        '  mode: "strict",',
        "  budgets: { statusMaxLines: 45 },",
        "});",
      ].join("\n"),
      "utf8",
    );

    const loaded = await loadArxConfig(tempDir);
    expect(loaded.profile).toBe("backend-api");
    expect(loaded.mode).toBe("strict");
    expect(loaded.budgets.statusMaxLines).toBe(45);
    expect(loaded.budgets.agentsMaxLines).toBe(200);
  });

  it("keeps failed collectors out of executed and skipped lists", async () => {
    const completedCheck: CollectorPlugin = {
      name: "completed",
      pillar: "CODE",
      tier: "T1",
      supportedStacks: ["*"],
      detect: async () => true,
      run: async () => [],
    };
    const result = await runOrchestrator({
      project: {
        rootDir: process.cwd(),
        config: defineArxConfig({ profile: "cli" }),
        stacks: [],
        packageManager: "unknown",
        hasGit: false,
      },
      tier: "T1",
      persistState: false,
      collectors: [
        completedCheck,
        {
          ...completedCheck,
          name: "not-applicable",
          detect: async () => false,
        },
        {
          ...completedCheck,
          name: "unavailable",
          pillar: "SEC",
          async run() {
            throw new CollectorUnavailableError("Audit tool missing");
          },
        },
        {
          ...completedCheck,
          name: "failed-detect",
          pillar: "OPS",
          async detect() {
            throw new Error("Probe failed");
          },
        },
      ],
    });
    expect(result.executedCollectors).toEqual(["completed"]);
    expect(result.skippedCollectors).toEqual(["not-applicable"]);
    expect(result.exitCode).toBe(EXIT_CODES.YELLOW);
    expect(result.scorecard.coverage).toMatchObject({
      status: "incomplete",
      collectors: [
        { name: "completed", status: "passed" },
        { name: "not-applicable", status: "not_applicable" },
        {
          name: "unavailable",
          status: "unavailable",
          reason: "Audit tool missing",
        },
        {
          name: "failed-detect",
          status: "unavailable",
          reason: expect.stringContaining("detect"),
        },
      ],
    });
    expect(result.scorecard.findings).toMatchObject([
      { id: "OPS-01", collector: "failed-detect" },
    ]);
  });
});
