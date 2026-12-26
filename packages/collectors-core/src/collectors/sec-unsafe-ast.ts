import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  type CollectorPlugin,
  createFindingFingerprint,
  type MetricFinding,
  noteNonProductionFinding,
} from "@arx-hq/contracts";
import ts from "typescript";
import {
  isSuppressedAtLine,
  TS_JS_EXTENSIONS,
  walkFiles,
} from "../utils/files.js";

const CORS_SIBLING_KEYS = new Set([
  "credentials",
  "methods",
  "allowedHeaders",
  "exposedHeaders",
  "maxAge",
  "preflightContinue",
  "optionsSuccessStatus",
]);

function getPropertyNameText(name: ts.PropertyName): string | null {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name)) {
    return name.text;
  }
  return null;
}

function isWildcardString(node: ts.Expression): boolean {
  return ts.isStringLiteral(node) && node.text.trim() === "*";
}

function isCorsObjectLiteral(node: ts.ObjectLiteralExpression): boolean {
  const parent = node.parent;
  if (
    ts.isCallExpression(parent) &&
    ts.isIdentifier(parent.expression) &&
    parent.expression.text.toLowerCase().includes("cors")
  ) {
    return true;
  }

  for (const prop of node.properties) {
    if (ts.isPropertyAssignment(prop)) {
      const key = getPropertyNameText(prop.name);
      if (key && CORS_SIBLING_KEYS.has(key)) {
        return true;
      }
    }
  }
  return false;
}

export function scanUnsafeAstPatterns(
  relFile: string,
  content: string,
): MetricFinding[] {
  const findings: MetricFinding[] = [];
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const scriptKind =
    relFile.endsWith(".tsx") || relFile.endsWith(".jsx")
      ? ts.ScriptKind.TSX
      : ts.ScriptKind.TS;

  const sourceFile = ts.createSourceFile(
    relFile,
    content,
    ts.ScriptTarget.Latest,
    true,
    scriptKind,
  );

  function addFinding(
    id: "SEC-06" | "SEC-08",
    severity: "blocker" | "high",
    node: ts.Node,
    detail: string,
    title: string,
    plainSummary: string,
    repairHint: string,
  ): void {
    const pos = sourceFile.getLineAndCharacterOfPosition(
      node.getStart(sourceFile),
    );
    const line = pos.line + 1;
    const column = pos.character + 1;

    if (isSuppressedAtLine(lines, line, id)) {
      return;
    }

    const snippet = lines[line - 1]?.trim();
    findings.push({
      id,
      fingerprint: createFindingFingerprint({
        id,
        collector: "sec-unsafe-ast",
        file: relFile,
        line,
        detail,
      }),
      pillar: "SEC",
      tier: "T2",
      severity,
      title,
      plainSummary,
      evidence: {
        file: relFile,
        line,
        column,
        ...(snippet ? { snippet } : {}),
      },
      autoFixable: false,
      repairHint,
      collector: "sec-unsafe-ast",
    });
  }

  function visit(node: ts.Node): void {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "eval"
    ) {
      addFinding(
        "SEC-06",
        "blocker",
        node,
        "eval-call",
        `Unsafe eval() call in ${relFile}`,
        "Dynamic eval() execution enables arbitrary code injection.",
        "Remove eval() and replace it with safe structured parsing or explicit logic.",
      );
    }

    if (
      ts.isNewExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "Function"
    ) {
      addFinding(
        "SEC-06",
        "blocker",
        node,
        "new-function",
        `Unsafe new Function() constructor in ${relFile}`,
        "Dynamic Function() construction enables arbitrary code injection.",
        "Replace new Function() with deterministic static logic or a safe parser.",
      );
    }

    if (
      ts.isJsxAttribute(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === "dangerouslySetInnerHTML"
    ) {
      addFinding(
        "SEC-06",
        "blocker",
        node,
        "dangerously-set-inner-html",
        `Unsafe dangerouslySetInnerHTML usage in ${relFile}`,
        "Injecting raw HTML risks Cross-Site Scripting (XSS) attacks.",
        "Render structured JSX elements instead of dangerouslySetInnerHTML, or sanitize strictly and document with arx-ignore.",
      );
    }

    if (ts.isPropertyAssignment(node)) {
      const key = getPropertyNameText(node.name);
      if (
        key &&
        key.toLowerCase() === "access-control-allow-origin" &&
        isWildcardString(node.initializer)
      ) {
        addFinding(
          "SEC-08",
          "high",
          node,
          "cors-wildcard-header",
          `Wildcard CORS header (*) in ${relFile}`,
          'Setting Access-Control-Allow-Origin to "*" allows any origin to access your endpoint.',
          "Restrict Access-Control-Allow-Origin to an explicit allowlist of trusted origins.",
        );
      } else if (
        key === "origin" &&
        isWildcardString(node.initializer) &&
        ts.isObjectLiteralExpression(node.parent) &&
        isCorsObjectLiteral(node.parent)
      ) {
        addFinding(
          "SEC-08",
          "high",
          node,
          "cors-wildcard-origin",
          `Wildcard CORS origin ("*") in ${relFile}`,
          'Configuring CORS with origin: "*" permits unrestricted cross-origin access.',
          "Specify explicit trusted origin(s) instead of wildcard '*'.",
        );
      }
    }

    if (
      ts.isCallExpression(node) &&
      node.arguments.length >= 2 &&
      ts.isPropertyAccessExpression(node.expression) &&
      (node.expression.name.text === "setHeader" ||
        node.expression.name.text === "header")
    ) {
      const first = node.arguments[0];
      const second = node.arguments[1];
      if (
        first &&
        second &&
        ts.isStringLiteral(first) &&
        first.text.toLowerCase() === "access-control-allow-origin" &&
        isWildcardString(second)
      ) {
        addFinding(
          "SEC-08",
          "high",
          node,
          "cors-wildcard-setheader",
          `Wildcard CORS header set via ${node.expression.name.text}() in ${relFile}`,
          'Setting Access-Control-Allow-Origin to "*" exposes endpoints to arbitrary web origins.',
          "Restrict Access-Control-Allow-Origin to explicit trusted origins.",
        );
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return findings.map(noteNonProductionFinding);
}

export function createSecUnsafeAstCollector(): CollectorPlugin {
  return {
    name: "sec-unsafe-ast",
    pillar: "SEC",
    tier: "T2",
    supportedStacks: ["ts-node", "nextjs", "vite", "*"],
    async detect(ctx) {
      const files = await walkFiles({
        rootDir: ctx.rootDir,
        ignorePaths: ctx.config.ignorePaths,
        extensions: TS_JS_EXTENSIONS,
      });
      return files.length > 0;
    },
    async run(ctx) {
      const files = await walkFiles({
        rootDir: ctx.rootDir,
        ignorePaths: ctx.config.ignorePaths,
        extensions: TS_JS_EXTENSIONS,
      });
      const findings: MetricFinding[] = [];

      for (const relFile of files) {
        if (relFile.endsWith(".d.ts")) {
          continue;
        }
        const content = await readFile(
          path.resolve(ctx.rootDir, relFile),
          "utf8",
        );
        findings.push(...scanUnsafeAstPatterns(relFile, content));
      }

      return findings;
    },
  };
}
