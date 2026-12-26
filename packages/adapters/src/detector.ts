import { access, readFile } from "node:fs/promises";
import path from "node:path";
import type { PackageManager, Profile } from "@arx-hq/contracts";
import type { DetectedEnvironment, SupportedAgentTool } from "./types.js";

interface RawPackageJson {
  readonly name?: string;
  readonly bin?: string | Record<string, string>;
  readonly packageManager?: string;
  readonly dependencies?: Record<string, string>;
  readonly devDependencies?: Record<string, string>;
}

async function exists(absPath: string): Promise<boolean> {
  try {
    await access(absPath);
    return true;
  } catch {
    return false;
  }
}

async function readPackageJson(
  rootDir: string,
): Promise<RawPackageJson | null> {
  try {
    const raw = await readFile(path.resolve(rootDir, "package.json"), "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      !Array.isArray(parsed)
    ) {
      return parsed as RawPackageJson;
    }
    return null;
  } catch {
    return null;
  }
}

async function detectPackageManager(
  rootDir: string,
  pkg: RawPackageJson | null,
): Promise<PackageManager> {
  if (
    (await exists(path.resolve(rootDir, "pnpm-lock.yaml"))) ||
    (await exists(path.resolve(rootDir, "pnpm-workspace.yaml")))
  ) {
    return "pnpm";
  }
  if (await exists(path.resolve(rootDir, "yarn.lock"))) {
    return "yarn";
  }
  if (
    (await exists(path.resolve(rootDir, "bun.lockb"))) ||
    (await exists(path.resolve(rootDir, "bun.lock")))
  ) {
    return "bun";
  }
  if (await exists(path.resolve(rootDir, "package-lock.json"))) {
    return "npm";
  }

  const pmField = pkg?.packageManager ?? "";
  if (pmField.startsWith("pnpm@")) {
    return "pnpm";
  }
  if (pmField.startsWith("yarn@")) {
    return "yarn";
  }
  if (pmField.startsWith("bun@")) {
    return "bun";
  }
  if (pmField.startsWith("npm@") || pkg !== null) {
    return "npm";
  }

  return "unknown";
}

export async function detectEnvironment(
  rootDir: string,
): Promise<DetectedEnvironment> {
  const absRoot = path.resolve(rootDir);
  const pkg = await readPackageJson(absRoot);
  const allDeps = new Set<string>([
    ...Object.keys(pkg?.dependencies ?? {}),
    ...Object.keys(pkg?.devDependencies ?? {}),
  ]);

  const [
    packageManager,
    hasGit,
    hasTsConfig,
    hasBiomeJson,
    hasBiomeJsonc,
    hasEslintFlat,
    hasEslintRc,
    hasNextConfig,
    hasViteConfig,
    hasIndexHtml,
    hasPublicIndexHtml,
    hasClaudeDir,
    hasClaudeMd,
    hasCursorDir,
    hasCodexDir,
    hasPyproject,
    hasRequirements,
    hasSetupPy,
  ] = await Promise.all([
    detectPackageManager(absRoot, pkg),
    exists(path.join(absRoot, ".git")),
    exists(path.join(absRoot, "tsconfig.json")),
    exists(path.join(absRoot, "biome.json")),
    exists(path.join(absRoot, "biome.jsonc")),
    exists(path.join(absRoot, "eslint.config.js")),
    exists(path.join(absRoot, ".eslintrc.json")),
    exists(path.join(absRoot, "next.config.mjs")),
    exists(path.join(absRoot, "vite.config.ts")),
    exists(path.join(absRoot, "index.html")),
    exists(path.join(absRoot, "public/index.html")),
    exists(path.join(absRoot, ".claude")),
    exists(path.join(absRoot, "CLAUDE.md")),
    exists(path.join(absRoot, ".cursor")),
    exists(path.join(absRoot, ".codex")),
    exists(path.join(absRoot, "pyproject.toml")),
    exists(path.join(absRoot, "requirements.txt")),
    exists(path.join(absRoot, "setup.py")),
  ]);

  const hasTypeScript = hasTsConfig || allDeps.has("typescript");
  const hasBiome =
    hasBiomeJson || hasBiomeJsonc || allDeps.has("@biomejs/biome");
  const hasEslint = hasEslintFlat || hasEslintRc || allDeps.has("eslint");

  const stacks: string[] = [];
  if (hasTypeScript || pkg !== null) {
    stacks.push("ts-node");
  }
  if (hasPyproject || hasRequirements || hasSetupPy) {
    stacks.push("python");
  }
  if (allDeps.has("next") || hasNextConfig) {
    stacks.push("nextjs");
  }
  if (allDeps.has("vite") || hasViteConfig) {
    stacks.push("vite");
  }
  if (allDeps.has("react")) {
    stacks.push("react");
  }
  if (hasIndexHtml || hasPublicIndexHtml) {
    stacks.push("web");
  }
  if (
    allDeps.has("express") ||
    allDeps.has("fastify") ||
    allDeps.has("hono") ||
    allDeps.has("@nestjs/core")
  ) {
    stacks.push("backend-api");
  }

  const hasWebUi =
    stacks.includes("nextjs") ||
    stacks.includes("vite") ||
    stacks.includes("react") ||
    stacks.includes("web");

  let suggestedProfile: Profile = "saas-web";
  if (pkg?.bin && !hasWebUi) {
    suggestedProfile = "cli";
  } else if (stacks.includes("backend-api") && !hasWebUi) {
    suggestedProfile = "backend-api";
  } else if (!hasWebUi && hasTypeScript) {
    suggestedProfile = "cli";
  }

  const detectedAgents: SupportedAgentTool[] = [];
  if (hasClaudeDir || hasClaudeMd) {
    detectedAgents.push("claude");
  }
  if (hasCursorDir) {
    detectedAgents.push("cursor");
  }
  if (hasCodexDir) {
    detectedAgents.push("codex");
  }

  return {
    rootDir: absRoot,
    projectName: pkg?.name ?? path.basename(absRoot),
    stacks: stacks.length > 0 ? stacks : ["ts-node"],
    packageManager,
    hasGit,
    hasTypeScript,
    hasBiome,
    hasEslint,
    suggestedProfile,
    detectedAgents,
  };
}
