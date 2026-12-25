import type { MetricFinding } from "./schemas/finding.js";

const NON_PRODUCTION_DIRECTORY =
  /(?:^|\/)(?:tests?|__tests__|fixtures?|examples?|benchmarks?|docs)\//i;
const NON_PRODUCTION_FILE = /\.(?:test|spec|bench)\.[^/]+$/i;

export function isNonProductionPath(relPath: string): boolean {
  const normalized = relPath.replace(/\\/g, "/");
  return (
    NON_PRODUCTION_DIRECTORY.test(normalized) ||
    NON_PRODUCTION_FILE.test(normalized)
  );
}

export function noteNonProductionFinding(
  finding: MetricFinding,
): MetricFinding {
  const file = finding.evidence.file;
  if (
    !file ||
    !isNonProductionPath(file) ||
    !["blocker", "critical", "high"].includes(finding.severity)
  ) {
    return finding;
  }
  return {
    ...finding,
    severity: "low",
    plainSummary: `${finding.plainSummary} Non-production path (test, fixture, example, benchmark, or documentation); review before shipping it.`,
  };
}
