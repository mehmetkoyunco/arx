import { appendFile } from "node:fs/promises";
import { detectEnvironment } from "@arx-hq/adapters";
import { createBrowserCollectors } from "@arx-hq/collectors-browser";
import { createCoreCollectors } from "@arx-hq/collectors-core";
import { createProCollectors } from "@arx-hq/collectors-pro";
import {
  ARX_SCHEMA_VERSION,
  type ExitCode,
  type MaturityMode,
  type Profile,
  type ScorecardSnapshot,
  type Tier,
} from "@arx-hq/contracts";
import { loadArxConfig, runOrchestrator } from "@arx-hq/core";
import { formatPrComment, upsertPrComment } from "./pr-comment.js";

export const GITHUB_ACTION_SCHEMA_VERSION = ARX_SCHEMA_VERSION;
export * from "./env-runner.js";
export * from "./pr-comment.js";

export interface RunGithubActionOptions {
  readonly rootDir: string;
  readonly tier?: Tier;
  readonly profile?: Profile;
  readonly mode?: MaturityMode;
  readonly githubOutputPath?: string;
  readonly githubStepSummaryPath?: string;
  readonly prComment?: {
    readonly owner: string;
    readonly repo: string;
    readonly prNumber: number;
    readonly token: string;
    readonly fetchFn?: typeof fetch;
  };
}

export interface GithubActionResult {
  readonly scorecard: ScorecardSnapshot;
  readonly exitCode: ExitCode;
  readonly commentMarkdown: string;
  readonly commentAction?: "created" | "updated";
}

export async function runGithubAction(
  options: RunGithubActionOptions,
): Promise<GithubActionResult> {
  const env = await detectEnvironment(options.rootDir);
  const config = await loadArxConfig(options.rootDir, {
    ...(options.profile ? { profile: options.profile } : {}),
    ...(options.mode ? { mode: options.mode } : {}),
  });

  const result = await runOrchestrator({
    project: {
      rootDir: options.rootDir,
      config,
      stacks: env.stacks,
      packageManager: env.packageManager,
      hasGit: env.hasGit,
    },
    collectors: [
      ...createCoreCollectors(),
      ...createBrowserCollectors(),
      ...createProCollectors(),
    ],
    tier: options.tier ?? "T2",
    ci: true,
    persistState: true,
  });

  const commentMarkdown = formatPrComment(result.scorecard);

  if (options.githubOutputPath) {
    const outLines = [
      `status=${result.scorecard.status}`,
      `pri-score=${result.scorecard.overallScore}`,
      `blocked=${result.scorecard.blocked}`,
      `exit-code=${result.exitCode}`,
      "",
    ].join("\n");
    await appendFile(options.githubOutputPath, outLines, "utf8");
  }

  if (options.githubStepSummaryPath) {
    await appendFile(
      options.githubStepSummaryPath,
      `${commentMarkdown}\n`,
      "utf8",
    );
  }

  let commentAction: "created" | "updated" | undefined;
  if (options.prComment) {
    const upsertRes = await upsertPrComment({
      ...options.prComment,
      body: commentMarkdown,
    });
    commentAction = upsertRes.action;
  }

  return {
    scorecard: result.scorecard,
    exitCode: result.exitCode,
    commentMarkdown,
    ...(commentAction ? { commentAction } : {}),
  };
}
