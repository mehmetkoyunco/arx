import { readFile } from "node:fs/promises";
import path from "node:path";
import { MATURITY_MODES, PROFILES, TIERS } from "@arx-hq/contracts";
import { type GithubActionResult, runGithubAction } from "./runner.js";

function readInput(
  env: Record<string, string | undefined>,
  name: string,
): string | undefined {
  const upper = name.toUpperCase();
  const raw =
    env[`INPUT_${upper}`] ?? env[`INPUT_${upper.replaceAll("-", "_")}`];
  const trimmed = raw?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

function parseOptionalEnum<T extends string>(
  raw: string | undefined,
  allowed: readonly T[],
): T | undefined {
  if (!raw) {
    return undefined;
  }
  return (allowed as readonly string[]).includes(raw) ? (raw as T) : undefined;
}

async function readPullRequestNumber(
  eventPath: string | undefined,
): Promise<number | undefined> {
  if (!eventPath) {
    return undefined;
  }
  try {
    const raw = await readFile(eventPath, "utf8");
    const parsed = JSON.parse(raw) as {
      pull_request?: { number?: unknown };
      issue?: { number?: unknown; pull_request?: unknown };
    };
    const prNum = parsed.pull_request?.number;
    if (typeof prNum === "number" && Number.isInteger(prNum) && prNum > 0) {
      return prNum;
    }
    const issueNum = parsed.issue?.number;
    if (
      parsed.issue?.pull_request &&
      typeof issueNum === "number" &&
      Number.isInteger(issueNum) &&
      issueNum > 0
    ) {
      return issueNum;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export async function runGithubActionFromEnv(
  env: Record<string, string | undefined> = process.env,
  fetchFn?: typeof fetch,
): Promise<GithubActionResult> {
  const workspace = env.GITHUB_WORKSPACE?.trim() || process.cwd();
  const workingDir = readInput(env, "working-directory");
  const rootDir = workingDir ? path.resolve(workspace, workingDir) : workspace;

  const tier = parseOptionalEnum(readInput(env, "tier")?.toUpperCase(), TIERS);
  const profile = parseOptionalEnum(
    readInput(env, "profile")?.toLowerCase(),
    PROFILES,
  );
  const mode = parseOptionalEnum(
    readInput(env, "mode")?.toLowerCase(),
    MATURITY_MODES,
  );

  const commentPrEnabled =
    (readInput(env, "comment-pr") ?? "true").toLowerCase() !== "false";
  const token = readInput(env, "github-token") ?? env.GITHUB_TOKEN?.trim();
  const repository = env.GITHUB_REPOSITORY?.trim();
  const prNumber = commentPrEnabled
    ? await readPullRequestNumber(env.GITHUB_EVENT_PATH?.trim())
    : undefined;

  let prComment:
    | {
        readonly owner: string;
        readonly repo: string;
        readonly prNumber: number;
        readonly token: string;
        readonly fetchFn?: typeof fetch;
      }
    | undefined;

  if (commentPrEnabled && token && repository && prNumber) {
    const [owner, repo] = repository.split("/");
    if (owner && repo) {
      prComment = {
        owner,
        repo,
        prNumber,
        token,
        ...(fetchFn ? { fetchFn } : {}),
      };
    }
  }

  return runGithubAction({
    rootDir,
    ...(tier ? { tier } : {}),
    ...(profile ? { profile } : {}),
    ...(mode ? { mode } : {}),
    ...(env.GITHUB_OUTPUT ? { githubOutputPath: env.GITHUB_OUTPUT } : {}),
    ...(env.GITHUB_STEP_SUMMARY
      ? { githubStepSummaryPath: env.GITHUB_STEP_SUMMARY }
      : {}),
    ...(prComment ? { prComment } : {}),
  });
}
