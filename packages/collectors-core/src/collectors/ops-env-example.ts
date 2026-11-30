import { readdir, readFile } from "node:fs/promises";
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
  "GITHUB_TOKEN",
  "GITHUB_WORKSPACE",
  "GITHUB_REPOSITORY",
  "GITHUB_OUTPUT",
  "GITHUB_STEP_SUMMARY",
  "GITHUB_EVENT_PATH",
  "GITHUB_REF",
  "GITHUB_REF_NAME",
  "GITHUB_SHA",
  "PATH",
  "HOME",
  "USER",
  "USERNAME",
  "USERPROFILE",
  "APPDATA",
  "LOCALAPPDATA",
  "PROGRAMDATA",
  "HOMEDRIVE",
  "HOMEPATH",
  "SYSTEMROOT",
  "WINDIR",
  "COMSPEC",
  "PATHEXT",
  "COMPUTERNAME",
  "OS",
  "TEMP",
  "TMP",
  "TMPDIR",
  "XDG_CONFIG_HOME",
  "XDG_DATA_HOME",
  "XDG_CACHE_HOME",
  "XDG_STATE_HOME",
  "XDG_RUNTIME_DIR",
  "PWD",
  "SHELL",
  "TERM",
  "COLORTERM",
  "EDITOR",
  "VISUAL",
  "LANG",
  "LC_ALL",
  "LC_CTYPE",
  "HOSTNAME",
  "LOGNAME",
  "TZ",
  "DEBUG",
  "FORCE_COLOR",
  "NO_COLOR",
  "VITEST",
  "JEST_WORKER_ID",
  "INIT_CWD",
  "npm_lifecycle_event",
  "npm_package_version",
]);

export interface EnvReference {
  readonly key: string;
  readonly file: string;
  readonly line: number;
}

export function isTestOnlyPath(relFile: string): boolean {
  return (
    relFile.endsWith(".d.ts") ||
    relFile.startsWith("test/") ||
    relFile.startsWith("tests/") ||
    relFile.includes("/test/") ||
    relFile.includes("/tests/") ||
    /\.(?:test|spec)\.[a-z]+$/.test(relFile)
  );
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

async function loadDocTexts(
  rootDir: string,
): Promise<{ readonly file: string; readonly content: string }[]> {
  const docs: { file: string; content: string }[] = [];
  try {
    const rootEntries = await readdir(rootDir, { withFileTypes: true });
    for (const entry of rootEntries) {
      if (
        entry.isFile() &&
        /^README(?:\.[A-Za-z0-9_-]+)?\.md$/i.test(entry.name)
      ) {
        const content = await readTextIfExists(
          path.resolve(rootDir, entry.name),
        );
        if (content !== null) {
          docs.push({ file: entry.name, content });
        }
      }
    }
  } catch {
    return docs;
  }

  const docsDir = path.resolve(rootDir, "docs");
  try {
    const docEntries = await readdir(docsDir, { withFileTypes: true });
    for (const entry of docEntries) {
      if (entry.isFile() && entry.name.endsWith(".md")) {
        const content = await readTextIfExists(path.join(docsDir, entry.name));
        if (content !== null) {
          docs.push({ file: `docs/${entry.name}`, content });
        }
      }
    }
  } catch {
    return docs;
  }

  return docs;
}

function findDocumentingFile(
  key: string,
  docs: readonly { readonly file: string; readonly content: string }[],
): string | null {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const tokenRegex = new RegExp(`\\b${escaped}\\b`);
  for (const doc of docs) {
    if (tokenRegex.test(doc.content)) {
      return doc.file;
    }
  }
  return null;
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
        if (isTestOnlyPath(relFile)) {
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
      const envExampleKeys =
        envExampleContent !== null
          ? parseEnvExampleKeys(envExampleContent)
          : new Set<string>();
      const docs = await loadDocTexts(ctx.rootDir);

      const findings: MetricFinding[] = [];
      for (const [key, ref] of firstRefByKey.entries()) {
        if (envExampleKeys.has(key)) {
          continue;
        }
        const docFile = findDocumentingFile(key, docs);
        if (docFile) {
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
            severity: "low",
            title: `Environment variable not listed in .env.example (documented in ${docFile}): ${key}`,
            plainSummary: `Observed: process.env.${key} (${ref.file}:${ref.line}) is documented in ${docFile} but absent from .env.example. Impact: minor onboarding friction if users copy .env.example.`,
            evidence: {
              file: ref.file,
              line: ref.line,
              snippet: `process.env.${key}`,
            },
            autoFixable: true,
            repairHint: `Optionally add "${key}=" to .env.example if contributors configure it via .env files, or suppress with // arx-ignore OPS-02 --reason "documented in ${docFile}".`,
            collector: "ops-env-example",
          });
        } else {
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
            title: `Environment variable missing from .env.example and docs: ${key}`,
            plainSummary: `Observed: process.env.${key} (${ref.file}:${ref.line}) is missing from .env.example and not mentioned in README/docs. Impact: deployments or new developers may miss required runtime settings.`,
            evidence: {
              file: ref.file,
              line: ref.line,
              snippet: `process.env.${key}`,
            },
            autoFixable: true,
            repairHint: `Add "${key}=" with a safe placeholder value to .env.example (or document it in README.md).`,
            collector: "ops-env-example",
          });
        }
      }

      return findings;
    },
  };
}
