import { createHash } from "node:crypto";
import {
  hasPillarScore,
  PILLARS,
  type ScorecardSnapshot,
} from "@arx-hq/contracts";
import { escapeHtml, STUDIO_TEXT, type StudioLanguage } from "./i18n.js";
import { renderStudioRadarSvg } from "./view-model.js";

export function renderStudioCertificatePage(
  scorecard: ScorecardSnapshot | null,
  lang: StudioLanguage,
): string {
  const t = STUDIO_TEXT[lang];
  const heading = `<h1>${escapeHtml(t.certificate)}</h1>`;
  const button = `<button class="print-btn" type="button" onclick="window.print()">${t.print}</button>`;
  const body = scorecard
    ? button + heading + renderScorecard(scorecard, lang)
    : `${heading}<p>${t.noScore}</p>`;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><title>${escapeHtml(t.certificate)}</title><style>
    @page { size:A4; margin:14mm; }
    body { font-family:'Segoe UI',system-ui,sans-serif; max-width:820px; margin:1.5rem auto; padding:1.75rem; background:#0f172a; color:#f8fafc; border-radius:12px; }
    table { width:100%; border-collapse:collapse; margin-top:1rem; }
    th,td { border:1px solid #334155; padding:0.45rem; text-align:left; }
    .print-btn { background:#3b82f6; color:#fff; border:none; padding:0.5rem 1rem; border-radius:8px; font-weight:600; cursor:pointer; float:right; }
    @media (max-width:480px) {
      body { margin:0; padding:1rem; }
      .print-btn { float:none; }
      table { table-layout:fixed; }
      th,td { padding:0.35rem; font-size:0.875rem; overflow-wrap:anywhere; }
      th:first-child { width:25%; }
      th:nth-child(2) { width:40%; }
    }
    @media print { body { background:#fff; color:#0f172a; margin:0; padding:0; } th,td { border-color:#cbd5e1; } .print-btn { display:none; } }
  </style></head><body>${body}</body></html>`;
}

function renderScorecard(
  scorecard: ScorecardSnapshot,
  lang: StudioLanguage,
): string {
  const t = STUDIO_TEXT[lang];
  const digest = createHash("sha256")
    .update(JSON.stringify(scorecard), "utf8")
    .digest("hex");
  const incomplete = scorecard.coverage?.status === "incomplete";
  const badge = scorecard.blocked
    ? incomplete
      ? t.blockedIncomplete
      : t.blocked
    : incomplete
      ? t.unverified
      : scorecard.status === "green"
        ? t.verified
        : t.qualityDebt;

  const rows = PILLARS.map((pillar) => {
    const s = scorecard.pillarScores[pillar];
    const label =
      s.status === "not_applicable" || s.status === "skipped"
        ? t.notApplicable
        : t[s.status];
    const scoreCell = hasPillarScore(s.status) ? `${s.score}/100` : "—";
    return `<tr><td>${pillar}</td><td>${label.toLocaleUpperCase(lang)}</td><td>${scoreCell}</td><td>${s.counts.blocker}</td></tr>`;
  }).join("");

  return `<p><strong>${badge}</strong> — PRI: <strong>${scorecard.overallScore}/100</strong></p><div>${renderStudioRadarSvg(scorecard, lang)}</div><table><thead><tr><th>${t.pillar}</th><th>${t.status}</th><th>${t.score}</th><th>${t.blockers}</th></tr></thead><tbody>${rows}</tbody></table><p style="font-family:monospace;font-size:0.8rem;word-break:break-all;">SHA-256: ${digest}</p>`;
}
