import path from "node:path";
import {
  type CollectorPlugin,
  createFindingFingerprint,
  type MetricFinding,
} from "@arx-hq/contracts";
import { readTextIfExists } from "../utils/walk.js";

const RESTRICTED_LICENSE_REGEX =
  /\b(?:AGPL(?:-\d(?:\.\d)?)?|GPL-2\.0|GPL-3\.0|SSPL(?:-1\.0)?|BUSL|BSL)\b/i;

export function isRestrictedLicense(licenseExpr: string): boolean {
  if (
    /\b(?:LGPL|MIT|Apache-2\.0|BSD|ISC|0BSD|MPL-2\.0)\b/i.test(licenseExpr) &&
    /\bOR\b/i.test(licenseExpr)
  ) {
    return false;
  }
  return RESTRICTED_LICENSE_REGEX.test(licenseExpr);
}

interface RawPkg {
  readonly dependencies?: Record<string, string>;
  readonly devDependencies?: Record<string, string>;
  readonly license?: string | { readonly type?: string };
}

function parseJsonPkg(raw: string): RawPkg | null {
  try {
    return JSON.parse(raw) as RawPkg;
  } catch (error) {
    return error instanceof Error ? null : null;
  }
}

function parseLicenseField(pkg: RawPkg): string | null {
  if (typeof pkg.license === "string" && pkg.license.trim()) {
    return pkg.license.trim();
  }
  if (
    typeof pkg.license === "object" &&
    pkg.license !== null &&
    typeof pkg.license.type === "string"
  ) {
    return pkg.license.type.trim();
  }
  return null;
}

export function createOpsLicenseCollector(): CollectorPlugin {
  return {
    name: "ops-license",
    pillar: "OPS",
    tier: "T3",
    supportedStacks: ["ts-node", "nextjs", "vite", "backend-api", "*"],
    async detect(ctx) {
      return (
        (await readTextIfExists(path.resolve(ctx.rootDir, "package.json"))) !==
        null
      );
    },
    async run(ctx) {
      const rawRoot = await readTextIfExists(
        path.resolve(ctx.rootDir, "package.json"),
      );
      if (!rawRoot) {
        return [];
      }

      const rootPkg = parseJsonPkg(rawRoot);
      if (!rootPkg) {
        return [];
      }

      const depNames = new Set<string>([
        ...Object.keys(rootPkg.dependencies ?? {}),
        ...Object.keys(rootPkg.devDependencies ?? {}),
      ]);

      const findings: MetricFinding[] = [];
      for (const depName of depNames) {
        if (depName.startsWith("@arx-hq/")) {
          continue;
        }
        const depPkgPath = path.resolve(
          ctx.rootDir,
          "node_modules",
          depName,
          "package.json",
        );
        const rawDep = await readTextIfExists(depPkgPath);
        if (!rawDep) {
          continue;
        }
        const depPkg = parseJsonPkg(rawDep);
        if (!depPkg) {
          continue;
        }
        const lic = parseLicenseField(depPkg);
        if (lic && isRestrictedLicense(lic)) {
          findings.push({
            id: "OPS-05",
            fingerprint: createFindingFingerprint({
              id: "OPS-05",
              collector: "ops-license",
              file: "package.json",
              detail: `${depName}:${lic}`,
            }),
            pillar: "OPS",
            tier: "T3",
            severity: "high",
            title: `Restricted dependency license (${lic}): ${depName}`,
            plainSummary: `Dependency "${depName}" uses a restrictive copyleft/source-available license (${lic}) requiring legal review.`,
            evidence: {
              file: "package.json",
              snippet: `${depName}: ${lic}`,
            },
            autoFixable: false,
            repairHint: `Replace "${depName}" with a permissively licensed alternative (MIT/Apache-2.0/BSD) or record explicit legal approval in docs/DECISIONS.md.`,
            collector: "ops-license",
          });
        }
      }

      return findings;
    },
  };
}
