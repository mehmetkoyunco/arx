import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { scanDesignTokens, scanUxStaticAst } from "@arx-hq/collectors-browser";
import {
  createArchDocLintCollector,
  createCodeDeadCollector,
  createOpsEnvExampleCollector,
  scanContentForSecrets,
  scanSourceForAiSlop,
} from "@arx-hq/collectors-core";
import { defineArxConfig, type ExecutionContext } from "@arx-hq/contracts";
import { afterEach, describe, expect, it } from "vitest";

function makeCtx(rootDir: string): ExecutionContext {
  return {
    rootDir,
    config: defineArxConfig({ profile: "saas-web", mode: "production" }),
    stacks: ["ts-node", "react"],
    packageManager: "pnpm",
    hasGit: false,
    tier: "T2",
    tiersToRun: ["T1", "T2"],
    ci: false,
  };
}

describe("v0.4.2 evidence-calibrated precision acceptance tests (Bağlam 1.0.6 feedback)", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("P1 SEC-01: treats wholly-placeholder provider examples identically literal vs concatenated, while catching synthetic non-placeholder keys in the same test file", () => {
    const literalFixture =
      'const docExample = "sk-proj-placeholder-example-value";\n';
    const concatFixture =
      'const docExample = ["sk", "proj", "placeholder", "example", "value"].join("-");\n';

    const literalFindings = scanContentForSecrets(
      "test/guards.test.ts",
      literalFixture,
    );
    const concatFindings = scanContentForSecrets(
      "test/guards.test.ts",
      concatFixture,
    );

    expect(literalFindings).toEqual([]);
    expect(literalFindings).toEqual(concatFindings);

    const syntheticControl = [
      "sk",
      "proj",
      "example",
      "9xK4mP2vQ7nR8wL5zB3tY6cD",
    ].join("-");
    const realLikeInTest = `const leaked = "${syntheticControl}";\n`;
    const controlFindings = scanContentForSecrets(
      "test/guards.test.ts",
      realLikeInTest,
    );

    expect(controlFindings).toHaveLength(1);
    expect(controlFindings[0]?.id).toBe("SEC-01");
    expect(controlFindings[0]?.severity).toBe("blocker");
    expect(controlFindings[0]?.plainSummary).toContain("non-placeholder");
    expect(controlFindings[0]?.evidence.snippet).not.toContain(
      "9xK4mP2vQ7nR8wL5zB3tY6cD",
    );
  });

  it("P1 UX-02: ignores stopPropagation-only containers, flags action divs, and still flags role-only incomplete fixes", () => {
    const stopPropContainer = [
      "export function Actions({ onApprove }: { onApprove: () => void }) {",
      '  return <div className="actions" onClick={(ev) => ev.stopPropagation()}><button type="button" onClick={onApprove}>Approve</button></div>;',
      "}",
    ].join("\n");
    expect(
      scanUxStaticAst("ui/src/screens/Inbox.tsx", stopPropContainer).filter(
        (f) => f.id === "UX-02",
      ),
    ).toEqual([]);

    const bareActionDiv = [
      "export function Row({ id, approve }: { id: string; approve: (id: string) => void }) {",
      "  return <div onClick={() => approve(id)}>Approve</div>;",
      "}",
    ].join("\n");
    const bareFindings = scanUxStaticAst(
      "ui/src/screens/Inbox.tsx",
      bareActionDiv,
    ).filter((f) => f.id === "UX-02");
    expect(bareFindings).toHaveLength(1);
    expect(bareFindings[0]?.severity).toBe("high");

    const roleOnlyActionDiv = [
      "export function Row({ id, approve }: { id: string; approve: (id: string) => void }) {",
      '  return <div role="button" onClick={() => approve(id)}>Approve</div>;',
      "}",
    ].join("\n");
    const roleOnlyFindings = scanUxStaticAst(
      "ui/src/screens/Inbox.tsx",
      roleOnlyActionDiv,
    ).filter((f) => f.id === "UX-02");
    expect(roleOnlyFindings).toHaveLength(1);
    expect(roleOnlyFindings[0]?.title).toContain("tabIndex");
    expect(roleOnlyFindings[0]?.title).toContain("keyboard handler");

    const interactiveChildContainer = [
      "export function Card({ open, edit }: { open: () => void; edit: () => void }) {",
      '  return <div onClick={open}><button type="button" onClick={edit}>Edit</button></div>;',
      "}",
    ].join("\n");
    const nestedFindings = scanUxStaticAst(
      "ui/src/screens/Inbox.tsx",
      interactiveChildContainer,
    ).filter((f) => f.id === "UX-02");
    expect(nestedFindings).toHaveLength(1);
    expect(nestedFindings[0]?.repairHint).toContain("nested buttons");
  });

  it("P2 CODE-04: differentiates best-effort launch fallback catch from silent DB write failure, and separates test helper explicit any", () => {
    const launchFallback = [
      "export function openPanel(url: string): string {",
      "  try {",
      "    launchBrowser(url);",
      "  } catch {}",
      "  return url;",
      "}",
    ].join("\n");
    const dbSilentFailure = [
      "export async function saveRecord(db: { insert: (r: unknown) => Promise<void> }, row: unknown) {",
      "  try {",
      "    await db.insert(row);",
      "  } catch {}",
      '  return { ok: true, status: "saved" };',
      "}",
    ].join("\n");

    const launchFindings = scanSourceForAiSlop(
      "src/ui/launch.ts",
      launchFallback,
      400,
    );
    const dbFindings = scanSourceForAiSlop(
      "src/storage.ts",
      dbSilentFailure,
      400,
    );

    expect(launchFindings).toHaveLength(1);
    expect(launchFindings[0]?.severity).toBe("medium");
    expect(dbFindings).toHaveLength(1);
    expect(dbFindings[0]?.severity).toBe("high");

    const testHelperAny =
      "export function stub(input: any): unknown { return input; }\n";
    const anyFindings = scanSourceForAiSlop(
      "test/ui-helpers.ts",
      testHelperAny,
      400,
    );
    expect(anyFindings).toHaveLength(1);
    expect(anyFindings[0]?.severity).toBe("medium");
    expect(anyFindings[0]?.title).toContain("test helper");
  });

  it("P2 OPS-02: ignores OS vars (APPDATA/XDG_CONFIG_HOME) and test-only flags, and distinguishes README-documented vs undocumented app env vars", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-ops02-"));
    tempDirs.push(dir);
    await mkdir(path.join(dir, "src"), { recursive: true });
    await mkdir(path.join(dir, "test"), { recursive: true });

    await writeFile(
      path.join(dir, "README.tr.md"),
      "# App\n\n- `BAGLAM_DB`: Veritabanı yolu\n",
      "utf8",
    );
    await writeFile(
      path.join(dir, "src/config.ts"),
      [
        "export const cfg = {",
        "  osWin: process.env.APPDATA,",
        "  osLinux: process.env.XDG_CONFIG_HOME,",
        "  db: process.env.BAGLAM_DB,",
        "  secret: process.env.UNDOC_APP_TOKEN,",
        "};",
      ].join("\n"),
      "utf8",
    );
    await writeFile(
      path.join(dir, "test/helpers.ts"),
      "export const testFlag = process.env.TEST_ONLY_HARNESS_FLAG;\n",
      "utf8",
    );

    const collector = createOpsEnvExampleCollector();
    const findings = await collector.run(makeCtx(dir));

    const byKey = new Map(findings.map((f) => [f.evidence.snippet ?? "", f]));
    expect(byKey.has("process.env.APPDATA")).toBe(false);
    expect(byKey.has("process.env.XDG_CONFIG_HOME")).toBe(false);
    expect(byKey.has("process.env.TEST_ONLY_HARNESS_FLAG")).toBe(false);

    const baglamDb = byKey.get("process.env.BAGLAM_DB");
    expect(baglamDb?.severity).toBe("low");
    expect(baglamDb?.title).toContain("README.tr.md");

    const undoc = byKey.get("process.env.UNDOC_APP_TOKEN");
    expect(undoc?.severity).toBe("medium");
    expect(undoc?.title).toContain("missing from .env.example and docs");
  });

  it("P3 CODE-05 & ARCH-03: resolves sub-package package.json#scripts references and flags stale published version claims in docs/STATUS.md", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-p3-"));
    tempDirs.push(dir);
    await mkdir(path.join(dir, "site/scripts"), { recursive: true });
    await mkdir(path.join(dir, "docs"), { recursive: true });

    await writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({ name: "demo", version: "1.0.6" }),
      "utf8",
    );
    await writeFile(
      path.join(dir, "site/package.json"),
      JSON.stringify({
        name: "demo-site",
        scripts: { check: "node scripts/check.mjs" },
      }),
      "utf8",
    );
    await writeFile(
      path.join(dir, "site/scripts/check.mjs"),
      "console.log('ok');\n",
      "utf8",
    );
    await writeFile(
      path.join(dir, "docs/STATUS.md"),
      [
        "# Status",
        "- Yayımdaki sürüm: 1.0.1",
        "- Historical note: v1.0.0 launched earlier",
      ].join("\n"),
      "utf8",
    );

    const deadFindings = await createCodeDeadCollector().run(makeCtx(dir));
    expect(deadFindings).toEqual([]);

    const docFindings = await createArchDocLintCollector().run(makeCtx(dir));
    expect(docFindings).toHaveLength(1);
    expect(docFindings[0]?.id).toBe("ARCH-03");
    expect(docFindings[0]?.severity).toBe("medium");
    expect(docFindings[0]?.title).toContain("1.0.1");
    expect(docFindings[0]?.title).toContain("1.0.6");
  });

  it("v0.4.4 prioritization: defaults ARCH-03 doc line budget to low (configurable to high), distinguishes log-sink vs DB-freshness catches, and groups DES-01 per file", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-prio-"));
    tempDirs.push(dir);
    await mkdir(path.join(dir, "docs"), { recursive: true });
    await writeFile(
      path.join(dir, "docs/STATUS.md"),
      Array.from({ length: 65 }, (_, idx) => `status line ${idx + 1}`).join(
        "\n",
      ),
      "utf8",
    );

    const defaultDocFindings = await createArchDocLintCollector().run(
      makeCtx(dir),
    );
    expect(defaultDocFindings).toHaveLength(1);
    expect(defaultDocFindings[0]?.id).toBe("ARCH-03");
    expect(defaultDocFindings[0]?.severity).toBe("low");

    const strictDocCtx: ExecutionContext = {
      ...makeCtx(dir),
      config: defineArxConfig({
        profile: "saas-web",
        mode: "production",
        budgets: { docBudgetSeverity: "high" },
      }),
    };
    const elevatedDocFindings =
      await createArchDocLintCollector().run(strictDocCtx);
    expect(elevatedDocFindings).toHaveLength(1);
    expect(elevatedDocFindings[0]?.severity).toBe("high");

    const logWriteCode = [
      "export function recordHookEvent(hookLogPath: string, line: string) {",
      "  try {",
      "    appendFileSync(hookLogPath, line);",
      "  } catch {}",
      "}",
    ].join("\n");
    const nestedErrLogCode = [
      "export function runHook(errFile: string, fn: () => void) {",
      "  try {",
      "    fn();",
      "  } catch (err) {",
      "    try {",
      "      appendFileSync(errFile, String(err));",
      "    } catch {}",
      "  }",
      "}",
    ].join("\n");
    const dbPollCode = [
      "export function pollPanel(db: { query: (sql: string) => unknown[] }) {",
      "  try {",
      "    // Ignore errors when server is closed during shutdown",
      '    return db.query("SELECT * FROM events");',
      "  } catch {}",
      "}",
    ].join("\n");
    const saveWithConsoleCode = [
      "export async function persistOrder(order: unknown, saveOrder: (o: unknown) => Promise<void>) {",
      "  try {",
      "    await saveOrder(order);",
      '    console.log("saved");',
      "  } catch {}",
      "}",
    ].join("\n");
    const logFindings = scanSourceForAiSlop("src/hook.ts", logWriteCode, 400);
    const nestedLogFindings = scanSourceForAiSlop(
      "src/hook.ts",
      nestedErrLogCode,
      400,
    );
    const dbFindings = scanSourceForAiSlop("src/ui/server.ts", dbPollCode, 400);
    const saveWithLogFindings = scanSourceForAiSlop(
      "src/orders.ts",
      saveWithConsoleCode,
      400,
    );
    expect(logFindings).toHaveLength(1);
    expect(logFindings[0]?.severity).toBe("medium");
    expect(nestedLogFindings).toHaveLength(1);
    expect(nestedLogFindings[0]?.severity).toBe("medium");
    expect(dbFindings).toHaveLength(1);
    expect(dbFindings[0]?.severity).toBe("high");
    expect(saveWithLogFindings).toHaveLength(1);
    expect(saveWithLogFindings[0]?.severity).toBe("high");

    const repeatedCss = [
      ".a { color: #ff00aa; }",
      ".b { background: #112233; }",
      ".c { border-color: #445566; }",
      ".d { color: rgb(10, 20, 30); }",
      ".e { color: #778899; }",
      ".f { color: #aabbcc; }",
      ".g { color: #ddeeff; }",
      ".h { color: #123456; }",
    ].join("\n");
    const tokenScan = scanDesignTokens("ui/src/styles.css", repeatedCss);
    expect(tokenScan.occurrenceCount).toBe(8);
    expect(tokenScan.findings).toHaveLength(1);
    expect(tokenScan.findings[0]?.title).toContain("8 occurrences");
    expect(tokenScan.findings[0]?.plainSummary).toContain(
      "1, 2, 3, 4, 5, 6, 7, 8",
    );
    expect(tokenScan.findings[0]?.evidence.snippet).toContain("L8:#123456");
  });
});
