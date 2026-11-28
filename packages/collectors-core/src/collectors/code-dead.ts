import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  type CollectorPlugin,
  createFindingFingerprint,
  type MetricFinding,
} from "@arx-hq/contracts";
import ts from "typescript";
import { TS_JS_EXTENSIONS, toPosixPath, walkFiles } from "../utils/files.js";

const ENTRYPOINT_BASENAMES = new Set([
  "index",
  "main",
  "bin",
  "cli",
  "app",
  "server",
  "page",
  "layout",
  "route",
  "error",
  "loading",
  "not-found",
  "middleware",
]);

export function extractRelativeSpecifiers(
  filePath: string,
  content: string,
): string[] {
  const sourceFile = ts.createSourceFile(
    filePath,
    content,
    ts.ScriptTarget.Latest,
    true,
  );
  const specifiers: string[] = [];

  function record(specifier: string): void {
    if (specifier.startsWith(".")) {
      specifiers.push(specifier);
    }
  }

  function visit(node: ts.Node): void {
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      record(node.moduleSpecifier.text);
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      record(node.moduleSpecifier.text);
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length === 1
    ) {
      const arg = node.arguments[0];
      if (arg && ts.isStringLiteral(arg)) {
        record(arg.text);
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return specifiers;
}

export function resolveLocalImport(
  fromRelFile: string,
  specifier: string,
  allFilesSet: ReadonlySet<string>,
): string | null {
  const baseDir = path.posix.dirname(toPosixPath(fromRelFile));
  const rawTarget = path.posix.normalize(path.posix.join(baseDir, specifier));

  const strippedJs = rawTarget.replace(/\.(mjs|cjs|jsx|js)$/, "");
  const candidates = [
    rawTarget,
    `${strippedJs}.ts`,
    `${strippedJs}.tsx`,
    `${strippedJs}.mts`,
    `${strippedJs}.js`,
    `${strippedJs}.jsx`,
    `${strippedJs}.mjs`,
    `${rawTarget}/index.ts`,
    `${rawTarget}/index.tsx`,
    `${rawTarget}/index.js`,
    `${rawTarget}/index.mjs`,
  ];

  for (const candidate of candidates) {
    if (allFilesSet.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

function isLikelyEntrypoint(relFile: string): boolean {
  const posix = toPosixPath(relFile);
  if (
    posix.includes("/test/") ||
    posix.includes("/tests/") ||
    posix.startsWith("test/") ||
    posix.startsWith("tests/") ||
    posix.startsWith("scripts/") ||
    /\.test\.[a-z]+$/.test(posix) ||
    /\.spec\.[a-z]+$/.test(posix) ||
    /\.config\.[a-z]+$/.test(posix) ||
    posix.endsWith(".d.ts")
  ) {
    return true;
  }

  const base = path.posix.basename(posix).replace(/\.[^.]+$/, "");
  return ENTRYPOINT_BASENAMES.has(base);
}

export function createCodeDeadCollector(): CollectorPlugin {
  return {
    name: "code-dead-files",
    pillar: "CODE",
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
      const allSet = new Set(files);
      const importedSet = new Set<string>();

      for (const relFile of files) {
        const content = await readFile(
          path.resolve(ctx.rootDir, relFile),
          "utf8",
        );
        for (const specifier of extractRelativeSpecifiers(relFile, content)) {
          const resolved = resolveLocalImport(relFile, specifier, allSet);
          if (resolved) {
            importedSet.add(resolved);
          }
        }
      }

      const findings: MetricFinding[] = [];
      for (const relFile of files) {
        if (isLikelyEntrypoint(relFile) || importedSet.has(relFile)) {
          continue;
        }
        findings.push({
          id: "CODE-05",
          fingerprint: createFindingFingerprint({
            id: "CODE-05",
            collector: "code-dead-files",
            file: relFile,
            detail: "unreferenced-file",
          }),
          pillar: "CODE",
          tier: "T2",
          severity: "low",
          title: `Unreferenced source file: ${relFile}`,
          plainSummary: `${relFile} is never imported by any module or test.`,
          evidence: { file: relFile },
          autoFixable: false,
          repairHint: `Import ${relFile} where needed or remove dead code file.`,
          collector: "code-dead-files",
        });
      }

      return findings;
    },
  };
}
