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
  readTextIfExists,
  TS_JS_EXTENSIONS,
  walkFiles,
} from "../utils/files.js";

const IGNORED_ENV_KEYS = new Set([
  "NODE_ENV",
  "CI",
  "GITHUB_ACTIONS",
  "PATH",
  "HOME",
  "USER",
  "USERNAME",
  "USERPROFILE",
  "TEMP",
  "TMP",
  "PWD",
  "SHELL",
  "TZ",
  "DEBUG",
  "FORCE_COLOR",
  "NO_COLOR",
  "VITEST",
  "JEST_WORKER_ID",
]);

export interface EnvReference {
  readonly key: string;
  readonly file: string;
  readonly line: number;
}

export function extractProcessEnvKeys(
  relFile: string,
  content: string,
): EnvReference[] {
  const refs: EnvReference[] = [];
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const sourceFile = ts.createSourceFile(
    relFile,
    content,
    ts.ScriptTarget.Latest,
    true,
  );

  function isProcessEnv(expr: ts.Expression): boolean {
    return (
      ts.isPropertyAccessExpression(expr) &&
      ts.isIdentifier(expr.expression) &&
      expr.expression.text === "process" &&
      expr.name.text === "env"
    );
  }

  function record(key: string, node: ts.Node): void {
    if (IGNORED_ENV_KEYS.has(key) || key.startsWith("ARX_")) {
      return;
    }
    const pos = sourceFile.getLineAndCharacterOfPosition(
      node.getStart(sourceFile),
    );
    const line = pos.line + 1;
    if (isSuppressedAtLine(lines, line, "OPS-02")) {
      return;
    }
    refs.push({ key, file: relFile, line });
  }

  function visit(node: ts.Node): void {
    if (ts.isPropertyAccessExpression(node) && isProcessEnv(node.expression)) {
      record(node.name.text, node);
    } else if (
      ts.isElementAccessExpression(node) &&
      isProcessEnv(node.expression) &&
      node.argumentExpression &&
      ts.isStringLiteral(node.argumentExpression)
    ) {
      record(node.argumentExpression.text, node);
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return refs;
}

export function parseEnvExampleKeys(content: string): Set<string> {
  const keys = new Set<string>();
  for (const rawLine of content.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex > 0) {
      const key = trimmed
        .slice(0, eqIndex)
        .replace(/^export\s+/, "")
        .trim();
      if (key) {
        keys.add(key);
      }
    }
  }
  return keys;
}

export function createOpsEnvExampleCollector(): CollectorPlugin {
  return {
    name: "ops-env-example",
    pillar: "OPS",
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

      const firstRefByKey = new Map<string, EnvReference>();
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
        for (const ref of extractProcessEnvKeys(relFile, content)) {
          if (!firstRefByKey.has(ref.key)) {
            firstRefByKey.set(ref.key, ref);
          }
        }
      }

      if (firstRefByKey.size === 0) {
        return [];
      }

      const envExampleContent = await readTextIfExists(
        path.resolve(ctx.rootDir, ".env.example"),
      );
      const documentedKeys =
        envExampleContent !== null
          ? parseEnvExampleKeys(envExampleContent)
          : new Set<string>();

      const findings: MetricFinding[] = [];
      for (const [key, ref] of firstRefByKey.entries()) {
        if (documentedKeys.has(key)) {
          continue;
        }
        findings.push({
          id: "OPS-02",
          fingerprint: createFindingFingerprint({
            id: "OPS-02",
            collector: "ops-env-example",
            file: ".env.example",
            detail: key,
          }),
          pillar: "OPS",
          tier: "T1",
          severity: "medium",
          title: `Undocumented environment variable: ${key}`,
          plainSummary: `Code reads process.env.${key} (${ref.file}:${ref.line}), but ${key} is missing from .env.example.`,
          evidence: {
            file: ref.file,
            line: ref.line,
            snippet: `process.env.${key}`,
          },
          autoFixable: true,
          repairHint: `Add "${key}=" with a safe placeholder value to .env.example.`,
          collector: "ops-env-example",
        });
      }

      return findings;
    },
  };
}
