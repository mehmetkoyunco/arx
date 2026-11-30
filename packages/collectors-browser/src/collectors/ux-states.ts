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
const INTERACTIVE_HTML_TAGS = new Set([
  "button",
  "a",
  "input",
  "select",
  "textarea",
  "summary",
]);
const PROPAGATION_ONLY_METHODS = new Set([
  "stopPropagation",
  "stopImmediatePropagation",
  "preventDefault",
]);

function unwrapParens(expr: ts.Expression): ts.Expression {
  let current = expr;
  while (ts.isParenthesizedExpression(current)) {
    current = current.expression;
  }
  return current;
}

function isPropagationOnlyCall(expr: ts.Expression): boolean {
  const clean = unwrapParens(expr);
  if (!ts.isCallExpression(clean)) {
    return false;
  }
  if (!ts.isPropertyAccessExpression(clean.expression)) {
    return false;
  }
  return PROPAGATION_ONLY_METHODS.has(clean.expression.name.text);
}

function isStopPropagationOnlyHandler(attr: ts.JsxAttribute): boolean {
  if (!attr.initializer || !ts.isJsxExpression(attr.initializer)) {
    return false;
  }
  const expr = attr.initializer.expression;
  if (!expr) {
    return false;
  }
  const clean = unwrapParens(expr);
  if (!ts.isArrowFunction(clean) && !ts.isFunctionExpression(clean)) {
    return false;
  }

  if (ts.isBlock(clean.body)) {
    if (clean.body.statements.length === 0) {
      return false;
    }
    return clean.body.statements.every(
      (stmt) =>
        ts.isExpressionStatement(stmt) &&
        isPropagationOnlyCall(stmt.expression),
    );
  }

  return isPropagationOnlyCall(clean.body);
}

function containsInteractiveDescendant(
  children: ts.NodeArray<ts.JsxChild>,
  sourceFile: ts.SourceFile,
): boolean {
  let found = false;

  function search(node: ts.Node): void {
    if (found) {
      return;
    }
    if (ts.isJsxOpeningLikeElement(node)) {
      const rawTag = node.tagName.getText(sourceFile);
      const lowerTag = rawTag.toLowerCase();
      if (
        INTERACTIVE_HTML_TAGS.has(lowerTag) ||
        /(?:Button|Link)$/.test(rawTag)
      ) {
        found = true;
        return;
      }
      for (const prop of node.attributes.properties) {
        if (
          ts.isJsxAttribute(prop) &&
          ts.isIdentifier(prop.name) &&
          prop.name.text === "role" &&
          prop.initializer &&
          ts.isStringLiteral(prop.initializer) &&
          (prop.initializer.text === "button" ||
            prop.initializer.text === "link")
        ) {
          found = true;
          return;
        }
      }
    }
    ts.forEachChild(node, search);
  }

  for (const child of children) {
    search(child);
    if (found) {
      return true;
    }
  }
  return false;
}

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

  function inspectJsxControl(
    opening: ts.JsxOpeningLikeElement,
    children?: ts.NodeArray<ts.JsxChild>,
  ): void {
    const tagName = opening.tagName.getText(sourceFile).toLowerCase();
    if (!NON_INTERACTIVE_TAGS.has(tagName)) {
      return;
    }

    const attrs = new Map<string, ts.JsxAttribute>();
    for (const prop of opening.attributes.properties) {
      if (ts.isJsxAttribute(prop) && ts.isIdentifier(prop.name)) {
        attrs.set(prop.name.text, prop);
      }
    }

    const onClickAttr = attrs.get("onClick");
    if (!onClickAttr) {
      return;
    }

    if (isStopPropagationOnlyHandler(onClickAttr)) {
      return;
    }

    const hasRole = attrs.has("role");
    const hasTabIndex = attrs.has("tabIndex");
    const hasKeyboard =
      attrs.has("onKeyDown") || attrs.has("onKeyUp") || attrs.has("onKeyPress");

    if (hasRole && hasTabIndex && hasKeyboard) {
      return;
    }

    const pos = sourceFile.getLineAndCharacterOfPosition(
      opening.getStart(sourceFile),
    );
    const line = pos.line + 1;
    if (isSuppressedAtLine(lines, line, "UX-02")) {
      return;
    }

    const missingParts: string[] = [];
    if (!hasRole) {
      missingParts.push('role="button"');
    }
    if (!hasTabIndex) {
      missingParts.push("tabIndex={0}");
    }
    if (!hasKeyboard) {
      missingParts.push("keyboard handler (onKeyDown/onKeyUp)");
    }
    const missingLabel = missingParts.join(", ");
    const hasInteractiveChild = children
      ? containsInteractiveDescendant(children, sourceFile)
      : false;

    const repairHint = hasInteractiveChild
      ? `Avoid wrapping interactive child controls inside a <button> (nested buttons break a11y). At ${relFile}:${line}, move the card/row action to a dedicated sibling <button> or keep only child button handlers.`
      : `Prefer replacing <${tagName}> with a native <button type="button"> at ${relFile}:${line}, or add all missing semantics: ${missingLabel}.`;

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
      title: `Clickable non-interactive <${tagName}> missing ${missingLabel}`,
      plainSummary: `Observed: <${tagName}> handles onClick at ${relFile}:${line} without ${missingLabel}. Impact: keyboard and screen-reader users cannot focus or activate this control with Tab/Enter/Space.`,
      evidence: {
        file: relFile,
        line,
        snippet: lines[line - 1]?.trim().slice(0, 140),
      },
      autoFixable: false,
      repairHint,
      collector: "ux-static",
    });
  }

  function visit(node: ts.Node): void {
    if (ts.isJsxElement(node)) {
      inspectJsxControl(node.openingElement, node.children);
    } else if (ts.isJsxSelfClosingElement(node)) {
      inspectJsxControl(node);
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
      plainSummary: `Observed: ${relFile} calls an async data loader without explicit ${missing} UI state. Impact: users see blank or unresponsive screens during network delays/failures.`,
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
        findings.push(...scanUxStaticAst(relFile, content));
      }
      return findings;
    },
  };
}
