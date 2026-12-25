import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ARX_MARKERS } from "@arx-hq/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { detectEnvironment } from "../src/detector.js";
import { generateAdapterArtifacts } from "../src/generator.js";

describe("@arx-hq/adapters detector and idempotent generators", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it.each(["pyproject.toml", "requirements.txt", "setup.py"])(
    "detects a Python project from %s",
    async (marker) => {
      const dir = await mkdtemp(path.join(os.tmpdir(), "arx-python-"));
      tempDirs.push(dir);
      await writeFile(path.join(dir, marker), "");
      expect(await detectEnvironment(dir)).toMatchObject({
        stacks: ["python"],
        packageManager: "unknown",
        hasTypeScript: false,
      });
    },
  );

  it("detects stack, package manager, suggested profile, and installed AI tools", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-detect-"));
    tempDirs.push(dir);

    await writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({
        name: "demo-saas",
        dependencies: { next: "15.0.0", react: "19.0.0" },
        devDependencies: { typescript: "5.9.0", "@biomejs/biome": "2.6.9" },
      }),
      "utf8",
    );
    await writeFile(
      path.join(dir, "pnpm-lock.yaml"),
      "lockfileVersion: '9.0'\n",
      "utf8",
    );
    await writeFile(path.join(dir, "tsconfig.json"), "{}\n", "utf8");
    await mkdir(path.join(dir, ".claude"), { recursive: true });
    await mkdir(path.join(dir, ".cursor"), { recursive: true });

    const env = await detectEnvironment(dir);
    expect(env.projectName).toBe("demo-saas");
    expect(env.packageManager).toBe("pnpm");
    expect(env.stacks).toContain("ts-node");
    expect(env.stacks).toContain("nextjs");
    expect(env.hasTypeScript).toBe(true);
    expect(env.hasBiome).toBe(true);
    expect(env.suggestedProfile).toBe("saas-web");
    expect(env.detectedAgents).toEqual(["claude", "cursor"]);
  });

  it("generates idempotent, valid JSON/YAML/Markdown/TOML artifacts with ARX markers and budgets", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-gen-"));
    tempDirs.push(dir);

    await writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({
        name: "cli-tool",
        bin: { tool: "./dist/bin.js" },
        devDependencies: { typescript: "5.9.0" },
      }),
      "utf8",
    );

    const env = await detectEnvironment(dir);
    expect(env.suggestedProfile).toBe("cli");

    const first = generateAdapterArtifacts(env, {
      profile: "cli",
      mode: "production",
      todayIsoDate: "2026-11-28",
    });
    const second = generateAdapterArtifacts(env, {
      profile: "cli",
      mode: "production",
      todayIsoDate: "2026-11-28",
    });

    expect(second).toEqual(first);

    const byPath = new Map(first.map((artifact) => [artifact.path, artifact]));

    const agents = byPath.get("AGENTS.md");
    expect(agents?.ownership).toBe("merged");
    expect(agents?.content).toContain(ARX_MARKERS.START);
    expect(agents?.content).toContain(ARX_MARKERS.END);
    expect(agents?.content.split("\n").length).toBeLessThanOrEqual(200);

    const status = byPath.get("docs/STATUS.md");
    expect(status?.ownership).toBe("user-owned");
    expect(status?.content.split("\n").length).toBeLessThanOrEqual(50);

    const claudeSettings = byPath.get(".claude/settings.json");
    expect(claudeSettings?.ownership).toBe("merged");
    const parsedJson = JSON.parse(claudeSettings?.content ?? "{}") as {
      hooks?: { PostToolUse?: unknown[]; Stop?: unknown[] };
    };
    expect(parsedJson.hooks?.PostToolUse).toHaveLength(1);
    expect(parsedJson.hooks?.Stop).toHaveLength(1);

    const ciYml = byPath.get(".github/workflows/ci.yml");
    expect(ciYml?.ownership).toBe("merged");
    expect(ciYml?.content).toContain(ARX_MARKERS.YAML_START);
    expect(ciYml?.content).toContain("ubuntu-latest");
    expect(ciYml?.content).toContain("macos-latest");
    expect(ciYml?.content).toContain("windows-latest");

    const cursorRule = byPath.get(".cursor/rules/arx-core.mdc");
    expect(cursorRule?.ownership).toBe("managed");
    expect(cursorRule?.content.startsWith("---\n")).toBe(true);

    const codexToml = byPath.get(".codex/config.toml");
    expect(codexToml?.ownership).toBe("managed");
    expect(codexToml?.content).toContain('profile = "cli"');
  });
});
