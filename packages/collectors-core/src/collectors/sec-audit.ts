import path from "node:path";
import {
  type CollectorPlugin,
  CollectorUnavailableError,
  createFindingFingerprint,
  type MetricFinding,
  type Severity,
} from "@arx-hq/contracts";
import { runExternalCommand } from "../utils/exec.js";
import { pathExists, readTextIfExists } from "../utils/files.js";

interface AuditSummaryCounts {
  readonly critical: number;
  readonly high: number;
  readonly moderate: number;
  readonly low: number;
}

export function parseAuditJsonCounts(
  rawJson: string,
): AuditSummaryCounts | null {
  try {
    const parsed: unknown = JSON.parse(rawJson);
    if (typeof parsed !== "object" || parsed === null) {
      return null;
    }
    const obj = parsed as Record<string, unknown>;
    const meta =
      typeof obj.metadata === "object" && obj.metadata !== null
        ? (obj.metadata as Record<string, unknown>)
        : null;
    const vulns =
      meta &&
      typeof meta.vulnerabilities === "object" &&
      meta.vulnerabilities !== null
        ? (meta.vulnerabilities as Record<string, unknown>)
        : null;

    if (!vulns) {
      return null;
    }

    const { critical, high, moderate, low } = vulns;
    if (
      !isAuditCount(critical) ||
      !isAuditCount(high) ||
      !isAuditCount(moderate) ||
      !isAuditCount(low)
    ) {
      return null;
    }
    return { critical, high, moderate, low };
  } catch {
    return null;
  }
}

function isAuditCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function buildAuditFindings(
  counts: AuditSummaryCounts,
  pmLabel: string,
): MetricFinding[] {
  const findings: MetricFinding[] = [];

  const buckets: {
    readonly count: number;
    readonly level: string;
    readonly severity: Severity;
  }[] = [
    { count: counts.critical, level: "critical", severity: "critical" },
    { count: counts.high, level: "high", severity: "high" },
    { count: counts.moderate, level: "moderate", severity: "medium" },
  ];

  for (const bucket of buckets) {
    if (bucket.count <= 0) {
      continue;
    }
    findings.push({
      id: "SEC-03",
      fingerprint: createFindingFingerprint({
        id: "SEC-03",
        collector: "sec-dep-audit",
        detail: `${bucket.level}:${bucket.count}`,
      }),
      pillar: "SEC",
      tier: "T2",
      severity: bucket.severity,
      title: `${bucket.count} ${bucket.level} dependency vulnerability(ies)`,
      plainSummary: `Dependency audit found ${bucket.count} ${bucket.level} known security vulnerability(ies).`,
      evidence: {
        file: "package.json",
        snippet: `${pmLabel} audit: ${bucket.count} ${bucket.level}`,
      },
      autoFixable: true,
      repairHint: `Run \`${pmLabel} audit\` and upgrade affected packages to patched versions.`,
      collector: "sec-dep-audit",
    });
  }

  return findings;
}

const LOCKFILES = [
  "pnpm-lock.yaml",
  "package-lock.json",
  "yarn.lock",
  "bun.lockb",
];

export function createSecAuditCollector(
  runCommand = runExternalCommand,
): CollectorPlugin {
  return {
    name: "sec-dep-audit",
    pillar: "SEC",
    tier: "T2",
    supportedStacks: ["ts-node", "nextjs", "vite", "*"],
    async detect(ctx) {
      if (process.env.ARX_OFFLINE === "1") {
        return false;
      }
      const cachedAudit = await pathExists(
        path.resolve(ctx.rootDir, ".arx/cache/audit.json"),
      );
      if (cachedAudit) {
        return true;
      }
      for (const lockfile of LOCKFILES) {
        if (await pathExists(path.resolve(ctx.rootDir, lockfile))) {
          return true;
        }
      }
      return false;
    },
    async run(ctx) {
      const cachedRaw = await readTextIfExists(
        path.resolve(ctx.rootDir, ".arx/cache/audit.json"),
      );
      if (cachedRaw !== null) {
        const counts = parseAuditJsonCounts(cachedRaw);
        if (!counts) {
          throw new CollectorUnavailableError(
            "Cached dependency audit report is invalid. Refresh or remove .arx/cache/audit.json.",
          );
        }
        return buildAuditFindings(counts, ctx.packageManager);
      }

      const pm =
        ctx.packageManager === "pnpm" || ctx.packageManager === "npm"
          ? ctx.packageManager
          : "npm";

      const result = await runCommand(pm, ["audit", "--json"], {
        cwd: ctx.rootDir,
        timeoutMs: 8_000,
      });

      if (result.timedOut) {
        throw new CollectorUnavailableError(`${pm} audit timed out.`);
      }
      if (result.notFound) {
        throw new CollectorUnavailableError(
          `${pm} audit could not be executed.`,
        );
      }

      const counts = parseAuditJsonCounts(result.stdout);
      if (!counts) {
        throw new CollectorUnavailableError(
          `${pm} audit did not produce a valid vulnerability report.`,
        );
      }
      if (
        result.exitCode !== 0 &&
        !Object.values(counts).some((count) => count > 0)
      ) {
        throw new CollectorUnavailableError(
          `${pm} audit exited with code ${result.exitCode} without reporting vulnerabilities.`,
        );
      }

      return buildAuditFindings(counts, pm);
    },
  };
}
