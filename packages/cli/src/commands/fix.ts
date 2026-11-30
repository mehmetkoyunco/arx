import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  extractProcessEnvKeys,
  gitignoreCoversEnv,
  parseEnvExampleKeys,
  pathExists,
  readTextIfExists,
  resolveToolCommand,
  runExternalCommand,
  TS_JS_EXTENSIONS,
  walkFiles,
} from "@arx-hq/collectors-core";
import { EXIT_CODES, type ExitCode } from "@arx-hq/contracts";
import { loadArxConfig } from "@arx-hq/core";
import type { ParsedCliArgs } from "../args.js";
import type { CliIo } from "../types.js";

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

export async function runFixCommand(
  args: ParsedCliArgs,
  rootDir: string,
  io: CliIo,
): Promise<ExitCode> {
  const config = await loadArxConfig(rootDir, {
    ...(args.profile ? { profile: args.profile } : {}),
    ...(args.mode ? { mode: args.mode } : {}),
  });

  const fixes: AppliedSafeFix[] = [];

  const envGuardFix = await fixGitignoreEnvGuard(rootDir, args.dryRun);
  if (envGuardFix) {
    fixes.push(envGuardFix);
  }

  const envSyncFix = await fixEnvExampleSync(
    rootDir,
    config.ignorePaths,
    args.dryRun,
  );
  if (envSyncFix) {
    fixes.push(envSyncFix);
  }

  const lintFix = await fixLintAndFormat(rootDir, args.dryRun);
  if (lintFix) {
    fixes.push(lintFix);
  }

  if (args.json) {
    io.stdout(
      JSON.stringify(
        {
          command: "fix",
          safe: true,
          dryRun: args.dryRun,
          fixes,
        },
        null,
        2,
      ),
    );
    return EXIT_CODES.GREEN;
  }

  if (!args.quiet) {
    const modeLabel = args.dryRun ? " (dry-run)" : "";
    if (fixes.length === 0) {
      io.stdout(`🟢 Arx fix --safe${modeLabel}: nothing to fix.`);
    } else {
      io.stdout(
        `🟢 Arx fix --safe${modeLabel}: ${fixes.length} safe fix(es) processed:`,
      );
      for (const fix of fixes) {
        io.stdout(`  [${fix.id}] ${fix.file}: ${fix.description}`);
      }
    }
  }

  return EXIT_CODES.GREEN;
}
