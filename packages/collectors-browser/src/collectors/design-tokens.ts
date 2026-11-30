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

interface TokenHit {
  readonly line: number;
  readonly sample: string;
  readonly trimmed: string;
}

export interface TokenScanResult {
  readonly findings: readonly MetricFinding[];
  readonly totalStyleLines: number;
  readonly occurrenceCount: number;
}

export function scanDesignTokens(
  relFile: string,
  content: string,
): TokenScanResult {
  if (TOKEN_FILE_REGEX.test(relFile)) {
    return { findings: [], totalStyleLines: 0, occurrenceCount: 0 };
  }

  const lines = content.replace(/\r\n/g, "\n").split("\n");
  let totalStyleLines = 0;
  const fileHits: TokenHit[] = [];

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
      fileHits.push({
        line: lineNum,
        sample: hits[0] ?? "",
        trimmed,
      });
    }
  }

  if (fileHits.length === 0) {
    return { findings: [], totalStyleLines, occurrenceCount: 0 };
  }

  const first = fileHits[0];
  if (!first) {
    return { findings: [], totalStyleLines, occurrenceCount: 0 };
  }

  if (fileHits.length === 1) {
    return {
      findings: [
        {
          id: "DES-01",
          fingerprint: createFindingFingerprint({
            id: "DES-01",
            collector: "design-tokens",
            file: relFile,
            detail: "hardcoded-tokens-file",
          }),
          pillar: "DESIGN",
          tier: "T2",
          severity: "medium",
          title: `Hardcoded design value "${first.sample}" in ${relFile}:${first.line}`,
          plainSummary: `Observed: hardcoded color/spacing value "${first.sample}" at ${relFile}:${first.line}. Impact: bypasses shared design tokens and increases theme drift.`,
          evidence: {
            file: relFile,
            line: first.line,
            snippet: first.trimmed.slice(0, 140),
          },
          autoFixable: false,
          repairHint: `Replace hardcoded "${first.sample}" at ${relFile}:${first.line} with a CSS custom property or theme token.`,
          collector: "design-tokens",
        },
      ],
      totalStyleLines,
      occurrenceCount: 1,
    };
  }

  const allLines = fileHits.map((hit) => hit.line);
  const linePreview =
    allLines.length <= 6
      ? allLines.join(", ")
      : `${allLines.slice(0, 6).join(", ")} +${allLines.length - 6} more`;
  const uniqueSamples = [...new Set(fileHits.map((hit) => hit.sample))]
    .slice(0, 5)
    .join(", ");
  const lineDetailList = fileHits
    .map((hit) => `L${hit.line}:${hit.sample}`)
    .join(", ");

  return {
    findings: [
      {
        id: "DES-01",
        fingerprint: createFindingFingerprint({
          id: "DES-01",
          collector: "design-tokens",
          file: relFile,
          detail: "hardcoded-tokens-file",
        }),
        pillar: "DESIGN",
        tier: "T2",
        severity: "medium",
        title: `Hardcoded design tokens in ${relFile} (${fileHits.length} occurrences: lines ${linePreview})`,
        plainSummary: `Observed: ${fileHits.length} hardcoded design value(s) in ${relFile} (samples: ${uniqueSamples}; lines: ${allLines.join(", ")}). Impact: bypasses shared design tokens and makes theme changes harder.`,
        evidence: {
          file: relFile,
          line: first.line,
          snippet: lineDetailList,
        },
        autoFixable: false,
        repairHint: `Replace the ${fileHits.length} hardcoded value(s) in ${relFile} (first at line ${first.line}) with CSS custom properties or theme tokens.`,
        collector: "design-tokens",
      },
    ],
    totalStyleLines,
    occurrenceCount: fileHits.length,
  };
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
      let totalOccurrences = 0;

      for (const relFile of files) {
        if (
          relFile.startsWith("test/") ||
          relFile.startsWith("tests/") ||
          relFile.includes("/test/") ||
          relFile.includes("/tests/")
        ) {
          continue;
        }
        const content = await readFile(
          path.resolve(ctx.rootDir, relFile),
          "utf8",
        );
        const scanned = scanDesignTokens(relFile, content);
        allFindings.push(...scanned.findings);
        totalStyleLines += scanned.totalStyleLines;
        totalOccurrences += scanned.occurrenceCount;
      }

      if (ctx.config.mode !== "strict" && totalStyleLines > 0) {
        const leakRatio = totalOccurrences / totalStyleLines;
        if (leakRatio < 0.03) {
          return [];
        }
      }

      return allFindings;
    },
  };
}
