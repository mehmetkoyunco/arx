import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  type CollectorPlugin,
  createFindingFingerprint,
  type MetricFinding,
  noteNonProductionFinding,
} from "@arx-hq/contracts";
import { isSuppressedAtLine, SQL_EXT, walkFiles } from "../utils/walk.js";

const DESTRUCTIVE_SQL_PATTERNS: readonly {
  readonly kind: string;
  readonly label: string;
  readonly regex: RegExp;
}[] = [
  {
    kind: "drop-table",
    label: "DROP TABLE",
    regex: /\bDROP\s+TABLE\b/i,
  },
  {
    kind: "drop-column",
    label: "DROP COLUMN",
    regex: /\bDROP\s+COLUMN\b/i,
  },
  {
    kind: "truncate-table",
    label: "TRUNCATE TABLE",
    regex: /\bTRUNCATE\s+(?:TABLE\s+)?[a-zA-Z0-9_."]+/i,
  },
  {
    kind: "unfiltered-delete",
    label: "DELETE FROM without WHERE",
    regex: /\bDELETE\s+FROM\s+[a-zA-Z0-9_."]+\s*;/i,
  },
];

export function scanDestructiveSqlMigration(
  relFile: string,
  content: string,
): MetricFinding[] {
  const findings: MetricFinding[] = [];
  const lines = content.replace(/\r\n/g, "\n").split("\n");

  for (let i = 0; i < lines.length; i += 1) {
    const lineNum = i + 1;
    const line = lines[i] ?? "";
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("--")) {
      continue;
    }
    if (isSuppressedAtLine(lines, lineNum, "OPS-06")) {
      continue;
    }

    for (const rule of DESTRUCTIVE_SQL_PATTERNS) {
      if (rule.regex.test(trimmed)) {
        findings.push({
          id: "OPS-06",
          fingerprint: createFindingFingerprint({
            id: "OPS-06",
            collector: "ops-migration-safety",
            file: relFile,
            line: lineNum,
            detail: rule.kind,
          }),
          pillar: "OPS",
          tier: "T2",
          severity: "critical",
          title: `Destructive SQL migration (${rule.label}) in ${relFile}:${lineNum}`,
          plainSummary: `Migration ${relFile} executes "${rule.label}", which can permanently destroy production data.`,
          evidence: {
            file: relFile,
            line: lineNum,
            snippet: trimmed.slice(0, 140),
          },
          autoFixable: false,
          repairHint: `Use an expand-and-contract migration strategy or explicitly approve with \`-- arx-ignore OPS-06 --reason "..."\` after backup verification.`,
          collector: "ops-migration-safety",
        });
        break;
      }
    }
  }

  return findings.map(noteNonProductionFinding);
}

export function createOpsMigrationSafetyCollector(): CollectorPlugin {
  return {
    name: "ops-migration-safety",
    pillar: "OPS",
    tier: "T2",
    supportedStacks: ["*"],
    async detect(ctx) {
      const files = await walkFiles({
        rootDir: ctx.rootDir,
        ignorePaths: ctx.config.ignorePaths,
        extensions: SQL_EXT,
      });
      return files.length > 0;
    },
    async run(ctx) {
      const files = await walkFiles({
        rootDir: ctx.rootDir,
        ignorePaths: ctx.config.ignorePaths,
        extensions: SQL_EXT,
      });
      const findings: MetricFinding[] = [];
      for (const relFile of files) {
        const content = await readFile(
          path.resolve(ctx.rootDir, relFile),
          "utf8",
        );
        findings.push(...scanDestructiveSqlMigration(relFile, content));
      }
      return findings;
    },
  };
}
