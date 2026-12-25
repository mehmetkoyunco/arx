import type { MetricFinding } from "@arx-hq/contracts";
import { expect, it } from "vitest";
import { STUDIO_TEXT } from "../src/i18n.js";
import {
  matchCommands,
  PALETTE_COMMANDS,
  renderCommandPalette,
} from "../src/ui-command-palette.js";
import { buildFixPrompt, filterFindings } from "../src/ui-findings.js";

const blocker: MetricFinding = {
  id: "SEC-01",
  fingerprint: "a".repeat(64),
  pillar: "SEC",
  collector: "sec",
  tier: "T1",
  severity: "blocker",
  title: "Unsafe configuration",
  plainSummary: "The policy is missing",
  evidence: {
    file: "src/settings.ts",
    line: 12,
    column: 4,
    snippet: "raw source snippet",
  },
  repairHint: "Enable the required policy.",
  autoFixable: false,
};
const high: MetricFinding = {
  ...blocker,
  id: "CODE-02",
  fingerprint: "b".repeat(64),
  pillar: "CODE",
  title: "Lint rule",
  plainSummary: "The formatter found a mismatch.",
  severity: "high",
  evidence: {},
  autoFixable: true,
};
const defaults = { query: "", severity: "all", pillar: "all", autoOnly: false };

it("filters independently and combines severity, pillar, search, and auto-fixability", () => {
  const findings = [blocker, high];
  expect(filterFindings(findings, defaults)).toEqual(findings);
  for (const query of [
    " sec-01  ",
    "UNSAFE",
    "policy is missing",
    "SETTINGS.TS",
  ]) {
    expect(filterFindings(findings, { ...defaults, query })).toEqual([blocker]);
  }
  expect(
    filterFindings(findings, { ...defaults, severity: "blocker" }),
  ).toEqual([blocker]);
  expect(filterFindings(findings, { ...defaults, pillar: "CODE" })).toEqual([
    high,
  ]);
  expect(filterFindings(findings, { ...defaults, autoOnly: true })).toEqual([
    high,
  ]);
  expect(
    filterFindings(findings, {
      query: "lint",
      severity: "high",
      pillar: "CODE",
      autoOnly: true,
    }),
  ).toEqual([high]);
  expect(
    filterFindings(findings, { ...defaults, pillar: "SEC", autoOnly: true }),
  ).toEqual([]);
  expect(filterFindings([], defaults)).toEqual([]);
});

it("builds a localized defensive prompt with one block per finding and safe diagnostic context", () => {
  const prompt = buildFixPrompt([blocker, high], STUDIO_TEXT.en);
  expect(prompt).toContain("Rule ID: SEC-01 (SEC)");
  expect(prompt).toContain("File / line: src/settings.ts:12:4");
  expect(prompt).toContain("Severity: Blocker");
  expect(prompt).toContain("Evidence (sec): The policy is missing");
  expect(prompt).toContain("Remediation: Enable the required policy.");
  expect(prompt).toContain("Rule ID: CODE-02 (CODE)");
  expect(prompt).toContain("No file reported");
  expect(prompt).not.toContain("raw source snippet");
  expect(prompt).toContain("Acceptance criteria");
  expect(buildFixPrompt([blocker], STUDIO_TEXT.tr)).toContain(
    "Kabul ölçütleri",
  );
  expect(buildFixPrompt([], STUDIO_TEXT.en)).toBe("");
});

it("lists localized commands, searches labels and shortcut keys, and handles no matches", () => {
  expect(
    matchCommands(PALETTE_COMMANDS, "", STUDIO_TEXT.en, "en"),
  ).toHaveLength(9);
  expect(matchCommands(PALETTE_COMMANDS, "2", STUDIO_TEXT.en, "en")).toEqual([
    PALETTE_COMMANDS[5],
  ]);
  expect(
    matchCommands(PALETTE_COMMANDS, "onizleme", STUDIO_TEXT.tr, "tr"),
  ).toEqual([PALETTE_COMMANDS[6]]);
  expect(
    matchCommands(PALETTE_COMMANDS, "absent", STUDIO_TEXT.en, "en"),
  ).toEqual([]);
  expect(renderCommandPalette()).toContain('aria-labelledby="palette-title"');
  expect(renderCommandPalette()).toContain(STUDIO_TEXT.tr.paletteEmpty);
  expect(Object.keys(STUDIO_TEXT.tr).sort()).toEqual(
    Object.keys(STUDIO_TEXT.en).sort(),
  );
  for (const { label } of PALETTE_COMMANDS) {
    expect(STUDIO_TEXT.en[label]).not.toBe(STUDIO_TEXT.tr[label]);
  }
});
