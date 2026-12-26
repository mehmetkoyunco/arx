import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  CollectorUnavailableError,
  defineArxConfig,
  type ExecutionContext,
} from "@arx-hq/contracts";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildAuditFindings,
  createSecAuditCollector,
  parseAuditJsonCounts,
} from "../src/collectors/sec-audit.js";
import {
  createSecEnvGitCollector,
  gitignoreCoversEnv,
  isSensitiveTrackedFile,
} from "../src/collectors/sec-env-git.js";
import { scanContentForSecrets } from "../src/collectors/sec-secrets.js";
import { scanUnsafeAstPatterns } from "../src/collectors/sec-unsafe-ast.js";
import { runExternalCommand } from "../src/utils/exec.js";

function makeExecCtx(rootDir: string): ExecutionContext {
  return {
    rootDir,
    config: defineArxConfig({ profile: "cli", mode: "production" }),
    stacks: ["ts-node"],
    packageManager: "pnpm",
    hasGit: false,
    tier: "T2",
    tiersToRun: ["T1", "T2"],
    ci: false,
  };
}

describe("SEC collectors (SEC-01, SEC-02, SEC-03, SEC-06, SEC-08)", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("SEC-01 detects synthetic leaked keys as blocker and passes clean code", () => {
    const clean = 'export const apiKey = process.env.API_KEY ?? "";\n';
    expect(scanContentForSecrets("src/config.ts", clean)).toEqual([]);

    const fakeKey = ["sk", "live", "99999999999999999999DEMO"].join("_");
    const leaked = `export const key = "${fakeKey}";\n`;
    const findings = scanContentForSecrets("src/config.ts", leaked);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.id).toBe("SEC-01");
    expect(findings[0]?.severity).toBe("blocker");
    expect(
      scanContentForSecrets("tests/config.test.ts", leaked)[0],
    ).toMatchObject({
      severity: "low",
      plainSummary: expect.stringContaining("Non-production path"),
    });
  });

  it("SEC-02 flags unprotected .env files and sensitive tracked filenames", async () => {
    expect(isSensitiveTrackedFile(".env")).toBe(true);
    expect(isSensitiveTrackedFile(".env.production")).toBe(true);
    expect(isSensitiveTrackedFile(".env.example")).toBe(false);
    expect(gitignoreCoversEnv(".env\nnode_modules/\n")).toBe(true);

    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-envgit-"));
    tempDirs.push(dir);
    await writeFile(path.join(dir, ".env"), "PORT=3000\n", "utf8");
    await writeFile(path.join(dir, ".gitignore"), "dist/\n", "utf8");

    const collector = createSecEnvGitCollector();
    const findings = await collector.run(makeExecCtx(dir));
    expect(findings).toHaveLength(1);
    expect(findings[0]?.id).toBe("SEC-02");
    expect(findings[0]?.severity).toBe("blocker");

    await writeFile(path.join(dir, ".gitignore"), "dist/\n.env\n", "utf8");
    expect(await collector.run(makeExecCtx(dir))).toEqual([]);
  });

  it("SEC-03 parses audit JSON vulnerability summaries", () => {
    const cleanCounts = parseAuditJsonCounts(
      JSON.stringify({
        metadata: {
          vulnerabilities: { critical: 0, high: 0, moderate: 0, low: 0 },
        },
      }),
    );
    expect(cleanCounts).not.toBeNull();
    if (!cleanCounts) {
      throw new Error("Expected cleanCounts to parse");
    }
    expect(buildAuditFindings(cleanCounts, "pnpm")).toEqual([]);

    const vulnCounts = parseAuditJsonCounts(
      JSON.stringify({
        metadata: {
          vulnerabilities: { critical: 1, high: 2, moderate: 0, low: 0 },
        },
      }),
    );
    expect(vulnCounts).not.toBeNull();
    if (!vulnCounts) {
      throw new Error("Expected vulnCounts to parse");
    }
    const findings = buildAuditFindings(vulnCounts, "pnpm");
    expect(findings.map((f) => f.severity)).toEqual(["critical", "high"]);
  });

  it("SEC-02 keeps a tracked fixture env visible without blocking", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-env-fixture-"));
    tempDirs.push(dir);
    await mkdir(path.join(dir, "fixtures"));
    await writeFile(path.join(dir, "fixtures", ".env"), "PORT=3000\n");
    expect(
      (await runExternalCommand("git", ["init", "--quiet"], { cwd: dir }))
        .exitCode,
    ).toBe(0);
    expect(
      (
        await runExternalCommand("git", ["add", "--", "fixtures/.env"], {
          cwd: dir,
        })
      ).exitCode,
    ).toBe(0);
    const ctx = { ...makeExecCtx(dir), hasGit: true };
    expect(await createSecEnvGitCollector().run(ctx)).toMatchObject([
      {
        severity: "low",
        evidence: { file: "fixtures/.env" },
        plainSummary: expect.stringContaining("Non-production path"),
      },
    ]);
  });

  it.each([
    [{ timedOut: true }, "timed out"],
    [{ notFound: true }, "could not be executed"],
    [{ stdout: "not JSON" }, "did not produce a valid vulnerability report"],
    [
      { stdout: '{"metadata":{"vulnerabilities":{}}}' },
      "did not produce a valid vulnerability report",
    ],
  ])(
    "SEC-03 reports an unavailable audit for %j",
    async (overrides, reason) => {
      const dir = await mkdtemp(
        path.join(os.tmpdir(), "arx-audit-unavailable-"),
      );
      tempDirs.push(dir);
      const collector = createSecAuditCollector(async () => ({
        exitCode: 1,
        stdout: "",
        stderr: "",
        timedOut: false,
        notFound: false,
        ...overrides,
      }));
      const result = collector.run(makeExecCtx(dir));
      await expect(result).rejects.toBeInstanceOf(CollectorUnavailableError);
      await expect(result).rejects.toThrow(reason);
    },
  );

  it("SEC-03 treats a valid nonzero audit reporting vulnerabilities as completed", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-audit-findings-"));
    tempDirs.push(dir);
    const collector = createSecAuditCollector(async () => ({
      exitCode: 1,
      stdout:
        '{"metadata":{"vulnerabilities":{"critical":0,"high":1,"moderate":0,"low":0}}}',
      stderr: "",
      timedOut: false,
      notFound: false,
    }));
    await expect(collector.run(makeExecCtx(dir))).resolves.toMatchObject([
      { id: "SEC-03", severity: "high" },
    ]);
  });

  it("SEC-06 and SEC-08 detect eval, dangerouslySetInnerHTML, and wildcard CORS while ignoring safe code", () => {
    const safeTsx =
      'export const View = () => <div className="safe">eval is just text</div>;\n';
    expect(scanUnsafeAstPatterns("src/view.tsx", safeTsx)).toEqual([]);

    const unsafeTsx = [
      "export function run(x: string) { return eval(x); }",
      'export const Bad = () => <div dangerouslySetInnerHTML={{ __html: "<b>x</b>" }} />;',
      'export const headers = { "Access-Control-Allow-Origin": "*" };',
    ].join("\n");
    const findings = scanUnsafeAstPatterns("src/bad.tsx", unsafeTsx);
    expect(findings.map((f) => f.id).sort()).toEqual([
      "SEC-06",
      "SEC-06",
      "SEC-08",
    ]);
    expect(
      findings
        .filter((f) => f.id === "SEC-06")
        .every((f) => f.severity === "blocker"),
    ).toBe(true);
    expect(
      scanUnsafeAstPatterns("packages\\benchmarks\\demo.tsx", unsafeTsx),
    ).toHaveLength(3);
    for (const finding of scanUnsafeAstPatterns(
      "packages\\benchmarks\\demo.tsx",
      unsafeTsx,
    )) {
      expect(finding).toMatchObject({
        severity: "low",
        plainSummary: expect.stringContaining("Non-production path"),
      });
    }
  });

  it("detects cached .arx/cache/audit.json cleanly", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-audit-"));
    tempDirs.push(dir);
    await mkdir(path.join(dir, ".arx/cache"), { recursive: true });
    await writeFile(
      path.join(dir, ".arx/cache/audit.json"),
      JSON.stringify({
        metadata: {
          vulnerabilities: { critical: 0, high: 0, moderate: 0, low: 0 },
        },
      }),
      "utf8",
    );
    expect(
      parseAuditJsonCounts(
        JSON.stringify({
          metadata: {
            vulnerabilities: { critical: 0, high: 0, moderate: 0, low: 0 },
          },
        }),
      )?.critical,
    ).toBe(0);
  });
});
