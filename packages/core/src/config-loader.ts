import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  ARX_PATHS,
  type ArxConfig,
  type ArxConfigInput,
  ArxConfigSchema,
} from "@arx-hq/contracts";

export class ArxConfigError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "ArxConfigError";
  }
}

export async function loadArxConfig(
  rootDir: string,
  overrides: Partial<ArxConfigInput> = {},
): Promise<ArxConfig> {
  const tsPath = path.resolve(rootDir, ARX_PATHS.CONFIG_FILE);
  const jsonPath = path.resolve(rootDir, "arx.config.json");

  let baseInput: ArxConfigInput = {};

  const tsContent = await readTextIfExists(tsPath);
  if (tsContent !== null) {
    baseInput = await parseTsConfig(tsPath, tsContent);
  } else {
    const jsonContent = await readTextIfExists(jsonPath);
    if (jsonContent !== null) {
      baseInput = parseJsonConfig(jsonPath, jsonContent);
    }
  }

  const merged: Record<string, unknown> = {
    ...baseInput,
    ...stripUndefined(overrides),
  };

  const parsed = ArxConfigSchema.safeParse(merged);
  if (!parsed.success) {
    throw new ArxConfigError(
      `Invalid Arx configuration: ${parsed.error.issues.map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`).join("; ")}`,
      { cause: parsed.error },
    );
  }

  return parsed.data;
}

function parseJsonConfig(filePath: string, raw: string): ArxConfigInput {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      throw new ArxConfigError(`${filePath} must export a JSON object.`);
    }
    return parsed as ArxConfigInput;
  } catch (error) {
    if (error instanceof ArxConfigError) {
      throw error;
    }
    throw new ArxConfigError(`Failed to parse ${filePath}: ${String(error)}`, {
      cause: error,
    });
  }
}

async function parseTsConfig(
  filePath: string,
  raw: string,
): Promise<ArxConfigInput> {
  const staticParsed = tryParseStaticConfigLiteral(raw);
  if (staticParsed !== null) {
    return staticParsed;
  }

  try {
    const imported: unknown = await import(
      `${pathToFileURL(filePath).href}?t=${Date.now()}`
    );
    if (
      typeof imported === "object" &&
      imported !== null &&
      "default" in imported
    ) {
      const exported = (imported as { default: unknown }).default;
      if (typeof exported === "object" && exported !== null) {
        return exported as ArxConfigInput;
      }
    }
  } catch (importError) {
    const detail =
      importError instanceof Error ? importError.message : String(importError);
    throw new ArxConfigError(`Failed to load ${filePath}: ${detail}`, {
      cause: importError,
    });
  }

  throw new ArxConfigError(
    `${filePath} must have a default export created with defineArxConfig({...}).`,
  );
}

export function tryParseStaticConfigLiteral(
  raw: string,
): ArxConfigInput | null {
  const exportMatch =
    /export\s+default\s+(?:defineArxConfig\s*\(\s*)?(\{[\s\S]*\})\s*\)?\s*;?\s*$/.exec(
      raw.trim(),
    );
  const literal = exportMatch?.[1];
  if (!literal) {
    return null;
  }

  const jsonCandidate = jsObjectLiteralToJson(literal);
  try {
    const parsed: unknown = JSON.parse(jsonCandidate);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      !Array.isArray(parsed)
    ) {
      return parsed as ArxConfigInput;
    }
    return null;
  } catch {
    // Fall back to dynamic ESM import if the config uses non-literal TS expressions.
    return null;
  }
}

function jsObjectLiteralToJson(source: string): string {
  const out: string[] = [];
  let idx = 0;

  while (idx < source.length) {
    const ch = source[idx];
    const next = source[idx + 1];

    if (ch === "/" && next === "/") {
      idx += 2;
      while (idx < source.length && source[idx] !== "\n") {
        idx += 1;
      }
      continue;
    }

    if (ch === "/" && next === "*") {
      idx += 2;
      while (
        idx < source.length &&
        !(source[idx] === "*" && source[idx + 1] === "/")
      ) {
        idx += 1;
      }
      idx += 2;
      continue;
    }

    if (ch === '"' || ch === "'") {
      const quote = ch;
      out.push('"');
      idx += 1;
      while (idx < source.length && source[idx] !== quote) {
        const current = source[idx];
        if (current === "\\" && idx + 1 < source.length) {
          const escaped = source[idx + 1];
          if (quote === "'" && escaped === "'") {
            out.push("'");
          } else {
            out.push("\\", escaped ?? "");
          }
          idx += 2;
        } else if (current === '"' && quote === "'") {
          out.push('\\"');
          idx += 1;
        } else {
          out.push(current ?? "");
          idx += 1;
        }
      }
      out.push('"');
      idx += 1;
      continue;
    }

    if (ch && /[A-Za-z_$]/.test(ch)) {
      let end = idx + 1;
      while (end < source.length && /[A-Za-z0-9_$]/.test(source[end] ?? "")) {
        end += 1;
      }
      const ident = source.slice(idx, end);
      let lookahead = end;
      while (lookahead < source.length && /\s/.test(source[lookahead] ?? "")) {
        lookahead += 1;
      }
      if (source[lookahead] === ":") {
        out.push(`"${ident}"`);
      } else {
        out.push(ident);
      }
      idx = end;
      continue;
    }

    out.push(ch ?? "");
    idx += 1;
  }

  return out.join("").replace(/,\s*([}\]])/g, "$1");
}

function stripUndefined<T extends Record<string, unknown>>(
  obj: T,
): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      clean[key] = value;
    }
  }
  return clean;
}

async function readTextIfExists(absPath: string): Promise<string | null> {
  try {
    return await readFile(absPath, "utf8");
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: unknown }).code === "ENOENT"
    ) {
      return null;
    }
    throw error;
  }
}
