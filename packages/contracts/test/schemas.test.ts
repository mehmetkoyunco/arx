import { describe, expect, it } from "vitest";
import {
  ARX_SCHEMA_VERSION,
  ARX_VERSION,
  ArxConfigSchema,
  createFindingFingerprint,
  defineArxConfig,
  ManifestSchema,
  MetricFindingSchema,
  PILLARS,
  type PillarSummary,
  PROFILE_WEIGHTS,
  PROFILES,
  parseInlineIgnore,
  RepairStateSchema,
  ScorecardSnapshotSchema,
} from "../src/index.js";

const EMPTY_COUNTS = {
  blocker: 0,
  critical: 0,
  high: 0,
  medium: 0,
  low: 0,
  info: 0,
};

function makePillarSummary(
  overrides: Partial<PillarSummary> = {},
): PillarSummary {
  return {
    score: 100,
    weight: 0.25,
    status: "green",
    counts: { ...EMPTY_COUNTS },
    ...overrides,
  };
}

describe("@arx-hq/contracts schemas and helpers", () => {
  it("keeps canonical profile weights summing to 1.0", () => {
    for (const profile of PROFILES) {
      const weights = Object.values(PROFILE_WEIGHTS[profile]);
      const sum = weights.reduce((acc, value) => acc + value, 0);
      expect(sum).toBeCloseTo(1.0, 5);
    }
  });

  it("creates deterministic SHA-256 fingerprints across OS path separators", () => {
    const winFp = createFindingFingerprint({
      id: "SEC-01",
      collector: "sec-secrets",
      file: "src\\lib\\auth.ts",
      line: 14,
      detail: "api-key",
    });
    const posixFp = createFindingFingerprint({
      id: "SEC-01",
      collector: "sec-secrets",
      file: "src/lib/auth.ts",
      line: 14,
      detail: "api-key",
    });

    expect(winFp).toMatch(/^[a-f0-9]{64}$/);
    expect(winFp).toBe(posixFp);
  });

  it("parses valid inline ignore directives and rejects malformed ones", () => {
    expect(
      parseInlineIgnore(
        'const x = 1; // arx-ignore CODE-04 --reason "legacy interop"',
      ),
    ).toEqual({ metricId: "CODE-04", reason: "legacy interop" });

    expect(parseInlineIgnore("// arx-ignore CODE-04")).toBeNull();
    expect(parseInlineIgnore('// arx-ignore CODE-04 --reason ""')).toBeNull();
  });

  it("validates MetricFindingSchema for valid and invalid payloads", () => {
    const fingerprint = createFindingFingerprint({
      id: "ARCH-03",
      collector: "arx-doc-lint",
      file: "docs/STATUS.md",
    });

    const valid = MetricFindingSchema.parse({
      id: "ARCH-03",
      fingerprint,
      pillar: "ARCH",
      tier: "T1",
      severity: "high",
      title: "STATUS.md exceeds line budget",
      plainSummary: "Project status document is too long for reliable memory.",
      evidence: { file: "docs/STATUS.md", line: 51 },
      autoFixable: false,
      repairHint: "Trim docs/STATUS.md to 50 lines or fewer.",
      collector: "arx-doc-lint",
    });

    expect(valid.id).toBe("ARCH-03");

    expect(() =>
      MetricFindingSchema.parse({
        ...valid,
        id: "invalid-id",
      }),
    ).toThrow();

    expect(() =>
      MetricFindingSchema.parse({
        ...valid,
        fingerprint: "not-a-sha256",
      }),
    ).toThrow();
  });

  it("expands defaults in defineArxConfig and rejects invalid values", () => {
    const config = defineArxConfig({ profile: "cli", mode: "strict" });

    expect(config.profile).toBe("cli");
    expect(config.mode).toBe("strict");
    expect(config.budgets.statusMaxLines).toBe(50);
    expect(config.budgets.agentsMaxLines).toBe(200);
    expect(config.repair.maxAttempts).toBe(3);
    expect(config.repair.stopOnRepeatedFingerprint).toBe(true);
    expect(config.ignorePaths).toContain("dist/**");

    expect(() =>
      ArxConfigSchema.parse({
        profile: "unknown-profile",
      }),
    ).toThrow();

    expect(() =>
      defineArxConfig({
        appUrl: "not-a-url",
      }),
    ).toThrow();
  });

  it("validates ScorecardSnapshotSchema with all 10 pillars", () => {
    const pillarScores = Object.fromEntries(
      PILLARS.map((pillar) => [
        pillar,
        pillar === "TELEMETRY"
          ? makePillarSummary({ weight: 0, status: "skipped" })
          : makePillarSummary({ weight: 0.1 }),
      ]),
    );

    const snapshot = ScorecardSnapshotSchema.parse({
      schemaVersion: ARX_SCHEMA_VERSION,
      arxVersion: ARX_VERSION,
      timestamp: "2026-11-28T08:00:00.000Z",
      gitCommit: "abcdef1234567",
      profile: "cli",
      mode: "production",
      status: "green",
      blocked: false,
      overallScore: 100,
      pillarScores,
      findings: [],
      repairQueue: [],
      durationMs: 42,
    });

    expect(snapshot.overallScore).toBe(100);
    expect(snapshot.blocked).toBe(false);

    expect(() =>
      ScorecardSnapshotSchema.parse({
        ...snapshot,
        overallScore: 120,
      }),
    ).toThrow();
  });

  it("validates ManifestSchema and RepairStateSchema", () => {
    const hash = createFindingFingerprint({
      id: "ARCH-01",
      collector: "manifest",
      detail: "sample",
    });

    const manifest = ManifestSchema.parse({
      schemaVersion: ARX_SCHEMA_VERSION,
      arxVersion: ARX_VERSION,
      createdAt: "2026-11-28T08:00:00.000Z",
      updatedAt: "2026-11-28T08:00:00.000Z",
      files: {
        "AGENTS.md": {
          path: "AGENTS.md",
          ownership: "merged",
          sha256: hash,
          updatedAt: "2026-11-28T08:00:00.000Z",
        },
      },
    });
    expect(manifest.files["AGENTS.md"]?.ownership).toBe("merged");

    const repairState = RepairStateSchema.parse({
      schemaVersion: ARX_SCHEMA_VERSION,
      attempts: 1,
      maxAttempts: 3,
      lastFingerprints: [hash],
      repeatedFingerprints: [],
      escalated: false,
      updatedAt: "2026-11-28T08:00:00.000Z",
    });
    expect(repairState.attempts).toBe(1);

    expect(() =>
      ManifestSchema.parse({
        ...manifest,
        files: {
          "AGENTS.md": {
            path: "AGENTS.md",
            ownership: "invalid-mode",
            sha256: hash,
            updatedAt: "2026-11-28T08:00:00.000Z",
          },
        },
      }),
    ).toThrow();
  });
});
