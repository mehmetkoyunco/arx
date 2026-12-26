import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  type CollectorPlugin,
  createFindingFingerprint,
  type MetricFinding,
  noteNonProductionFinding,
} from "@arx-hq/contracts";
import ts from "typescript";
import { isSuppressedAtLine, TS_JS_EXT, walkFiles } from "../utils/walk.js";

const API_ROUTE_PATH_REGEX =
  /(?:^|\/)(?:app\/api\/.*\/route|pages\/api\/.*|api\/.*\/route)\.[jt]sx?$/;

const PUBLIC_ROUTE_ALLOWLIST_REGEX =
  /(?:^|\/)(?:health|healthz|ready|status|public|auth|login|logout|signup|register|webhook|webhooks|og|sitemap|robots)(?:\/|\.)/i;

const AUTH_SIGNAL_IDENTIFIERS = new Set([
  "auth",
  "getAuth",
  "getSession",
  "getServerSession",
  "getUser",
  "currentUser",
  "requireAuth",
  "requireUser",
  "requireSession",
  "verifyAuth",
  "verifyToken",
  "verifyJwt",
  "verifySession",
  "authenticate",
  "authorize",
  "checkRole",
  "assertAuthorized",
]);

const HTTP_HANDLER_EXPORTS = new Set(["POST", "PUT", "PATCH", "DELETE", "GET"]);

function hasUseServerDirective(sourceFile: ts.SourceFile): boolean {
  for (const stmt of sourceFile.statements) {
    if (
      ts.isExpressionStatement(stmt) &&
      ts.isStringLiteral(stmt.expression) &&
      stmt.expression.text === "use server"
    ) {
      return true;
    }
    break;
  }
  return false;
}

function subtreeHasAuthCheck(node: ts.Node): boolean {
  let found = false;

  function visit(current: ts.Node): void {
    if (found) {
      return;
    }
    if (ts.isIdentifier(current) && AUTH_SIGNAL_IDENTIFIERS.has(current.text)) {
      found = true;
      return;
    }
    if (
      ts.isStringLiteral(current) &&
      current.text.toLowerCase() === "authorization"
    ) {
      found = true;
      return;
    }
    ts.forEachChild(current, visit);
  }

  visit(node);
  return found;
}

function isExported(node: ts.Node): boolean {
  if (!ts.canHaveModifiers(node)) {
    return false;
  }
  const mods = ts.getModifiers(node);
  return Boolean(mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
}

export function scanVibeAuthAst(
  relFile: string,
  content: string,
): MetricFinding[] {
  if (PUBLIC_ROUTE_ALLOWLIST_REGEX.test(relFile)) {
    return [];
  }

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

  const isApiRoute = API_ROUTE_PATH_REGEX.test(relFile);
  const isServerActionFile = hasUseServerDirective(sourceFile);
  if (!isApiRoute && !isServerActionFile) {
    return [];
  }

  if (subtreeHasAuthCheck(sourceFile)) {
    return [];
  }

  const findings: MetricFinding[] = [];

  for (const stmt of sourceFile.statements) {
    let handlerName: string | null = null;
    if (ts.isFunctionDeclaration(stmt) && isExported(stmt) && stmt.name) {
      handlerName = stmt.name.text;
    } else if (ts.isVariableStatement(stmt) && isExported(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name)) {
          handlerName = decl.name.text;
        }
      }
    }

    if (!handlerName) {
      continue;
    }
    if (isApiRoute && !HTTP_HANDLER_EXPORTS.has(handlerName)) {
      continue;
    }

    const pos = sourceFile.getLineAndCharacterOfPosition(
      stmt.getStart(sourceFile),
    );
    const line = pos.line + 1;
    if (isSuppressedAtLine(lines, line, "SEC-04")) {
      continue;
    }

    const kindLabel = isServerActionFile ? "Server Action" : "API Route";
    findings.push({
      id: "SEC-04",
      fingerprint: createFindingFingerprint({
        id: "SEC-04",
        collector: "sec-vibe-auth",
        file: relFile,
        line,
        detail: `${kindLabel}:${handlerName}`,
      }),
      pillar: "SEC",
      tier: "T2",
      severity: "blocker",
      title: `Unauthenticated ${kindLabel} "${handlerName}" in ${relFile}:${line}`,
      plainSummary: `${kindLabel} "${handlerName}" in ${relFile} has no authentication or session verification check.`,
      evidence: {
        file: relFile,
        line,
        snippet: lines[line - 1]?.trim().slice(0, 140),
      },
      autoFixable: false,
      repairHint: `Verify user session/auth (e.g. getSession/auth/requireAuth) at the start of "${handlerName}" or explicitly mark intentionally public endpoints with arx-ignore.`,
      collector: "sec-vibe-auth",
    });
  }

  return findings.map(noteNonProductionFinding);
}

export function createSecVibeAuthCollector(): CollectorPlugin {
  return {
    name: "sec-vibe-auth",
    pillar: "SEC",
    tier: "T2",
    supportedStacks: ["ts-node", "nextjs", "backend-api", "vite"],
    async detect(ctx) {
      const files = await walkFiles({
        rootDir: ctx.rootDir,
        ignorePaths: ctx.config.ignorePaths,
        extensions: TS_JS_EXT,
      });
      return files.length > 0;
    },
    async run(ctx) {
      const files = await walkFiles({
        rootDir: ctx.rootDir,
        ignorePaths: ctx.config.ignorePaths,
        extensions: TS_JS_EXT,
      });
      const findings: MetricFinding[] = [];
      for (const relFile of files) {
        if (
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
        findings.push(...scanVibeAuthAst(relFile, content));
      }
      return findings;
    },
  };
}
