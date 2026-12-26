import path from "node:path";
import {
  ARX_PATHS,
  type CollectorPlugin,
  createFindingFingerprint,
  type MetricFinding,
  type ScorecardSnapshot,
  ScorecardSnapshotSchema,
} from "@arx-hq/contracts";
import { readTextIfExists } from "../utils/walk.js";

export interface TelemetrySummary {
  readonly runs: number;
  readonly latestPri: number;
  readonly priDelta: number;
  readonly regressionRatePct: number;
}

export function analyzeScorecardTrend(
  history: readonly ScorecardSnapshot[],
): TelemetrySummary | null {
  const comparable = history.filter(
    (run) => run.coverage?.status !== "incomplete",
  );
  if (comparable.length === 0) {
    return null;
  }
  const latest = comparable.at(-1);
  const previous = comparable.at(-2);
  if (!latest) {
    return null;
  }

  let transitions = 0;
  let regressions = 0;
  for (let i = 1; i < comparable.length; i += 1) {
    const prev = comparable[i - 1];
    const curr = comparable[i];
    if (!prev || !curr) {
      continue;
    }
    transitions += 1;
    if (
      (prev.status === "green" && curr.status !== "green") ||
      curr.overallScore < prev.overallScore - 2
    ) {
      regressions += 1;
    }
  }

  return {
    runs: comparable.length,
    latestPri: latest.overallScore,
    priDelta:
      previous !== undefined
        ? Math.round((latest.overallScore - previous.overallScore) * 100) / 100
        : 0,
    regressionRatePct:
      transitions > 0 ? Math.round((regressions / transitions) * 100) : 0,
  };
}

function parseSnapshotLine(line: string): ScorecardSnapshot | null {
  try {
    return ScorecardSnapshotSchema.parse(JSON.parse(line));
  } catch (error) {
    return error instanceof Error ? null : null;
  }
}

export function createTelemetryTrendCollector(): CollectorPlugin {
  return {
    name: "telemetry-trends",
    pillar: "TELEMETRY",
    tier: "T2",
    supportedStacks: ["*"],
    async detect(ctx) {
      const raw = await readTextIfExists(
        path.resolve(ctx.rootDir, ARX_PATHS.HISTORY),
      );
      return raw !== null && raw.trim().length > 0;
    },
    async run(ctx) {
      const raw = await readTextIfExists(
        path.resolve(ctx.rootDir, ARX_PATHS.HISTORY),
      );
      if (!raw) {
        return [];
      }

      const history: ScorecardSnapshot[] = [];
      for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed) {
          continue;
        }
        const parsed = parseSnapshotLine(trimmed);
        if (parsed !== null) {
          history.push(parsed);
        }
      }

      const summary = analyzeScorecardTrend(history);
      if (!summary) {
        return [];
      }

      const deltaSign = summary.priDelta >= 0 ? "+" : "";
      const findings: MetricFinding[] = [
        {
          id: "TEL-01",
          fingerprint: createFindingFingerprint({
            id: "TEL-01",
            collector: "telemetry-trends",
            detail: `runs:${summary.runs}:pri:${summary.latestPri}`,
          }),
          pillar: "TELEMETRY",
          tier: "T2",
          severity: "info",
          title: `PRI trend: ${summary.latestPri}/100 (${deltaSign}${summary.priDelta}) across ${summary.runs} run(s)`,
          plainSummary: `Tracked ${summary.runs} verification run(s); latest PRI is ${summary.latestPri}/100 (${deltaSign}${summary.priDelta} vs previous).`,
          evidence: { file: ARX_PATHS.HISTORY },
          autoFixable: false,
          repairHint:
            "Informational trend metric; review recurring drops early.",
          collector: "telemetry-trends",
        },
      ];

      if (summary.runs >= 2) {
        findings.push({
          id: "TEL-02",
          fingerprint: createFindingFingerprint({
            id: "TEL-02",
            collector: "telemetry-trends",
            detail: `reg:${summary.regressionRatePct}`,
          }),
          pillar: "TELEMETRY",
          tier: "T2",
          severity: "info",
          title: `Regression rate: ${summary.regressionRatePct}%`,
          plainSummary: `${summary.regressionRatePct}% of recorded transitions lowered quality or broke a previously green gate.`,
          evidence: { file: ARX_PATHS.HISTORY },
          autoFixable: false,
          repairHint: "Add regression tests for modules that break repeatedly.",
          collector: "telemetry-trends",
        });
      }

      return findings;
    },
  };
}
