import { escapeHtml, STUDIO_TEXT, type StudioTextKey } from "./i18n.js";
import { studioClientScript } from "./ui-client.js";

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
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title} — ${safeName}</title>
  <style>
    :root { --bg:#0b1120; --panel:#111827; --border:#1f2937; --text:#f8fafc; --muted:#94a3b8; --green:#22c55e; --yellow:#eab308; --red:#ef4444; --brand:#3b82f6; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: 'Segoe UI', system-ui, sans-serif; background: var(--bg); color: var(--text); }
    header { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:1rem; padding:1rem 1.5rem; border-bottom:1px solid var(--border); background:#0f172a; }
    .brand { font-weight:800; font-size:1.15rem; letter-spacing:0.03em; }
    .actions { display:flex; gap:0.6rem; align-items:center; flex-wrap:wrap; }
    button, .btn { background:var(--brand); color:#fff; border:none; padding:0.55rem 0.95rem; border-radius:8px; font-weight:600; cursor:pointer; text-decoration:none; font-size:0.88rem; }
    button.secondary, .btn.secondary { background:#1e293b; border:1px solid #334155; }
    main { max-width:1200px; margin:0 auto; padding:1.5rem; }
    .tabs { display:flex; gap:0.5rem; margin-bottom:1.25rem; border-bottom:1px solid var(--border); padding-bottom:0.75rem; }
    .tab.active { background:var(--brand); }
    .pill { display:inline-flex; align-items:center; gap:0.4rem; padding:0.35rem 0.85rem; border-radius:999px; font-weight:700; font-size:0.85rem; }
    .pill.green { background:rgba(34,197,94,0.18); color:#4ade80; border:1px solid #16a34a; }
    .pill.yellow { background:rgba(234,179,8,0.18); color:#facc15; border:1px solid #ca8a04; }
    .pill.red { background:rgba(239,68,68,0.18); color:#f87171; border:1px solid #dc2626; }
    .gauges { display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:1rem; margin:1.25rem 0; }
    .card { background:var(--panel); border:1px solid var(--border); border-radius:12px; padding:1.15rem; }
    .score { font-size:2rem; font-weight:800; margin:0.3rem 0; }
    .grid-2 { display:grid; grid-template-columns:1fr 360px; gap:1.25rem; align-items:start; }
    @media (max-width: 900px) { .grid-2 { grid-template-columns:minmax(0,1fr); } }
    .repair-item { padding:0.8rem; border-radius:8px; background:#0f172a; border:1px solid #1e293b; margin-bottom:0.65rem; }
    .sev { font-size:0.72rem; font-weight:700; padding:0.15rem 0.45rem; border-radius:4px; text-transform:uppercase; margin-right:0.4rem; }
    .sev.blocker, .sev.critical { background:#7f1d1d; color:#fecaca; }
    .sev.high { background:#713f12; color:#fef08a; }
    .sev.medium, .sev.low { background:#1e293b; color:#cbd5e1; }
    label { display:block; font-size:0.85rem; color:var(--muted); margin:0.75rem 0 0.25rem; }
    input, select, textarea { width:100%; padding:0.55rem 0.7rem; border-radius:8px; border:1px solid #334155; background:#0f172a; color:#f8fafc; font-family:inherit; }
    .hidden { display:none; }
    .preview-shell { max-width:100%; margin-top:1rem; border:1px solid #334155; border-radius:12px; overflow:hidden; background:#fff; }
    iframe { border:none; width:100%; height:560px; display:block; }
    .tabs { flex-wrap:wrap; }
    .feedback { margin:0 0 0.85rem; font-size:0.9rem; color:#4ade80; }
    .feedback[data-error="true"] { color:#fca5a5; }
    .history { margin-top:1.25rem; }
    .table-scroll { overflow-x:auto; }
    table { width:100%; border-collapse:collapse; }
    th, td { text-align:left; padding:0.65rem; border-bottom:1px solid #334155; }
    time { white-space:nowrap; }
    summary { cursor:pointer; }
    .diagnostic { white-space:pre-wrap; overflow-wrap:anywhere; }
    #repair-escalation { margin-bottom:1rem; border:1px solid #ca8a04; color:#fde68a; }
    #repair-escalation p { margin:0.5rem 0 0; }
    [hidden] { display:none !important; }
    button:disabled { opacity:0.7; cursor:wait; }
  </style>
</head>
<body>
  <header>
    <div>
      <div class="brand">${label("studio")} <span style="color:#64748b;font-weight:500;">/ ${safeName}</span></div>
      <div id="verdict-banner" style="margin-top:0.35rem;" aria-live="polite">${label("loading")}</div>
    </div>
    <div class="actions">
      <button id="btn-lang" class="secondary" type="button" data-aria="language" aria-label="${STUDIO_TEXT.tr.language}">EN</button>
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
      <div id="gauges" class="gauges"></div>
      <div class="grid-2">
        <div class="card">
          <h2 id="heading-repairs" style="margin-top:0;">${label("repairs")}</h2>
          <div id="coverage-notes"></div>
          <div id="repair-list" style="color:var(--muted);"></div>
        </div>
        <div class="card" style="text-align:center;">
          <h2 id="heading-radar" style="margin-top:0;">${label("radar")}</h2>
          <div id="radar-box"></div>
          <div id="publish-gate" style="margin-top:0.75rem;"></div>
        </div>
      </div>
      <section class="card history" aria-labelledby="heading-history">
        <h2 id="heading-history" style="margin-top:0;">${label("history")}</h2>
        <div id="history-list" class="table-scroll"></div>
      </section>
    </section>
    <section id="tab-interview" class="card hidden">
      <h2 style="margin-top:0;">${label("interviewTitle")}</h2>
      <p style="color:var(--muted);">${label("interviewIntro")}</p>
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
        <p style="color:var(--muted);">${label("brandAndMode")}</p>
        <div style="display:flex;gap:0.75rem;align-items:end;">
          <input name="brandColor" type="color" value="#2563eb" data-aria="brandColor" aria-label="${STUDIO_TEXT.tr.brandColor}" style="width:80px;height:41px;padding:0.2rem;" />
          <select name="mode" data-aria="maturity" aria-label="${STUDIO_TEXT.tr.maturity}">
            ${option("production", "production")}
            ${option("prototype", "prototype")}
            ${option("strict", "strict")}
          </select>
        </div>
        <div style="margin-top:1rem;">
          <button id="btn-save" type="submit">${STUDIO_TEXT.tr.save}</button>
        </div>
        <div id="interview-result" class="feedback" role="status" aria-live="polite" style="margin-top:0.75rem;" hidden></div>
      </form>
    </section>
    <section id="tab-preview" class="card hidden">
      <h2 style="margin-top:0;">${label("previewTitle")}</h2>
      <div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;">
        <input id="preview-url" data-aria="previewUrl" aria-label="${STUDIO_TEXT.tr.previewUrl}" placeholder="http://localhost:3000" style="max-width:340px;" />
        <button type="button" class="secondary" data-vp="375">${label("phone")}</button>
        <button type="button" class="secondary" data-vp="768">${label("tablet")}</button>
        <button type="button" class="secondary" data-vp="100%">${label("desktop")}</button>
      </div>
      <div id="preview-wrap" class="preview-shell" style="width:100%;">
        <iframe id="preview-frame" data-title="previewTitle" title="${STUDIO_TEXT.tr.previewTitle}" src="about:blank"></iframe>
      </div>
    </section>
  </main>
  <script>${studioClientScript(projectName)}</script>
</body>
</html>
`;
}
