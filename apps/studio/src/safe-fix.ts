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
import { loadArxConfig } from "@arx-hq/core";

export interface StudioFixItem {
  readonly id: string;
  readonly file: string;
  readonly description: string;
}

export async function runStudioSafeFix(
  rootDir: string,
): Promise<StudioFixItem[]> {
  const config = await loadArxConfig(rootDir);
  const applied: StudioFixItem[] = [];

  const hasDotEnv = await pathExists(path.resolve(rootDir, ".env"));
  if (hasDotEnv) {
    const gitignorePath = path.resolve(rootDir, ".gitignore");
    const current = await readTextIfExists(gitignorePath);
    if (current === null || !gitignoreCoversEnv(current)) {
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
      await writeFile(gitignorePath, next, "utf8");
      applied.push({
        id: "SEC-02",
        file: ".gitignore",
        description: "Protected .env / .env.* files in .gitignore",
      });
    }
  }

  const files = await walkFiles({
    rootDir,
    ignorePaths: config.ignorePaths,
    extensions: TS_JS_EXTENSIONS,
  });
  const envExamplePath = path.resolve(rootDir, ".env.example");
  const currentEnvExample = await readTextIfExists(envExamplePath);
  const documented =
    currentEnvExample !== null
      ? parseEnvExampleKeys(currentEnvExample)
      : new Set<string>();
  const missingKeys = new Set<string>();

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

  if (missingKeys.size > 0) {
    const sorted = Array.from(missingKeys).sort();
    const lines = sorted.map((k) => `${k}=`).join("\n");
    const next =
      currentEnvExample === null || currentEnvExample.trim().length === 0
        ? `${lines}\n`
        : `${currentEnvExample.trimEnd()}\n${lines}\n`;
    await writeFile(envExamplePath, next, "utf8");
    applied.push({
      id: "OPS-02",
      file: ".env.example",
      description: `Added ${sorted.length} undocumented env key(s): ${sorted.join(", ")}`,
    });
  }

  const hasBiome =
    (await pathExists(path.resolve(rootDir, "biome.json"))) ||
    (await pathExists(path.resolve(rootDir, "biome.jsonc")));
  if (hasBiome) {
    const biomeBin = await resolveToolCommand(rootDir, "biome");
    const res = await runExternalCommand(biomeBin, ["check", "--write", "."], {
      cwd: rootDir,
    });
    if (res.exitCode === 0) {
      applied.push({
        id: "CODE-02",
        file: "biome.json",
        description: "Applied safe Biome formatting and lint rules",
      });
    }
  }

  return applied;
}
