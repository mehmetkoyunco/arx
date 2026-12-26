import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { detectEnvironment } from "@arx-hq/adapters";
import { createCoreCollectors } from "@arx-hq/collectors-core";
import {
  type CollectorPlugin,
  MATURITY_MODES,
  PILLARS,
  PROFILES,
  TIERS,
} from "@arx-hq/contracts";
import {
  loadArxConfig,
  readLatestScorecard,
  readScorecardHistory,
  runOrchestrator,
} from "@arx-hq/core";
import { z } from "zod";

export interface McpToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Record<string, unknown>;
}

const MEMORY_FILES = [
  "AGENTS.md",
  "CLAUDE.md",
  "docs/PROJECT.md",
  "docs/ARCHITECTURE.md",
  "docs/DECISIONS.md",
  "docs/STATUS.md",
] as const;

export const ARX_MCP_TOOLS: readonly McpToolDefinition[] = [
  {
    name: "arx_run_gate",
    description:
      "Run the deterministic Arx quality & security gate (T1/T2/T3) and return the PRI scorecard, Hard Gate status, and prioritized repairQueue.",
    inputSchema: {
      type: "object",
      properties: {
        cwd: { type: "string", description: "Optional target repository path" },
        tier: { type: "string", enum: [...TIERS], default: "T2" },
        pillars: {
          type: "array",
          items: { type: "string", enum: [...PILLARS] },
        },
        profile: { type: "string", enum: [...PROFILES] },
        mode: { type: "string", enum: [...MATURITY_MODES] },
        trackRepair: { type: "boolean", default: false },
      },
      additionalProperties: false,
    },
  },
  {
    name: "arx_get_memory",
    description:
      "Read Arx living memory documents (AGENTS.md, docs/PROJECT.md, ARCHITECTURE.md, DECISIONS.md, STATUS.md) along with line budget status.",
    inputSchema: {
      type: "object",
      properties: {
        cwd: { type: "string", description: "Optional target repository path" },
        files: {
          type: "array",
          items: { type: "string", enum: [...MEMORY_FILES] },
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "arx_record_decision",
    description:
      "Append a numbered Architectural Decision Record (ADR-NNN) to docs/DECISIONS.md without altering existing entries.",
    inputSchema: {
      type: "object",
      properties: {
        cwd: { type: "string", description: "Optional target repository path" },
        title: { type: "string", minLength: 3 },
        context: { type: "string", minLength: 5 },
        decision: { type: "string", minLength: 5 },
        consequences: { type: "string", minLength: 5 },
        status: {
          type: "string",
          enum: ["Accepted", "Proposed", "Superseded"],
          default: "Accepted",
        },
        date: { type: "string", description: "YYYY-MM-DD (defaults to today)" },
      },
      required: ["title", "context", "decision", "consequences"],
      additionalProperties: false,
    },
  },
  {
    name: "arx_scorecard_summary",
    description:
      "Read the latest .arx/scorecard.json and .arx/history.jsonl trend summary including PRI delta and top prioritized findings.",
    inputSchema: {
      type: "object",
      properties: {
        cwd: { type: "string", description: "Optional target repository path" },
        historyLimit: { type: "integer", minimum: 1, maximum: 50, default: 10 },
      },
      additionalProperties: false,
    },
  },
];

const RunGateArgsSchema = z.object({
  cwd: z.string().min(1).optional(),
  tier: z.enum(TIERS).default("T2"),
  pillars: z.array(z.enum(PILLARS)).optional(),
  profile: z.enum(PROFILES).optional(),
  mode: z.enum(MATURITY_MODES).optional(),
  trackRepair: z.boolean().default(false),
});

const GetMemoryArgsSchema = z.object({
  cwd: z.string().min(1).optional(),
  files: z.array(z.enum(MEMORY_FILES)).optional(),
});

const RecordDecisionArgsSchema = z.object({
  cwd: z.string().min(1).optional(),
  title: z.string().min(3),
  context: z.string().min(5),
  decision: z.string().min(5),
  consequences: z.string().min(5),
  status: z.enum(["Accepted", "Proposed", "Superseded"]).default("Accepted"),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

const ScorecardSummaryArgsSchema = z.object({
  cwd: z.string().min(1).optional(),
  historyLimit: z.number().int().min(1).max(50).default(10),
});

export interface McpToolExecutionOptions {
  readonly defaultRootDir: string;
  readonly extraCollectors?: readonly CollectorPlugin[];
}

export interface McpToolExecutionResult {
  readonly isError: boolean;
  readonly data: Record<string, unknown>;
}

function countLines(content: string): number {
  const trimmed = content.replace(/\r?\n$/, "");
  return trimmed.length === 0 ? 0 : trimmed.split(/\r?\n/).length;
}

async function readTextIfExists(absPath: string): Promise<string | null> {
  try {
    return await readFile(absPath, "utf8");
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: unknown }).code === "ENOENT"
    ) {
      return null;
    }
    throw error;
  }
}

export function computeNextAdrNumber(decisionsContent: string): number {
  const regex = /^##\s+ADR-(\d+)\s*:/gm;
  let maxNum = 0;
  let match = regex.exec(decisionsContent);
  while (match !== null) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed > maxNum) {
      maxNum = parsed;
    }
    match = regex.exec(decisionsContent);
  }
  return maxNum + 1;
}

export async function executeMcpTool(
  toolName: string,
  rawArgs: unknown,
  options: McpToolExecutionOptions,
): Promise<McpToolExecutionResult> {
  try {
    switch (toolName) {
      case "arx_run_gate": {
        const args = RunGateArgsSchema.parse(rawArgs ?? {});
        const rootDir = path.resolve(args.cwd ?? options.defaultRootDir);
        const env = await detectEnvironment(rootDir);
        const config = await loadArxConfig(rootDir, {
          ...(args.profile ? { profile: args.profile } : {}),
          ...(args.mode ? { mode: args.mode } : {}),
        });
        const collectors = [
          ...createCoreCollectors(),
          ...(options.extraCollectors ?? []),
        ];
        const result = await runOrchestrator({
          project: {
            rootDir,
            config,
            stacks: env.stacks,
            packageManager: env.packageManager,
            hasGit: env.hasGit,
          },
          collectors,
          tier: args.tier,
          ...(args.pillars ? { pillars: args.pillars } : {}),
          ci: true,
          persistState: true,
          trackRepair: args.trackRepair,
        });
        return {
          isError: false,
          data: {
            exitCode: result.exitCode,
            status: result.scorecard.status,
            blocked: result.scorecard.blocked,
            overallScore: result.scorecard.overallScore,
            coverage: result.scorecard.coverage,
            executedCollectors: result.executedCollectors,
            skippedCollectors: result.skippedCollectors,
            pillarScores: result.scorecard.pillarScores,
            repairQueue: result.scorecard.repairQueue,
            ...(result.repairEvaluation
              ? { repairEvaluation: result.repairEvaluation }
              : {}),
          },
        };
      }

      case "arx_get_memory": {
        const args = GetMemoryArgsSchema.parse(rawArgs ?? {});
        const rootDir = path.resolve(args.cwd ?? options.defaultRootDir);
        const targetFiles = args.files ?? [...MEMORY_FILES];
        const documents: Record<
          string,
          { exists: boolean; lines: number; budget?: number; content?: string }
        > = {};

        for (const relPath of targetFiles) {
          const content = await readTextIfExists(
            path.resolve(rootDir, relPath),
          );
          const budget =
            relPath === "AGENTS.md"
              ? 200
              : relPath === "docs/STATUS.md"
                ? 50
                : undefined;
          documents[relPath] =
            content === null
              ? {
                  exists: false,
                  lines: 0,
                  ...(budget !== undefined ? { budget } : {}),
                }
              : {
                  exists: true,
                  lines: countLines(content),
                  ...(budget !== undefined ? { budget } : {}),
                  content,
                };
        }

        return {
          isError: false,
          data: { rootDir, documents },
        };
      }

      case "arx_record_decision": {
        const args = RecordDecisionArgsSchema.parse(rawArgs ?? {});
        const rootDir = path.resolve(args.cwd ?? options.defaultRootDir);
        const decisionsPath = path.resolve(rootDir, "docs/DECISIONS.md");
        const existing = await readTextIfExists(decisionsPath);
        const baseContent =
          existing ??
          "# Architectural Decision Records (ADR)\n\nAll significant architectural decisions are logged here.\n";

        const nextNumber = computeNextAdrNumber(baseContent);
        const adrId = `ADR-${String(nextNumber).padStart(3, "0")}`;
        const dateStr = args.date ?? new Date().toISOString().slice(0, 10);

        const entry = [
          "",
          "---",
          "",
          `## ${adrId}: ${args.title.trim()}`,
          "",
          `- **Date:** ${dateStr}`,
          `- **Status:** ${args.status}`,
          `- **Context:** ${args.context.trim()}`,
          `- **Decision:** ${args.decision.trim()}`,
          `- **Consequences:** ${args.consequences.trim()}`,
          "",
        ].join("\n");

        await mkdir(path.dirname(decisionsPath), { recursive: true });
        await writeFile(
          decisionsPath,
          `${baseContent.trimEnd()}\n${entry}`,
          "utf8",
        );

        return {
          isError: false,
          data: {
            adrId,
            file: "docs/DECISIONS.md",
            title: args.title.trim(),
            date: dateStr,
            status: args.status,
          },
        };
      }

      case "arx_scorecard_summary": {
        const args = ScorecardSummaryArgsSchema.parse(rawArgs ?? {});
        const rootDir = path.resolve(args.cwd ?? options.defaultRootDir);
        const [latest, history] = await Promise.all([
          readLatestScorecard(rootDir),
          readScorecardHistory(rootDir),
        ]);

        if (latest === null) {
          return {
            isError: false,
            data: {
              exists: false,
              message: "No scorecard found yet. Run arx_run_gate first.",
            },
          };
        }

        const recent = history.slice(-args.historyLimit).map((item) => ({
          timestamp: item.timestamp,
          status: item.status,
          blocked: item.blocked,
          overallScore: item.overallScore,
          coverageStatus: item.coverage?.status,
          findingCount: item.findings.length,
        }));

        const previous = history
          .slice(0, -1)
          .reverse()
          .find((item) => item.coverage?.status !== "incomplete");
        const priDelta =
          latest.coverage?.status !== "incomplete" && previous !== undefined
            ? Math.round((latest.overallScore - previous.overallScore) * 100) /
              100
            : 0;

        return {
          isError: false,
          data: {
            exists: true,
            status: latest.status,
            blocked: latest.blocked,
            overallScore: latest.overallScore,
            coverage: latest.coverage,
            priDelta,
            profile: latest.profile,
            mode: latest.mode,
            timestamp: latest.timestamp,
            pillarScores: latest.pillarScores,
            topRepairQueue: latest.repairQueue.slice(0, 10),
            historyCount: history.length,
            recentHistory: recent,
          },
        };
      }

      default:
        return {
          isError: true,
          data: { error: `Unknown MCP tool: ${toolName}` },
        };
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      isError: true,
      data: { error: message },
    };
  }
}
