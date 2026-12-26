import type { MetricFinding, ScorecardSnapshot } from "@arx-hq/contracts";

export interface SarifReportOptions {
  readonly toolVersion?: string;
}

const levels = {
  blocker: "error",
  critical: "error",
  high: "error",
  medium: "warning",
  low: "note",
  info: "note",
} as const;

function artifactUri(file: string): string {
  const normalized = file.replace(/\\/g, "/");
  const escaped = normalized.split("/").map(encodeURIComponent).join("/");
  if (normalized.startsWith("//")) return `file:${escaped}`;
  if (normalized.startsWith("/")) return `file://${escaped}`;
  if (/^[a-z]:\//i.test(normalized)) {
    return `file:///${normalized.slice(0, 2)}${escaped.slice(4)}`;
  }
  return escaped;
}

function resultLocations({
  file,
  url,
  line,
  column,
}: MetricFinding["evidence"]) {
  const page = url && URL.canParse(url) ? new URL(url) : null;
  const uri = file
    ? artifactUri(file)
    : page && (page.protocol === "http:" || page.protocol === "https:")
      ? page.origin + page.pathname
      : undefined;
  if (!uri) return {};
  const region =
    line === undefined
      ? {}
      : {
          region: {
            startLine: line,
            ...(column === undefined ? {} : { startColumn: column }),
          },
        };
  return {
    locations: [{ physicalLocation: { artifactLocation: { uri }, ...region } }],
  };
}

export function formatSarifReport(
  scorecard: ScorecardSnapshot,
  options: SarifReportOptions = {},
): string {
  const ruleIndices = new Map<string, number>();
  const rules: Array<{
    id: string;
    shortDescription: { text: string };
    help: { text: string };
  }> = [];
  const results = scorecard.findings.map((finding) => {
    let ruleIndex = ruleIndices.get(finding.id);
    if (ruleIndex === undefined) {
      ruleIndex = rules.length;
      ruleIndices.set(finding.id, ruleIndex);
      rules.push({
        id: finding.id,
        shortDescription: { text: finding.title },
        help: { text: finding.repairHint },
      });
    }
    return {
      ruleId: finding.id,
      ruleIndex,
      level: levels[finding.severity],
      message: { text: finding.plainSummary },
      partialFingerprints: { "arxFingerprint/v1": finding.fingerprint },
      ...resultLocations(finding.evidence),
    };
  });
  return `${JSON.stringify(
    {
      $schema: "https://json.schemastore.org/sarif-2.1.0.json",
      version: "2.1.0",
      runs: [
        {
          tool: {
            driver: {
              name: "Arx",
              version: options.toolVersion ?? scorecard.arxVersion,
              rules,
            },
          },
          results,
        },
      ],
    },
    null,
    2,
  )}\n`;
}
