import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  type CollectorPlugin,
  createFindingFingerprint,
  type MetricFinding,
} from "@arx-hq/contracts";
import { isSuppressedAtLine, walkProjectFiles } from "../utils/walk.js";

const STYLE_UI_EXTENSIONS = new Set([".css", ".scss", ".tsx", ".jsx"]);
const TOKEN_FILE_REGEX =
  /(?:^|\/)(?:tokens|theme|variables|palette|tailwind\.config)\.[^/]+$/i;
const CSS_VAR_DEF_REGEX = /^\s*--[a-zA-Z0-9_-]+\s*:/;
const HEX_COLOR_REGEX = /#[0-9a-fA-F]{3,8}\b/g;
const RGB_COLOR_REGEX = /\brgba?\(\s*\d+/g;
const TW_ARBITRARY_REGEX =
  /\b(?:bg|text|border|p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|w|h|gap)-\[(?:#[0-9a-fA-F]{3,8}|\d+px)\]/g;

export interface TokenScanResult {
  readonly findings: readonly MetricFinding[];
  readonly totalStyleLines: number;
}

export function scanDesignTokens(
  relFile: string,
  content: string,
): TokenScanResult {
  if (TOKEN_FILE_REGEX.test(relFile)) {
    return { findings: [], totalStyleLines: 0 };
  }

  const findings: MetricFinding[] = [];
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  let totalStyleLines = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const lineNum = i + 1;
    const line = lines[i] ?? "";
    const trimmed = line.trim();
    if (
      !trimmed ||
      trimmed.startsWith("//") ||
      trimmed.startsWith("/*") ||
      trimmed.startsWith("*") ||
      CSS_VAR_DEF_REGEX.test(trimmed)
    ) {
      continue;
    }

    if (
      trimmed.includes(":") ||
      trimmed.includes("className") ||
      trimmed.includes("style=")
    ) {
      totalStyleLines += 1;
    }

    if (isSuppressedAtLine(lines, lineNum, "DES-01")) {
      continue;
    }

    const hits: string[] = [];
    for (const rx of [TW_ARBITRARY_REGEX, HEX_COLOR_REGEX, RGB_COLOR_REGEX]) {
      rx.lastIndex = 0;
      const match = rx.exec(line);
      if (match?.[0]) {
        hits.push(match[0]);
      }
    }

    if (hits.length > 0) {
      const sample = hits[0] ?? "";
      findings.push({
        id: "DES-01",
        fingerprint: createFindingFingerprint({
          id: "DES-01",
          collector: "design-tokens",
          file: relFile,
          line: lineNum,
          detail: sample,
        }),
        pillar: "DESIGN",
        tier: "T2",
        severity: "medium",
        title: `Hardcoded design value "${sample}" in ${relFile}:${lineNum}`,
        plainSummary: `A hardcoded color or spacing value (${sample}) bypasses the design token system in ${relFile}.`,
        evidence: {
          file: relFile,
          line: lineNum,
          snippet: trimmed.slice(0, 140),
        },
        autoFixable: false,
        repairHint: `Replace hardcoded "${sample}" at ${relFile}:${lineNum} with a CSS custom property or theme token.`,
        collector: "design-tokens",
      });
    }
  }

  return { findings, totalStyleLines };
}

export function createDesignTokensCollector(): CollectorPlugin {
  return {
    name: "design-tokens",
    pillar: "DESIGN",
    tier: "T2",
    supportedStacks: ["nextjs", "vite", "react", "web"],
    async detect(ctx) {
      const files = await walkProjectFiles({
        rootDir: ctx.rootDir,
        ignorePaths: ctx.config.ignorePaths,
        extensions: STYLE_UI_EXTENSIONS,
      });
      return files.length > 0;
    },
    async run(ctx) {
      const files = await walkProjectFiles({
        rootDir: ctx.rootDir,
        ignorePaths: ctx.config.ignorePaths,
        extensions: STYLE_UI_EXTENSIONS,
      });

      const allFindings: MetricFinding[] = [];
      let totalStyleLines = 0;

      for (const relFile of files) {
        if (relFile.includes("/test/") || relFile.includes("/tests/")) {
          continue;
        }
        const content = await readFile(
          path.resolve(ctx.rootDir, relFile),
          "utf8",
        );
        const scanned = scanDesignTokens(relFile, content);
        allFindings.push(...scanned.findings);
        totalStyleLines += scanned.totalStyleLines;
      }

      if (ctx.config.mode !== "strict" && totalStyleLines > 0) {
        const leakRatio = allFindings.length / totalStyleLines;
        if (leakRatio < 0.03) {
          return [];
        }
      }

      return allFindings;
    },
  };
}
