import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  type CollectorPlugin,
  createFindingFingerprint,
  isNonProductionPath,
  type MetricFinding,
  noteNonProductionFinding,
} from "@arx-hq/contracts";
import { isSuppressedAtLine, SQL_EXT, walkFiles } from "../utils/walk.js";

const CREATE_TABLE_REGEX =
  /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:(?:"?[a-zA-Z0-9_]+"?\.)?"?([a-zA-Z0-9_]+)"?)/gi;

const ENABLE_RLS_REGEX =
  /ALTER\s+TABLE\s+(?:ONLY\s+)?(?:(?:"?[a-zA-Z0-9_]+"?\.)?"?([a-zA-Z0-9_]+)"?)\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY/gi;

const CREATE_POLICY_REGEX =
  /CREATE\s+POLICY\s+[\s\S]*?\bON\s+(?:(?:"?[a-zA-Z0-9_]+"?\.)?"?([a-zA-Z0-9_]+)"?)/gi;

const MIGRATION_PATH_REGEX =
  /(?:^|\/)(?:supabase\/migrations|migrations|prisma\/migrations|drizzle|db)\//i;

export interface SqlMigrationFile {
  readonly file: string;
  readonly content: string;
}

export function scanSqlMigrationsForRls(
  migrations: readonly SqlMigrationFile[],
): MetricFinding[] {
  const production: SqlMigrationFile[] = [];
  const nonProduction: SqlMigrationFile[] = [];
  for (const migration of migrations) {
    (isNonProductionPath(migration.file) ? nonProduction : production).push(
      migration,
    );
  }
  return [
    ...scanMigrationGroupForRls(production),
    ...scanMigrationGroupForRls(nonProduction).map(noteNonProductionFinding),
  ];
}

function scanMigrationGroupForRls(
  migrations: readonly SqlMigrationFile[],
): MetricFinding[] {
  const createdTables = new Map<
    string,
    { file: string; line: number; suppressed: boolean }
  >();
  const rlsEnabled = new Set<string>();
  const hasPolicy = new Set<string>();

  for (const mig of migrations) {
    const lines = mig.content.replace(/\r\n/g, "\n").split("\n");

    CREATE_TABLE_REGEX.lastIndex = 0;
    let createMatch = CREATE_TABLE_REGEX.exec(mig.content);
    while (createMatch !== null) {
      const tableName = createMatch[1]?.toLowerCase();
      if (tableName && !tableName.startsWith("_")) {
        const lineNum = mig.content
          .slice(0, createMatch.index)
          .split(/\r?\n/).length;
        const suppressed = isSuppressedAtLine(lines, lineNum, "SEC-05");
        if (!createdTables.has(tableName)) {
          createdTables.set(tableName, {
            file: mig.file,
            line: lineNum,
            suppressed,
          });
        }
      }
      createMatch = CREATE_TABLE_REGEX.exec(mig.content);
    }

    ENABLE_RLS_REGEX.lastIndex = 0;
    let rlsMatch = ENABLE_RLS_REGEX.exec(mig.content);
    while (rlsMatch !== null) {
      const tableName = rlsMatch[1]?.toLowerCase();
      if (tableName) {
        rlsEnabled.add(tableName);
      }
      rlsMatch = ENABLE_RLS_REGEX.exec(mig.content);
    }

    CREATE_POLICY_REGEX.lastIndex = 0;
    let policyMatch = CREATE_POLICY_REGEX.exec(mig.content);
    while (policyMatch !== null) {
      const tableName = policyMatch[1]?.toLowerCase();
      if (tableName) {
        hasPolicy.add(tableName);
      }
      policyMatch = CREATE_POLICY_REGEX.exec(mig.content);
    }
  }

  const findings: MetricFinding[] = [];
  for (const [tableName, meta] of createdTables.entries()) {
    if (meta.suppressed) {
      continue;
    }
    const missingRls = !rlsEnabled.has(tableName);
    const missingPolicy = !hasPolicy.has(tableName);
    if (!missingRls && !missingPolicy) {
      continue;
    }

    const reason = missingRls
      ? "Row Level Security (RLS) is not enabled"
      : "RLS is enabled without any CREATE POLICY rule";

    findings.push({
      id: "SEC-05",
      fingerprint: createFindingFingerprint({
        id: "SEC-05",
        collector: "sec-rls-sql",
        file: meta.file,
        detail: `${tableName}:${missingRls ? "no-rls" : "no-policy"}`,
      }),
      pillar: "SEC",
      tier: "T2",
      severity: "critical",
      title: `Database table "${tableName}": ${reason}`,
      plainSummary: `SQL table "${tableName}" defined in ${meta.file} lacks complete Row Level Security protection, risking unauthorized row access.`,
      evidence: {
        file: meta.file,
        line: meta.line,
        snippet: `CREATE TABLE ${tableName}`,
      },
      autoFixable: false,
      repairHint: `Add \`ALTER TABLE ${tableName} ENABLE ROW LEVEL SECURITY;\` and least-privilege \`CREATE POLICY\` statements for "${tableName}".`,
      collector: "sec-rls-sql",
    });
  }

  return findings;
}

export function createSecRlsSqlCollector(): CollectorPlugin {
  return {
    name: "sec-rls-sql",
    pillar: "SEC",
    tier: "T2",
    supportedStacks: ["*"],
    async detect(ctx) {
      const files = await walkFiles({
        rootDir: ctx.rootDir,
        ignorePaths: ctx.config.ignorePaths,
        extensions: SQL_EXT,
      });
      return files.some((f) => MIGRATION_PATH_REGEX.test(f));
    },
    async run(ctx) {
      const files = (
        await walkFiles({
          rootDir: ctx.rootDir,
          ignorePaths: ctx.config.ignorePaths,
          extensions: SQL_EXT,
        })
      ).filter((f) => MIGRATION_PATH_REGEX.test(f));

      const migrations: SqlMigrationFile[] = [];
      for (const file of files) {
        const content = await readFile(path.resolve(ctx.rootDir, file), "utf8");
        migrations.push({ file, content });
      }
      return scanSqlMigrationsForRls(migrations);
    },
  };
}
