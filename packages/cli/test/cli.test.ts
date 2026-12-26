import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ARX_VERSION, EXIT_CODES } from "@arx-hq/contracts";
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

  it("doctor reads and budgets lowercase agents.md", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-doctor-agents-"));
    tempDirs.push(dir);
    await writeFile(path.join(dir, "agents.md"), "# Rules\n");
    const doctorIo = createCaptureIo();
    await runCli(["doctor", "--json", "--cwd", dir], doctorIo.io);
    expect(JSON.parse(doctorIo.out.join("\n"))).toMatchObject({
      checks: expect.arrayContaining([
        { name: "agents-md", status: "ok", detail: "1 / 200 lines" },
      ]),
    });
  });

  it("check reports unavailable project scripts without fake test or build findings", async () => {
    const dir = await mkdtemp(
      path.join(os.tmpdir(), "arx-check-prerequisites-"),
    );
    tempDirs.push(dir);
    const missingTool = "arx-test-fixture-uninstalled-tool";
    await writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({
        name: "missing-prerequisites",
        scripts: { test: missingTool, build: missingTool },
      }),
    );
    const checkIo = createCaptureIo();
    expect(await runCli(["check", "--json", "--cwd", dir], checkIo.io)).toBe(
      EXIT_CODES.YELLOW,
    );
    expect(JSON.parse(checkIo.out.join("\n"))).toMatchObject({
      scorecard: {
        findings: [],
        coverage: {
          status: "incomplete",
          collectors: expect.arrayContaining([
            expect.objectContaining({
              name: "test-runner",
              status: "unavailable",
              reason: expect.stringContaining("Install project dependencies"),
            }),
            expect.objectContaining({
              name: "ops-build",
              status: "unavailable",
              reason: expect.stringContaining("Install project dependencies"),
            }),
          ]),
        },
      },
    });
  });

  it.each([
    {
      manager: "npm",
      lockfile: "package-lock.json",
      lockfileContents:
        '{"name":"fresh-project","lockfileVersion":3,"packages":{"":{"name":"fresh-project"}}}',
      setup: "cache: npm",
      install: "npm ci",
      check: "npx --yes",
    },
    {
      manager: "pnpm",
      lockfile: "pnpm-lock.yaml",
      lockfileContents: "lockfileVersion: '9.0'\nimporters:\n  .: {}\n",
      setup: "uses: pnpm/action-setup@v6",
      install: "pnpm install --frozen-lockfile",
      check: "pnpm dlx",
    },
    {
      manager: "yarn",
      lockfile: "yarn.lock",
      lockfileContents: "# yarn lockfile v1\n",
      setup: "run: corepack enable yarn",
      install: "yarn install --frozen-lockfile",
      check: "npx --yes",
    },
    {
      manager: "bun",
      lockfile: "bun.lock",
      lockfileContents:
        '{"lockfileVersion":1,"workspaces":{"":{"name":"fresh-project"}},"packages":{}}',
      setup: "uses: oven-sh/setup-bun@v2",
      install: "bun install --frozen-lockfile",
      check: "bunx",
    },
  ])(
    "generates a pinned CI workflow for a fresh $manager project",
    async ({ manager, lockfile, lockfileContents, setup, install, check }) => {
      const dir = await mkdtemp(path.join(os.tmpdir(), `arx-init-${manager}-`));
      tempDirs.push(dir);
      await writeFile(
        path.join(dir, "package.json"),
        '{"name":"fresh-project","version":"1.0.0"}',
      );
      await writeFile(path.join(dir, lockfile), lockfileContents);

      const { io } = createCaptureIo();
      expect(await runCli(["init", "--cwd", dir], io)).toBe(EXIT_CODES.GREEN);
      const yaml = await readFile(
        path.join(dir, ".github/workflows/ci.yml"),
        "utf8",
      );
      const installStep = [
        "      - name: Install dependencies",
        `        run: ${install}`,
        "      - name: Run Arx Quality Gate",
        `        run: ${check} @arx-hq/cli@${ARX_VERSION} check --ci`,
      ].join("\n");
      expect(yaml).toContain("uses: actions/setup-node@v4");
      expect(yaml).toContain(setup);
      expect(yaml).toContain(installStep);
      expect(yaml.indexOf(setup)).toBeLessThan(yaml.indexOf(installStep));
      expect(yaml).not.toMatch(/\brun: (?:npx arx|pnpm exec arx)\b/);
      if (manager !== "npm") {
        expect(yaml).not.toContain("run: npm ci");
      }
    },
  );

  it("returns an incomplete non-green gate when the requested pillar has no collectors in the tier", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-cli-no-coverage-"));
    tempDirs.push(dir);
    const args = ["check", "--pillar", "TEST", "--tier", "T1", "--cwd", dir];
    const json = createCaptureIo();
    expect(await runCli([...args, "--json"], json.io)).toBe(EXIT_CODES.YELLOW);
    expect(JSON.parse(json.out.join("\n"))).toMatchObject({
      executedCollectors: [],
      scorecard: {
        status: "yellow",
        overallScore: 0,
        coverage: {
          status: "incomplete",
          reason: "No scored checks completed for this run.",
        },
        pillarScores: { TEST: { status: "not_applicable" } },
      },
    });

    const terminal = createCaptureIo();
    expect(await runCli(args, terminal.io)).toBe(EXIT_CODES.YELLOW);
    expect(terminal.out.join("\n")).toContain("INCOMPLETE COVERAGE");
    expect(terminal.out.join("\n")).toContain("NOT APPLICABLE");
    expect(terminal.out.join("\n")).not.toContain("Ready to ship");

    const certificate = createCaptureIo();
    expect(
      await runCli(
        ["report", "--format", "certificate", "--cwd", dir],
        certificate.io,
      ),
    ).toBe(EXIT_CODES.GREEN);
    expect(certificate.out.join("\n")).toContain(
      "NOT VERIFIED — INCOMPLETE COVERAGE",
    );
    expect(certificate.out.join("\n")).not.toContain(
      "VERIFIED PRODUCTION READY",
    );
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

    const sarifIo = createCaptureIo();
    expect(
      await runCli(["report", "--format", "sarif", "--cwd", dir], sarifIo.io),
    ).toBe(EXIT_CODES.GREEN);
    const sarif = JSON.parse(sarifIo.out.join("\n"));
    expect(sarif).toMatchObject({
      version: "2.1.0",
      runs: [{ tool: { driver: { name: "Arx", version: ARX_VERSION } } }],
    });
    const sarifPath = path.join(dir, "out/arx.sarif");
    expect(
      await runCli(
        ["report", "--format", "sarif", "--out", sarifPath, "--cwd", dir],
        sarifIo.io,
      ),
    ).toBe(EXIT_CODES.GREEN);
    expect(JSON.parse(await readFile(sarifPath, "utf8"))).toEqual(sarif);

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
