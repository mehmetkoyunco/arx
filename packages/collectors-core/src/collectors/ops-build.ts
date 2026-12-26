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

export function createOpsBuildCollector(): CollectorPlugin {
  return {
    name: "ops-build",
    pillar: "OPS",
    tier: "T2",
    supportedStacks: ["ts-node", "nextjs", "vite", "*"],
    async detect(ctx) {
      const activeRoot = process.env.ARX_ACTIVE_BUILD_ROOT;
      if (
        activeRoot &&
        path.resolve(activeRoot) === path.resolve(ctx.rootDir)
      ) {
        return false;
      }
      const pkg = await readPackageJson(ctx.rootDir);
      return Boolean(pkg?.scripts?.build);
    },
    async run(ctx) {
      const { command, args } = getPackageManagerRunArgs(
        ctx.packageManager,
        "build",
      );
      const result = await runExternalCommand(command, args, {
        cwd: ctx.rootDir,
        timeoutMs: 180_000,
        env: {
          ARX_ACTIVE_BUILD_ROOT: path.resolve(ctx.rootDir),
        },
      });

      requireCommandPrerequisites(result, command);
      if (result.exitCode === 0) {
        return [];
      }

      const combined = `${result.stdout}\n${result.stderr}`.trim();
      return [
        {
          id: "OPS-01",
          fingerprint: createFindingFingerprint({
            id: "OPS-01",
            collector: "ops-build",
            detail: combined.slice(0, 200),
          }),
          pillar: "OPS",
          tier: "T2",
          severity: "blocker",
          title: "Production build failed",
          plainSummary:
            "The project failed to build cleanly and cannot be deployed safely.",
          evidence: {
            file: "package.json",
            snippet: combined.slice(0, 300),
          },
          autoFixable: false,
          repairHint: `Run \`${command} ${args.join(" ")}\` and fix all build errors.`,
          collector: "ops-build",
        },
      ];
    },
  };
}
