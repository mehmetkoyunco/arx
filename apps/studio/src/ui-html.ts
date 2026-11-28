export function renderStudioCockpitHtml(projectName: string): string {
  const safeName = projectName
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  return `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Arx Studio Local — ${safeName}</title>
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
    @media (max-width: 900px) { .grid-2 { grid-template-columns:1fr; } }
    .repair-item { padding:0.8rem; border-radius:8px; background:#0f172a; border:1px solid #1e293b; margin-bottom:0.65rem; }
    .sev { font-size:0.72rem; font-weight:700; padding:0.15rem 0.45rem; border-radius:4px; text-transform:uppercase; margin-right:0.4rem; }
    .sev.blocker, .sev.critical { background:#7f1d1d; color:#fecaca; }
    .sev.high { background:#713f12; color:#fef08a; }
    .sev.medium, .sev.low { background:#1e293b; color:#cbd5e1; }
    label { display:block; font-size:0.85rem; color:var(--muted); margin:0.75rem 0 0.25rem; }
    input, select, textarea { width:100%; padding:0.55rem 0.7rem; border-radius:8px; border:1px solid #334155; background:#0f172a; color:#f8fafc; font-family:inherit; }
    .hidden { display:none; }
    .preview-shell { margin-top:1rem; border:1px solid #334155; border-radius:12px; overflow:hidden; background:#fff; }
    iframe { border:none; width:100%; height:560px; display:block; }
  </style>
</head>
<body>
  <header>
    <div>
      <div class="brand">ARX STUDIO LOCAL <span style="color:#64748b;font-weight:500;">/ ${safeName}</span></div>
      <div id="verdict-banner" style="margin-top:0.35rem;"></div>
    </div>
    <div class="actions">
      <button id="btn-lang" class="secondary" type="button">TR / EN</button>
      <button id="btn-fix" class="secondary" type="button">Güvenli Tamir</button>
      <button id="btn-check" type="button">Kontrolü Çalıştır</button>
      <a id="btn-cert" class="btn secondary" href="/api/certificate" target="_blank" rel="noopener">Sertifika / PDF</a>
    </div>
  </header>

  <main>
    <div id="toast-bar" style="margin-bottom:0.85rem;font-size:0.88rem;color:#4ade80;"></div>
    <div class="tabs">
      <button id="tab-btn-cockpit" class="tab active" data-tab="cockpit" type="button">Trafik Işığı Kokpiti</button>
      <button id="tab-btn-interview" class="tab secondary" data-tab="interview" type="button">5 Soruluk Mülakat</button>
      <button id="tab-btn-preview" class="tab secondary" data-tab="preview" type="button">Çoklu Cihaz Önizleme</button>
    </div>

    <section id="tab-cockpit">
      <div id="gauges" class="gauges"></div>
      <div class="grid-2">
        <div class="card">
          <h2 id="heading-repairs" style="margin-top:0;">Öncelikli Tamir Kartları</h2>
          <div id="repair-list" style="color:var(--muted);">Yükleniyor...</div>
        </div>
        <div class="card" style="text-align:center;">
          <h2 id="heading-radar" style="margin-top:0;">10 Eksenli Sağlık Radarı</h2>
          <div id="radar-box"></div>
          <div id="publish-gate" style="margin-top:0.75rem;"></div>
        </div>
      </div>
    </section>

    <section id="tab-interview" class="card hidden">
      <h2 style="margin-top:0;">Mülakatla Başlangıç (Sıfır Jargon)</h2>
      <p style="color:var(--muted);">5 kısa soruyu yanıtlayın; Arx arka planda <code>PROJECT.md</code>, <code>ARCHITECTURE.md</code>, <code>arx.config.ts</code> ve tasarım tokenlarını güvenli şekilde kursun.</p>
      <form id="interview-form">
        <label>1. Ne inşa ediyorsunuz? (Ürün adı)</label>
        <input name="productName" required value="${safeName}" />
        <label>2. Ürün tipi</label>
        <select name="profile">
          <option value="saas-web">SaaS Web Uygulaması</option>
          <option value="landing">Landing / Pazarlama Sitesi</option>
          <option value="backend-api">Backend API Servisi</option>
          <option value="mobile">Mobil Uygulama</option>
          <option value="cli">CLI / Kütüphane</option>
        </select>
        <label>3. Hedef kullanıcı kitlesi kim?</label>
        <input name="targetAudience" required placeholder="Örn: KOBİ sahipleri ve bağımsız girişimciler" />
        <label>4. En kritik 2–3 kullanıcı akışı nedir?</label>
        <textarea name="coreFlows" rows="2" required placeholder="Örn: Kayıt/Giriş, Proje Oluşturma, Abonelik Ödemesi"></textarea>
        <label>5. Ana marka rengi ve olgunluk modu</label>
        <div style="display:flex;gap:0.75rem;align-items:center;">
          <input name="brandColor" type="color" value="#2563eb" style="width:80px;height:41px;padding:0.2rem;" />
          <select name="mode">
            <option value="production">Production (Standart Yayın)</option>
            <option value="prototype">Prototype (Hızlı Keşif)</option>
            <option value="strict">Strict (Kurumsal Sertifika)</option>
          </select>
        </div>
        <div style="margin-top:1rem;">
          <button type="submit">Hafıza ve Yapılandırmayı Üret</button>
        </div>
        <div id="interview-result" style="margin-top:0.75rem;color:#4ade80;"></div>
      </form>
    </section>

    <section id="tab-preview" class="card hidden">
      <h2 style="margin-top:0;">Çoklu Cihaz Canlı Önizleme</h2>
      <div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;">
        <input id="preview-url" placeholder="http://localhost:3000" style="max-width:340px;" />
        <button type="button" class="secondary" data-vp="375">Mobil (375px)</button>
        <button type="button" class="secondary" data-vp="768">Tablet (768px)</button>
        <button type="button" class="secondary" data-vp="100%">Masaüstü (1440px)</button>
      </div>
      <div id="preview-wrap" class="preview-shell" style="width:100%;">
        <iframe id="preview-frame" title="Live Multi-Device Preview" src="about:blank"></iframe>
      </div>
    </section>
  </main>

  <script>
    let lang = "tr";
    let currentState = null;

    function esc(s) {
      return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
    }

    const I18N = {
      tr: {
        fix: "Güvenli Tamir",
        check: "Kontrolü Çalıştır",
        cert: "Sertifika / PDF",
        tabCockpit: "Trafik Işığı Kokpiti",
        tabInterview: "5 Soruluk Mülakat",
        tabPreview: "Çoklu Cihaz Önizleme",
        repairs: "Öncelikli Tamir Kartları",
        radar: "10 Eksenli Sağlık Radarı",
        gateOpen: "Yayın Kapısı AÇIK (0 Blocker)",
        gateLocked: "Yayın Kapısı KİLİTLİ",
        allClean: "0 bekleyen bulgu. Sistem yayına hazır!",
        hintLabel: "Öneri: ",
      },
      en: {
        fix: "Safe Fix",
        check: "Run Check",
        cert: "Certificate / PDF",
        tabCockpit: "Traffic Light Cockpit",
        tabInterview: "5-Question Interview",
        tabPreview: "Multi-Device Preview",
        repairs: "Prioritized Repair Cards",
        radar: "10-Axis Health Radar",
        gateOpen: "Publish Gate OPEN (0 Blocker)",
        gateLocked: "Publish Gate LOCKED",
        allClean: "0 actionable findings. Ready to ship!",
        hintLabel: "Hint: ",
      },
    };

    function render() {
      const t = I18N[lang];
      document.getElementById("btn-fix").textContent = t.fix;
      document.getElementById("btn-check").textContent = t.check;
      document.getElementById("btn-cert").textContent = t.cert;
      document.getElementById("tab-btn-cockpit").textContent = t.tabCockpit;
      document.getElementById("tab-btn-interview").textContent = t.tabInterview;
      document.getElementById("tab-btn-preview").textContent = t.tabPreview;
      document.getElementById("heading-repairs").textContent = t.repairs;
      document.getElementById("heading-radar").textContent = t.radar;

      if (!currentState) return;
      const vm = currentState.viewModel;
      const banner = document.getElementById("verdict-banner");
      if (!vm) {
        banner.innerHTML = '<span class="pill yellow">Henüz skor kartı yok — Kontrolü Çalıştır</span>';
        return;
      }
      const verdict = lang === "tr" ? vm.verdictTr : vm.verdictEn;
      banner.innerHTML = '<span class="pill ' + vm.status + '">' + esc(verdict) + ' — PRI ' + vm.overallScore + '/100</span>';

      document.getElementById("gauges").innerHTML = vm.gauges.map((g) =>
        '<div class="card">' +
          '<div style="color:#94a3b8;font-size:0.85rem;">' + esc(lang === "tr" ? g.labelTr : g.labelEn) + '</div>' +
          '<div class="score" style="color:var(--' + g.status + ');">' + g.score + '<span style="font-size:1rem;color:#64748b;">/100</span></div>' +
          '<div style="font-size:0.84rem;color:#cbd5e1;">' + esc(lang === "tr" ? g.summaryTr : g.summaryEn) + '</div>' +
        '</div>'
      ).join("");

      document.getElementById("radar-box").innerHTML = vm.radarSvg;
      document.getElementById("publish-gate").innerHTML = vm.canPublish
        ? '<span class="pill green">' + esc(t.gateOpen) + '</span>'
        : '<span class="pill red">' + esc(t.gateLocked) + '</span>';

      const repairEl = document.getElementById("repair-list");
      if (vm.repairCards.length === 0) {
        repairEl.innerHTML = '<p style="color:#4ade80;">' + esc(t.allClean) + '</p>';
      } else {
        repairEl.innerHTML = vm.repairCards.map((c) =>
          '<div class="repair-item">' +
            '<div><span class="sev ' + esc(c.severity) + '">' + esc(c.severity) + '</span><strong>' + esc(c.id) + '</strong> <span style="color:#64748b;">(' + esc(c.location) + ')</span></div>' +
            '<div style="margin:0.35rem 0;">' + esc(c.plainSummary) + '</div>' +
            '<div style="font-size:0.82rem;color:#94a3b8;">' + esc(t.hintLabel) + esc(c.repairHint) + '</div>' +
          '</div>'
        ).join("");
      }

      if (currentState.appUrl) {
        const inp = document.getElementById("preview-url");
        if (!inp.value) inp.value = currentState.appUrl;
      }
    }

    async function loadState() {
      const res = await fetch("/api/state");
      currentState = await res.json();
      render();
    }

    document.getElementById("btn-lang").addEventListener("click", () => {
      lang = lang === "tr" ? "en" : "tr";
      render();
    });

    document.getElementById("btn-fix").addEventListener("click", async (ev) => {
      const btn = ev.currentTarget;
      btn.disabled = true;
      btn.textContent = "Tamir Ediliyor...";
      try {
        const res = await fetch("/api/fix", { method: "POST" });
        const data = await res.json();
        currentState = data;
        const count = Array.isArray(data.fixes) ? data.fixes.length : 0;
        document.getElementById("toast-bar").textContent =
          count > 0
            ? "Güvenli tamir uygulandı: " + count + " iyileştirme tamamlandı ve kapı yeniden doğrulandı."
            : "Güvenli tamir: otomatik düzeltilecek ek bulgu yok.";
        render();
      } finally {
        btn.disabled = false;
        btn.textContent = "Güvenli Tamir";
      }
    });

    document.getElementById("btn-check").addEventListener("click", async (ev) => {
      const btn = ev.currentTarget;
      btn.disabled = true;
      btn.textContent = "Çalışıyor...";
      try {
        const res = await fetch("/api/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tier: "T2" }) });
        currentState = await res.json();
        render();
      } finally {
        btn.disabled = false;
        btn.textContent = "Kontrolü Çalıştır";
      }
    });

    document.querySelectorAll(".tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab").forEach((b) => { b.classList.remove("active"); b.classList.add("secondary"); });
        btn.classList.add("active"); btn.classList.remove("secondary");
        const target = btn.getAttribute("data-tab");
        ["cockpit", "interview", "preview"].forEach((id) => {
          document.getElementById("tab-" + id).classList.toggle("hidden", id !== target);
        });
      });
    });

    document.getElementById("interview-form").addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const fd = new FormData(ev.currentTarget);
      const payload = Object.fromEntries(fd.entries());
      const res = await fetch("/api/interview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const data = await res.json();
      document.getElementById("interview-result").textContent = res.ok
        ? "Tamamlandı: " + data.upgrade.actions.length + " dosya güvenli şekilde işlendi."
        : "Hata: " + (data.error || "Bilinmeyen hata");
      await loadState();
    });

    document.querySelectorAll("[data-vp]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const vp = btn.getAttribute("data-vp");
        const wrap = document.getElementById("preview-wrap");
        wrap.style.width = vp === "100%" ? "100%" : vp + "px";
        const url = document.getElementById("preview-url").value.trim();
        if (url) document.getElementById("preview-frame").src = url;
      });
    });

    loadState();
  </script>
</body>
</html>
`;
}
