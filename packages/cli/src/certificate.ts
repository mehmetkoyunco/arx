import { createHash } from "node:crypto";
import {
  hasPillarScore,
  PILLARS,
  pillarStatusLabel,
  type ScorecardSnapshot,
} from "@arx-hq/contracts";

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function computeCertificateDigest(scorecard: ScorecardSnapshot): string {
  const canonical = JSON.stringify({
    schemaVersion: scorecard.schemaVersion,
    timestamp: scorecard.timestamp,
    gitCommit: scorecard.gitCommit ?? null,
    profile: scorecard.profile,
    mode: scorecard.mode,
    status: scorecard.status,
    blocked: scorecard.blocked,
    overallScore: scorecard.overallScore,
    ...(scorecard.coverage ? { coverage: scorecard.coverage } : {}),
    pillarScores: scorecard.pillarScores,
  });
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

export function renderHealthRadarSvg(scorecard: ScorecardSnapshot): string {
  const cx = 180;
  const cy = 180;
  const maxR = 120;
  const total = PILLARS.length;

  const ringPolygons = [0.25, 0.5, 0.75, 1].map((ratio) => {
    const pts = PILLARS.map((_, idx) => {
      const angle = (Math.PI * 2 * idx) / total - Math.PI / 2;
      const x = cx + Math.cos(angle) * maxR * ratio;
      const y = cy + Math.sin(angle) * maxR * ratio;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(" ");
    return `<polygon points="${pts}" fill="none" stroke="#cbd5e1" stroke-width="1" />`;
  });

  const axes = PILLARS.map((pillar, idx) => {
    const angle = (Math.PI * 2 * idx) / total - Math.PI / 2;
    const x2 = cx + Math.cos(angle) * maxR;
    const y2 = cy + Math.sin(angle) * maxR;
    const lx = cx + Math.cos(angle) * (maxR + 24);
    const ly = cy + Math.sin(angle) * (maxR + 18);
    return [
      `<line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#e2e8f0" stroke-width="1" />`,
      `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-size="9" font-weight="600" fill="#334155">${escapeHtml(pillar)}</text>`,
    ].join("");
  });

  const dataPts = PILLARS.map((pillar, idx) => {
    const summary = scorecard.pillarScores[pillar];
    const ratio = hasPillarScore(summary.status)
      ? Math.max(0.05, summary.score / 100)
      : 0.15;
    const angle = (Math.PI * 2 * idx) / total - Math.PI / 2;
    const x = cx + Math.cos(angle) * maxR * ratio;
    const y = cy + Math.sin(angle) * maxR * ratio;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");

  const fillColor =
    scorecard.blocked || scorecard.status === "red"
      ? "rgba(220, 38, 38, 0.25)"
      : scorecard.status === "yellow"
        ? "rgba(202, 138, 4, 0.25)"
        : "rgba(22, 163, 74, 0.25)";
  const strokeColor =
    scorecard.blocked || scorecard.status === "red"
      ? "#dc2626"
      : scorecard.status === "yellow"
        ? "#ca8a04"
        : "#16a34a";

  return [
    '<svg viewBox="0 0 360 360" width="320" height="320" role="img" aria-label="Arx 10-Pillar Health Radar" xmlns="http://www.w3.org/2000/svg">',
    ...ringPolygons,
    ...axes,
    `<polygon points="${dataPts}" fill="${fillColor}" stroke="${strokeColor}" stroke-width="2.5" />`,
    "</svg>",
  ].join("\n");
}

export function renderCertificateHtml(
  scorecard: ScorecardSnapshot,
  brandName = "Arx Verification Authority",
): string {
  const digest = computeCertificateDigest(scorecard);
  const radarSvg = renderHealthRadarSvg(scorecard);
  const incomplete =
    scorecard.coverage?.status === "incomplete"
      ? scorecard.coverage
      : undefined;
  const sealColor =
    scorecard.blocked || scorecard.status === "red"
      ? "#dc2626"
      : scorecard.status === "yellow"
        ? "#ca8a04"
        : "#15803d";
  const verdict = scorecard.blocked
    ? "RELEASE BLOCKED — HARD GATE FAILED"
    : incomplete
      ? "NOT VERIFIED — INCOMPLETE COVERAGE"
      : scorecard.status === "green"
        ? "VERIFIED PRODUCTION READY"
        : scorecard.status === "yellow"
          ? "CONDITIONAL PASS — DEBT DETECTED"
          : "NOT READY FOR PRODUCTION";

  const rows = PILLARS.map((pillar) => {
    const s = scorecard.pillarScores[pillar];
    const scoreCell = hasPillarScore(s.status) ? `${s.score}/100` : "—";
    return `<tr><td><strong>${escapeHtml(pillar)}</strong></td><td>${pillarStatusLabel(s.status)}</td><td>${scoreCell}</td><td>${Math.round(s.weight * 100)}%</td><td>${s.counts.blocker}</td><td>${s.counts.critical}</td><td>${s.counts.high}</td></tr>`;
  }).join("\n");

  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '  <meta charset="utf-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1" />',
    "  <title>Arx Production Quality &amp; Security Certificate</title>",
    "  <style>",
    "    @page { size: A4; margin: 16mm; }",
    "    body { font-family: 'Segoe UI', system-ui, sans-serif; color: #0f172a; max-width: 840px; margin: 1.5rem auto; padding: 2rem; border: 2px solid #0f172a; border-radius: 12px; background: #ffffff; }",
    "    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #e2e8f0; padding-bottom: 1rem; }",
    `    .seal { background: ${sealColor}; color: #fff; padding: 0.5rem 1rem; border-radius: 8px; font-weight: 700; letter-spacing: 0.04em; font-size: 0.85rem; }`,
    "    .grid { display: grid; grid-template-columns: 1fr 330px; gap: 1.5rem; align-items: center; margin: 1.5rem 0; }",
    "    .pri { font-size: 3rem; font-weight: 800; line-height: 1; margin: 0.25rem 0; }",
    "    table { width: 100%; border-collapse: collapse; margin-top: 1rem; font-size: 0.9rem; }",
    "    th, td { border: 1px solid #e2e8f0; padding: 0.45rem 0.6rem; text-align: left; }",
    "    th { background: #f8fafc; }",
    "    .digest { margin-top: 1.25rem; padding: 0.75rem; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; font-family: ui-monospace, monospace; font-size: 0.78rem; word-break: break-all; }",
    "    @media print { body { border: none; margin: 0; padding: 0; } }",
    "  </style>",
    "</head>",
    "<body>",
    '  <div class="header">',
    `    <div><div style="font-size:0.8rem;color:#64748b;text-transform:uppercase;">${escapeHtml(brandName)}</div><h1 style="margin:0.2rem 0 0;">Production Quality &amp; Security Certificate</h1></div>`,
    `    <div class="seal">${escapeHtml(verdict)}</div>`,
    "  </div>",
    '  <div class="grid">',
    "    <div>",
    '      <div style="color:#475569;font-size:0.9rem;">Production Readiness Index (PRI)</div>',
    `      <div class="pri" style="color:${sealColor};">${scorecard.overallScore}<span style="font-size:1.25rem;color:#64748b;">/100</span></div>`,
    ...(incomplete
      ? [`      <p>Incomplete coverage: ${escapeHtml(incomplete.reason)}</p>`]
      : []),
    `      <p><strong>Profile:</strong> <code>${escapeHtml(scorecard.profile)}</code> &nbsp;|&nbsp; <strong>Mode:</strong> <code>${escapeHtml(scorecard.mode)}</code></p>`,
    `      <p><strong>Issued:</strong> <code>${escapeHtml(scorecard.timestamp)}</code>${scorecard.gitCommit ? ` &nbsp;|&nbsp; <strong>Commit:</strong> <code>${escapeHtml(scorecard.gitCommit.slice(0, 12))}</code>` : ""}</p>`,
    `      <p><strong>Blockers:</strong> ${scorecard.findings.filter((f) => f.severity === "blocker").length} &nbsp;|&nbsp; <strong>Actionable Findings:</strong> ${scorecard.repairQueue.length}</p>`,
    "    </div>",
    `    <div style="text-align:center;">${radarSvg}</div>`,
    "  </div>",
    "  <h2>10-Pillar Assessment Matrix</h2>",
    "  <table><thead><tr><th>Pillar</th><th>Status</th><th>Score</th><th>Weight</th><th>Blocker</th><th>Critical</th><th>High</th></tr></thead><tbody>",
    rows,
    "  </tbody></table>",
    `  <div class="digest"><strong>SHA-256 Integrity Digest:</strong> ${digest}</div>`,
    "</body>",
    "</html>",
    "",
  ].join("\n");
}
