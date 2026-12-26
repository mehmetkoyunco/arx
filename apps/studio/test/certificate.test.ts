import { createHash } from "node:crypto";
import { evaluateScorecard } from "@arx-hq/core";
import { expect, it } from "vitest";
import {
  certificateFingerprint,
  formatCertificateBadge,
  renderStudioCertificatePage,
} from "../src/certificate.js";

const scorecard = {
  ...evaluateScorecard({
    profile: "cli",
    mode: "production",
    findings: [],
    durationMs: 0,
    timestamp: "2026-01-01T00:00:00.000Z",
    activePillars: new Set(["CODE", "SEC", "TEST"]),
    collectorCoverage: [
      { name: "lint", pillar: "CODE", status: "passed" },
      {
        name: "audit",
        pillar: "SEC",
        status: "unavailable",
        reason: "Offline",
      },
      { name: "tests", pillar: "TEST", status: "not_applicable" },
    ],
  }),
  overallScore: 91.5,
};

it("uses a deterministic SHA-256 fingerprint across locales and object key orders", () => {
  const hash = certificateFingerprint(scorecard);
  expect(hash).toMatch(/^[0-9a-f]{64}$/);
  const { overallScore, ...rest } = scorecard;
  expect(certificateFingerprint({ overallScore, ...rest })).toBe(hash);
  expect(certificateFingerprint({ ...scorecard, overallScore: 90 })).not.toBe(
    hash,
  );
  const serialized = JSON.stringify(scorecard, (_key, value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).sort(([a], [b]) =>
            a < b ? -1 : a > b ? 1 : 0,
          ),
        )
      : value,
  );
  expect(hash).toBe(createHash("sha256").update(serialized).digest("hex"));
  expect(renderStudioCertificatePage(scorecard, "en")).toContain(
    `SHA-256: <code>${hash}</code>`,
  );
  expect(renderStudioCertificatePage(scorecard, "tr")).toContain(
    `SHA-256: <code>${hash}</code>`,
  );
});

it("renders print actions, localized coverage and pillar state, and copyable Markdown", () => {
  const en = renderStudioCertificatePage(scorecard, "en");
  const tr = renderStudioCertificatePage(scorecard, "tr");
  expect(en).toContain('lang="en"');
  expect(en).toContain("Print / Save PDF");
  expect(en).toContain("Copy Markdown Badge");
  expect(en).toContain("Collector coverage");
  expect(en).toContain('data-status="unavailable"');
  expect(en).toContain('data-status="not_applicable"');
  expect(en).toContain('<progress aria-label="CODE"');
  expect(en).not.toContain('<progress aria-label="SEC"');
  expect(en).toContain("NOT VERIFIED — INCOMPLETE COVERAGE");
  expect(en).toContain("@media print");
  expect(en).toContain(
    `data-markdown="${formatCertificateBadge(scorecard, "en")}"`,
  );
  expect(formatCertificateBadge(scorecard, "en")).toMatch(
    /^!\[Arx PRI\]\(https:\/\/img\.shields\.io\/badge\/Arx%20PRI-91\.5%2F100/,
  );
  expect(tr).toContain('lang="tr"');
  expect(tr).toContain("Markdown Rozetini Kopyala");
  expect(tr).toContain("Denetleyici kapsamı");
  expect(tr).toContain("91,5");
  expect(tr).not.toContain("Copy Markdown Badge");
});

it("has no print or badge actions before the first run, and does not certify unknown coverage", () => {
  const empty = renderStudioCertificatePage(null, "en");
  expect(empty).toContain("No scorecard yet.");
  expect(empty).not.toContain('id="certificate-print"');
  expect(empty).not.toContain('id="certificate-copy"');
  const { coverage: _coverage, ...legacy } = scorecard;
  const html = renderStudioCertificatePage(
    { ...legacy, status: "green" },
    "en",
  );
  expect(html).toContain("NOT VERIFIED — COVERAGE NOT RECORDED");
  expect(html).not.toContain("VERIFIED PRODUCTION READY");
});
