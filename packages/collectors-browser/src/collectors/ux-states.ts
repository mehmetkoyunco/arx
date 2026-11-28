import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  type CollectorPlugin,
  createFindingFingerprint,
  type MetricFinding,
} from "@arx-hq/contracts";
import ts from "typescript";
import { isSuppressedAtLine, walkProjectFiles } from "../utils/walk.js";

const JSX_EXTENSIONS = new Set([".tsx", ".jsx"]);
const NON_INTERACTIVE_TAGS = new Set(["div", "span", "p", "li", "section"]);

export function scanUxStaticAst(
  relFile: string,
  content: string,
): MetricFinding[] {
  const findings: MetricFinding[] = [];
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const sourceFile = ts.createSourceFile(
    relFile,
    content,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );

  let fetchesData = false;
  let hasLoadingState = false;
  let hasErrorState = false;

  function visit(node: ts.Node): void {
    if (ts.isJsxOpeningLikeElement(node)) {
      const tagName = node.tagName.getText(sourceFile).toLowerCase();
      if (NON_INTERACTIVE_TAGS.has(tagName)) {
        const attrNames = new Set<string>();
        for (const prop of node.attributes.properties) {
          if (ts.isJsxAttribute(prop) && ts.isIdentifier(prop.name)) {
            attrNames.add(prop.name.text);
          }
        }
        if (
          attrNames.has("onClick") &&
          !attrNames.has("role") &&
          !attrNames.has("tabIndex")
        ) {
          const pos = sourceFile.getLineAndCharacterOfPosition(
            node.getStart(sourceFile),
          );
          const line = pos.line + 1;
          if (!isSuppressedAtLine(lines, line, "UX-02")) {
            findings.push({
              id: "UX-02",
              fingerprint: createFindingFingerprint({
                id: "UX-02",
                collector: "ux-static",
                file: relFile,
                line,
                detail: `non-interactive-click:${tagName}`,
              }),
              pillar: "UX_A11Y",
              tier: "T2",
              severity: "high",
              title: `Clickable non-interactive <${tagName}> without keyboard support`,
              plainSummary: `A <${tagName}> element handles clicks in ${relFile}:${line} without keyboard/ARIA accessibility.`,
              evidence: {
                file: relFile,
                line,
                snippet: lines[line - 1]?.trim().slice(0, 140),
              },
              autoFixable: false,
              repairHint: `Use a native <button type="button"> or add role="button", tabIndex={0}, and onKeyDown at ${relFile}:${line}.`,
              collector: "ux-static",
            });
          }
        }
      }
    }

    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText(sourceFile);
      if (
        callee === "fetch" ||
        callee.endsWith(".fetch") ||
        callee === "useQuery" ||
        callee === "useSWR"
      ) {
        fetchesData = true;
      }
    }

    if (ts.isIdentifier(node)) {
      const lower = node.text.toLowerCase();
      if (
        lower.includes("loading") ||
        lower.includes("ispending") ||
        lower.includes("skeleton") ||
        lower.includes("suspense")
      ) {
        hasLoadingState = true;
      }
      if (lower.includes("error") || lower.includes("iserror")) {
        hasErrorState = true;
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);

  if (
    fetchesData &&
    (!hasLoadingState || !hasErrorState) &&
    !isSuppressedAtLine(lines, 1, "UX-06")
  ) {
    const missing = [
      ...(!hasLoadingState ? ["loading"] : []),
      ...(!hasErrorState ? ["error"] : []),
    ].join(" and ");

    findings.push({
      id: "UX-06",
      fingerprint: createFindingFingerprint({
        id: "UX-06",
        collector: "ux-static",
        file: relFile,
        detail: `missing-ux-states:${missing}`,
      }),
      pillar: "UX_A11Y",
      tier: "T2",
      severity: "medium",
      title: `Async view missing ${missing} state in ${relFile}`,
      plainSummary: `${relFile} fetches data without handling ${missing} UI state(s), leaving users with blank or broken screens.`,
      evidence: { file: relFile, line: 1 },
      autoFixable: false,
      repairHint: `Add explicit ${missing} UI state handling in ${relFile}.`,
      collector: "ux-static",
    });
  }

  return findings;
}

export function createUxStaticCollector(): CollectorPlugin {
  return {
    name: "ux-static",
    pillar: "UX_A11Y",
    tier: "T2",
    supportedStacks: ["nextjs", "vite", "react", "web"],
    async detect(ctx) {
      const files = await walkProjectFiles({
        rootDir: ctx.rootDir,
        ignorePaths: ctx.config.ignorePaths,
        extensions: JSX_EXTENSIONS,
      });
      return files.length > 0;
    },
    async run(ctx) {
      const files = await walkProjectFiles({
        rootDir: ctx.rootDir,
        ignorePaths: ctx.config.ignorePaths,
        extensions: JSX_EXTENSIONS,
      });
      const findings: MetricFinding[] = [];
      for (const relFile of files) {
        if (relFile.includes("/test/") || relFile.includes("/tests/")) {
          continue;
        }
        const content = await readFile(
          path.resolve(ctx.rootDir, relFile),
          "utf8",
        );
        findings.push(...scanUxStaticAst(relFile, content));
      }
      return findings;
    },
  };
}
