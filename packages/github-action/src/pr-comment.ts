import {
  hasPillarScore,
  PILLARS,
  type PillarStatus,
  pillarStatusLabel,
  type ScorecardSnapshot,
} from "@arx-hq/contracts";

export const ARX_PR_COMMENT_MARKER = "<!-- ARX:PR-COMMENT -->" as const;

export function buildVerifiedBadgeUrl(scorecard: ScorecardSnapshot): string {
  if (!scorecard.blocked && scorecard.coverage?.status === "incomplete") {
    return "https://img.shields.io/badge/Arx-Incomplete_coverage-ca8a04";
  }
  const score = Math.round(scorecard.overallScore);
  const color =
    scorecard.blocked || scorecard.status === "red"
      ? "dc2626"
      : scorecard.status === "yellow"
        ? "ca8a04"
        : "16a34a";
  const label = scorecard.blocked ? "BLOCKED" : `${score}%2F100`;
  return `https://img.shields.io/badge/Verified_by_Arx-${label}-${color}`;
}

export function buildVerifiedBadgeMarkdown(
  scorecard: ScorecardSnapshot,
): string {
  const label =
    scorecard.coverage?.status === "incomplete"
      ? "Incomplete Arx coverage"
      : "Verified by Arx";
  return `![${label}](${buildVerifiedBadgeUrl(scorecard)})`;
}

function statusEmoji(status: PillarStatus): string {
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

export function formatPrComment(scorecard: ScorecardSnapshot): string {
  const badge = buildVerifiedBadgeMarkdown(scorecard);
  const coverage = scorecard.coverage;
  const incomplete = coverage?.status === "incomplete";
  const lines: string[] = [
    ARX_PR_COMMENT_MARKER,
    `## ${statusEmoji(scorecard.status)}${scorecard.blocked ? " (HARD GATE BLOCKED)" : ""} — Arx Quality & Security Gate`,
    "",
    `${badge}  **PRI:** \`${scorecard.overallScore}/100\` | **Profile:** \`${scorecard.profile}\` | **Mode:** \`${scorecard.mode}\``,
    ...(incomplete ? ["", `**Incomplete coverage:** ${coverage.reason}`] : []),
    "",
    "| Pillar | Status | Score | Weight | Blocker | Critical | High | Medium | Low |",
    "| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
  ];

  for (const pillar of PILLARS) {
    const s = scorecard.pillarScores[pillar];
    lines.push(
      `| \`${pillar}\` | ${statusEmoji(s.status)} | ${hasPillarScore(s.status) ? s.score : "—"} | ${Math.round(s.weight * 100)}% | ${s.counts.blocker} | ${s.counts.critical} | ${s.counts.high} | ${s.counts.medium} | ${s.counts.low} |`,
    );
  }

  lines.push("");
  if (incomplete) {
    for (const collector of coverage.collectors) {
      if (collector.status === "unavailable") {
        lines.push(`- ${collector.name}: ${collector.reason}`);
      }
    }
    lines.push("");
  }
  if (scorecard.repairQueue.length === 0) {
    lines.push(
      incomplete
        ? "**0 actionable findings** from the checks that ran."
        : "All active quality and security checks passed with **0 actionable findings**.",
    );
  } else {
    lines.push(
      `### Prioritized Repair Queue (${scorecard.repairQueue.length})`,
      "",
    );
    for (const item of scorecard.repairQueue.slice(0, 12)) {
      const loc = item.evidence.file
        ? `\`${item.evidence.file}${item.evidence.line ? `:${item.evidence.line}` : ""}\``
        : "`project`";
      lines.push(
        `- **[${item.severity.toUpperCase()}] \`${item.id}\`** (${loc}) — ${item.plainSummary} *Fix:* ${item.repairHint}`,
      );
    }
  }

  return `${lines.join("\n")}\n`;
}

export interface UpsertPrCommentOptions {
  readonly owner: string;
  readonly repo: string;
  readonly prNumber: number;
  readonly token: string;
  readonly body: string;
  readonly apiBaseUrl?: string;
  readonly fetchFn?: typeof fetch;
}

export interface UpsertPrCommentResult {
  readonly action: "created" | "updated";
  readonly commentId?: number;
}

export async function upsertPrComment(
  options: UpsertPrCommentOptions,
): Promise<UpsertPrCommentResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const apiBase = (options.apiBaseUrl ?? "https://api.github.com").replace(
    /\/$/,
    "",
  );
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${options.token}`,
    "Content-Type": "application/json",
    "User-Agent": "arx-github-action",
  };

  const listUrl = `${apiBase}/repos/${options.owner}/${options.repo}/issues/${options.prNumber}/comments?per_page=100`;
  const listRes = await fetchFn(listUrl, { headers });
  if (!listRes.ok) {
    throw new Error(
      `Failed to list PR comments (HTTP ${listRes.status}) at ${listUrl}`,
    );
  }

  const existingComments = (await listRes.json()) as {
    id?: number;
    body?: string;
  }[];
  const existing = existingComments.find(
    (c) => typeof c.body === "string" && c.body.includes(ARX_PR_COMMENT_MARKER),
  );

  if (existing?.id !== undefined) {
    const patchUrl = `${apiBase}/repos/${options.owner}/${options.repo}/issues/comments/${existing.id}`;
    const patchRes = await fetchFn(patchUrl, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ body: options.body }),
    });
    if (!patchRes.ok) {
      throw new Error(`Failed to update PR comment (HTTP ${patchRes.status})`);
    }
    return { action: "updated", commentId: existing.id };
  }

  const createUrl = `${apiBase}/repos/${options.owner}/${options.repo}/issues/${options.prNumber}/comments`;
  const createRes = await fetchFn(createUrl, {
    method: "POST",
    headers,
    body: JSON.stringify({ body: options.body }),
  });
  if (!createRes.ok) {
    throw new Error(`Failed to create PR comment (HTTP ${createRes.status})`);
  }
  const created = (await createRes.json()) as { id?: number };
  return {
    action: "created",
    ...(created.id !== undefined ? { commentId: created.id } : {}),
  };
}
