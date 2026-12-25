import {
  createFindingFingerprint,
  EXIT_CODES,
  type MetricFinding,
  type Pillar,
  type Severity,
} from "@arx-hq/contracts";
import { describe, expect, it } from "vitest";
import {
  buildRepairQueue,
  computePillarScore,
  evaluateScorecard,
  normalizeProfileWeights,
  scorecardToExitCode,
} from "../src/scoring.js";

function makeFinding(
  index: number,
  overrides: Partial<MetricFinding> & {
    pillar: Pillar;
    severity: Severity;
  },
): MetricFinding {
  const id = overrides.id ?? "CODE-04";
  const collector = overrides.collector ?? "test-collector";
  return {
    id,
    fingerprint: createFindingFingerprint({
      id,
      collector,
      detail: `case-${index}`,
    }),
    tier: overrides.tier ?? "T1",
    title: overrides.title ?? `Finding ${index}`,
    plainSummary: overrides.plainSummary ?? `Summary ${index}`,
    evidence: overrides.evidence ?? { file: "src/app.ts", line: index + 1 },
    autoFixable: overrides.autoFixable ?? false,
    repairHint: overrides.repairHint ?? "Fix issue",
    collector,
    ...overrides,
  };
}

describe("@arx-hq/core scoring & Hard Gate engine", () => {
  it("excludes not-applicable pillars, withholds green for unavailable checks, and preserves blockers", () => {
    const input = {
      profile: "cli",
      mode: "production",
      activePillars: new Set<Pillar>(["CODE"]),
      durationMs: 0,
      findings: [],
    } as const;
    const passed = { name: "lint", pillar: "CODE", status: "passed" } as const;
    const skipped = {
      name: "tests",
      pillar: "TEST",
      status: "not_applicable",
    } as const;
    const unavailable = {
      name: "typecheck",
      pillar: "CODE",
      status: "unavailable",
      reason: "Compiler missing",
    } as const;
    const complete = evaluateScorecard({
      ...input,
      collectorCoverage: [passed, skipped],
    });
    expect(complete).toMatchObject({
      status: "green",
      overallScore: 100,
      coverage: { status: "complete", collectors: [passed, skipped] },
      pillarScores: {
        CODE: { status: "green" },
        TEST: { status: "not_applicable", weight: 0 },
      },
    });
    expect(scorecardToExitCode(complete)).toBe(EXIT_CODES.GREEN);

    const incomplete = evaluateScorecard({
      ...input,
      collectorCoverage: [passed, skipped, unavailable],
    });
    expect(incomplete).toMatchObject({
      status: "yellow",
      overallScore: 0,
      blocked: false,
      coverage: {
        status: "incomplete",
        collectors: [passed, skipped, unavailable],
      },
      pillarScores: {
        CODE: { status: "unavailable" },
        TEST: { status: "not_applicable" },
      },
    });
    expect(scorecardToExitCode(incomplete)).toBe(EXIT_CODES.YELLOW);

    const blocked = evaluateScorecard({
      ...input,
      collectorCoverage: [passed, unavailable],
      findings: [makeFinding(0, { pillar: "CODE", severity: "blocker" })],
    });
    expect(blocked.blocked).toBe(true);
    expect(scorecardToExitCode(blocked)).toBe(EXIT_CODES.RED);
  });

  it("caps 50 low findings at -10 penalty while 1 blocker vetoes the release", () => {
    const fiftyLows = Array.from({ length: 50 }, (_, idx) =>
      makeFinding(idx, { pillar: "CODE", severity: "low" }),
    );
    const active = new Set<Pillar>(["CODE", "ARCH", "TEST", "SEC", "OPS"]);

    const lowCard = evaluateScorecard({
      profile: "cli",
      mode: "production",
      findings: fiftyLows,
      activePillars: active,
      durationMs: 25,
    });

    expect(lowCard.pillarScores.CODE.score).toBe(90);
    expect(lowCard.blocked).toBe(false);
    expect(lowCard.status).toBe("green");
    expect(scorecardToExitCode(lowCard)).toBe(EXIT_CODES.GREEN);

    const oneBlocker = [
      makeFinding(99, {
        id: "SEC-01",
        pillar: "SEC",
        severity: "blocker",
        title: "Leaked API key",
      }),
    ];

    const blockerCard = evaluateScorecard({
      profile: "cli",
      mode: "production",
      findings: oneBlocker,
      activePillars: active,
      durationMs: 25,
    });

    expect(blockerCard.pillarScores.SEC.score).toBe(60);
    expect(blockerCard.overallScore).toBeGreaterThan(90);
    expect(blockerCard.blocked).toBe(true);
    expect(blockerCard.status).toBe("red");
    expect(scorecardToExitCode(blockerCard)).toBe(EXIT_CODES.RED);
  });

  it("normalizes weights across active pillars to sum to 1.0", () => {
    const active = new Set<Pillar>(["CODE", "ARCH", "SEC"]);
    const weights = normalizeProfileWeights("saas-web", active);
    const sum = Object.values(weights).reduce((acc, w) => acc + w, 0);

    expect(sum).toBeCloseTo(1.0, 5);
    expect(weights.DESIGN).toBe(0);
    expect(weights.SEC).toBeGreaterThan(weights.CODE);
    expect(weights.CODE).toBeGreaterThan(weights.ARCH);
  });

  it("applies capped penalties accurately across all severity tiers", () => {
    expect(
      computePillarScore({
        blocker: 0,
        critical: 10,
        high: 0,
        medium: 0,
        low: 0,
        info: 50,
      }),
    ).toBe(40);
    expect(
      computePillarScore({
        blocker: 3,
        critical: 0,
        high: 0,
        medium: 0,
        low: 0,
        info: 0,
      }),
    ).toBe(0);
  });

  it("marks critical findings yellow in production mode and obeys priority queue order", () => {
    const findings: MetricFinding[] = [
      makeFinding(1, { pillar: "CODE", severity: "low", autoFixable: true }),
      makeFinding(2, {
        id: "SEC-06",
        pillar: "SEC",
        severity: "critical",
        autoFixable: false,
      }),
      makeFinding(3, {
        id: "CODE-02",
        pillar: "CODE",
        severity: "high",
        autoFixable: true,
      }),
      makeFinding(4, {
        id: "ARCH-03",
        pillar: "ARCH",
        severity: "high",
        autoFixable: false,
      }),
      makeFinding(5, {
        id: "TEL-01",
        pillar: "TELEMETRY",
        severity: "info",
      }),
    ];

    const queue = buildRepairQueue(findings);
    expect(queue.map((f) => f.id)).toEqual([
      "SEC-06",
      "CODE-02",
      "ARCH-03",
      "CODE-04",
    ]);

    const card = evaluateScorecard({
      profile: "cli",
      mode: "production",
      findings,
      activePillars: new Set<Pillar>(["CODE", "ARCH", "SEC", "TEST", "OPS"]),
      durationMs: 12,
    });

    expect(card.blocked).toBe(false);
    expect(card.status).toBe("yellow");
    expect(scorecardToExitCode(card)).toBe(EXIT_CODES.YELLOW);
  });
});
