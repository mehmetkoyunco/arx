import {
  PILLARS,
  type ScorecardSnapshot,
  type TrafficLightStatus,
} from "@arx-hq/contracts";
import type { RepairEvaluation } from "@arx-hq/core";

function statusBadge(status: TrafficLightStatus | "skipped"): string {
  switch (status) {
    case "green":
      return "🟢 GREEN";
    case "yellow":
      return "🟡 YELLOW";
    case "red":
      return "🔴 RED";
    case "skipped":
      return "⚪ SKIPPED";
  }
}

export function formatCheckTerminalOutput(
  scorecard: ScorecardSnapshot,
  meta: {
    readonly executedCollectors: readonly string[];
    readonly repairEvaluation?: RepairEvaluation;
    readonly quiet: boolean;
  },
): string {
  const headline = `${statusBadge(scorecard.status)}${scorecard.blocked ? " (BLOCKED)" : ""} | PRI: ${scorecard.overallScore}/100 | profile=${scorecard.profile} mode=${scorecard.mode} | ${scorecard.durationMs}ms`;

  if (meta.quiet) {
    return headline;
  }

  const lines: string[] = [headline, ""];
  lines.push("Pillars:");
  for (const pillar of PILLARS) {
    const summary = scorecard.pillarScores[pillar];
    if (summary.status === "skipped") {
      continue;
    }
    const weightPct = Math.round(summary.weight * 100);
    lines.push(
      `  ${pillar.padEnd(10)} ${statusBadge(summary.status).padEnd(11)} score=${String(summary.score).padStart(3)}/100 weight=${String(weightPct).padStart(3)}% (B:${summary.counts.blocker} C:${summary.counts.critical} H:${summary.counts.high} M:${summary.counts.medium} L:${summary.counts.low})`,
    );
  }

  if (scorecard.repairQueue.length === 0) {
    lines.push("", "Findings: 0 actionable issues. Ready to ship.");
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
  );

  return lines.join("\n");
}

export function renderMarkdownReport(scorecard: ScorecardSnapshot): string {
  const lines: string[] = [
    "# Arx Production Readiness Report",
    "",
    `- **Status:** ${statusBadge(scorecard.status)}${scorecard.blocked ? " (**BLOCKED**)" : ""}`,
    `- **Production Readiness Index (PRI):** **${scorecard.overallScore} / 100**`,
    `- **Profile / Mode:** \`${scorecard.profile}\` / \`${scorecard.mode}\``,
    `- **Timestamp:** \`${scorecard.timestamp}\``,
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
      `| \`${pillar}\` | ${statusBadge(s.status)} | ${s.score} | ${Math.round(s.weight * 100)}% | ${s.counts.blocker} | ${s.counts.critical} | ${s.counts.high} | ${s.counts.medium} | ${s.counts.low} |`,
    );
  }

  lines.push("", "## Prioritized Repair Queue", "");
  if (scorecard.repairQueue.length === 0) {
    lines.push("No actionable findings. All active quality gates passed.");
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
  const statusColor =
    scorecard.status === "green"
      ? "#16a34a"
      : scorecard.status === "yellow"
        ? "#ca8a04"
        : "#dc2626";

  const rows = PILLARS.map((pillar) => {
    const s = scorecard.pillarScores[pillar];
    return `<tr><td><code>${escapeHtml(pillar)}</code></td><td>${escapeHtml(s.status.toUpperCase())}</td><td>${s.score}</td><td>${Math.round(s.weight * 100)}%</td><td>${s.counts.blocker}</td><td>${s.counts.critical}</td><td>${s.counts.high}</td></tr>`;
  }).join("\n");

  const queueItems =
    scorecard.repairQueue.length === 0
      ? "<p>No actionable findings. All active quality gates passed.</p>"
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
