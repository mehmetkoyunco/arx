import path from "node:path";
import { createBrowserCollectors } from "@arx-hq/collectors-browser";
import { createProCollectors } from "@arx-hq/collectors-pro";
import { ARX_SCHEMA_VERSION, ARX_VERSION, EXIT_CODES } from "@arx-hq/contracts";
import { ArxConfigError } from "@arx-hq/core";
import { runStdioMcpServer } from "@arx-hq/mcp";
import { startStudioServer } from "@arx-hq/studio";
import { CliUsageError, parseCliArgs, renderHelpText } from "./args.js";
import { runCheckOrAuditCommand } from "./commands/check-audit.js";
import { runFixCommand } from "./commands/fix.js";
import { runInitOrUpdateCommand } from "./commands/init-update.js";
import {
  runDoctorCommand,
  runReportCommand,
} from "./commands/report-doctor.js";
import type { CliIo } from "./types.js";

export * from "./args.js";
export * from "./certificate.js";
export * from "./formatters.js";
export type { CliIo } from "./types.js";

const defaultIo: CliIo = {
  stdout: (message: string) => {
    process.stdout.write(`${message}\n`);
  },
  stderr: (message: string) => {
    process.stderr.write(`${message}\n`);
  },
};

export async function runCli(
  argv: readonly string[],
  io: CliIo = defaultIo,
): Promise<number> {
  try {
    const args = parseCliArgs(argv);

    if (args.command === "version") {
      io.stdout(`arx ${ARX_VERSION} (schema ${ARX_SCHEMA_VERSION})`);
      return EXIT_CODES.GREEN;
    }

    if (args.command === "help") {
      io.stdout(renderHelpText());
      return EXIT_CODES.GREEN;
    }

    const rootDir = path.resolve(args.cwd ?? process.cwd());

    switch (args.command) {
      case "init":
      case "update":
        return await runInitOrUpdateCommand(args, rootDir, io);
      case "check":
      case "audit":
        return await runCheckOrAuditCommand(args, rootDir, io);
      case "fix":
        return await runFixCommand(args, rootDir, io);
      case "report":
        return await runReportCommand(args, rootDir, io);
      case "doctor":
        return await runDoctorCommand(args, rootDir, io);
      case "mcp":
        await runStdioMcpServer({
          rootDir,
          extraCollectors: [
            ...createBrowserCollectors(),
            ...createProCollectors(),
          ],
        });
        return EXIT_CODES.GREEN;
      case "ui": {
        const handle = await startStudioServer({
          rootDir,
          ...(args.port !== undefined ? { port: args.port } : {}),
        });
        io.stdout(`🟢 Arx Studio Local running at ${handle.url}`);
        io.stdout("Press Ctrl+C to stop.");
        await new Promise<void>((resolve) => {
          const shutdown = () => {
            void handle.close().finally(resolve);
          };
          process.once("SIGINT", shutdown);
          process.once("SIGTERM", shutdown);
        });
        return EXIT_CODES.GREEN;
      }
    }
  } catch (error) {
    if (error instanceof CliUsageError || error instanceof ArxConfigError) {
      io.stderr(error.message);
      return EXIT_CODES.CONFIG_ERROR;
    }
    const detail = error instanceof Error ? error.message : String(error);
    io.stderr(`Unexpected Arx error: ${detail}`);
    return EXIT_CODES.CONFIG_ERROR;
  }
}
