export const CLIPBOARD_SCRIPT = `
  function copyWithSelection(text) {
    const priorFocus = document.activeElement;
    const field = document.createElement("textarea");
    field.className = "clipboard-fallback";
    field.value = text;
    field.readOnly = true;
    field.tabIndex = -1;
    document.body.append(field);
    try {
      field.select();
      return document.execCommand("copy");
    } finally {
      field.remove();
      priorFocus?.focus({ preventScroll: true });
    }
  }

  async function copyText(text) {
    if (!navigator.clipboard?.writeText) return copyWithSelection(text);
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return copyWithSelection(text);
    }
  }
`;

export const CLIPBOARD_FALLBACK_STYLES = `
  .clipboard-fallback { position:fixed; left:0; top:0; width:1px; height:1px; opacity:0; padding:0; pointer-events:none; }
`;
