import { CLIPBOARD_FALLBACK_STYLES } from "./ui-clipboard.js";

export const STUDIO_STYLES = `
  :root, [data-theme="dark"] {
    color-scheme: dark;
    --bg: #0c0e14; --surface: #131720; --inset: #10131b; --hover: #202638;
    --header: rgba(12,14,21,.9); --border: #293040; --text: #f0f2fa; --muted: #a2adc1;
    --accent: #a8aaff; --brand: #c1c2ff; --brand-text: #151337; --glow: #242442;
    --green: #70e4ae; --green-bg: #15352c; --yellow: #f9ce75; --yellow-bg: #382b18;
    --red: #ffa0ae; --red-bg: #3b202b; --unavailable: #a2adc1;
    --shadow: 0 14px 40px rgba(0,0,0,.16);
  }
  [data-theme="light"] {
    color-scheme: light;
    --bg: #f5f6fb; --surface: #fff; --inset: #f5f6fb; --hover: #ebedf7;
    --header: rgba(249,250,254,.9); --border: #dce0eb; --text: #191f33; --muted: #505d76;
    --accent: #514bbb; --brand: #4a43ad; --brand-text: #fff; --glow: #eceafa;
    --green: #126744; --green-bg: #e0f5eb; --yellow: #795001; --yellow-bg: #fff0ce;
    --red: #a32244; --red-bg: #fce6ec; --unavailable: #505d76;
    --shadow: 0 14px 42px rgba(36,41,77,.08);
  }
  *, *::before, *::after { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; color: var(--text);
    background: radial-gradient(ellipse 60rem 30rem at 50% 0, var(--glow), transparent 77%), var(--bg);
    font: 400 .9375rem/1.5 system-ui, 'Segoe UI', sans-serif;
    overflow-wrap: anywhere;
  }
  header {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: .85rem; padding: .85rem max(1rem, calc((100% - 76rem) / 2));
    background: var(--header); backdrop-filter: blur(18px); border-bottom: 1px solid var(--border);
  }
  .brand { display:flex; align-items:center; gap:.7rem; min-width:0; font-weight:750; letter-spacing:.045em; font-size:.82rem; }
  .brand-mark { flex:none; width:2.3rem; height:2.3rem; color:var(--brand-text); background:var(--brand); border-radius:.75rem; }
  .project-name { display:block; font-weight:500; font-size:.83rem; letter-spacing:0; color:var(--muted); }
  .actions, .tabs { display:flex; flex-wrap:wrap; gap:.45rem; align-items:center; min-width:0; }
  button, .btn {
    display:inline-flex; align-items:center; justify-content:center; gap:.4rem; min-height:2.4rem;
    border:1px solid transparent; border-radius:.6rem; padding:.45rem .75rem;
    background:var(--brand); color:var(--brand-text); font:600 .835rem/1.25 system-ui, sans-serif;
    text-decoration:none; cursor:pointer; transition:background .16s, border-color .16s, filter .16s;
  }
  button:hover:not(:disabled), .btn:hover { filter:brightness(1.12); }
  button.secondary, .btn.secondary { background:var(--surface); color:var(--text); border-color:var(--border); }
  button.secondary:hover:not(:disabled), .btn.secondary:hover { background:var(--hover); filter:none; }
  :focus-visible { outline:2px solid var(--accent); outline-offset:3px; }
  button:disabled { opacity:.65; cursor:wait; }
  .icon-button { padding:.45rem; width:2.4rem; }
  .icon-button svg { width:1.1rem; height:1.1rem; }
  [data-theme="dark"] .moon-icon, [data-theme="light"] .sun-icon { display:none; }
  main { max-width:78rem; margin:auto; padding:clamp(1rem, 3vw, 2rem) clamp(1rem, 3vw, 1.65rem) 3rem; }
  .tabs { margin-bottom:1.25rem; padding-bottom:.8rem; border-bottom:1px solid var(--border); }
  .tab { border-color:transparent; }
  .tab.active { color:var(--accent); border-color:var(--border); background:var(--glow); }
  .card {
    min-width:0; background:var(--surface); border:1px solid var(--border);
    border-radius:1rem; padding:clamp(.9rem, 2vw, 1.3rem); box-shadow:var(--shadow);
  }
  h2 { margin:0 0 .75rem; font-size:1.05rem; line-height:1.25; font-weight:700; letter-spacing:-.02em; }
  .muted, .gauge-label, .gauge-summary { color:var(--muted); }
  .overview { display:grid; grid-template-columns:minmax(0, 1fr) minmax(0, 1.1fr); gap:1rem; }
  .score-hero {
    display:grid; grid-template-columns:minmax(0,1fr) minmax(6rem, .76fr); align-items:center; gap:.8rem;
    background:linear-gradient(145deg, var(--glow), var(--surface) 65%);
  }
  .score-hero h2 { font-size:clamp(1.15rem, 2.1vw, 1.65rem); }
  .hero-summary { font-size:.82rem; margin:.5rem 0 0; }
  .pill {
    display:inline-flex; align-items:center; max-width:100%; padding:.28rem .6rem; border-radius:.52rem;
    background:var(--inset); color:var(--muted); font-size:.78rem; font-weight:650;
  }
  .pill.green { background:var(--green-bg); color:var(--green); }
  .pill.yellow { background:var(--yellow-bg); color:var(--yellow); }
  .pill.red { background:var(--red-bg); color:var(--red); }
  .run-delta { display:flex; flex-wrap:wrap; align-items:center; gap:.3rem; margin-top:.65rem; }
  .delta-caption { flex-basis:100%; color:var(--muted); font-size:.76rem; }
  .pri-ring { display:grid; place-items:center; width:100%; max-width:11rem; margin:auto; color:var(--unavailable); }
  .pri-ring[data-status="green"] { color:var(--green); }
  .pri-ring[data-status="yellow"] { color:var(--yellow); }
  .pri-ring[data-status="red"] { color:var(--red); }
  .pri-ring svg, .pri-value { grid-area:1 / 1; }
  .pri-ring svg { display:block; width:100%; }
  .pri-track, .pri-progress { fill:none; stroke-width:7; }
  .pri-track { stroke:var(--border); }
  .pri-progress {
    stroke:currentColor; stroke-linecap:round; stroke-dasharray:100 100;
    transform:rotate(-90deg); transform-origin:60px 60px;
    transition:stroke-dashoffset .65s cubic-bezier(.22,1,.36,1), stroke .22s;
  }
  .pri-value { display:grid; text-align:center; line-height:1.1; font-variant-numeric:tabular-nums; }
  .pri-value strong { font-size:clamp(1.2rem, 3.1vw, 2.2rem); letter-spacing:-.05em; }
  .pri-value span { font-size:.76rem; color:var(--muted); }
  .trend-card { display:flex; flex-direction:column; justify-content:space-between; }
  .trend-svg { display:block; width:100%; max-height:12rem; }
  .trend-grid line { stroke:var(--border); stroke-dasharray:3 4; }
  .trend-grid text { fill:var(--muted); font-size:11px; }
  .trend-area { fill:var(--accent); opacity:.14; }
  .trend-line { fill:none; stroke:var(--accent); stroke-width:2; stroke-linejoin:round; }
  .trend-point { cursor:default; color:var(--muted); }
  .trend-point.green { color:var(--green); }
  .trend-point.yellow { color:var(--yellow); }
  .trend-point.red { color:var(--red); }
  .trend-hit { fill:transparent; }
  .trend-dot { fill:currentColor; stroke:var(--surface); stroke-width:1.6; }
  .trend-point:is(:hover, :focus-visible) .trend-hit { fill:currentColor; fill-opacity:.22; }
  .trend-readout { margin:.5rem 0 0; color:var(--muted); font-size:.79rem; }
  .gauges { display:grid; grid-template-columns:repeat(3, minmax(0,1fr)); gap:1rem; margin:1rem 0; }
  .gauges:empty { display:none; }
  .gauge-label, .gauge-summary { font-size:.82rem; }
  .score { font-weight:750; font-size:1.6rem; line-height:1.18; margin:.24rem 0; font-variant-numeric:tabular-nums; }
  .score.unavailable { color:var(--muted); font-size:1.1rem; }
  .score span { font-size:.82rem; color:var(--muted); }
  .grid-2 { display:grid; grid-template-columns:minmax(0,1.4fr) minmax(0,1fr); gap:1rem; align-items:start; margin-top:1rem; }
  .radar-card { text-align:center; }
  #radar-box svg { max-width:min(100%, 18rem); height:auto; }
  #publish-gate { margin-top:.75rem; }
  .repair-item { padding:.8rem; border:1px solid var(--border); border-radius:.7rem; background:var(--inset); margin:.55rem 0; }
  .sev { font-weight:700; padding:.12rem .42rem; border-radius:.3rem; font-size:.72rem; text-transform:uppercase; margin-right:.38rem; }
  .sev.blocker, .sev.critical { background:var(--red-bg); color:var(--red); }
  .sev.high { background:var(--yellow-bg); color:var(--yellow); }
  .sev.medium, .sev.low, .sev.info { background:var(--hover); color:var(--muted); }
  label { display:block; font-size:.87rem; color:var(--muted); margin:.85rem 0 .28rem; }
  input, select, textarea {
    width:100%; min-width:0; background:var(--inset); color:var(--text); border:1px solid var(--border);
    border-radius:.6rem; padding:.6rem .7rem; font:inherit;
  }
  .form-row { display:flex; gap:.75rem; align-items:end; }
  .form-row input[type="color"] { flex:0 0 5rem; width:5rem; height:2.62rem; padding:.2rem; }
  .form-actions { margin-top:1rem; }
  #interview-result { margin-top:.75rem; }
  #preview-url { max-width:21.25rem; }
  .preview-shell { width:100%; max-width:100%; margin-top:1rem; border:1px solid var(--border); border-radius:.75rem; overflow:hidden; background:#fff; }
  iframe { display:block; width:100%; height:560px; border:0; }
  .feedback { margin:0 0 .85rem; color:var(--green); }
  .feedback[data-error="true"] { color:var(--red); }
  .history { margin-top:1rem; }
  .table-scroll { max-width:100%; }
  table { width:100%; border-collapse:collapse; }
  th, td { padding:.65rem; text-align:left; border-bottom:1px solid var(--border); }
  th { color:var(--muted); font-size:.79rem; }
  summary { cursor:pointer; }
  .diagnostic { white-space:pre-wrap; overflow-wrap:anywhere; }
  #repair-escalation { margin-bottom:1rem; border-color:var(--yellow); color:var(--yellow); background:var(--yellow-bg); }
  #repair-escalation p { margin:.45rem 0 0; }
  .hidden, [hidden] { display:none !important; }
  .findings { margin-top:1rem; }
  .findings-header, .palette-heading, .finding-meta { display:flex; flex-wrap:wrap; align-items:center; gap:.55rem; }
  .findings-header, .palette-heading { justify-content:space-between; }
  .findings-header h2, .palette-heading h2 { margin:0; }
  .finding-filters { display:grid; grid-template-columns:minmax(0, 2fr) repeat(2, minmax(0, 1fr)); gap:0 .65rem; }
  .finding-filters input, .finding-filters select { margin-top:.25rem; }
  .finding-filters .finding-checkbox { grid-column:1 / -1; display:flex; align-items:center; gap:.5rem; }
  .finding-filters .finding-checkbox input { width:1rem; height:1rem; margin:0; accent-color:var(--accent); }
  .findings-list { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:.75rem; }
  .finding-card, .finding-empty { min-width:0; border:1px solid var(--border); background:var(--inset); border-radius:.75rem; padding:.85rem; overflow-wrap:anywhere; }
  .finding-card h3 { margin:.55rem 0; font-size:1rem; }
  .finding-card p, .finding-empty p { margin:.35rem 0 .65rem; }
  .finding-location { color:var(--muted); }
  .finding-tag, .palette-list kbd { color:var(--muted); padding:.12rem .35rem; border:1px solid var(--border); border-radius:.35rem; }
  .finding-toast { position:fixed; z-index:10; bottom:1rem; right:1rem; width:max-content; max-width:calc(100% - 2rem); margin:0; background:var(--surface); box-shadow:var(--shadow); overflow-wrap:anywhere; }
  ${CLIPBOARD_FALLBACK_STYLES}
  #command-palette { width:min(34rem, calc(100% - 2rem)); max-width:100%; max-height:85vh; padding:1rem; color:var(--text); background:var(--surface); border:1px solid var(--border); border-radius:.9rem; box-shadow:var(--shadow); }
  #command-palette::backdrop { background:rgb(0 0 0 / .55); backdrop-filter:blur(4px); }
  .palette-heading { margin-bottom:.75rem; }
  .palette-list { list-style:none; padding:0; margin:.65rem 0 0; max-height:44vh; overflow-y:auto; }
  .palette-list button { width:100%; display:flex; justify-content:space-between; gap:.5rem; text-align:left; color:var(--text); background:transparent; border:1px solid transparent; }
  .palette-list button.selected, .palette-list button:hover { border-color:var(--border); background:var(--hover); }
  @media (max-width:560px) {
    .finding-filters { grid-template-columns:repeat(2, minmax(0, 1fr)); }
    .finding-filters label:first-child { grid-column:1 / -1; }
    .findings-list { grid-template-columns:minmax(0, 1fr); }
  }
  @media (max-width: 760px) {
    .overview, .grid-2 { grid-template-columns:minmax(0,1fr); }
  }
  @media (max-width: 520px) {
    .gauges { grid-template-columns:minmax(0,1fr); gap:.6rem; }
    table, tbody, tbody tr { display:block; }
    thead { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); }
    tbody tr { padding:.45rem 0; border-bottom:1px solid var(--border); }
    td { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.15fr); gap:.55rem; padding:.27rem 0; border:0; }
    td > * { justify-self:start; }
    td::before { content:attr(data-label); color:var(--muted); font-size:.78rem; }
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { transition:none !important; }
  }
`;
