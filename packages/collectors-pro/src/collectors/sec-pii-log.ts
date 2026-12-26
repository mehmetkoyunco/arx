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

const LOG_OBJECTS = new Set(["console", "logger", "log", "pino"]);
const LOG_METHODS = new Set(["log", "info", "warn", "error", "debug", "trace"]);

const SENSITIVE_FIELD_REGEX =
  /^(?:password|passwd|secret|clientSecret|apiKey|accessToken|refreshToken|idToken|authToken|privateKey|creditCard|cardNumber|cvv|ssn|tckn|tcKimlik|authorization)$/i;

function findSensitiveIdentifierInExpr(node: ts.Node): string | null {
  let hit: string | null = null;

  function visit(current: ts.Node): void {
    if (hit !== null) {
      return;
    }
    if (ts.isIdentifier(current) && SENSITIVE_FIELD_REGEX.test(current.text)) {
      hit = current.text;
      return;
    }
    if (
      ts.isPropertyAccessExpression(current) &&
      SENSITIVE_FIELD_REGEX.test(current.name.text)
    ) {
      hit = current.name.text;
      return;
    }
    ts.forEachChild(current, visit);
  }

  visit(node);
  return hit;
}

export function scanPiiLogLeaks(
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

  function visit(node: ts.Node): void {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      LOG_OBJECTS.has(node.expression.expression.text) &&
      LOG_METHODS.has(node.expression.name.text)
    ) {
      for (const arg of node.arguments) {
        const sensitiveName = findSensitiveIdentifierInExpr(arg);
        if (sensitiveName) {
          const pos = sourceFile.getLineAndCharacterOfPosition(
            node.getStart(sourceFile),
          );
          const line = pos.line + 1;
          if (!isSuppressedAtLine(lines, line, "SEC-10")) {
            findings.push({
              id: "SEC-10",
              fingerprint: createFindingFingerprint({
                id: "SEC-10",
                collector: "sec-pii-log",
                file: relFile,
                line,
                detail: sensitiveName.toLowerCase(),
              }),
              pillar: "SEC",
              tier: "T2",
              severity: "high",
              title: `Sensitive field "${sensitiveName}" logged at ${relFile}:${line}`,
              plainSummary: `Application logs output sensitive credential/PII field "${sensitiveName}" in ${relFile}, risking privacy (KVKK/GDPR) or credential leakage.`,
              evidence: {
                file: relFile,
                line,
                snippet: lines[line - 1]?.trim().slice(0, 140),
              },
              autoFixable: false,
              repairHint: `Redact or omit "${sensitiveName}" from log statements at ${relFile}:${line}.`,
              collector: "sec-pii-log",
            });
          }
          break;
        }
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return findings.map(noteNonProductionFinding);
}

export function createSecPiiLogCollector(): CollectorPlugin {
  return {
    name: "sec-pii-log",
    pillar: "SEC",
    tier: "T2",
    supportedStacks: ["ts-node", "nextjs", "backend-api", "vite", "*"],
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
        findings.push(...scanPiiLogLeaks(relFile, content));
      }
      return findings;
    },
  };
}
