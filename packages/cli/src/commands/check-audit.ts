import { detectEnvironment } from "@arx-hq/adapters";
import { createBrowserCollectors } from "@arx-hq/collectors-browser";
import { createCoreCollectors } from "@arx-hq/collectors-core";
import { createProCollectors } from "@arx-hq/collectors-pro";
import type { ExitCode } from "@arx-hq/contracts";
import {
  loadArxConfig,
  readLatestCompleteScorecard,
  runOrchestrator,
} from "@arx-hq/core";
import type { ParsedCliArgs } from "../args.js";
import { formatCheckTerminalOutput } from "../formatters.js";
import type { CliIo } from "../types.js";

export async function runCheckOrAuditCommand(
  args: ParsedCliArgs,
  rootDir: string,
  io: CliIo,
): Promise<ExitCode> {
  const env = await detectEnvironment(rootDir);
  const config = await loadArxConfig(rootDir, {
    ...(args.profile ? { profile: args.profile } : {}),
    ...(args.mode ? { mode: args.mode } : {}),
    ...(args.url ? { appUrl: args.url } : {}),
  });

  const tier =
    args.tier ?? (args.command === "audit" || args.full ? "T3" : "T2");

  const previous = args.json
    ? undefined
    : await readLatestCompleteScorecard(rootDir);
  const result = await runOrchestrator({
    project: {
      rootDir,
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
    tier,
    ...(args.pillars ? { pillars: args.pillars } : {}),
    ci: args.ci,
    persistState: true,
    trackRepair: args.trackRepair,
  });

  if (args.json) {
    io.stdout(
      JSON.stringify(
        {
          scorecard: result.scorecard,
          exitCode: result.exitCode,
          executedCollectors: result.executedCollectors,
          skippedCollectors: result.skippedCollectors,
          ...(result.repairEvaluation
            ? { repairEvaluation: result.repairEvaluation }
            : {}),
        },
        null,
        2,
      ),
    );
    return result.exitCode;
  }

  io.stdout(
    formatCheckTerminalOutput(result.scorecard, {
      executedCollectors: result.executedCollectors,
      ...(result.repairEvaluation
        ? { repairEvaluation: result.repairEvaluation }
        : {}),
      ...(previous ? { previousPri: previous.overallScore } : {}),
      quiet: args.quiet,
    }),
  );

  return result.exitCode;
}
