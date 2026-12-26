import { applySafeFixes } from "@arx-hq/collectors-core";
import { EXIT_CODES, type ExitCode } from "@arx-hq/contracts";
import { loadArxConfig } from "@arx-hq/core";
import type { ParsedCliArgs } from "../args.js";
import type { CliIo } from "../types.js";

export async function runFixCommand(
  args: ParsedCliArgs,
  rootDir: string,
  io: CliIo,
): Promise<ExitCode> {
  const config = await loadArxConfig(rootDir, {
    ...(args.profile ? { profile: args.profile } : {}),
    ...(args.mode ? { mode: args.mode } : {}),
  });
  const fixes = await applySafeFixes(rootDir, {
    ignorePaths: config.ignorePaths,
    dryRun: args.dryRun,
  });

  if (args.json) {
    io.stdout(
      JSON.stringify(
        { command: "fix", safe: true, dryRun: args.dryRun, fixes },
        null,
        2,
      ),
    );
    return EXIT_CODES.GREEN;
  }

  if (!args.quiet) {
    const modeLabel = args.dryRun ? " (dry-run)" : "";
    if (fixes.length === 0) {
      io.stdout(`🟢 Arx fix --safe${modeLabel}: nothing to fix.`);
    } else {
      io.stdout(
        `🟢 Arx fix --safe${modeLabel}: ${fixes.length} safe fix(es) processed:`,
      );
      for (const fix of fixes) {
        io.stdout(`  [${fix.id}] ${fix.file}: ${fix.description}`);
      }
    }
  }

  return EXIT_CODES.GREEN;
}
