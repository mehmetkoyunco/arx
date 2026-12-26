import {
  link,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ARX_PATHS } from "@arx-hq/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { evaluateScorecard } from "../src/scoring.js";
import {
  readLatestScorecard,
  readScorecardHistory,
  writeScorecardState,
} from "../src/state-store.js";

function snapshot(timestamp: string) {
  return evaluateScorecard({
    profile: "cli",
    mode: "production",
    findings: [],
    activePillars: new Set(["CODE"]),
    durationMs: 0,
    timestamp,
  });
}

describe("scorecard state store", () => {
  let rootDir: string;

  beforeEach(async () => {
    rootDir = await mkdtemp(path.join(os.tmpdir(), "arx-state-store-"));
  });

  afterEach(async () => {
    await rm(rootDir, { recursive: true, force: true });
  });

  it("atomically replaces both snapshots without changing their original contents", async () => {
    const previous = snapshot("2026-01-01T00:00:00.000Z");
    const current = snapshot("2026-01-02T00:00:00.000Z");
    await writeScorecardState(rootDir, previous);
    const scorecard = path.join(rootDir, "previous-scorecard.json");
    const lastCheck = path.join(rootDir, "previous-last-check.json");
    await link(path.join(rootDir, ARX_PATHS.SCORECARD), scorecard);
    await link(path.join(rootDir, ARX_PATHS.LAST_CHECK), lastCheck);
    await writeScorecardState(rootDir, current);
    expect(JSON.parse(await readFile(scorecard, "utf8"))).toEqual(previous);
    expect(JSON.parse(await readFile(lastCheck, "utf8"))).toEqual(previous);
    expect(await readLatestScorecard(rootDir)).toEqual(current);
    expect(
      JSON.parse(
        await readFile(path.join(rootDir, ARX_PATHS.LAST_CHECK), "utf8"),
      ),
    ).toEqual(current);
    expect(await readdir(path.join(rootDir, ARX_PATHS.STATE_DIR))).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/\.tmp$/)]),
    );
  });

  it("removes the temporary file when a snapshot cannot be renamed", async () => {
    const destination = path.join(rootDir, ARX_PATHS.SCORECARD);
    await mkdir(destination, { recursive: true });
    await expect(
      writeScorecardState(rootDir, snapshot("2026-01-01T00:00:00.000Z")),
    ).rejects.toThrow();
    expect(await readdir(path.join(rootDir, ARX_PATHS.STATE_DIR))).toEqual([
      path.basename(destination),
    ]);
  });

  it("skips corrupt and schema-invalid rows and tails valid snapshots in order", async () => {
    const first = snapshot("2026-01-01T00:00:00.000Z");
    const second = snapshot("2026-01-02T00:00:00.000Z");
    const latest = {
      ...snapshot("2026-01-03T00:00:00.000Z"),
      coverage: {
        status: "incomplete",
        reason: "ç".repeat(40_000),
        collectors: [],
      },
    };
    await mkdir(path.join(rootDir, ARX_PATHS.STATE_DIR));
    await writeFile(
      path.join(rootDir, ARX_PATHS.HISTORY),
      [
        JSON.stringify(first),
        "{corrupt",
        JSON.stringify(second),
        "{}",
        "",
        JSON.stringify(latest),
        "{unfinished",
      ].join("\r\n"),
    );
    expect(await readScorecardHistory(rootDir)).toEqual([
      first,
      second,
      latest,
    ]);
    expect(await readScorecardHistory(rootDir, 2)).toEqual([second, latest]);
    expect(await readScorecardHistory(rootDir, 12)).toEqual([
      first,
      second,
      latest,
    ]);
    expect(await readScorecardHistory(rootDir, 0)).toEqual([]);

    const next = snapshot("2026-01-04T00:00:00.000Z");
    await writeScorecardState(rootDir, next);
    expect(await readScorecardHistory(rootDir, 2)).toEqual([latest, next]);
  });

  it("returns empty history for missing files and rejects invalid limits", async () => {
    expect(await readScorecardHistory(rootDir)).toEqual([]);
    expect(await readScorecardHistory(rootDir, 12)).toEqual([]);
    await expect(readScorecardHistory(rootDir, -1)).rejects.toThrow(RangeError);
  });
});
