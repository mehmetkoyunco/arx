import ts from "typescript";

export interface EmptyCatchClassification {
  readonly severity: "high" | "medium";
  readonly kind: string;
  readonly label: string;
  readonly impact: string;
}

const CRITICAL_TRY_PATH_REGEX =
  /\b(?:writeFile|writeFileSync|appendFile|appendFileSync|save|insert|update|delete|drop|query|exec|prepare|run|commit|transaction|fetch|post|put|patch|send|json|writeHead|setHeader|auth|verify|sign|charge|pay|encrypt|decrypt)\s*\(/i;

const DB_OR_STATE_FRESHNESS_REGEX =
  /\b(?:db|store|sqlite|prisma|drizzle|supabase|postgres|sql|query|prepare|select|insert|update|delete|drop|commit|rollback|transaction|poll|refresh|sync|snapshot|broadcast|notify|fetch|post|put|patch|send|writeHead|setHeader|auth|verify|sign|charge|pay|encrypt|decrypt)\b/i;

const DIAGNOSTIC_LOG_FILE_WRITE_REGEX =
  /\b(?:appendFile(?:Sync)?|writeFile(?:Sync)?|mkdir(?:Sync)?|rename(?:Sync)?|truncate(?:Sync)?|(?:stderr|stdout)\.write)\s*\(/i;

const CONSOLE_LOG_CALL_REGEX = /\bconsole\.(?:log|warn|error|debug|info)\s*\(/i;

const NON_LOG_SAVE_CALL_REGEX =
  /\b(?:save|persist|store|create)[A-Za-z0-9_]*\s*\(/i;

const BEST_EFFORT_TRY_PATH_REGEX =
  /\b(?:stat(?:Sync)?|lstat(?:Sync)?|access(?:Sync)?|exists(?:Sync)?|unlink(?:Sync)?|rm(?:Sync)?|rmdir(?:Sync)?|close[A-Za-z0-9_]*|destroy[A-Za-z0-9_]*|end|kill|open[A-Za-z0-9_]*|launch[A-Za-z0-9_]*|spawn[A-Za-z0-9_]*|execFile[A-Za-z0-9_]*|focus|blur|scrollIntoView|clipboard|localStorage|sessionStorage|JSON\.parse)\b/i;

const FALSE_SUCCESS_AFTER_TRY_REGEX =
  /return\s+(?:true|\{[^}]*(?:ok\s*:\s*true|saved\s*:\s*true|success\s*:\s*true))|status\(\s*20\d\s*\)|["'](?:saved|ok|success)["']/i;

const DIAGNOSTIC_LOG_TOKENS = new Set([
  "log",
  "logs",
  "logger",
  "logging",
  "stderr",
  "stdout",
  "telemetry",
  "diagnostic",
  "diagnostics",
]);

const COMMENT_FREE_PRINTER = ts.createPrinter({ removeComments: true });

function hasDiagnosticLogSignal(text: string): boolean {
  const tokens = text
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/);
  return tokens.some((token) => DIAGNOSTIC_LOG_TOKENS.has(token));
}

function getEnclosingCatchContext(
  tryStmt: ts.TryStatement,
  sourceFile: ts.SourceFile,
): {
  readonly insideOuterCatch: boolean;
  readonly enclosingFunctionName: string;
} {
  let insideOuterCatch = false;
  let current: ts.Node | undefined = tryStmt.parent;
  while (current) {
    if (ts.isCatchClause(current)) {
      insideOuterCatch = true;
    }
    if (
      ts.isFunctionDeclaration(current) ||
      ts.isMethodDeclaration(current) ||
      ts.isFunctionExpression(current)
    ) {
      return {
        insideOuterCatch,
        enclosingFunctionName: current.name?.getText(sourceFile) ?? "",
      };
    }
    if (ts.isArrowFunction(current)) {
      const name = ts.isVariableDeclaration(current.parent)
        ? current.parent.name.getText(sourceFile)
        : "";
      return { insideOuterCatch, enclosingFunctionName: name };
    }
    current = current.parent;
  }
  return { insideOuterCatch, enclosingFunctionName: "" };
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

export function classifyEmptyCatch(
  catchNode: ts.CatchClause,
  sourceFile: ts.SourceFile,
): EmptyCatchClassification {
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

  const tryText = COMMENT_FREE_PRINTER.printNode(
    ts.EmitHint.Unspecified,
    parent.tryBlock,
    sourceFile,
  );
  const afterText = getStatementsAfterTry(parent, sourceFile);
  const enclosing = getEnclosingCatchContext(parent, sourceFile);
  const hasDbOrStateFreshness = DB_OR_STATE_FRESHNESS_REGEX.test(tryText);
  const hasCriticalOp = CRITICAL_TRY_PATH_REGEX.test(tryText);
  const hasFalseSuccessAfter = FALSE_SUCCESS_AFTER_TRY_REGEX.test(afterText);
  const hasBestEffortOp = BEST_EFFORT_TRY_PATH_REGEX.test(tryText);
  const hasDiagnosticWrite =
    DIAGNOSTIC_LOG_FILE_WRITE_REGEX.test(tryText) ||
    (parent.tryBlock.statements.length === 1 &&
      CONSOLE_LOG_CALL_REGEX.test(tryText));
  const hasLogContext =
    hasDiagnosticLogSignal(tryText) ||
    hasDiagnosticLogSignal(enclosing.enclosingFunctionName) ||
    enclosing.insideOuterCatch;
  const isDiagnosticLogSink =
    parent.tryBlock.statements.length <= 4 &&
    hasDiagnosticWrite &&
    hasLogContext &&
    !hasDbOrStateFreshness &&
    !NON_LOG_SAVE_CALL_REGEX.test(tryText) &&
    !hasFalseSuccessAfter;

  if (isDiagnosticLogSink) {
    return {
      severity: "medium",
      kind: "empty-catch-log-sink",
      label: "Empty catch swallows diagnostic/log write error",
      impact:
        "Diagnostic log output may be dropped if writing fails, while primary application flow continues.",
    };
  }

  if (hasDbOrStateFreshness || hasCriticalOp || hasFalseSuccessAfter) {
    return {
      severity: "high",
      kind: "empty-catch-critical-path",
      label: "Empty catch swallows database/state/UI data error",
      impact:
        "Failures during normal operation can silently lose writes or hide stale user-visible data.",
    };
  }

  if (hasBestEffortOp) {
    return {
      severity: "medium",
      kind: "empty-catch-fallback",
      label: "Empty catch swallows best-effort/cleanup error",
      impact:
        "Lower risk than database/state failures, but still hides unexpected exceptions on cleanup/probe/launch fallback paths.",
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
