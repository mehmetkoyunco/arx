import type { MetricFinding } from "@arx-hq/contracts";
import { escapeHtml, STUDIO_TEXT } from "./i18n.js";
import { CLIPBOARD_SCRIPT } from "./ui-clipboard.js";

const severityOptions = ["blocker", "high", "medium", "low"] as const;
const pillarOptions = [
  "SEC",
  "ARCH",
  "CODE",
  "TEST",
  "DESIGN",
  "PERF",
] as const;

export function filterFindings(
  findings: readonly MetricFinding[],
  filters: {
    severity: string;
    pillar: string;
    query: string;
    autoOnly: boolean;
  },
) {
  const query = filters.query.trim().toLowerCase();
  return findings.filter(
    (finding) =>
      (filters.severity === "all" || finding.severity === filters.severity) &&
      (filters.pillar === "all" || finding.pillar === filters.pillar) &&
      (!filters.autoOnly || finding.autoFixable) &&
      (!query ||
        [
          finding.id,
          finding.title,
          finding.plainSummary,
          finding.evidence.file,
        ].some((field) => field?.toLowerCase().includes(query))),
  );
}

export function findingLocation(finding: MetricFinding) {
  const { file, line, column } = finding.evidence;
  if (!file) return undefined;
  return (
    file +
    (line === undefined
      ? ""
      : `:${line}${column === undefined ? "" : `:${column}`}`)
  );
}

export function buildFixPrompt(
  findings: readonly MetricFinding[],
  t: (typeof STUDIO_TEXT)[keyof typeof STUDIO_TEXT],
): string {
  if (!findings.length) return "";
  return [
    t.promptIntro,
    ...findings.map((finding, index) =>
      [
        `## ${index + 1}. ${finding.title}`,
        `- ${t.promptRule}: ${finding.id} (${finding.pillar})`,
        `- ${t.filterSeverity}: ${t[finding.severity]}`,
        "- " +
          t.promptLocation +
          ": " +
          (findingLocation(finding) ?? t.locationUnknown),
        "- " +
          t.promptEvidence +
          " (" +
          finding.collector +
          "): " +
          finding.plainSummary,
        `- ${t.promptRemediation}: ${finding.repairHint}`,
      ].join("\n"),
    ),
    "## " +
      t.promptAcceptance +
      "\n- " +
      t.promptVerify +
      "\n- " +
      t.promptTests,
  ].join("\n\n");
}

export function renderFindingsExplorer(): string {
  const t = STUDIO_TEXT.tr;
  const label = (key: keyof typeof t) =>
    `<span data-i18n="${key}">${escapeHtml(t[key])}</span>`;
  const option = (
    key: "filterAll" | (typeof severityOptions)[number],
    value: string = key,
  ) =>
    '<option value="' +
    value +
    '" data-i18n="' +
    key +
    '">' +
    escapeHtml(t[key]) +
    "</option>";
  return `<section class="card findings" aria-labelledby="heading-findings">
    <div class="findings-header">
      <h2 id="heading-findings">${label("findingsTitle")}</h2>
      <button id="copy-blockers" class="secondary" type="button" hidden>${label("copyBlockers")}</button>
    </div>
    <div class="finding-filters">
      <label for="finding-search">${label("filterSearch")}
        <input id="finding-search" type="search" data-placeholder="filterPlaceholder" placeholder="${escapeHtml(t.filterPlaceholder)}" />
      </label>
      <label for="finding-severity">${label("filterSeverity")}
        <select id="finding-severity">${option("filterAll", "all")}${severityOptions.map((value) => option(value)).join("")}</select>
      </label>
      <label for="finding-pillar">${label("filterPillar")}
        <select id="finding-pillar">${option("filterAll", "all")}${pillarOptions.map((p) => `<option>${p}</option>`).join("")}</select>
      </label>
      <label class="finding-checkbox"><input id="finding-auto" type="checkbox" />${label("filterAuto")}</label>
    </div>
    <p id="findings-count" class="muted" role="status"></p>
    <div id="findings-empty" class="finding-empty" hidden>
      <p data-i18n="filteredEmpty">${escapeHtml(t.filteredEmpty)}</p>
      <button id="reset-findings" class="secondary" type="button">${label("resetFiltersShort")}</button>
    </div>
    <div id="findings-list" class="findings-list"></div>
  </section>`;
}

export const FINDINGS_SCRIPT = `
  const filterFindings = ${filterFindings.toString()};
  const findingLocation = ${findingLocation.toString()};
  const buildFixPrompt = ${buildFixPrompt.toString()};
  ${CLIPBOARD_SCRIPT}

  let findingToastTimer;
  let findingToastKey;
  const findings = () => currentState?.scorecard?.findings ?? [];
  const blockingFindings = () => findings().filter((finding) => finding.severity === "blocker");

  function renderFindings(t) {
    const all = findings();
    const matches = filterFindings(all, {
      severity: el("finding-severity").value || "all",
      pillar: el("finding-pillar").value || "all",
      query: el("finding-search").value,
      autoOnly: el("finding-auto").checked,
    });
    el("copy-blockers").hidden = !all.some((finding) => finding.severity === "blocker");
    const count = t.findingsCount.replace("{shown}", number(matches.length)).replace("{total}", number(all.length));
    el("findings-count").textContent = currentState?.scorecard
      ? count + (all.length ? "" : " · " + t.noFindings)
      : busy === "load" ? t.loading : t.noScore;
    el("findings-empty").hidden = !all.length || matches.length > 0;
    const indices = new Map(all.map((finding, index) => [finding, index]));
    el("findings-list").innerHTML = matches.map((finding) => {
      const location = findingLocation(finding);
      return '<article class="finding-card"><div class="finding-meta"><span class="sev ' +
        esc(finding.severity) + '">' + esc(t[finding.severity]) + '</span><span class="finding-tag">' +
        esc(finding.pillar) + '</span><code>' + esc(finding.id) + '</code>' +
        (finding.autoFixable ? '<span class="pill green">' + esc(t.autoFixable) + '</span>' : '') +
        '</div><h3>' + esc(finding.title) + '</h3>' +
        (location ? '<p class="finding-location"><code>' + esc(location) + '</code></p>' : '') +
        '<p>' + esc(finding.plainSummary) + '</p><p class="muted"><strong>' + esc(t.promptRemediation) +
        ':</strong> ' + esc(finding.repairHint) + '</p><button type="button" class="secondary" data-copy-index="' +
        indices.get(finding) + '">' + esc(t.copyFinding) + '</button></article>';
    }).join("");
    if (findingToastKey) el("finding-toast").textContent = t[findingToastKey];
  }

  function resetFindingFilters() {
    el("finding-search").value = "";
    el("finding-severity").value = "all";
    el("finding-pillar").value = "all";
    el("finding-auto").checked = false;
    renderFindings(i18n[lang]);
    el("finding-search").focus();
  }

  async function copyFindings(selected) {
    if (!selected.length) return;
    let copied;
    try {
      copied = await copyText(buildFixPrompt(selected, i18n[lang]));
    } catch {
      copied = false;
    }
    findingToastKey = copied ? "promptCopied" : "promptCopyFailed";
    const toast = el("finding-toast");
    toast.textContent = i18n[lang][findingToastKey];
    toast.setAttribute("data-error", String(!copied));
    toast.hidden = false;
    clearTimeout(findingToastTimer);
    findingToastTimer = setTimeout(() => {
      toast.hidden = true;
      findingToastKey = undefined;
    }, 4200);
  }

  el("finding-search").addEventListener("input", () => renderFindings(i18n[lang]));
  for (const id of ["finding-severity", "finding-pillar", "finding-auto"]) {
    el(id).addEventListener("change", () => renderFindings(i18n[lang]));
  }
  el("reset-findings").addEventListener("click", resetFindingFilters);
  el("copy-blockers").addEventListener("click", () => copyFindings(blockingFindings()));
  el("findings-list").addEventListener("click", (event) => {
    const button = event.target.closest("[data-copy-index]");
    const finding = button && findings()[Number(button.dataset.copyIndex)];
    if (finding) return copyFindings([finding]);
  });
`;
