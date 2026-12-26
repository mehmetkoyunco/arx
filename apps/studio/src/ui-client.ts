import { STUDIO_TEXT } from "./i18n.js";
import { PALETTE_SCRIPT } from "./ui-command-palette.js";
import { FINDINGS_SCRIPT } from "./ui-findings.js";

export function studioClientScript(projectName: string): string {
  const settings = JSON.stringify({
    translations: STUDIO_TEXT,
    projectName,
  }).replace(/</g, "\\u003c");
  return `const settings = ${settings};\n${CLIENT_SCRIPT}`;
}

const CLIENT_SCRIPT = `
  const i18n = settings.translations;
  const el = (id) => document.getElementById(id);
  let lang = "tr";
  let currentState = null;
  let busy = "load";
  let notice = null;
  let interviewNotice = null;
  const themeKey = "arx-studio-theme";
  let theme = "dark";
  try {
    if (localStorage.getItem(themeKey) === "light") theme = "light";
  } catch {
    theme = "dark";
  }
  const operations = {
    load: { error: "loadError" },
    check: { button: "btn-check", idle: "check", active: "checking", error: "checkError" },
    fix: { button: "btn-fix", idle: "fix", active: "fixing", error: "fixError" },
    interview: { button: "btn-save", idle: "save", active: "saving", error: "interviewError" },
  };
  const interviewFields = new Map([
    ["productName", "productNameField"], ["profile", "productTypeField"],
    ["targetAudience", "audienceField"], ["coreFlows", "flowsField"],
    ["brandColor", "brandColor"], ["mode", "maturity"], ["appUrl", "previewUrl"],
  ]);

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  }

  function pill(color, label) {
    const status = ["green", "yellow", "red"].includes(color) ? color : "neutral";
    return '<span class="pill ' + status + '">' + esc(label) + '</span>';
  }

  function number(value) {
    return new Intl.NumberFormat(lang).format(value);
  }

  function details(label, content) {
    return '<details><summary>' + esc(label) + '</summary><div class="diagnostic">' + content + '</div></details>';
  }

  function renderNotice(id, message, t) {
    const box = el(id);
    box.hidden = !message;
    box.setAttribute("data-error", String(Boolean(message?.error)));
    if (!message) {
      box.textContent = "";
      return;
    }
    const label = t[message.key];
    const explanation = message.explanation ? " " + t[message.explanation] : "";
    const count = message.count === undefined ? "" : " " + number(message.count);
    const status = message.status ? " (HTTP " + message.status + ")" : "";
    const fields = (message.fieldErrors ?? []).map(({ field, code, limit }) => {
      const labelKey = interviewFields.get(field);
      if (!labelKey) return "";
      const guidance = Number.isInteger(limit) && (code === "too_small" || code === "too_big")
        ? t[code === "too_small" ? "minCharacters" : "maxCharacters"].replace("{count}", number(limit))
        : t[code === "required" ? "requiredField" : "invalidField"];
      return "<li>" + esc(t[labelKey] + ": " + guidance) + "</li>";
    }).join("");
    box.innerHTML = esc(label + count + status + explanation) +
      (fields ? "<ul>" + fields + "</ul>" : "") +
      (message.detail ? details(t.details, esc(message.detail)) : "");
  }

  function renderHistory(history, t) {
    const panel = el("history-list");
    if (!history.length) {
      panel.innerHTML = "<p>" + esc(busy === "load" ? t.loading : t.historyEmpty) + "</p>";
      return;
    }
    const format = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" });
    const headings = [t.timestamp, "PRI", t.status, t.executed, t.coverage];
    const rows = history.slice().reverse().map((run) => {
      const cells = [
        '<time datetime="' + esc(run.timestamp) + '">' + esc(format.format(new Date(run.timestamp))) + "</time>",
        number(run.score) + "/100",
        pill(run.status, t[run.status]),
        esc(run.executedCollectors === null ? t.unknown : number(run.executedCollectors)),
        esc(t[run.coverage] ?? t.unknown),
      ];
      return "<tr>" + cells.map((cell, i) =>
        '<td data-label="' + esc(headings[i]) + '">' + cell + "</td>").join("") + "</tr>";
    }).join("");
    const headers = headings
      .map((heading) => '<th scope="col">' + esc(heading) + "</th>").join("");
    panel.innerHTML = "<table><thead><tr>" + headers + "</tr></thead><tbody>" + rows + "</tbody></table>";
  }

  function renderOverview(vm, t) {
    const ring = el("pri-ring");
    ring.setAttribute("data-status", vm?.blocked ? "red" : vm?.incomplete || !vm ? "unavailable" : vm.status);
    el("pri-progress").setAttribute("stroke-dashoffset", String(100 - (vm?.overallScore ?? 0)));
    el("pri-value").textContent = vm ? number(vm.overallScore) : "—";
    const summary = vm?.gauges.find((g) => g.id === "progress");
    el("pri-summary").hidden = !summary;
    el("pri-summary").textContent = (lang === "tr" ? summary?.summaryTr : summary?.summaryEn) ?? "";
    const delta = el("run-delta");
    const change = vm?.runDelta;
    delta.hidden = !change;
    const signed = new Intl.NumberFormat(lang, { signDisplay: "exceptZero", maximumFractionDigits: 2 });
    delta.innerHTML = !change ? "" :
      pill(change.provisional || !change.pri ? "neutral" : change.pri > 0 ? "green" : "red", signed.format(change.pri) + " PRI") +
      pill(change.provisional || !change.findings ? "neutral" : change.findings < 0 ? "green" : "red", t.deltaFindings + ": " + signed.format(change.findings)) +
      '<span class="delta-caption">' + esc(change.provisional ? t.deltaProvisional : t.deltaBaseline) + "</span>";
    const svg = (lang === "tr" ? vm?.trendSvgTr : vm?.trendSvg) ?? "";
    el("trend-chart").innerHTML = svg;
    el("trend-readout").textContent = svg ? t.trendHint : busy === "load" ? t.loading : t.historyEmpty;
  }

  function renderTheme(t) {
    document.documentElement.setAttribute("data-theme", theme);
    const target = theme === "dark" ? t.switchToLight : t.switchToDark;
    el("btn-theme").setAttribute("aria-label", target);
    el("btn-theme").setAttribute("title", target);
  }

  function renderEscalation(repair, t) {
    const banner = el("repair-escalation");
    banner.hidden = !repair?.escalated;
    banner.innerHTML = !repair?.escalated ? "" :
      "<strong>" + esc(t.repairEscalated) + "</strong><p>" + esc(t.repairAttempts) +
      ": " + number(repair.attempts) + " / " + number(repair.maxAttempts) + "</p>" +
      (repair.repeatedFingerprints.length
        ? "<p>" + esc(t.repairRepeated) + " " + number(repair.repeatedFingerprints.length) + "</p>"
        : "") +
      (repair.attempts > repair.maxAttempts ? "<p>" + esc(t.repairLimit) + "</p>" : "");
  }

  function renderScorecard(vm, t) {
    const banner = el("verdict-banner");
    if (!vm) {
      banner.innerHTML = pill("neutral", busy === "load" ? t.loading : t.noScore);
      el("repair-list").textContent = busy === "load" ? t.loading : t.noScore;
      return;
    }
    const verdict = lang === "tr" ? vm.verdictTr : vm.verdictEn;
    banner.innerHTML = pill(vm.incomplete && !vm.blocked ? "neutral" : vm.status, verdict);

    el("gauges").innerHTML = vm.gauges.filter((g) => g.id !== "progress").map((g) =>
      '<div class="card"><div class="gauge-label">' +
      esc(lang === "tr" ? g.labelTr : g.labelEn) + "</div>" +
      (g.score === null
        ? '<div class="score unavailable">' +
          esc(g.status === "unavailable" ? t.unavailable : t.notApplicable) + "</div>"
        : '<div class="score" style="color:var(--' + esc(g.status) + ');">' +
          number(g.score) + '<span>/100</span></div>') +
      '<div class="gauge-summary">' +
        esc(lang === "tr" ? g.summaryTr : g.summaryEn) + "</div></div>"
    ).join("");

    el("radar-box").innerHTML = lang === "tr" ? vm.radarSvgTr : vm.radarSvg;
    el("coverage-notes").innerHTML =
      (vm.unavailableChecks.length
        ? "<ul>" + vm.unavailableChecks.map((c) =>
          "<li>" + esc(t.unavailable + " — " + c.pillar + " / " + c.name) +
          details(t.details, esc(c.reason)) + "</li>").join("") + "</ul>"
        : vm.incomplete ? "<p>" + esc(t.noChecks) + "</p>" : "") +
      (vm.notApplicablePillars.length
        ? "<p>" + esc(t.notApplicable + ": " + vm.notApplicablePillars.join(", ")) + "</p>" : "");
    el("publish-gate").innerHTML = vm.canPublish ? pill("green", t.gateOpen) : pill("red", t.gateLocked);
    el("repair-list").innerHTML = vm.repairCards.length
      ? vm.repairCards.map((c) =>
        '<div class="repair-item"><span class="sev ' + esc(c.severity) + '">' +
        esc(t[c.severity]) + "</span><strong>" + esc(c.id) + "</strong> (" +
        esc(c.location ?? t.project) + ")" + details(t.details,
          "<p>" + esc(c.plainSummary) + "</p><p>" + esc(t.hint + ": " + c.repairHint) + "</p>") +
        "</div>").join("")
      : "<p>" + esc(vm.canPublish ? t.allClean : t.noFindings) + "</p>";
  }

  function render() {
    const t = i18n[lang];
    document.documentElement.lang = lang;
    document.title = t.studio + " — " + settings.projectName;
    document.querySelectorAll("[data-i18n]").forEach((node) => {
      node.textContent = t[node.dataset.i18n];
    });
    for (const [key, attribute] of [["placeholder", "placeholder"], ["aria", "aria-label"], ["title", "title"]]) {
      document.querySelectorAll("[data-" + key + "]").forEach((node) => {
        node.setAttribute(attribute, t[node.dataset[key]]);
      });
    }
    el("btn-lang").textContent = lang === "tr" ? "EN" : "TR";
    renderTheme(t);
    el("btn-cert").href = "/api/certificate?lang=" + lang;
    for (const [id, op] of Object.entries(operations)) {
      if (!op.button) continue;
      const button = el(op.button);
      button.disabled = busy !== null;
      button.setAttribute("aria-busy", String(busy === id));
      button.textContent = t[busy === id ? op.active : op.idle];
    }
    renderNotice("toast-bar", notice, t);
    renderNotice("interview-result", interviewNotice, t);
    renderEscalation(currentState?.repairState, t);
    renderOverview(currentState?.viewModel, t);
    renderScorecard(currentState?.viewModel, t);
    renderHistory(currentState?.viewModel?.historyPoints ?? [], t);
    renderFindings(t);
    renderPalette();
    if (currentState?.appUrl && !el("preview-url").value) {
      el("preview-url").value = currentState.appUrl;
    }
  }

  async function requestJson(url, options) {
    let res;
    try {
      res = await fetch(url, options);
    } catch {
      throw { explanation: "networkError" };
    }
    let data;
    try {
      data = await res.json();
    } catch {
      throw { status: res.ok ? undefined : res.status, explanation: "responseError" };
    }
    if (!res.ok) {
      const fieldErrors = url === "/api/interview" && Array.isArray(data?.fieldErrors)
        ? data.fieldErrors.filter((issue) => interviewFields.has(issue?.field)) : [];
      if (fieldErrors.length) throw { status: res.status, fieldErrors };
      const detail = typeof data?.error === "string" ? data.error.slice(0, 2000) : undefined;
      throw { status: res.status, detail };
    }
    return data;
  }

  function requireState(data) {
    const vm = data?.viewModel;
    if (vm !== null && (!vm || !["gauges", "unavailableChecks", "notApplicablePillars", "repairCards", "historyPoints"]
      .every((field) => Array.isArray(vm[field])))) {
      throw { explanation: "responseError" };
    }
    return data;
  }

  async function perform(id, action) {
    if (busy !== null && id !== "load") return;
    busy = id;
    notice = null;
    if (id === "interview") interviewNotice = null;
    render();
    try {
      await action();
    } catch (error) {
      const feedback = { ...error, key: operations[id].error, error: true };
      if (id === "interview") interviewNotice = feedback;
      else notice = feedback;
    } finally {
      busy = null;
      render();
    }
  }

  function post(url, payload) {
    return requestJson(url, {
      method: "POST",
      ...(payload === undefined ? {} : {
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      }),
    });
  }

  el("btn-lang").addEventListener("click", () => {
    lang = lang === "tr" ? "en" : "tr";
    render();
  });
  el("btn-theme").addEventListener("click", () => {
    theme = theme === "dark" ? "light" : "dark";
    renderTheme(i18n[lang]);
    try {
      localStorage.setItem(themeKey, theme);
    } catch {
      return;
    }
  });
  for (const eventName of ["pointerover", "focusin", "click"]) {
    el("trend-chart").addEventListener(eventName, (event) => {
      const point = event.target.closest("[data-run-summary]");
      if (point) el("trend-readout").textContent = point.dataset.runSummary;
    });
  }
  el("btn-check").addEventListener("click", () => perform("check", async () => {
    currentState = requireState(await post("/api/check", { tier: "T2" }));
    notice = { key: "checkSuccess" };
  }));
  el("btn-fix").addEventListener("click", () => perform("fix", async () => {
    const data = requireState(await post("/api/fix"));
    if (!Array.isArray(data.fixes)) throw { explanation: "responseError" };
    currentState = data;
    notice = data.fixes.length
      ? { key: "fixSuccess", count: data.fixes.length } : { key: "fixEmpty" };
  }));
  el("interview-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const payload = Object.fromEntries(new FormData(event.currentTarget));
    return perform("interview", async () => {
      const data = await post("/api/interview", payload);
      if (!Array.isArray(data?.upgrade?.actions)) throw { explanation: "responseError" };
      interviewNotice = { key: "interviewSuccess", count: data.upgrade.actions.length };
      try {
        currentState = requireState(await requestJson("/api/state"));
      } catch (error) {
        notice = { ...error, key: "loadError", error: true };
      }
    });
  });

  document.querySelectorAll(".tab").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((b) => {
        b.classList.toggle("active", b === button);
        b.classList.toggle("secondary", b !== button);
        el("tab-" + b.dataset.tab).classList.toggle("hidden", b !== button);
      });
    });
  });
  document.querySelectorAll("[data-vp]").forEach((button) => {
    button.addEventListener("click", () => {
      const vp = button.dataset.vp;
      el("preview-wrap").style.width = vp === "100%" ? vp : vp + "px";
      const value = el("preview-url").value.trim();
      if (value) el("preview-frame").src = value;
    });
  });

  ${FINDINGS_SCRIPT}
  ${PALETTE_SCRIPT}

  perform("load", async () => {
    currentState = requireState(await requestJson("/api/state"));
  });
`;
