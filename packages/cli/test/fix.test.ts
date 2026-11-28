import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { EXIT_CODES } from "@arx-hq/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { runCli } from "../src/index.js";

describe("arx fix --safe", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("safely protects .env in .gitignore and syncs missing process.env keys to .env.example", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-fix-safe-"));
    tempDirs.push(dir);

    await mkdir(path.join(dir, "src"), { recursive: true });
    await writeFile(path.join(dir, ".env"), "SECRET=local-only\n", "utf8");
    await writeFile(path.join(dir, ".gitignore"), "dist/\n", "utf8");
    await writeFile(
      path.join(dir, "src/index.ts"),
      "export const url = process.env.DATABASE_URL; export const port = process.env.APP_PORT;\n",
      "utf8",
    );
    await writeFile(path.join(dir, ".env.example"), "APP_PORT=3000\n", "utf8");

    const dryOut: string[] = [];
    const dryCode = await runCli(
      ["fix", "--safe", "--dry-run", "--json", "--cwd", dir],
      { stdout: (s) => dryOut.push(s), stderr: () => undefined },
    );
    expect(dryCode).toBe(EXIT_CODES.GREEN);
    const dryPayload = JSON.parse(dryOut.join("\n")) as {
      dryRun: boolean;
      fixes: { id: string; applied: boolean }[];
    };
    expect(dryPayload.dryRun).toBe(true);
    expect(dryPayload.fixes.map((f) => f.id).sort()).toEqual([
      "OPS-02",
      "SEC-02",
    ]);
    expect(dryPayload.fixes.every((f) => f.applied === false)).toBe(true);

    const applyOut: string[] = [];
    const applyCode = await runCli(["fix", "--safe", "--json", "--cwd", dir], {
      stdout: (s) => applyOut.push(s),
      stderr: () => undefined,
    });
    expect(applyCode).toBe(EXIT_CODES.GREEN);

    const gitignore = await readFile(path.join(dir, ".gitignore"), "utf8");
    expect(gitignore).toContain("dist/");
    expect(gitignore).toContain(".env");
    expect(gitignore).toContain("!.env.example");

    const envExample = await readFile(path.join(dir, ".env.example"), "utf8");
    expect(envExample).toContain("APP_PORT=3000");
    expect(envExample).toContain("DATABASE_URL=");

    const secondOut: string[] = [];
    await runCli(["fix", "--safe", "--json", "--cwd", dir], {
      stdout: (s) => secondOut.push(s),
      stderr: () => undefined,
    });
    const secondPayload = JSON.parse(secondOut.join("\n")) as {
      fixes: unknown[];
    };
    expect(secondPayload.fixes).toEqual([]);
  });
});
