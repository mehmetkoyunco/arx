import type { MetricFinding, ScorecardSnapshot } from "@arx-hq/contracts";
import { evaluateScorecard } from "@arx-hq/core";
import { expect, it } from "vitest";
import {
  calculateRunDelta,
  renderPriTrend,
  type StudioHistoryPoint,
} from "../src/ui-trends.js";

function snapshot(
  day: number,
  overallScore: number,
  findings: MetricFinding[] = [],
): ScorecardSnapshot {
  return {
    ...evaluateScorecard({
      profile: "cli",
      mode: "production",
      findings,
      activePillars: new Set(["CODE"]),
      collectorCoverage: [{ name: "lint", pillar: "CODE", status: "passed" }],
      durationMs: 0,
      timestamp: new Date(Date.UTC(2026, 0, day)).toISOString(),
    }),
    overallScore,
  };
}

it("compares findings and PRI with the most recent earlier complete run", () => {
  const finding: MetricFinding = {
    id: "CODE-01",
    pillar: "CODE",
    tier: "T1",
    severity: "low",
    collector: "lint",
    fingerprint: "a".repeat(64),
    title: "Finding",
    plainSummary: "Finding",
    evidence: {},
    autoFixable: false,
    repairHint: "Resolve",
  };
  const current = snapshot(5, 80.1);
  const complete = snapshot(2, 75.9, [finding]);
  const incomplete = {
    ...snapshot(3, 20),
    coverage: { status: "incomplete", collectors: [], reason: "Timed out" },
  } satisfies ScorecardSnapshot;
  const { coverage: _coverage, ...legacy } = snapshot(4, 100);
  expect(
    calculateRunDelta(current, [
      complete,
      snapshot(1, 50),
      incomplete,
      current,
      legacy,
    ]),
  ).toEqual({
    pri: 4.2,
    findings: -1,
    provisional: false,
  });
  expect(calculateRunDelta(current, [current])).toBeNull();
  expect(calculateRunDelta(current, [legacy, incomplete])).toBeNull();
  expect(calculateRunDelta(incomplete, [complete])).toMatchObject({
    provisional: true,
  });
});

it("plots the latest twelve points chronologically with localized, focusable details", () => {
  const point = (
    day: number,
    score: number,
    status: StudioHistoryPoint["status"],
  ): StudioHistoryPoint => ({
    timestamp: new Date(Date.UTC(2026, 0, day)).toISOString(),
    score,
    status,
    coverage: "complete",
    executedCollectors: day,
  });
  const history = Array.from({ length: 13 }, (_, i) =>
    point(i + 1, i + 50, "green"),
  );
  history.push(point(14, 82.5, "yellow"), point(15, 60, "red"));
  const svg = renderPriTrend(history.reverse(), "en");
  expect(svg).toContain('class="trend-area"');
  expect(svg).toContain('class="trend-line"');
  expect(svg.match(/tabindex="0"/g)).toHaveLength(12);
  expect(svg).not.toContain("PRI 50/100");
  expect(svg.indexOf("PRI 53/100")).toBeLessThan(svg.indexOf("PRI 82.5/100"));
  expect(svg.indexOf("PRI 82.5/100")).toBeLessThan(
    svg.indexOf("PRI 60/100 · Red"),
  );
  expect(svg).toContain('class="trend-point green"');
  expect(svg).toContain('class="trend-point yellow"');
  expect(svg).toContain('class="trend-point red"');
  expect(svg).toContain("<title>Jan 14, 2026");
  expect(svg).toContain("Yellow · Executed collectors: 14");
  const single = renderPriTrend([point(14, 82.5, "yellow")], "tr");
  expect(single).toContain("82,5/100 · Sarı · Çalışan denetleyiciler: 14");
  expect(single).not.toContain('class="trend-area"');
  expect(renderPriTrend([], "en")).toBe("");
});
