import path from "node:path";
import {
  type CollectorPlugin,
  createFindingFingerprint,
} from "@arx-hq/contracts";
import {
  getPackageManagerRunArgs,
  requireCommandPrerequisites,
  runExternalCommand,
} from "../utils/exec.js";
import { readPackageJson } from "../utils/files.js";

const FAILURE_PATTERNS = [
  /^\s*(?:FAIL|×|✖|✗)\s+(.+)$/,
  /^\s*not ok\s+\d+\s+-\s+(.+)$/,
];

export function parseTestFailures(output: string): string[] {
  const failures: string[] = [];
  const seen = new Set<string>();

  for (const rawLine of output.split(/\r?\n/)) {
    const clean = rawLine.trimEnd();
    for (const pattern of FAILURE_PATTERNS) {
      const match = pattern.exec(clean);
      const label = match?.[1]?.trim();
      if (label && !seen.has(label)) {
        seen.add(label);
        failures.push(label);
      }
    }
  }
  return failures.slice(0, 20);
}

export function createTestRunnerCollector(): CollectorPlugin {
  return {
    name: "test-runner",
    pillar: "TEST",
    tier: "T2",
    supportedStacks: ["ts-node", "nextjs", "vite", "*"],
    async detect(ctx) {
      const activeRoot = process.env.ARX_ACTIVE_TEST_ROOT;
      if (
        activeRoot &&
        path.resolve(activeRoot) === path.resolve(ctx.rootDir)
      ) {
        return false;
      }
      const pkg = await readPackageJson(ctx.rootDir);
      return Boolean(pkg?.scripts?.test);
    },
    async run(ctx) {
      const { command, args } = getPackageManagerRunArgs(
        ctx.packageManager,
        "test",
      );
      const result = await runExternalCommand(command, args, {
        cwd: ctx.rootDir,
        timeoutMs: 180_000,
        env: {
          CI: "true",
          ARX_ACTIVE_TEST_ROOT: path.resolve(ctx.rootDir),
        },
      });

      requireCommandPrerequisites(result, command);
      if (result.exitCode === 0) {
        return [];
      }

      const combined = `${result.stdout}\n${result.stderr}`.trim();
      const failureNames = parseTestFailures(combined);

      if (failureNames.length === 0) {
        return [
          {
            id: "TEST-01",
            fingerprint: createFindingFingerprint({
              id: "TEST-01",
              collector: "test-runner",
              detail: combined.slice(0, 200),
            }),
            pillar: "TEST",
            tier: "T2",
            severity: "critical",
            title: "Test suite exited with non-zero status",
            plainSummary: "Automated unit or integration tests failed.",
            evidence: { snippet: combined.slice(0, 300) },
            autoFixable: false,
            repairHint: `Run \`${command} ${args.join(" ")}\` and fix all failing tests.`,
            collector: "test-runner",
          },
        ];
      }

      return failureNames.map((name) => ({
        id: "TEST-01",
        fingerprint: createFindingFingerprint({
          id: "TEST-01",
          collector: "test-runner",
          detail: name,
        }),
        pillar: "TEST",
        tier: "T2",
        severity: "critical",
        title: `Failing test: ${name}`,
        plainSummary: `Automated test failed: ${name}`,
        evidence: { snippet: name },
        autoFixable: false,
        repairHint: `Inspect and fix failing test "${name}", then re-run \`${command} ${args.join(" ")}\`.`,
        collector: "test-runner",
      }));
    },
  };
}
