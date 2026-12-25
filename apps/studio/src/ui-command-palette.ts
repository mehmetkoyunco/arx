import { escapeHtml, STUDIO_TEXT, type StudioTextKey } from "./i18n.js";

export const PALETTE_COMMANDS = [
  { target: "btn-check", label: "check", key: "R" },
  { target: "btn-fix", label: "paletteFix", key: "F" },
  { target: "btn-theme", label: "paletteTheme", key: "T" },
  { target: "btn-lang", label: "paletteLanguage", key: "L" },
  { target: "tab-btn-cockpit", label: "paletteCockpit", key: "1" },
  { target: "tab-btn-interview", label: "paletteInterview", key: "2" },
  { target: "tab-btn-preview", label: "palettePreview", key: "3" },
  { target: "btn-cert", label: "paletteCertificate" },
  { target: "reset-findings", label: "resetFilters" },
] as const satisfies readonly {
  target: string;
  label: StudioTextKey;
  key?: string;
}[];

export function matchCommands(
  commands: readonly { target: string; label: StudioTextKey; key?: string }[],
  query: string,
  t: Readonly<Record<StudioTextKey, string>>,
  lang: string,
) {
  const normalize = (value: string) =>
    value
      .toLocaleLowerCase(lang)
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .replace(/ı/g, "i");
  const value = normalize(query.trim());
  return commands.filter(
    ({ label, key }) =>
      normalize(t[label]).includes(value) ||
      (key !== undefined && normalize(key) === value),
  );
}

export function renderCommandPalette(): string {
  const t = STUDIO_TEXT.tr;
  return `<dialog id="command-palette" aria-labelledby="palette-title">
    <div class="palette-heading">
      <h2 id="palette-title" data-i18n="paletteTitle">${escapeHtml(t.paletteTitle)}</h2>
      <button id="palette-close" class="secondary icon-button" type="button" data-aria="paletteClose" aria-label="${escapeHtml(t.paletteClose)}">×</button>
    </div>
    <input id="palette-search" type="search" autocomplete="off" autofocus data-aria="paletteSearch"
      aria-label="${escapeHtml(t.paletteSearch)}" data-placeholder="palettePlaceholder" placeholder="${escapeHtml(t.palettePlaceholder)}" />
    <ul id="palette-list" class="palette-list"></ul>
    <p id="palette-empty" class="muted" role="status" data-i18n="paletteEmpty" hidden>${escapeHtml(t.paletteEmpty)}</p>
  </dialog>`;
}

export const PALETTE_SCRIPT = `
  const commands = ${JSON.stringify(PALETTE_COMMANDS)};
  const matchCommands = ${matchCommands.toString()};

  const palette = el("command-palette");
  const paletteSearch = el("palette-search");
  const paletteList = el("palette-list");
  const paletteTrigger = el("btn-palette");
  let paletteOpener;
  let visibleCommands = [];
  let selection = 0;
  paletteTrigger.textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl+K";

  function highlightCommand(index) {
    selection = index;
    const rows = Array.from(paletteList.querySelectorAll("button"));
    rows.forEach((row, i) => row.classList.toggle("selected", i === index));
    rows[index]?.scrollIntoView({ block: "nearest" });
  }

  function renderPalette() {
    if (!palette.open) return;
    const t = i18n[lang];
    visibleCommands = matchCommands(commands, paletteSearch.value, t, lang)
      .filter((command) => !el(command.target).disabled);
    paletteList.innerHTML = visibleCommands.map((command, index) =>
      '<li><button type="button" data-command-index="' + index + '">' +
      '<span>' + esc(t[command.label]) + '</span>' +
      (command.key ? '<kbd>' + command.key + '</kbd>' : '') + '</button></li>').join("");
    el("palette-empty").hidden = visibleCommands.length > 0;
    highlightCommand(0);
  }

  function togglePalette() {
    if (palette.open) {
      palette.close();
      return;
    }
    paletteOpener = document.activeElement;
    paletteSearch.value = "";
    palette.showModal();
    renderPalette();
    paletteSearch.focus();
  }

  function runCommand(command) {
    if (!command) return;
    if (palette.open) palette.close();
    if (command.target === "reset-findings") {
      el("tab-btn-cockpit").click();
      resetFindingFilters();
      return;
    }
    const target = el(command.target);
    target.click();
    if (command.target.startsWith("tab-btn-")) target.focus({ preventScroll: true });
  }

  paletteTrigger.addEventListener("click", togglePalette);
  el("palette-close").addEventListener("click", () => palette.close());
  palette.addEventListener("close", () => {
    if (document.activeElement === document.body) paletteOpener?.focus({ preventScroll: true });
  });
  paletteSearch.addEventListener("input", renderPalette);
  paletteList.addEventListener("click", (event) => {
    const row = event.target.closest("[data-command-index]");
    if (row) runCommand(visibleCommands[Number(row.dataset.commandIndex)]);
  });
  palette.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      palette.close();
    } else if (visibleCommands.length && ["ArrowDown", "ArrowUp"].includes(event.key)) {
      event.preventDefault();
      const row = event.target.closest("[data-command-index]");
      const index = row ? Number(row.dataset.commandIndex) : selection;
      const direction = event.key === "ArrowDown" ? 1 : -1;
      highlightCommand((index + direction + visibleCommands.length) % visibleCommands.length);
      if (row) paletteList.querySelectorAll("button")[selection]?.focus();
    } else if (event.key === "Enter" && event.target === paletteSearch && visibleCommands.length) {
      event.preventDefault();
      runCommand(visibleCommands[selection]);
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.isComposing || event.altKey) return;
    const key = event.key.toUpperCase();
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && key === "K") {
      event.preventDefault();
      if (!event.repeat) togglePalette();
      return;
    }
    if (palette.open || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat ||
        event.target.closest?.("input, textarea, select, [role=textbox]") || event.target.isContentEditable) return;
    const command = commands.find((entry) => entry.key === key);
    if (!command || el(command.target).disabled) return;
    event.preventDefault();
    runCommand(command);
  });
`;
