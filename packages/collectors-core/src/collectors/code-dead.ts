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

const JSON_EXTENSIONS = new Set([".json"]);
const SCRIPT_FILE_REF_REGEX =
  /(?:^|[\s"'=])((?:\.{0,2}\/)?[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*\.(?:[cm]?[jt]sx?))(?=$|[\s"';&|)])/g;

export function extractRelativeSpecifiers(
  filePath: string,
  content: string,
  runtimeOnly = false,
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
      if (!runtimeOnly || !node.importClause?.isTypeOnly) {
        record(node.moduleSpecifier.text);
      }
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      if (!runtimeOnly || !node.isTypeOnly) {
        record(node.moduleSpecifier.text);
      }
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) &&
          node.expression.text === "require")) &&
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

function collectPackageJsonStrings(value: unknown, out: string[]): void {
  if (typeof value === "string") {
    out.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      collectPackageJsonStrings(item, out);
    }
    return;
  }
  if (typeof value === "object" && value !== null) {
    for (const nested of Object.values(value)) {
      collectPackageJsonStrings(nested, out);
    }
  }
}

export function extractPackageJsonReferencedFiles(
  pkgRelFile: string,
  rawJson: string,
  allFilesSet: ReadonlySet<string>,
): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return [];
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return [];
  }

  const record = parsed as Record<string, unknown>;
  const candidates: string[] = [];
  for (const field of ["scripts", "main", "module", "bin", "exports"]) {
    if (field in record) {
      collectPackageJsonStrings(record[field], candidates);
    }
  }

  const resolved: string[] = [];
  for (const text of candidates) {
    SCRIPT_FILE_REF_REGEX.lastIndex = 0;
    let match = SCRIPT_FILE_REF_REGEX.exec(text);
    while (match !== null) {
      const token = match[1];
      if (token) {
        const hit = resolveLocalImport(pkgRelFile, token, allFilesSet);
        if (hit) {
          resolved.push(hit);
        }
      }
      match = SCRIPT_FILE_REF_REGEX.exec(text);
    }
  }
  return resolved;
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

      const jsonFiles = await walkFiles({
        rootDir: ctx.rootDir,
        ignorePaths: ctx.config.ignorePaths,
        extensions: JSON_EXTENSIONS,
      });
      for (const relJson of jsonFiles) {
        if (path.posix.basename(relJson) !== "package.json") {
          continue;
        }
        const raw = await readFile(path.resolve(ctx.rootDir, relJson), "utf8");
        for (const hit of extractPackageJsonReferencedFiles(
          relJson,
          raw,
          allSet,
        )) {
          importedSet.add(hit);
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
          plainSummary: `Observed: ${relFile} is not imported by any module/test or referenced by any package.json script/entrypoint.`,
          evidence: { file: relFile },
          autoFixable: false,
          repairHint: `Import ${relFile} where needed, reference it in package.json, or remove dead code file.`,
          collector: "code-dead-files",
        });
      }

      return findings;
    },
  };
}
