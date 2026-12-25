import { CLIPBOARD_FALLBACK_STYLES } from "./ui-clipboard.js";

export const CERTIFICATE_STYLES = `
  @page { size:A4; margin:13mm; }
  :root { color-scheme:light; --ink:#142038; --muted:#526179; --surface:#fff; --back:#eef2f8; --border:#d9e0eb; --brand:#473bb4; }
  *, *::before, *::after { box-sizing:border-box; }
  body { margin:0; background:var(--back); color:var(--ink); font:400 .94rem/1.47 system-ui, sans-serif; overflow-wrap:anywhere; }
  main { max-width:60rem; margin:0 auto; padding:1.15rem; }
  p, h1, h2 { margin:0; }
  h1 { font-size:clamp(1.55rem, 3.8vw, 2.6rem); line-height:1.08; letter-spacing:-.035em; }
  h2 { font-size:1rem; letter-spacing:-.015em; }
  .letterhead, .actions, .hero, .pillar-heading, .pillar-score { display:flex; align-items:center; flex-wrap:wrap; gap:.65rem; }
  .letterhead { justify-content:space-between; margin-bottom:1rem; }
  .brand { display:flex; align-items:center; gap:.5rem; font-weight:800; letter-spacing:.16em; }
  .brand span { display:grid; place-items:center; width:2rem; height:2rem; border-radius:.55rem; background:var(--brand); color:white; letter-spacing:normal; }
  button { max-width:100%; padding:.55rem .85rem; border:1px solid var(--border); border-radius:.6rem; background:var(--surface); color:var(--ink); font:inherit; font-weight:650; cursor:pointer; }
  button:first-child { background:var(--brand); border-color:var(--brand); color:white; }
  button:hover { box-shadow:0 2px 8px #28376730; }
  button:focus-visible { outline:2px solid var(--brand); outline-offset:3px; }
  .certificate { display:grid; gap:.85rem; min-width:0; border:1px solid var(--border); border-top:4px solid var(--brand); padding:clamp(1rem, 4vw, 2.5rem); border-radius:.9rem; background:var(--surface); box-shadow:0 15px 50px #26365d14; }
  .eyebrow { color:var(--brand); font-size:.73rem; font-weight:800; letter-spacing:.13em; }
  .hero { gap:1rem; padding:1rem; border:1px solid var(--border); border-radius:.7rem; background:#f6f7ff; }
  .seal { display:grid; place-items:center; flex:none; width:6rem; height:6rem; border:4px double var(--tone, var(--muted)); border-radius:50%; color:var(--tone, var(--muted)); align-content:center; line-height:1.2; }
  .seal strong { font-size:1.46rem; white-space:nowrap; }
  .seal span, .issued, .muted { color:var(--muted); font-size:.82rem; }
  .issued { margin-top:.35rem; }
  .badge { display:inline-block; max-width:100%; padding:.15rem .44rem; border:1px solid currentColor; border-radius:.38rem; color:var(--tone, var(--muted)); font-size:.71rem; font-weight:750; }
  [data-status="green"] { --tone:#126744; }
  [data-status="yellow"] { --tone:#845400; }
  [data-status="red"] { --tone:#a62444; }
  .coverage, .breakdown, footer { border-top:1px solid var(--border); padding-top:.75rem; }
  .coverage h2 { display:flex; flex-wrap:wrap; align-items:center; gap:.55rem; }
  dl { display:grid; grid-template-columns:repeat(3, minmax(0, 1fr)); gap:.45rem; margin:.55rem 0 0; }
  dl div { background:#f5f7fb; padding:.4rem .55rem; border-radius:.35rem; }
  dt { color:var(--muted); font-size:.76rem; }
  dd { margin:0; font-weight:750; }
  .breakdown-grid { display:grid; grid-template-columns:minmax(0, 2.5fr) minmax(0, 1fr); gap:.7rem; align-items:center; }
  .breakdown ul { margin:.55rem 0 0; padding:0; list-style:none; display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:.35rem; }
  .pillar { min-width:0; break-inside:avoid; border:1px solid var(--border); border-radius:.4rem; padding:.32rem .48rem; }
  .pillar-heading { justify-content:space-between; gap:.18rem; font-size:.77rem; }
  .pillar-heading .badge { font-size:.58rem; }
  .pillar-score { gap:.4rem; min-height:1.2rem; color:var(--tone, var(--muted)); font-size:.72rem; }
  progress { flex:1 1 3rem; min-width:0; max-width:100%; height:.48rem; accent-color:var(--tone, var(--muted)); }
  .radar { --border:#bbc7d8; }
  .radar svg { display:block; width:100%; max-width:17rem; height:auto; margin:auto; }
  footer p { margin-top:.2rem; }
  code { font: .8rem ui-monospace, monospace; overflow-wrap:anywhere; }
  .toast { position:fixed; right:1rem; bottom:1rem; max-width:calc(100% - 2rem); font-weight:650; }
  .toast:not(:empty) { padding:.6rem .85rem; background:#e9f8ef; color:#135c3e; border:1px solid currentColor; border-radius:.5rem; box-shadow:0 12px 30px #26365d26; }
  .toast[data-error="true"]:not(:empty) { background:#fff1f3; color:#8c2038; }
  ${CLIPBOARD_FALLBACK_STYLES}
  @media screen and (max-width:580px) {
    main { padding:.7rem; }
    .breakdown-grid { grid-template-columns:minmax(0, 1fr); }
  }
  @media print {
    body { background:#fff; font-size:9pt; print-color-adjust:exact; -webkit-print-color-adjust:exact; }
    main { padding:0; }
    .letterhead { margin-bottom:5mm; }
    .actions, .toast { display:none !important; }
    .certificate { padding:7mm; gap:4mm; box-shadow:none; }
    h1 { font-size:20pt; }
    .hero, .coverage, footer { break-inside:avoid; }
    .seal { width:21mm; height:21mm; }
    .seal strong { font-size:1.28rem; }
  }
`;
