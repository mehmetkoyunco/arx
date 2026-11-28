import { detectEnvironment, generateAdapterArtifacts } from "@arx-hq/adapters";
import { EXIT_CODES, type ExitCode } from "@arx-hq/contracts";
import { applySafeUpgrade } from "@arx-hq/core";
import type { ParsedCliArgs } from "../args.js";
import type { CliIo } from "../types.js";

export async function runInitOrUpdateCommand(
  args: ParsedCliArgs,
  rootDir: string,
  io: CliIo,
): Promise<ExitCode> {
  const env = await detectEnvironment(rootDir);
  const profile = args.profile ?? env.suggestedProfile;
  const mode = args.mode ?? "production";

  const artifacts = generateAdapterArtifacts(env, { profile, mode });
  const result = await applySafeUpgrade(rootDir, artifacts, {
    dryRun: args.dryRun,
  });

  if (args.json) {
    io.stdout(
      JSON.stringify(
        {
          command: args.command,
          dryRun: result.dryRun,
          environment: env,
          profile,
          mode,
          actions: result.actions,
          conflicts: result.conflicts,
        },
        null,
        2,
      ),
    );
    return EXIT_CODES.GREEN;
  }

  if (!args.quiet) {
    const modeLabel = args.dryRun ? " (dry-run)" : "";
    io.stdout(
      `Arx ${args.command}${modeLabel}: project=${env.projectName} profile=${profile} mode=${mode} pm=${env.packageManager}`,
    );

    for (const action of result.actions) {
      io.stdout(
        `  [${action.action.toUpperCase().padEnd(9)}] ${action.path} (${action.ownership})`,
      );
      if (action.diffPreview) {
        io.stdout(action.diffPreview);
      }
    }

    if (result.conflicts.length > 0) {
      io.stdout(
        `\n⚠️  ${result.conflicts.length} locally modified managed file(s) were preserved; inspect the .diff preview above.`,
      );
    }
  }

  return EXIT_CODES.GREEN;
}
