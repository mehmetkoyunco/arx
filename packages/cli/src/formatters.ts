import {
  hasPillarScore,
  PILLARS,
  type PillarStatus,
  pillarStatusLabel,
  type ScorecardSnapshot,
} from "@arx-hq/contracts";
import type { RepairEvaluation } from "@arx-hq/core";

function statusBadge(status: PillarStatus): string {
  switch (status) {
    case "green":
      return "🟢 GREEN";
    case "yellow":
      return "🟡 YELLOW";
    case "red":
      return "🔴 RED";
    default:
      return `⚪ ${pillarStatusLabel(status)}`;
  }
}

function coverageNotes(scorecard: ScorecardSnapshot): string[] {
  const coverage = scorecard.coverage;
  return coverage?.status === "incomplete"
    ? [
        coverage.reason,
        ...coverage.collectors.flatMap((entry) =>
          entry.status === "unavailable"
            ? [`${entry.name}: ${entry.reason}`]
            : [],
        ),
      ]
    : [];
}

export function formatCheckTerminalOutput(
  scorecard: ScorecardSnapshot,
  meta: {
    readonly executedCollectors: readonly string[];
    readonly repairEvaluation?: RepairEvaluation;
    readonly previousPri?: number;
    readonly quiet: boolean;
  },
): string {
  const notes = coverageNotes(scorecard);
  const change =
    meta.previousPri === undefined
      ? undefined
      : Number((scorecard.overallScore - meta.previousPri).toFixed(2));
  const delta =
    change === undefined
      ? ""
      : ` (${change > 0 ? "+" : ""}${change} vs previous)`;
  const headline = `${statusBadge(scorecard.status)}${scorecard.blocked ? " (BLOCKED)" : ""}${notes.length ? " (INCOMPLETE COVERAGE)" : ""} | PRI: ${scorecard.overallScore}/100${delta} | profile=${scorecard.profile} mode=${scorecard.mode} | ${scorecard.durationMs}ms`;
  const next = scorecard.findings.some((finding) => finding.autoFixable)
    ? "Run arx fix to apply safe fixes."
    : "Run arx ui to open Studio.";

  if (meta.quiet) {
    return `${headline} | ${next}`;
  }

  const lines: string[] = [headline, ""];
  if (notes.length) {
    lines.push(...notes, "");
  }
  lines.push("Pillars:");
  for (const pillar of PILLARS) {
    const summary = scorecard.pillarScores[pillar];
    const weightPct = Math.round(summary.weight * 100);
    const score = hasPillarScore(summary.status) ? `${summary.score}/100` : "—";
    lines.push(
      `  ${pillar.padEnd(10)} ${statusBadge(summary.status).padEnd(18)} score=${score.padStart(7)} weight=${String(weightPct).padStart(3)}% (B:${summary.counts.blocker} C:${summary.counts.critical} H:${summary.counts.high} M:${summary.counts.medium} L:${summary.counts.low})`,
    );
  }

  if (scorecard.repairQueue.length === 0) {
    lines.push(
      "",
      `Findings: 0 actionable issues.${scorecard.status === "green" && !notes.length ? " Ready to ship." : ""}`,
    );
  } else {
    lines.push(
      "",
      `Repair Queue (${scorecard.repairQueue.length} prioritized finding(s)):`,
    );
    for (const finding of scorecard.repairQueue.slice(0, 15)) {
      const loc = finding.evidence.file
        ? ` (${finding.evidence.file}${finding.evidence.line ? `:${finding.evidence.line}` : ""})`
        : "";
      lines.push(
        `  [${finding.severity.toUpperCase()}] ${finding.id}${loc}: ${finding.title}`,
      );
      lines.push(`    -> Hint: ${finding.repairHint}`);
    }
    if (scorecard.repairQueue.length > 15) {
      lines.push(
        `  ... and ${scorecard.repairQueue.length - 15} more finding(s) in .arx/scorecard.json`,
      );
    }
  }

  if (meta.repairEvaluation?.shouldEscalate) {
    lines.push(
      "",
      `⚠️  BOUNDED SELF-HEALING ESCALATION: ${meta.repairEvaluation.reason ?? "Repair limit reached."}`,
    );
  }

  lines.push(
    "",
    `Collectors executed (${meta.executedCollectors.length}): ${meta.executedCollectors.join(", ") || "none"}`,
    next,
  );

  return lines.join("\n");
}

export function renderMarkdownReport(scorecard: ScorecardSnapshot): string {
  const notes = coverageNotes(scorecard);
  const lines: string[] = [
    "# Arx Production Readiness Report",
    "",
    `- **Status:** ${statusBadge(scorecard.status)}${scorecard.blocked ? " (**BLOCKED**)" : ""}`,
    `- **Production Readiness Index (PRI):** **${scorecard.overallScore} / 100**`,
    `- **Profile / Mode:** \`${scorecard.profile}\` / \`${scorecard.mode}\``,
    `- **Timestamp:** \`${scorecard.timestamp}\``,
    ...notes.map((note) => `- **Incomplete coverage:** ${note}`),
    ...(scorecard.gitCommit
      ? [`- **Git Commit:** \`${scorecard.gitCommit}\``]
      : []),
    "",
    "## Pillar Breakdown",
    "",
    "| Pillar | Status | Score | Weight | Blocker | Critical | High | Medium | Low |",
    "| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
  ];

  for (const pillar of PILLARS) {
    const s = scorecard.pillarScores[pillar];
    lines.push(
      `| \`${pillar}\` | ${statusBadge(s.status)} | ${hasPillarScore(s.status) ? s.score : "—"} | ${Math.round(s.weight * 100)}% | ${s.counts.blocker} | ${s.counts.critical} | ${s.counts.high} | ${s.counts.medium} | ${s.counts.low} |`,
    );
  }

  lines.push("", "## Prioritized Repair Queue", "");
  if (scorecard.repairQueue.length === 0) {
    lines.push(
      notes.length
        ? "No actionable findings from the checks that ran."
        : "No actionable findings.",
    );
  } else {
    for (const finding of scorecard.repairQueue) {
      const loc = finding.evidence.file
        ? `\`${finding.evidence.file}${finding.evidence.line ? `:${finding.evidence.line}` : ""}\``
        : "`project`";
      lines.push(
        `- **[${finding.severity.toUpperCase()}] \`${finding.id}\`** (${loc}) — ${finding.plainSummary} *Fix:* ${finding.repairHint}`,
      );
    }
  }

  lines.push("");
  return lines.join("\n");
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderHtmlReport(scorecard: ScorecardSnapshot): string {
  const notes = coverageNotes(scorecard);
  const statusColor =
    scorecard.status === "green"
      ? "#16a34a"
      : scorecard.status === "yellow"
        ? "#ca8a04"
        : "#dc2626";

  const rows = PILLARS.map((pillar) => {
    const s = scorecard.pillarScores[pillar];
    return `<tr><td><code>${escapeHtml(pillar)}</code></td><td>${pillarStatusLabel(s.status)}</td><td>${hasPillarScore(s.status) ? s.score : "—"}</td><td>${Math.round(s.weight * 100)}%</td><td>${s.counts.blocker}</td><td>${s.counts.critical}</td><td>${s.counts.high}</td></tr>`;
  }).join("\n");

  const queueItems =
    scorecard.repairQueue.length === 0
      ? "<p>No actionable findings from the checks that ran.</p>"
      : `<ul>${scorecard.repairQueue
          .map(
            (f) =>
              `<li><strong>[${escapeHtml(f.severity.toUpperCase())}] ${escapeHtml(f.id)}</strong>: ${escapeHtml(f.plainSummary)} <em>(${escapeHtml(f.repairHint)})</em></li>`,
          )
          .join("\n")}</ul>`;

  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '  <meta charset="utf-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1" />',
    "  <title>Arx Production Readiness Report</title>",
    "  <style>",
    "    body { font-family: system-ui, sans-serif; max-width: 960px; margin: 2rem auto; padding: 0 1rem; color: #111827; }",
    `    .badge { display: inline-block; padding: 0.25rem 0.75rem; border-radius: 999px; color: #fff; font-weight: 700; background: ${statusColor}; }`,
    "    table { width: 100%; border-collapse: collapse; margin-top: 1rem; }",
    "    th, td { border: 1px solid #e5e7eb; padding: 0.5rem; text-align: left; }",
    "    th { background: #f9fafb; }",
    "  </style>",
    "</head>",
    "<body>",
    "  <h1>Arx Production Readiness Report</h1>",
    `  <p><span class="badge">${escapeHtml(scorecard.status.toUpperCase())}${scorecard.blocked ? " (BLOCKED)" : ""}</span> &nbsp; <strong>PRI: ${scorecard.overallScore}/100</strong></p>`,
    ...notes.map(
      (note) =>
        `  <p><strong>Incomplete coverage:</strong> ${escapeHtml(note)}</p>`,
    ),
    `  <p>Profile: <code>${escapeHtml(scorecard.profile)}</code> | Mode: <code>${escapeHtml(scorecard.mode)}</code> | Generated: <code>${escapeHtml(scorecard.timestamp)}</code></p>`,
    "  <h2>Pillars</h2>",
    "  <table><thead><tr><th>Pillar</th><th>Status</th><th>Score</th><th>Weight</th><th>Blockers</th><th>Critical</th><th>High</th></tr></thead><tbody>",
    rows,
    "  </tbody></table>",
    "  <h2>Repair Queue</h2>",
    queueItems,
    "</body>",
    "</html>",
    "",
  ].join("\n");
}
