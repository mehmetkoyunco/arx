import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  type CollectorPlugin,
  createFindingFingerprint,
  type MetricFinding,
} from "@arx-hq/contracts";
import ts from "typescript";
import {
  isSuppressedAtLine,
  TS_JS_EXTENSIONS,
  toPosixPath,
  walkFiles,
} from "../utils/files.js";

const TODO_COMMENT_REGEX = /\b(?:TODO|FIXME)\b/;

const CRITICAL_TRY_PATH_REGEX =
  /\b(?:writeFile|writeFileSync|appendFile|appendFileSync|save|insert|update|delete|drop|query|exec|prepare|run|commit|transaction|fetch|post|put|patch|send|json|writeHead|setHeader|auth|verify|sign|charge|pay|encrypt|decrypt)\s*\(/i;

const BEST_EFFORT_TRY_PATH_REGEX =
  /\b(?:stat(?:Sync)?|lstat(?:Sync)?|access(?:Sync)?|exists(?:Sync)?|unlink(?:Sync)?|rm(?:Sync)?|rmdir(?:Sync)?|close[A-Za-z0-9_]*|destroy[A-Za-z0-9_]*|end|kill|open[A-Za-z0-9_]*|launch[A-Za-z0-9_]*|spawn[A-Za-z0-9_]*|execFile[A-Za-z0-9_]*|focus|blur|scrollIntoView|clipboard|localStorage|sessionStorage|JSON\.parse)\b/i;

const FALSE_SUCCESS_AFTER_TRY_REGEX =
  /return\s+(?:true|\{[^}]*(?:ok\s*:\s*true|saved\s*:\s*true|success\s*:\s*true))|status\(\s*20\d\s*\)|["'](?:saved|ok|success)["']/i;

function isTestOrHelperFile(relFile: string): boolean {
  const posix = toPosixPath(relFile);
  return (
    posix.startsWith("test/") ||
    posix.startsWith("tests/") ||
    posix.includes("/test/") ||
    posix.includes("/tests/") ||
    /\.(?:test|spec)\.[a-z]+$/.test(posix)
  );
}

function getStatementsAfterTry(
  tryStmt: ts.TryStatement,
  sourceFile: ts.SourceFile,
): string {
  const parent = tryStmt.parent;
  if (!ts.isBlock(parent) && !ts.isSourceFile(parent)) {
    return "";
  }
  const stmts = parent.statements;
  const idx = stmts.indexOf(tryStmt);
  if (idx === -1 || idx + 1 >= stmts.length) {
    return "";
  }
  return stmts
    .slice(idx + 1, idx + 4)
    .map((stmt) => stmt.getText(sourceFile))
    .join("\n");
}

function classifyEmptyCatch(
  catchNode: ts.CatchClause,
  sourceFile: ts.SourceFile,
): {
  readonly severity: "high" | "medium";
  readonly kind: string;
  readonly label: string;
  readonly impact: string;
} {
  const parent = catchNode.parent;
  if (!ts.isTryStatement(parent)) {
    return {
      severity: "high",
      kind: "empty-catch",
      label: "Empty catch block",
      impact:
        "An empty error handler silently hides unexpected runtime failures.",
    };
  }

  const tryText = parent.tryBlock.getText(sourceFile);
  const afterText = getStatementsAfterTry(parent, sourceFile);
  const hasCriticalOp = CRITICAL_TRY_PATH_REGEX.test(tryText);
  const hasFalseSuccessAfter = FALSE_SUCCESS_AFTER_TRY_REGEX.test(afterText);
  const hasBestEffortOp = BEST_EFFORT_TRY_PATH_REGEX.test(tryText);

  if (hasCriticalOp || hasFalseSuccessAfter) {
    return {
      severity: "high",
      kind: "empty-catch-critical-path",
      label: "Empty catch swallows failure on write/state path",
      impact:
        "Failures during state/persistence/network work can silently lose data or report false success.",
    };
  }

  if (hasBestEffortOp) {
    return {
      severity: "medium",
      kind: "empty-catch-fallback",
      label: "Empty catch swallows best-effort/cleanup error",
      impact:
        "Lower risk than write-path failures, but still hides unexpected exceptions on cleanup/probe/launch fallback paths.",
    };
  }

  return {
    severity: "high",
    kind: "empty-catch",
    label: "Empty catch block",
    impact:
      "An empty error handler silently hides unexpected runtime failures.",
  };
}

export function scanSourceForAiSlop(
  relFile: string,
  content: string,
  maxFileLines: number,
): MetricFinding[] {
  const findings: MetricFinding[] = [];
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const isTestFile = isTestOrHelperFile(relFile);

  if (lines.length > maxFileLines && !isSuppressedAtLine(lines, 1, "CODE-06")) {
    findings.push({
      id: "CODE-06",
      fingerprint: createFindingFingerprint({
        id: "CODE-06",
        collector: "code-ai-slop",
        file: relFile,
        detail: "max-file-lines",
      }),
      pillar: "CODE",
      tier: "T1",
      severity: "medium",
      title: `File exceeds ${maxFileLines}-line budget (${lines.length} lines)`,
      plainSummary: `Observed: ${relFile} is ${lines.length} lines (budget: <= ${maxFileLines}). Impact: oversized modules are harder to review and maintain safely.`,
      evidence: { file: relFile, line: maxFileLines + 1 },
      autoFixable: false,
      repairHint: `Split ${relFile} into cohesive modules of ${maxFileLines} lines or fewer.`,
      collector: "code-ai-slop",
    });
  }

  const sourceFile = ts.createSourceFile(
    relFile,
    content,
    ts.ScriptTarget.Latest,
    true,
  );

  function addSlopFinding(
    line: number,
    column: number,
    severity: "high" | "medium",
    kind: string,
    title: string,
    plainSummary: string,
    repairHint: string,
  ): void {
    if (isSuppressedAtLine(lines, line, "CODE-04")) {
      return;
    }
    const snippet = lines[line - 1]?.trim();
    findings.push({
      id: "CODE-04",
      fingerprint: createFindingFingerprint({
        id: "CODE-04",
        collector: "code-ai-slop",
        file: relFile,
        line,
        detail: kind,
      }),
      pillar: "CODE",
      tier: "T1",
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
      collector: "code-ai-slop",
    });
  }

  const seenComments = new Set<number>();

  function inspectCommentRanges(
    ranges: readonly ts.CommentRange[] | undefined,
  ): void {
    if (!ranges) {
      return;
    }
    for (const range of ranges) {
      if (seenComments.has(range.pos)) {
        continue;
      }
      seenComments.add(range.pos);
      const commentText = content.slice(range.pos, range.end);
      if (TODO_COMMENT_REGEX.test(commentText)) {
        const pos = sourceFile.getLineAndCharacterOfPosition(range.pos);
        addSlopFinding(
          pos.line + 1,
          pos.character + 1,
          "medium",
          "todo-marker",
          `Unfinished TODO/FIXME marker in ${relFile}:${pos.line + 1}`,
          `Observed: unresolved TODO/FIXME comment in ${relFile}:${pos.line + 1}. Impact: incomplete work may ship unintentionally.`,
          `Complete the work and remove the TODO/FIXME comment at ${relFile}:${pos.line + 1}.`,
        );
      }
    }
  }

  function visit(node: ts.Node): void {
    inspectCommentRanges(
      ts.getLeadingCommentRanges(content, node.getFullStart()),
    );
    inspectCommentRanges(ts.getTrailingCommentRanges(content, node.getEnd()));

    if (node.kind === ts.SyntaxKind.AnyKeyword) {
      const pos = sourceFile.getLineAndCharacterOfPosition(
        node.getStart(sourceFile),
      );
      if (isTestFile) {
        addSlopFinding(
          pos.line + 1,
          pos.character + 1,
          "medium",
          "explicit-any-test",
          `Explicit "any" type in test helper ${relFile}:${pos.line + 1}`,
          `Observed: explicit "any" in test/helper file ${relFile}:${pos.line + 1}. Impact: weakens test type guarantees (lower production risk than runtime code).`,
          `Replace "any" at ${relFile}:${pos.line + 1} with a concrete test type or "unknown" + narrowing.`,
        );
      } else {
        addSlopFinding(
          pos.line + 1,
          pos.character + 1,
          "high",
          "explicit-any",
          `Explicit "any" type in ${relFile}:${pos.line + 1}`,
          `Observed: explicit "any" in production source ${relFile}:${pos.line + 1}. Impact: disables static type safety on runtime paths.`,
          `Replace "any" at ${relFile}:${pos.line + 1} with a concrete type or "unknown" + narrowing.`,
        );
      }
    }

    if (ts.isCatchClause(node) && node.block.statements.length === 0) {
      const pos = sourceFile.getLineAndCharacterOfPosition(
        node.getStart(sourceFile),
      );
      const classified = classifyEmptyCatch(node, sourceFile);
      addSlopFinding(
        pos.line + 1,
        pos.character + 1,
        classified.severity,
        classified.kind,
        `${classified.label} in ${relFile}:${pos.line + 1}`,
        `Observed: empty catch block at ${relFile}:${pos.line + 1}. Impact: ${classified.impact}`,
        `Handle, log, return a typed fallback, or rethrow the error at ${relFile}:${pos.line + 1} (if intentionally ignored, handle explicitly rather than an empty catch).`,
      );
    }

    ts.forEachChild(node, visit);
  }

  visit(sourceFile);

  return findings;
}

export function createCodeSlopCollector(): CollectorPlugin {
  return {
    name: "code-ai-slop",
    pillar: "CODE",
    tier: "T1",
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
        findings.push(
          ...scanSourceForAiSlop(
            relFile,
            content,
            ctx.config.budgets.maxFileLines,
          ),
        );
      }

      return findings;
    },
  };
}
