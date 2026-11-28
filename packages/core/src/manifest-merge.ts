import { ARX_MARKERS } from "@arx-hq/contracts";

export type MergeStyle = "markdown" | "yaml" | "json-hooks";

export function wrapMarkedBlock(
  body: string,
  style: "markdown" | "yaml",
): string {
  const start = style === "yaml" ? ARX_MARKERS.YAML_START : ARX_MARKERS.START;
  const end = style === "yaml" ? ARX_MARKERS.YAML_END : ARX_MARKERS.END;
  const trimmed = body.trim();
  if (trimmed.startsWith(start) && trimmed.endsWith(end)) {
    return trimmed;
  }
  return `${start}\n${trimmed}\n${end}`;
}

export function mergeMarkedBlock(
  existingContent: string,
  incomingContent: string,
  style: "markdown" | "yaml",
): string {
  const startMarker =
    style === "yaml" ? ARX_MARKERS.YAML_START : ARX_MARKERS.START;
  const endMarker = style === "yaml" ? ARX_MARKERS.YAML_END : ARX_MARKERS.END;

  const wrapped = wrapMarkedBlock(incomingContent, style);
  const startIdx = existingContent.indexOf(startMarker);
  const endIdx = existingContent.indexOf(endMarker);

  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const before = existingContent.slice(0, startIdx);
    const after = existingContent.slice(endIdx + endMarker.length);
    return `${before}${wrapped}${after}`;
  }

  const trimmedExisting = existingContent.trimEnd();
  if (trimmedExisting.length === 0) {
    return `${wrapped}\n`;
  }
  return `${trimmedExisting}\n\n${wrapped}\n`;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isArxHookEntry(entry: unknown): boolean {
  if (!isPlainRecord(entry)) {
    return false;
  }
  if (entry.arxManaged === true) {
    return true;
  }
  const hooks = entry.hooks;
  if (Array.isArray(hooks)) {
    return hooks.some(
      (hook) =>
        isPlainRecord(hook) &&
        typeof hook.command === "string" &&
        hook.command.includes("arx "),
    );
  }
  return false;
}

export function mergeJsonHooksContent(
  existingContent: string,
  incomingContent: string,
): string {
  const existingParsed: unknown = JSON.parse(existingContent);
  const incomingParsed: unknown = JSON.parse(incomingContent);

  if (!isPlainRecord(existingParsed) || !isPlainRecord(incomingParsed)) {
    return `${JSON.stringify(incomingParsed, null, 2)}\n`;
  }

  const merged: Record<string, unknown> = { ...existingParsed };
  const existingHooks = isPlainRecord(existingParsed.hooks)
    ? { ...existingParsed.hooks }
    : {};
  const incomingHooks = isPlainRecord(incomingParsed.hooks)
    ? incomingParsed.hooks
    : {};

  for (const [eventName, incomingList] of Object.entries(incomingHooks)) {
    if (!Array.isArray(incomingList)) {
      continue;
    }
    const existingList = Array.isArray(existingHooks[eventName])
      ? existingHooks[eventName]
      : [];
    const userEntries = existingList.filter((item) => !isArxHookEntry(item));
    existingHooks[eventName] = [...userEntries, ...incomingList];
  }

  merged.hooks = existingHooks;
  return `${JSON.stringify(merged, null, 2)}\n`;
}

export function createSimpleDiffPreview(
  relPath: string,
  currentContent: string,
  desiredContent: string,
): string {
  const currentLines = currentContent.replace(/\r\n/g, "\n").split("\n");
  const desiredLines = desiredContent.replace(/\r\n/g, "\n").split("\n");
  const maxLines = Math.max(currentLines.length, desiredLines.length);
  const diffLines: string[] = [`--- current/${relPath}`, `+++ arx/${relPath}`];

  for (let idx = 0; idx < maxLines; idx += 1) {
    const left = currentLines[idx];
    const right = desiredLines[idx];
    if (left === right) {
      continue;
    }
    if (left !== undefined) {
      diffLines.push(`-L${idx + 1}: ${left}`);
    }
    if (right !== undefined) {
      diffLines.push(`+L${idx + 1}: ${right}`);
    }
    if (diffLines.length >= 24) {
      diffLines.push("... (diff truncated)");
      break;
    }
  }

  return diffLines.join("\n");
}
