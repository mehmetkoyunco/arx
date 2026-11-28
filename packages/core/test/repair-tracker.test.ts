import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  createFindingFingerprint,
  defineArxConfig,
  type MetricFinding,
} from "@arx-hq/contracts";
import { afterEach, describe, expect, it } from "vitest";
import {
  evaluateRepairAttempt,
  loadRepairState,
  recordRepairCheck,
} from "../src/repair-tracker.js";

function findingWithDetail(detail: string): MetricFinding {
  return {
    id: "CODE-01",
    fingerprint: createFindingFingerprint({
      id: "CODE-01",
      collector: "tsc",
      file: "src/index.ts",
      detail,
    }),
    pillar: "CODE",
    tier: "T1",
    severity: "high",
    title: `Type error ${detail}`,
    plainSummary: "Type mismatch found.",
    evidence: { file: "src/index.ts", line: 10 },
    autoFixable: false,
    repairHint: "Fix the type error.",
    collector: "tsc",
  };
}

describe("@arx-hq/core bounded repair tracker", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("stops immediately when the exact same fingerprint repeats consecutively", () => {
    const config = defineArxConfig().repair;
    const f1 = findingWithDetail("error-A");

    const attempt1 = evaluateRepairAttempt(null, [f1], config);
    expect(attempt1.canRetry).toBe(true);
    expect(attempt1.shouldEscalate).toBe(false);
    expect(attempt1.state.attempts).toBe(1);

    const attempt2 = evaluateRepairAttempt(attempt1.state, [f1], config);
    expect(attempt2.canRetry).toBe(false);
    expect(attempt2.shouldEscalate).toBe(true);
    expect(attempt2.state.repeatedFingerprints).toEqual([f1.fingerprint]);
    expect(attempt2.reason).toContain("Repeated finding fingerprint");
  });

  it("enforces maxAttempts = 3 across distinct errors and resets on clean pass", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "arx-repair-"));
    tempDirs.push(tempDir);
    const config = defineArxConfig().repair;

    const a1 = await recordRepairCheck(
      tempDir,
      [findingWithDetail("e1")],
      config,
    );
    const a2 = await recordRepairCheck(
      tempDir,
      [findingWithDetail("e2")],
      config,
    );
    const a3 = await recordRepairCheck(
      tempDir,
      [findingWithDetail("e3")],
      config,
    );
    const a4 = await recordRepairCheck(
      tempDir,
      [findingWithDetail("e4")],
      config,
    );

    expect(a1.canRetry).toBe(true);
    expect(a2.canRetry).toBe(true);
    expect(a3.canRetry).toBe(true);
    expect(a4.canRetry).toBe(false);
    expect(a4.shouldEscalate).toBe(true);
    expect(a4.reason).toContain("Maximum repair attempts (3) exceeded");

    const clean = await recordRepairCheck(tempDir, [], config);
    expect(clean.canRetry).toBe(true);
    expect(clean.state.attempts).toBe(0);

    const persisted = await loadRepairState(tempDir);
    expect(persisted?.attempts).toBe(0);
    expect(persisted?.escalated).toBe(false);
  });
});
