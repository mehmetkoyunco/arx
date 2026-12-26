import { appendFile, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { EXIT_CODES } from "@arx-hq/contracts";
import { evaluateScorecard, writeScorecardState } from "@arx-hq/core";
import { expect, it, vi } from "vitest";
import { formatCheckTerminalOutput } from "../src/formatters.js";
import { runCli } from "../src/index.js";

const complete = evaluateScorecard({
  profile: "cli",
  mode: "production",
  durationMs: 0,
  findings: [],
  activePillars: new Set(["CODE"]),
  collectorCoverage: [{ name: "lint", pillar: "CODE", status: "passed" }],
});
const scorecard = { ...complete, overallScore: 89 };
const meta = { executedCollectors: [], quiet: false };

it("formats positive, negative, zero, and missing PRI baselines next to the score", () => {
  expect(
    formatCheckTerminalOutput(scorecard, { ...meta, previousPri: 84.8 }),
  ).toContain("PRI: 89/100 (+4.2 vs previous)");
  expect(
    formatCheckTerminalOutput(scorecard, { ...meta, previousPri: 90.5 }),
  ).toContain("PRI: 89/100 (-1.5 vs previous)");
  expect(
    formatCheckTerminalOutput(scorecard, {
      ...meta,
      previousPri: 89,
      quiet: true,
    }),
  ).toContain("PRI: 89/100 (0 vs previous)");
  expect(formatCheckTerminalOutput(scorecard, meta)).not.toContain(
    "vs previous",
  );
  expect(formatCheckTerminalOutput(scorecard, meta)).toContain(
    "Run arx ui to open Studio.",
  );
  expect(
    formatCheckTerminalOutput(
      {
        ...scorecard,
        findings: [
          {
            id: "CODE-01",
            severity: "low",
            pillar: "CODE",
            tier: "T1",
            collector: "lint",
            fingerprint: "a".repeat(64),
            title: "Formatting",
            plainSummary: "Needs formatting.",
            repairHint: "Run the formatter.",
            autoFixable: true,
            evidence: {},
          },
        ],
      },
      meta,
    ),
  ).toContain("Run arx fix to apply safe fixes.");
});

it("uses the last complete score despite newer incomplete and malformed history rows in check and audit", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "arx-pri-"));
  try {
    await writeScorecardState(dir, scorecard);
    for (const command of ["check", "audit"]) {
      await appendFile(
        path.join(dir, ".arx/history.jsonl"),
        "broken\n",
        "utf8",
      );
      const io = { stdout: vi.fn(), stderr: vi.fn() };
      expect(
        await runCli(
          [command, "--pillar", "TEST", "--tier", "T1", "--cwd", dir],
          io,
        ),
      ).toBe(EXIT_CODES.YELLOW);
      expect(io.stdout).toHaveBeenCalledWith(
        expect.stringContaining("PRI: 0/100 (-89 vs previous)"),
      );
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
