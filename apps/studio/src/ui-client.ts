import { STUDIO_TEXT } from "./i18n.js";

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
    const status = ["green", "yellow", "red"].includes(color) ? color : "yellow";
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
    const rows = history.slice().reverse().map((run) =>
      '<tr><td><time datetime="' + esc(run.timestamp) + '">' +
      esc(format.format(new Date(run.timestamp))) +
      "</time></td><td>" + number(run.score) + "/100</td><td>" +
      pill(run.status, t[run.status]) + "</td><td>" +
      esc(run.executedCollectors === null ? t.unknown : number(run.executedCollectors)) +
      "</td><td>" + esc(t[run.coverage] ?? t.unknown) + "</td></tr>").join("");
    const headers = [t.timestamp, "PRI", t.status, t.executed, t.coverage]
      .map((heading) => '<th scope="col">' + esc(heading) + "</th>").join("");
    panel.innerHTML = "<table><thead><tr>" + headers + "</tr></thead><tbody>" + rows + "</tbody></table>";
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
      banner.innerHTML = pill("yellow", busy === "load" ? t.loading : t.noScore);
      el("repair-list").textContent = busy === "load" ? t.loading : t.noScore;
      return;
    }
    const verdict = lang === "tr" ? vm.verdictTr : vm.verdictEn;
    banner.innerHTML = pill(vm.status, verdict + " — PRI " + number(vm.overallScore) + "/100");

    el("gauges").innerHTML = vm.gauges.map((g) =>
      '<div class="card"><div style="color:var(--muted);font-size:0.85rem;">' +
      esc(lang === "tr" ? g.labelTr : g.labelEn) + "</div>" +
      (g.score === null
        ? '<div class="score" style="color:var(--muted);font-size:1.25rem;">' +
          esc(g.status === "unavailable" ? t.unavailable : t.notApplicable) + "</div>"
        : '<div class="score" style="color:var(--' + esc(g.status) + ');">' +
          number(g.score) + '<span style="font-size:1rem;color:#64748b;">/100</span></div>') +
      '<div style="font-size:0.84rem;color:#cbd5e1;">' +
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
    renderScorecard(currentState?.viewModel, t);
    renderHistory(currentState?.viewModel?.historyPoints ?? [], t);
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

  perform("load", async () => {
    currentState = requireState(await requestJson("/api/state"));
  });
`;
