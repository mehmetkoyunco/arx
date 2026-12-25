import type { MetricFinding } from "@arx-hq/contracts";
import { expect, it } from "vitest";
import { evaluateScorecard, formatSarifReport } from "../src/index.js";

const scorecard = evaluateScorecard({
  profile: "cli",
  mode: "production",
  findings: [],
  durationMs: 0,
  activePillars: new Set(["SEC"]),
});
const base: MetricFinding = {
  id: "SEC-01",
  pillar: "SEC",
  collector: "policy",
  tier: "T1",
  severity: "blocker",
  fingerprint: "a".repeat(64),
  title: "Policy is missing",
  plainSummary: "Enable the policy in this module.",
  repairHint: "Enable the supported policy.",
  autoFixable: false,
  evidence: { file: "src\\policy #1.ts", line: 12, column: 4 },
};

it("emits SARIF 2.1.0 rules and indexed results with severity and platform-neutral locations", () => {
  const findings: MetricFinding[] = [
    base,
    { ...base, severity: "high", evidence: { file: "C:\\Work\\policy.ts" } },
    {
      ...base,
      id: "SEC-02",
      severity: "medium",
      evidence: { file: "/repo/a.ts" },
    },
    {
      ...base,
      id: "SEC-03",
      severity: "low",
      evidence: { url: "https://example.test/page?token=sample#anchor" },
    },
    { ...base, id: "SEC-04", severity: "critical", evidence: {} },
    { ...base, id: "SEC-05", severity: "info", evidence: { url: "invalid" } },
  ];
  const report = JSON.parse(formatSarifReport({ ...scorecard, findings }));
  expect(report).toMatchObject({
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: { driver: { name: "Arx", version: scorecard.arxVersion } },
      },
    ],
  });
  const run = report.runs[0];
  expect(run.tool.driver.rules).toHaveLength(5);
  expect(run.tool.driver.rules[0]).toEqual({
    id: "SEC-01",
    shortDescription: { text: base.title },
    help: { text: base.repairHint },
  });
  expect(run.results.map((result: { level: string }) => result.level)).toEqual([
    "error",
    "error",
    "warning",
    "note",
    "error",
    "note",
  ]);
  expect(run.results[0]).toMatchObject({
    ruleId: base.id,
    ruleIndex: 0,
    message: { text: base.plainSummary },
    locations: [
      {
        physicalLocation: {
          artifactLocation: { uri: "src/policy%20%231.ts" },
          region: { startLine: 12, startColumn: 4 },
        },
      },
    ],
  });
  expect(run.results[1]).toMatchObject({
    ruleIndex: 0,
    locations: [
      {
        physicalLocation: {
          artifactLocation: { uri: "file:///C:/Work/policy.ts" },
        },
      },
    ],
  });
  expect(run.results[1].locations[0].physicalLocation).not.toHaveProperty(
    "region",
  );
  expect(
    run.results[2].locations[0].physicalLocation.artifactLocation.uri,
  ).toBe("file:///repo/a.ts");
  expect(
    run.results[3].locations[0].physicalLocation.artifactLocation.uri,
  ).toBe("https://example.test/page");
  expect(run.results[4]).not.toHaveProperty("locations");
  expect(run.results[5]).not.toHaveProperty("locations");
});

it("produces one valid empty run and accepts an explicit tool version", () => {
  expect(
    JSON.parse(formatSarifReport(scorecard, { toolVersion: "1.0.0" })).runs,
  ).toEqual([
    {
      tool: { driver: { name: "Arx", version: "1.0.0", rules: [] } },
      results: [],
    },
  ]);
});
