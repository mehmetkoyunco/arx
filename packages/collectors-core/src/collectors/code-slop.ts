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
import { classifyEmptyCatch } from "./code-catch-classifier.js";

const TODO_COMMENT_REGEX = /\b(?:TODO|FIXME)\b/;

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
