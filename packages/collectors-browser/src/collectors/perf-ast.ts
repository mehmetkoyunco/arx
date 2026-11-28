import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  type CollectorPlugin,
  createFindingFingerprint,
  type MetricFinding,
} from "@arx-hq/contracts";
import ts from "typescript";
import { isSuppressedAtLine, walkProjectFiles } from "../utils/walk.js";

const CODE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs"]);
const IO_QUERY_METHODS = new Set([
  "fetch",
  "query",
  "findUnique",
  "findFirst",
  "findMany",
  "execute",
]);

function isLoopNode(node: ts.Node): boolean {
  return (
    ts.isForStatement(node) ||
    ts.isForInStatement(node) ||
    ts.isForOfStatement(node) ||
    ts.isWhileStatement(node) ||
    ts.isDoStatement(node)
  );
}

function getCalleeMethodName(expr: ts.Expression): string | null {
  if (ts.isIdentifier(expr)) {
    return expr.text;
  }
  if (ts.isPropertyAccessExpression(expr)) {
    return expr.name.text;
  }
  return null;
}

export function scanPerfAstPatterns(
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
    relFile.endsWith(".tsx") || relFile.endsWith(".jsx")
      ? ts.ScriptKind.TSX
      : ts.ScriptKind.TS,
  );

  let hasClearInterval = false;
  let hasRemoveEventListener = false;
  let hasAbortController = false;
  const setIntervalLines: number[] = [];
  const addEventListenerLines: number[] = [];

  function visit(node: ts.Node, loopDepth: number): void {
    const nextDepth = isLoopNode(node) ? loopDepth + 1 : loopDepth;

    if (
      loopDepth > 0 &&
      ts.isAwaitExpression(node) &&
      ts.isCallExpression(node.expression)
    ) {
      const method = getCalleeMethodName(node.expression.expression);
      if (method && IO_QUERY_METHODS.has(method)) {
        const pos = sourceFile.getLineAndCharacterOfPosition(
          node.getStart(sourceFile),
        );
        const line = pos.line + 1;
        if (!isSuppressedAtLine(lines, line, "PERF-04")) {
          findings.push({
            id: "PERF-04",
            fingerprint: createFindingFingerprint({
              id: "PERF-04",
              collector: "perf-ast",
              file: relFile,
              line,
              detail: `n-plus-one:${method}`,
            }),
            pillar: "PERF",
            tier: "T2",
            severity: "high",
            title: `Potential N+1 async ${method}() inside loop at ${relFile}:${line}`,
            plainSummary: `Calling await ${method}() inside a loop can cause slow N+1 database or network bottlenecks.`,
            evidence: {
              file: relFile,
              line,
              snippet: lines[line - 1]?.trim().slice(0, 140),
            },
            autoFixable: false,
            repairHint: `Batch queries or execute independent requests in parallel with Promise.all() at ${relFile}:${line}.`,
            collector: "perf-ast",
          });
        }
      }
    }

    if (ts.isCallExpression(node)) {
      const method = getCalleeMethodName(node.expression);

      if (method === "findMany") {
        const arg = node.arguments[0];
        let hasLimit = false;
        if (arg && ts.isObjectLiteralExpression(arg)) {
          hasLimit = arg.properties.some(
            (prop) =>
              ts.isPropertyAssignment(prop) &&
              ts.isIdentifier(prop.name) &&
              (prop.name.text === "take" || prop.name.text === "limit"),
          );
        }
        if (!hasLimit) {
          const pos = sourceFile.getLineAndCharacterOfPosition(
            node.getStart(sourceFile),
          );
          const line = pos.line + 1;
          if (!isSuppressedAtLine(lines, line, "PERF-04")) {
            findings.push({
              id: "PERF-04",
              fingerprint: createFindingFingerprint({
                id: "PERF-04",
                collector: "perf-ast",
                file: relFile,
                line,
                detail: "unbounded-findMany",
              }),
              pillar: "PERF",
              tier: "T2",
              severity: "high",
              title: `Unbounded findMany() query without take/limit at ${relFile}:${line}`,
              plainSummary: `Fetching an unbounded list with findMany() risks memory exhaustion as tables grow.`,
              evidence: {
                file: relFile,
                line,
                snippet: lines[line - 1]?.trim().slice(0, 140),
              },
              autoFixable: false,
              repairHint: `Pass an explicit \`take\` or \`limit\` pagination bound to findMany() at ${relFile}:${line}.`,
              collector: "perf-ast",
            });
          }
        }
      }

      if (method === "setInterval") {
        const pos = sourceFile.getLineAndCharacterOfPosition(
          node.getStart(sourceFile),
        );
        setIntervalLines.push(pos.line + 1);
      } else if (method === "clearInterval") {
        hasClearInterval = true;
      } else if (method === "addEventListener") {
        const optionsArg = node.arguments[2];
        const hasOnceOrSignal =
          optionsArg !== undefined &&
          ts.isObjectLiteralExpression(optionsArg) &&
          optionsArg.properties.some(
            (prop) =>
              ts.isPropertyAssignment(prop) &&
              ts.isIdentifier(prop.name) &&
              (prop.name.text === "once" || prop.name.text === "signal"),
          );
        if (!hasOnceOrSignal) {
          const pos = sourceFile.getLineAndCharacterOfPosition(
            node.getStart(sourceFile),
          );
          addEventListenerLines.push(pos.line + 1);
        }
      } else if (method === "removeEventListener") {
        hasRemoveEventListener = true;
      }
    }

    if (ts.isIdentifier(node) && node.text === "AbortController") {
      hasAbortController = true;
    }

    ts.forEachChild(node, (child) => visit(child, nextDepth));
  }

  visit(sourceFile, 0);

  if (!hasClearInterval) {
    for (const line of setIntervalLines) {
      if (isSuppressedAtLine(lines, line, "PERF-05")) {
        continue;
      }
      findings.push({
        id: "PERF-05",
        fingerprint: createFindingFingerprint({
          id: "PERF-05",
          collector: "perf-ast",
          file: relFile,
          line,
          detail: "uncleaned-setInterval",
        }),
        pillar: "PERF",
        tier: "T2",
        severity: "medium",
        title: `setInterval() without clearInterval() cleanup at ${relFile}:${line}`,
        plainSummary: `A repeating timer is started in ${relFile}:${line} with no clearInterval() cleanup, risking memory leaks.`,
        evidence: { file: relFile, line, snippet: lines[line - 1]?.trim() },
        autoFixable: false,
        repairHint: `Store the interval ID and call clearInterval() during unmount/shutdown in ${relFile}.`,
        collector: "perf-ast",
      });
    }
  }

  if (!hasRemoveEventListener && !hasAbortController) {
    for (const line of addEventListenerLines) {
      if (isSuppressedAtLine(lines, line, "PERF-05")) {
        continue;
      }
      findings.push({
        id: "PERF-05",
        fingerprint: createFindingFingerprint({
          id: "PERF-05",
          collector: "perf-ast",
          file: relFile,
          line,
          detail: "uncleaned-addEventListener",
        }),
        pillar: "PERF",
        tier: "T2",
        severity: "medium",
        title: `addEventListener() without cleanup at ${relFile}:${line}`,
        plainSummary: `Event listener registered in ${relFile}:${line} is never removed, risking memory leaks.`,
        evidence: { file: relFile, line, snippet: lines[line - 1]?.trim() },
        autoFixable: false,
        repairHint: `Pair addEventListener() with removeEventListener(), AbortController signal, or { once: true }.`,
        collector: "perf-ast",
      });
    }
  }

  return findings;
}

export function createPerfAstCollector(): CollectorPlugin {
  return {
    name: "perf-ast",
    pillar: "PERF",
    tier: "T2",
    supportedStacks: ["ts-node", "nextjs", "vite", "react", "backend-api"],
    async detect(ctx) {
      const files = await walkProjectFiles({
        rootDir: ctx.rootDir,
        ignorePaths: ctx.config.ignorePaths,
        extensions: CODE_EXTENSIONS,
      });
      return files.length > 0;
    },
    async run(ctx) {
      const files = await walkProjectFiles({
        rootDir: ctx.rootDir,
        ignorePaths: ctx.config.ignorePaths,
        extensions: CODE_EXTENSIONS,
      });
      const findings: MetricFinding[] = [];
      for (const relFile of files) {
        if (
          relFile.endsWith(".d.ts") ||
          relFile.includes("/test/") ||
          relFile.includes("/tests/") ||
          /\.test\.[a-z]+$/.test(relFile)
        ) {
          continue;
        }
        const content = await readFile(
          path.resolve(ctx.rootDir, relFile),
          "utf8",
        );
        findings.push(...scanPerfAstPatterns(relFile, content));
      }
      return findings;
    },
  };
}
