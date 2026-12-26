import path from "node:path";
import {
  type CollectorPlugin,
  createFindingFingerprint,
  type MetricFinding,
  noteNonProductionFinding,
} from "@arx-hq/contracts";
import { runExternalCommand } from "../utils/exec.js";
import { pathExists, readTextIfExists } from "../utils/files.js";

const SAFE_ENV_TEMPLATES = new Set([
  ".env.example",
  ".env.sample",
  ".env.template",
]);

export function isSensitiveTrackedFile(relPosixPath: string): boolean {
  const base = path.posix.basename(relPosixPath);
  if (SAFE_ENV_TEMPLATES.has(base)) {
    return false;
  }
  if (base === ".env" || base.startsWith(".env.")) {
    return true;
  }
  if (base.endsWith(".pem") || base.endsWith(".key") || base.endsWith(".p12")) {
    return true;
  }
  return false;
}

export function gitignoreCoversEnv(gitignoreContent: string): boolean {
  return gitignoreContent
    .split(/\r?\n/)
    .map((line) => line.trim())
    .some(
      (line) =>
        !line.startsWith("#") &&
        (line === ".env" ||
          line === "/.env" ||
          line === ".env*" ||
          line === ".env.*"),
    );
}

export function createSecEnvGitCollector(): CollectorPlugin {
  return {
    name: "sec-env-git",
    pillar: "SEC",
    tier: "T1",
    supportedStacks: ["*"],
    async detect(ctx) {
      const hasEnv = await pathExists(path.resolve(ctx.rootDir, ".env"));
      return ctx.hasGit || hasEnv;
    },
    async run(ctx) {
      const findings: MetricFinding[] = [];

      if (ctx.hasGit) {
        const result = await runExternalCommand("git", ["ls-files"], {
          cwd: ctx.rootDir,
        });
        if (result.exitCode === 0) {
          const trackedFiles = result.stdout
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter((line) => line.length > 0);

          for (const relFile of trackedFiles) {
            if (isSensitiveTrackedFile(relFile)) {
              findings.push({
                id: "SEC-02",
                fingerprint: createFindingFingerprint({
                  id: "SEC-02",
                  collector: "sec-env-git",
                  file: relFile,
                  detail: "tracked-sensitive-file",
                }),
                pillar: "SEC",
                tier: "T1",
                severity: "blocker",
                title: `Sensitive file tracked in Git: ${relFile}`,
                plainSummary: `Secret file "${relFile}" is tracked in Git and risks exposing credentials.`,
                evidence: { file: relFile },
                autoFixable: false,
                repairHint: `Run \`git rm --cached ${relFile}\` and add it to .gitignore immediately.`,
                collector: "sec-env-git",
              });
            }
          }
        }
      }

      const hasDotEnv = await pathExists(path.resolve(ctx.rootDir, ".env"));
      if (hasDotEnv) {
        const gitignore = await readTextIfExists(
          path.resolve(ctx.rootDir, ".gitignore"),
        );
        if (gitignore === null || !gitignoreCoversEnv(gitignore)) {
          findings.push({
            id: "SEC-02",
            fingerprint: createFindingFingerprint({
              id: "SEC-02",
              collector: "sec-env-git",
              file: ".gitignore",
              detail: "missing-env-gitignore",
            }),
            pillar: "SEC",
            tier: "T1",
            severity: "blocker",
            title: ".env file exists without .gitignore protection",
            plainSummary:
              "A local .env file is present but .gitignore does not exclude .env files.",
            evidence: { file: ".gitignore" },
            autoFixable: true,
            repairHint:
              "Add `.env` and `.env.*` (with `!.env.example`) to .gitignore.",
            collector: "sec-env-git",
          });
        }
      }

      return findings.map(noteNonProductionFinding);
    },
  };
}
