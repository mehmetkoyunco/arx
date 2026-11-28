import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { EXIT_CODES } from "@arx-hq/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { runCli } from "../src/index.js";

function createCaptureIo() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    io: {
      stdout: (line: string) => out.push(line),
      stderr: (line: string) => err.push(line),
    },
  };
}

describe("@arx-hq/cli end-to-end command behavior", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("supports init --dry-run, init, check, report (md/json/html), doctor, and update", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-cli-e2e-"));
    tempDirs.push(dir);

    await mkdir(path.join(dir, "src"), { recursive: true });
    await writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({
        name: "cli-demo-app",
        type: "module",
        scripts: {
          test: 'node -e "process.exit(0)"',
          build: 'node -e "process.exit(0)"',
        },
      }),
      "utf8",
    );
    await writeFile(
      path.join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { strict: true, noEmit: true, target: "ES2022" },
        include: ["src"],
      }),
      "utf8",
    );
    await writeFile(
      path.join(dir, "src/index.ts"),
      "export const greeting = 'hello arx';\n",
      "utf8",
    );

    const dryIo = createCaptureIo();
    const dryCode = await runCli(
      ["init", "--dry-run", "--profile", "cli", "--json", "--cwd", dir],
      dryIo.io,
    );
    expect(dryCode).toBe(EXIT_CODES.GREEN);
    const dryPayload = JSON.parse(dryIo.out.join("\n")) as {
      dryRun: boolean;
      actions: unknown[];
    };
    expect(dryPayload.dryRun).toBe(true);
    expect(dryPayload.actions.length).toBeGreaterThan(5);

    const initIo = createCaptureIo();
    const initCode = await runCli(
      ["init", "--profile", "cli", "--mode", "production", "--cwd", dir],
      initIo.io,
    );
    expect(initCode).toBe(EXIT_CODES.GREEN);

    const checkIo = createCaptureIo();
    const checkCode = await runCli(
      ["check", "--tier", "T1", "--json", "--cwd", dir],
      checkIo.io,
    );
    expect(checkCode).toBe(EXIT_CODES.GREEN);
    const checkPayload = JSON.parse(checkIo.out.join("\n")) as {
      scorecard: { status: string; blocked: boolean; overallScore: number };
    };
    expect(checkPayload.scorecard.status).toBe("green");
    expect(checkPayload.scorecard.blocked).toBe(false);

    const reportHtmlPath = path.join(dir, "out/report.html");
    const reportIo = createCaptureIo();
    const reportCode = await runCli(
      ["report", "--format", "html", "--out", reportHtmlPath, "--cwd", dir],
      reportIo.io,
    );
    expect(reportCode).toBe(EXIT_CODES.GREEN);
    const html = await readFile(reportHtmlPath, "utf8");
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("Arx Production Readiness Report");

    const mdIo = createCaptureIo();
    expect(
      await runCli(["report", "--format", "md", "--cwd", dir], mdIo.io),
    ).toBe(EXIT_CODES.GREEN);
    expect(mdIo.out.join("\n")).toContain("# Arx Production Readiness Report");

    const doctorIo = createCaptureIo();
    expect(await runCli(["doctor", "--json", "--cwd", dir], doctorIo.io)).toBe(
      EXIT_CODES.GREEN,
    );

    const updateIo = createCaptureIo();
    expect(await runCli(["update", "--json", "--cwd", dir], updateIo.io)).toBe(
      EXIT_CODES.GREEN,
    );
  });

  it("returns exit code 3 on invalid flags or invalid arx.config.ts", async () => {
    const cap = createCaptureIo();
    expect(await runCli(["check", "--tier", "T9"], cap.io)).toBe(
      EXIT_CODES.CONFIG_ERROR,
    );

    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-cli-badcfg-"));
    tempDirs.push(dir);
    await writeFile(
      path.join(dir, "arx.config.json"),
      JSON.stringify({ profile: "invalid-profile" }),
      "utf8",
    );

    const badCfgIo = createCaptureIo();
    expect(await runCli(["check", "--cwd", dir], badCfgIo.io)).toBe(
      EXIT_CODES.CONFIG_ERROR,
    );
    expect(badCfgIo.err.join("\n")).toContain("Invalid Arx configuration");
  });
});
