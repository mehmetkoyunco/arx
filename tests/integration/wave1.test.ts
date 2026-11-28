import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runCli } from "@arx-hq/cli";
import { EXIT_CODES, type ScorecardSnapshot } from "@arx-hq/contracts";
import { afterEach, describe, expect, it } from "vitest";

const FIXTURES_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "fixtures",
);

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

describe("Wave 1 fixture integration tests", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("clean-ts-app passes arx check with GREEN status and exit code 0", async () => {
    const workDir = await mkdtemp(path.join(os.tmpdir(), "arx-clean-fix-"));
    tempDirs.push(workDir);
    await cp(path.join(FIXTURES_DIR, "clean-ts-app"), workDir, {
      recursive: true,
    });

    const capture = createCaptureIo();
    const exitCode = await runCli(
      ["check", "--json", "--cwd", workDir],
      capture.io,
    );

    expect(exitCode).toBe(EXIT_CODES.GREEN);
    const payload = JSON.parse(capture.out.join("\n")) as {
      scorecard: ScorecardSnapshot;
    };
    expect(payload.scorecard.status).toBe("green");
    expect(payload.scorecard.blocked).toBe(false);
    expect(payload.scorecard.overallScore).toBe(100);
    expect(payload.scorecard.findings).toEqual([]);
  });

  it("broken-vibe-app fails arx check with RED BLOCKED (exit 2) and full repairQueue", async () => {
    const workDir = await mkdtemp(path.join(os.tmpdir(), "arx-broken-fix-"));
    tempDirs.push(workDir);
    await cp(path.join(FIXTURES_DIR, "broken-vibe-app"), workDir, {
      recursive: true,
    });

    const capture = createCaptureIo();
    const exitCode = await runCli(
      ["check", "--json", "--cwd", workDir],
      capture.io,
    );

    expect(exitCode).toBe(EXIT_CODES.RED);
    const payload = JSON.parse(capture.out.join("\n")) as {
      scorecard: ScorecardSnapshot;
    };
    expect(payload.scorecard.status).toBe("red");
    expect(payload.scorecard.blocked).toBe(true);

    const findingIds = new Set(payload.scorecard.repairQueue.map((f) => f.id));
    expect(findingIds.has("SEC-01")).toBe(true);
    expect(findingIds.has("ARCH-03")).toBe(true);
    expect(findingIds.has("CODE-01")).toBe(true);
    expect(findingIds.has("CODE-04")).toBe(true);
    expect(findingIds.has("TEST-01")).toBe(true);
    expect(findingIds.has("OPS-01")).toBe(true);

    expect(payload.scorecard.repairQueue[0]?.severity).toBe("blocker");
  });

  it("arx update preserves user-owned docs/PROJECT.md byte-for-byte and emits .diff warning on modified managed files", async () => {
    const workDir = await mkdtemp(path.join(os.tmpdir(), "arx-upd-fix-"));
    tempDirs.push(workDir);
    await cp(path.join(FIXTURES_DIR, "clean-ts-app"), workDir, {
      recursive: true,
    });

    const initCap = createCaptureIo();
    expect(
      await runCli(["init", "--profile", "cli", "--cwd", workDir], initCap.io),
    ).toBe(EXIT_CODES.GREEN);

    const projectDocPath = path.join(workDir, "docs/PROJECT.md");
    const customProjectContent =
      "# Sacred User Project Spec\n\nDo NOT touch a single byte of this file.\n";
    await writeFile(projectDocPath, customProjectContent, "utf8");

    const managedRulePath = path.join(workDir, ".cursor/rules/arx-core.mdc");
    const customManagedRule = "# User customized Cursor rule\n";
    await writeFile(managedRulePath, customManagedRule, "utf8");

    const updateCap = createCaptureIo();
    expect(
      await runCli(
        ["update", "--profile", "cli", "--json", "--cwd", workDir],
        updateCap.io,
      ),
    ).toBe(EXIT_CODES.GREEN);

    const payload = JSON.parse(updateCap.out.join("\n")) as {
      actions: {
        path: string;
        action: string;
        diffPreview?: string;
      }[];
      conflicts: { path: string; diffPreview?: string }[];
    };

    const byPath = new Map(payload.actions.map((a) => [a.path, a]));
    expect(byPath.get("docs/PROJECT.md")?.action).toBe("preserve");
    expect(byPath.get(".cursor/rules/arx-core.mdc")?.action).toBe("conflict");
    expect(byPath.get(".cursor/rules/arx-core.mdc")?.diffPreview).toContain(
      "User customized Cursor rule",
    );
    expect(payload.conflicts).toHaveLength(1);

    expect(await readFile(projectDocPath, "utf8")).toBe(customProjectContent);
    expect(await readFile(managedRulePath, "utf8")).toBe(customManagedRule);
  });
});
