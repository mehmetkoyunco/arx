import { escapeHtml, STUDIO_TEXT, type StudioTextKey } from "./i18n.js";
import { studioClientScript } from "./ui-client.js";
import { renderCommandPalette } from "./ui-command-palette.js";
import { renderFindingsExplorer } from "./ui-findings.js";
import { STUDIO_STYLES } from "./ui-styles.js";

function label(key: StudioTextKey): string {
  return `<span data-i18n="${key}">${escapeHtml(STUDIO_TEXT.tr[key])}</span>`;
}

function option(value: string, key: StudioTextKey): string {
  return `<option value="${value}" data-i18n="${key}">${escapeHtml(STUDIO_TEXT.tr[key])}</option>`;
}

export function renderStudioCockpitHtml(projectName: string): string {
  const safeName = escapeHtml(projectName);
  const title = escapeHtml(STUDIO_TEXT.tr.studio);

  return `<!doctype html>
<html lang="tr" data-theme="dark">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title} — ${safeName}</title>
  <style>${STUDIO_STYLES}</style>
</head>
<body>
  <header>
    <div class="brand">
      <svg aria-hidden="true" class="brand-mark" viewBox="0 0 32 32"><path d="M7 23L16 8L25 23M11.5 18H20.5" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
      <div>${label("studio")} <span class="project-name">${safeName}</span></div>
    </div>
    <div class="actions">
      <button id="btn-palette" class="secondary" type="button" aria-haspopup="dialog" aria-controls="command-palette" data-aria="paletteTitle" aria-label="${escapeHtml(STUDIO_TEXT.tr.paletteTitle)}">Ctrl+K</button>
      <button id="btn-lang" class="secondary" type="button" data-aria="language" aria-label="${STUDIO_TEXT.tr.language}">EN</button>
      <button id="btn-theme" class="secondary icon-button" type="button" aria-label="${STUDIO_TEXT.tr.switchToLight}" title="${STUDIO_TEXT.tr.switchToLight}">
        <svg class="sun-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>
        <svg class="moon-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M21 14a9 9 0 0 1-11-11 9 9 0 1 0 11 11Z"/></svg>
      </button>
      <button id="btn-fix" class="secondary" type="button">${STUDIO_TEXT.tr.fix}</button>
      <button id="btn-check" type="button">${STUDIO_TEXT.tr.check}</button>
      <a id="btn-cert" class="btn secondary" href="/api/certificate?lang=tr" target="_blank" rel="noopener">${label("cert")}</a>
    </div>
  </header>
  <main>
    <div id="toast-bar" class="feedback" role="status" aria-live="polite" hidden></div>
    <div class="tabs">
      <button id="tab-btn-cockpit" class="tab active" data-tab="cockpit" type="button">${label("tabCockpit")}</button>
      <button id="tab-btn-interview" class="tab secondary" data-tab="interview" type="button">${label("tabInterview")}</button>
      <button id="tab-btn-preview" class="tab secondary" data-tab="preview" type="button">${label("tabPreview")}</button>
    </div>
    <section id="tab-cockpit">
      <div id="repair-escalation" class="card" role="status" hidden></div>
      <div class="overview">
        <section class="card score-hero" aria-labelledby="heading-pri">
          <div class="hero-copy">
            <h2 id="heading-pri">${label("priTitle")}</h2>
            <div id="verdict-banner" aria-live="polite">${label("loading")}</div>
            <p id="pri-summary" class="hero-summary muted" hidden></p>
            <div id="run-delta" class="run-delta" hidden></div>
          </div>
          <div id="pri-ring" class="pri-ring" data-status="unavailable">
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle class="pri-track" cx="60" cy="60" r="52"/>
              <circle id="pri-progress" class="pri-progress" cx="60" cy="60" r="52" pathLength="100" stroke-dashoffset="100"/>
            </svg>
            <div class="pri-value"><strong id="pri-value">—</strong><span>/100</span></div>
          </div>
        </section>
        <section class="card trend-card" aria-labelledby="heading-trend">
          <h2 id="heading-trend">${label("trendTitle")}</h2>
          <div id="trend-chart"></div>
          <p id="trend-readout" class="trend-readout" aria-live="polite">${STUDIO_TEXT.tr.loading}</p>
        </section>
      </div>
      <div id="gauges" class="gauges"></div>
      <div class="grid-2">
        <div class="card">
          <h2 id="heading-repairs">${label("repairs")}</h2>
          <div id="coverage-notes"></div>
          <div id="repair-list" class="muted"></div>
        </div>
        <div class="card radar-card">
          <h2 id="heading-radar">${label("radar")}</h2>
          <div id="radar-box"></div>
          <div id="publish-gate"></div>
        </div>
      </div>
      ${renderFindingsExplorer()}
      <section class="card history" aria-labelledby="heading-history">
        <h2 id="heading-history">${label("history")}</h2>
        <div id="history-list" class="table-scroll"></div>
      </section>
    </section>
    <section id="tab-interview" class="card hidden">
      <h2>${label("interviewTitle")}</h2>
      <p class="muted">${label("interviewIntro")}</p>
      <form id="interview-form" novalidate>
        <label for="product-name">${label("productName")}</label>
        <input id="product-name" name="productName" required value="${safeName}" />
        <label for="profile">${label("productType")}</label>
        <select id="profile" name="profile">
          ${option("saas-web", "saasWeb")}
          ${option("landing", "landing")}
          ${option("backend-api", "backendApi")}
          ${option("mobile", "mobile")}
          ${option("cli", "cli")}
        </select>
        <label for="audience">${label("audience")}</label>
        <input id="audience" name="targetAudience" required data-placeholder="audienceExample" placeholder="${STUDIO_TEXT.tr.audienceExample}" />
        <label for="flows">${label("flows")}</label>
        <textarea id="flows" name="coreFlows" rows="2" required data-placeholder="flowsExample" placeholder="${STUDIO_TEXT.tr.flowsExample}"></textarea>
        <p class="muted">${label("brandAndMode")}</p>
        <div class="form-row">
          <input name="brandColor" type="color" value="#2563eb" data-aria="brandColor" aria-label="${STUDIO_TEXT.tr.brandColor}" />
          <select name="mode" data-aria="maturity" aria-label="${STUDIO_TEXT.tr.maturity}">
            ${option("production", "production")}
            ${option("prototype", "prototype")}
            ${option("strict", "strict")}
          </select>
        </div>
        <div class="form-actions">
          <button id="btn-save" type="submit">${STUDIO_TEXT.tr.save}</button>
        </div>
        <div id="interview-result" class="feedback" role="status" aria-live="polite" hidden></div>
      </form>
    </section>
    <section id="tab-preview" class="card hidden">
      <h2>${label("previewTitle")}</h2>
      <div class="actions">
        <input id="preview-url" data-aria="previewUrl" aria-label="${STUDIO_TEXT.tr.previewUrl}" placeholder="http://localhost:3000" />
        <button type="button" class="secondary" data-vp="375">${label("phone")}</button>
        <button type="button" class="secondary" data-vp="768">${label("tablet")}</button>
        <button type="button" class="secondary" data-vp="100%">${label("desktop")}</button>
      </div>
      <div id="preview-wrap" class="preview-shell">
        <iframe id="preview-frame" data-title="previewTitle" title="${STUDIO_TEXT.tr.previewTitle}" src="about:blank"></iframe>
      </div>
    </section>
  </main>
  ${renderCommandPalette()}
  <div id="finding-toast" class="feedback finding-toast" role="status" hidden></div>
  <script>${studioClientScript(projectName)}</script>
</body>
</html>
`;
}
