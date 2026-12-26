import { createHash } from "node:crypto";
import {
  hasPillarScore,
  PILLARS,
  type ScorecardSnapshot,
} from "@arx-hq/contracts";
import { CERTIFICATE_STYLES } from "./certificate-styles.js";
import { escapeHtml, STUDIO_TEXT, type StudioLanguage } from "./i18n.js";
import { CLIPBOARD_SCRIPT } from "./ui-clipboard.js";
import { renderStudioRadarSvg } from "./view-model.js";

export function certificateFingerprint(scorecard: ScorecardSnapshot): string {
  const canonical = JSON.stringify(scorecard, (_key, value: unknown) =>
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, (value as Record<string, unknown>)[key]]),
        )
      : value,
  );
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

function seal(scorecard: ScorecardSnapshot) {
  if (scorecard.blocked) {
    return {
      label:
        scorecard.coverage?.status === "incomplete"
          ? "blockedIncomplete"
          : "blocked",
      color: "red",
    } as const;
  }
  if (scorecard.coverage?.status === "incomplete")
    return { label: "unverified", color: "neutral" } as const;
  if (!scorecard.coverage)
    return { label: "certificateUnknown", color: "neutral" } as const;
  if (scorecard.status === "green")
    return { label: "verified", color: "green" } as const;
  return { label: "qualityDebt", color: scorecard.status } as const;
}

export function formatCertificateBadge(
  scorecard: ScorecardSnapshot,
  lang: StudioLanguage,
): string {
  const { color, label } = seal(scorecard);
  const colors = {
    green: "15803d",
    yellow: "a16207",
    red: "b91c1c",
    neutral: "475569",
  };
  const score = `${new Intl.NumberFormat(lang).format(scorecard.overallScore)}/100`;
  const text =
    label === "verified" || label === "qualityDebt"
      ? score
      : `${score} · ${STUDIO_TEXT[lang][label]}`;
  return `![Arx PRI](https://img.shields.io/badge/Arx%20PRI-${encodeURIComponent(text)}-${colors[color]})`;
}

function renderCertificateActions(
  scorecard: ScorecardSnapshot,
  lang: StudioLanguage,
): string {
  const t = STUDIO_TEXT[lang];
  return `<div class="actions">
    <button id="certificate-print" type="button">${escapeHtml(t.print)}</button>
    <button id="certificate-copy" type="button" data-markdown="${escapeHtml(formatCertificateBadge(scorecard, lang))}"
      data-success="${escapeHtml(t.badgeCopied)}" data-failure="${escapeHtml(t.badgeCopyFailed)}">${escapeHtml(t.copyBadge)}</button>
  </div><div id="certificate-toast" class="toast" role="status"></div>`;
}

const CERTIFICATE_SCRIPT = `
  ${CLIPBOARD_SCRIPT}
  document.getElementById("certificate-print").addEventListener("click", () => window.print());
  const button = document.getElementById("certificate-copy");
  const toast = document.getElementById("certificate-toast");
  let timer;
  button.addEventListener("click", async () => {
    let copied;
    try {
      copied = await copyText(button.dataset.markdown);
    } catch {
      copied = false;
    }
    toast.textContent = copied ? button.dataset.success : button.dataset.failure;
    toast.dataset.error = String(!copied);
    clearTimeout(timer);
    timer = setTimeout(() => { toast.textContent = ""; }, 4200);
  });
`;

export function renderStudioCertificatePage(
  scorecard: ScorecardSnapshot | null,
  lang: StudioLanguage,
): string {
  const t = STUDIO_TEXT[lang];
  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(t.certificate)}</title><style>${CERTIFICATE_STYLES}</style></head><body>
<main>
  <header class="letterhead">
    <div class="brand"><span aria-hidden="true">A</span> ARX</div>
    ${scorecard ? renderCertificateActions(scorecard, lang) : ""}
  </header>
  <article class="certificate">
    <p class="eyebrow">${escapeHtml(t.certificateEyebrow)}</p>
    <h1>${escapeHtml(t.certificate)}</h1>
    ${scorecard ? renderScorecard(scorecard, lang) : `<p>${escapeHtml(t.noScore)}</p>`}
  </article>
</main>
${scorecard ? `<script>${CERTIFICATE_SCRIPT}</script>` : ""}
</body></html>`;
}

function renderScorecard(
  scorecard: ScorecardSnapshot,
  lang: StudioLanguage,
): string {
  const t = STUDIO_TEXT[lang];
  const number = new Intl.NumberFormat(lang);
  const date = new Intl.DateTimeFormat(lang, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(scorecard.timestamp));
  const { label, color } = seal(scorecard);
  const coverage = scorecard.coverage;
  const counts = { passed: 0, unavailable: 0, not_applicable: 0 };
  for (const collector of coverage?.collectors ?? [])
    counts[collector.status]++;

  const pillars = PILLARS.map((pillar) => {
    const summary = scorecard.pillarScores[pillar];
    const status =
      summary.status === "skipped" ? "not_applicable" : summary.status;
    const scored = hasPillarScore(status);
    const text =
      status === "not_applicable"
        ? t.notApplicable
        : status === "green"
          ? t.certificatePassed
          : t[status];
    return `<li class="pillar" data-status="${status}">
      <div class="pillar-heading"><strong>${pillar}</strong><span class="badge">${escapeHtml(text.toLocaleUpperCase(lang))}</span></div>
      <div class="pillar-score">
        ${scored ? `<progress aria-label="${pillar}" max="100" value="${summary.score}"></progress><strong>${number.format(summary.score)}/100</strong>` : '<span class="unscored">—</span>'}
      </div>
    </li>`;
  }).join("");
  const coverageSummary = coverage
    ? `<dl>
    <div><dt>${escapeHtml(t.certificatePassed)}</dt><dd>${number.format(counts.passed)}</dd></div>
    <div><dt>${escapeHtml(t.unavailable)}</dt><dd>${number.format(counts.unavailable)}</dd></div>
    <div><dt>${escapeHtml(t.notApplicable)}</dt><dd>${number.format(counts.not_applicable)}</dd></div>
  </dl>`
    : "";

  return `<div class="hero" data-status="${color}">
    <div class="seal"><strong>${number.format(scorecard.overallScore)}</strong><span>PRI / 100</span></div>
    <div>
      <p class="badge">${escapeHtml(t[label])}</p>
      <p class="issued">${escapeHtml(t.certificateIssued)}: <time datetime="${escapeHtml(scorecard.timestamp)}">${escapeHtml(date)} UTC</time></p>
    </div>
  </div>
  <section class="coverage">
    <h2>${escapeHtml(t.certificateCoverage)} <span class="badge">${escapeHtml(t[coverage?.status ?? "unknown"])}</span></h2>
    ${coverageSummary}
  </section>
  <section class="breakdown">
    <h2>${escapeHtml(t.certificatePillars)}</h2>
    <div class="breakdown-grid"><ul>${pillars}</ul><div class="radar">${renderStudioRadarSvg(scorecard, lang)}</div></div>
  </section>
  <footer>
    <h2>${escapeHtml(t.certificateFingerprint)}</h2>
    <p>SHA-256: <code>${certificateFingerprint(scorecard)}</code></p>
    <p class="muted">${escapeHtml(t.certificateFingerprintHint)}</p>
  </footer>`;
}
