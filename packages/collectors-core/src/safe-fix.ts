import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  extractProcessEnvKeys,
  parseEnvExampleKeys,
} from "./collectors/ops-env-example.js";
import { gitignoreCoversEnv } from "./collectors/sec-env-git.js";
import { resolveToolCommand, runExternalCommand } from "./utils/exec.js";
import {
  pathExists,
  readTextIfExists,
  TS_JS_EXTENSIONS,
  walkFiles,
} from "./utils/files.js";

export interface AppliedSafeFix {
  readonly id: string;
  readonly file: string;
  readonly description: string;
  readonly applied: boolean;
}

const ESLINT_CONFIG_FILES = [
  "eslint.config.js",
  "eslint.config.mjs",
  "eslint.config.cjs",
  "eslint.config.ts",
  ".eslintrc.json",
  ".eslintrc.js",
  ".eslintrc.cjs",
];

async function hasAnyFile(
  rootDir: string,
  candidates: readonly string[],
): Promise<boolean> {
  for (const rel of candidates) {
    if (await pathExists(path.resolve(rootDir, rel))) {
      return true;
    }
  }
  return false;
}

async function fixGitignoreEnvGuard(
  rootDir: string,
  dryRun: boolean,
): Promise<AppliedSafeFix | null> {
  const hasDotEnv = await pathExists(path.resolve(rootDir, ".env"));
  if (!hasDotEnv) {
    return null;
  }

  const gitignorePath = path.resolve(rootDir, ".gitignore");
  const current = await readTextIfExists(gitignorePath);
  if (current !== null && gitignoreCoversEnv(current)) {
    return null;
  }

  const block = [
    "# Arx safe-fix: protect local environment secrets",
    ".env",
    ".env.*",
    "!.env.example",
  ].join("\n");

  const next =
    current === null || current.trim().length === 0
      ? `${block}\n`
      : `${current.trimEnd()}\n\n${block}\n`;

  if (!dryRun) {
    await writeFile(gitignorePath, next, "utf8");
  }

  return {
    id: "SEC-02",
    file: ".gitignore",
    description: "Added .env / .env.* protection rules to .gitignore",
    applied: !dryRun,
  };
}

async function fixEnvExampleSync(
  rootDir: string,
  ignorePaths: readonly string[],
  dryRun: boolean,
): Promise<AppliedSafeFix | null> {
  const files = await walkFiles({
    rootDir,
    ignorePaths,
    extensions: TS_JS_EXTENSIONS,
  });

  const missingKeys = new Set<string>();
  const envExamplePath = path.resolve(rootDir, ".env.example");
  const currentEnvExample = await readTextIfExists(envExamplePath);
  const documented =
    currentEnvExample !== null
      ? parseEnvExampleKeys(currentEnvExample)
      : new Set<string>();

  for (const relFile of files) {
    if (
      relFile.endsWith(".d.ts") ||
      relFile.startsWith("test/") ||
      relFile.startsWith("tests/") ||
      relFile.includes("/test/") ||
      relFile.includes("/tests/") ||
      /\.(?:test|spec)\.[a-z]+$/.test(relFile)
    ) {
      continue;
    }
    const content = await readFile(path.resolve(rootDir, relFile), "utf8");
    for (const ref of extractProcessEnvKeys(relFile, content)) {
      if (!documented.has(ref.key)) {
        missingKeys.add(ref.key);
      }
    }
  }

  if (missingKeys.size === 0) {
    return null;
  }

  const sortedMissing = Array.from(missingKeys).sort();
  const appendedLines = sortedMissing.map((key) => `${key}=`).join("\n");
  const next =
    currentEnvExample === null || currentEnvExample.trim().length === 0
      ? `${appendedLines}\n`
      : `${currentEnvExample.trimEnd()}\n${appendedLines}\n`;

  if (!dryRun) {
    await writeFile(envExamplePath, next, "utf8");
  }

  return {
    id: "OPS-02",
    file: ".env.example",
    description: `Documented ${sortedMissing.length} missing env key(s): ${sortedMissing.join(", ")}`,
    applied: !dryRun,
  };
}

async function fixLintAndFormat(
  rootDir: string,
  dryRun: boolean,
): Promise<AppliedSafeFix | null> {
  const hasBiome = await hasAnyFile(rootDir, ["biome.json", "biome.jsonc"]);
  if (hasBiome) {
    if (dryRun) {
      return {
        id: "CODE-02",
        file: "biome.json",
        description:
          "Would run `biome check --write .` for safe format/lint fixes",
        applied: false,
      };
    }
    const biomeBin = await resolveToolCommand(rootDir, "biome");
    const result = await runExternalCommand(
      biomeBin,
      ["check", "--write", "."],
      {
        cwd: rootDir,
      },
    );
    if (result.exitCode === 0) {
      return {
        id: "CODE-02",
        file: "biome.json",
        description: "Applied safe Biome formatting and lint fixes",
        applied: true,
      };
    }
    return null;
  }

  const hasEslint = await hasAnyFile(rootDir, ESLINT_CONFIG_FILES);
  if (hasEslint) {
    if (dryRun) {
      return {
        id: "CODE-02",
        file: "eslint",
        description: "Would run `eslint --fix .` for safe lint fixes",
        applied: false,
      };
    }
    const eslintBin = await resolveToolCommand(rootDir, "eslint");
    const result = await runExternalCommand(eslintBin, ["--fix", "."], {
      cwd: rootDir,
    });
    if (result.exitCode === 0) {
      return {
        id: "CODE-02",
        file: "eslint",
        description: "Applied safe ESLint auto-fixes",
        applied: true,
      };
    }
  }

  return null;
}

export async function applySafeFixes(
  rootDir: string,
  options: {
    readonly ignorePaths: readonly string[];
    readonly dryRun?: boolean;
  },
): Promise<AppliedSafeFix[]> {
  const dryRun = options.dryRun ?? false;
  const fixes: AppliedSafeFix[] = [];

  const envGuardFix = await fixGitignoreEnvGuard(rootDir, dryRun);
  if (envGuardFix) {
    fixes.push(envGuardFix);
  }

  const envSyncFix = await fixEnvExampleSync(
    rootDir,
    options.ignorePaths,
    dryRun,
  );
  if (envSyncFix) {
    fixes.push(envSyncFix);
  }

  const lintFix = await fixLintAndFormat(rootDir, dryRun);
  if (lintFix) {
    fixes.push(lintFix);
  }

  return fixes;
}
