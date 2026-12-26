import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CollectorUnavailableError,
  type PackageManager,
} from "@arx-hq/contracts";
import { execa } from "execa";
import { pathExists } from "./files.js";

export interface CommandResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
  readonly notFound: boolean;
}

export interface RunCommandOptions {
  readonly cwd: string;
  readonly timeoutMs?: number;
  readonly env?: Record<string, string | undefined>;
}

export function requireCommandPrerequisites(
  result: CommandResult,
  command: string,
): void {
  const tool = path.basename(command);
  if (result.timedOut) {
    throw new CollectorUnavailableError(
      `${tool} timed out. Run it directly to diagnose the timeout.`,
    );
  }
  if (result.exitCode === 0) return;

  const output = `${result.stdout}\n${result.stderr}`;
  const shellMissing =
    /^(?:(?:[^\r\n]*\b(?:sh|bash|zsh):\s*(?:\d+:\s*|line \d+:\s*)?[^\s:]+: (?:command )?not found|[^\s:]+: command not found|(?:bash|zsh): command not found: \S+|'[^']+' is not recognized as an internal or external command))/im;
  const spawnMissing = /\bspawn\s+[^\r\n]+\s+ENOENT\b/i;
  const runnerMissing =
    /^(?:Error|Error \[ERR_MODULE_NOT_FOUND\]): Cannot find (?:module|package) ['"][^'"]*[\\/]node_modules[\\/][^'"]*['"]/im;
  const runnerDependencyMissing =
    /^(?:Error|Error \[ERR_MODULE_NOT_FOUND\]): Cannot find (?:module|package) ['"](?!\.{1,2}[\\/])[^'"]+['"][^\r\n]*(?: import(?:ed)? from [^\r\n]*[\\/]node_modules[\\/]|\r?\nRequire stack:\r?\n- [^\r\n]*[\\/]node_modules[\\/])/im;
  const tsDependencyMissing =
    /\bTS6053: File ['"](?:@[\w.-]+\/|[^'"]*[\\/]node_modules[\\/])[^'"]*['"] not found\./i;
  if (
    result.notFound ||
    result.exitCode === 127 ||
    shellMissing.test(output) ||
    spawnMissing.test(output) ||
    runnerMissing.test(output) ||
    runnerDependencyMissing.test(output) ||
    (tool.replace(/\.cmd$/i, "") === "tsc" && tsDependencyMissing.test(output))
  ) {
    throw new CollectorUnavailableError(
      `${tool}: Tool or dependencies not installed. Install project dependencies with the project's package manager and ensure the tool is available, then retry.`,
    );
  }
}

const COLLECTOR_PACKAGE_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);

async function findExecutableUpwards(
  startDir: string,
  binName: string,
): Promise<string | null> {
  const candidates =
    process.platform === "win32"
      ? [`${binName}.cmd`, `${binName}.exe`, binName]
      : [binName];

  let current = path.resolve(startDir);
  for (;;) {
    for (const candidate of candidates) {
      const binPath = path.join(current, "node_modules", ".bin", candidate);
      if (await pathExists(binPath)) {
        return binPath;
      }
    }
    const parent = path.dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }
  return null;
}

export async function resolveToolCommand(
  rootDir: string,
  binName: string,
): Promise<string> {
  const fromProject = await findExecutableUpwards(rootDir, binName);
  if (fromProject) {
    return fromProject;
  }
  const fromArx = await findExecutableUpwards(COLLECTOR_PACKAGE_DIR, binName);
  if (fromArx) {
    return fromArx;
  }
  return binName;
}

export async function runExternalCommand(
  command: string,
  args: readonly string[],
  options: RunCommandOptions,
): Promise<CommandResult> {
  try {
    const result = await execa(command, [...args], {
      cwd: options.cwd,
      reject: false,
      preferLocal: true,
      timeout: options.timeoutMs ?? 120_000,
      env: {
        ...process.env,
        ...options.env,
      },
    });

    const isNotFound =
      result.code === "ENOENT" ||
      (result.exitCode === undefined && Boolean(result.failed));

    return {
      exitCode: result.exitCode ?? (result.failed ? 1 : 0),
      stdout: typeof result.stdout === "string" ? result.stdout : "",
      stderr: typeof result.stderr === "string" ? result.stderr : "",
      timedOut: Boolean(result.timedOut),
      notFound: isNotFound,
    };
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? (error as { code?: unknown }).code
        : undefined;
    return {
      exitCode: 1,
      stdout: "",
      stderr: error instanceof Error ? error.message : String(error),
      timedOut: false,
      notFound: code === "ENOENT",
    };
  }
}

export function getPackageManagerRunArgs(
  pm: PackageManager,
  scriptName: string,
): { command: string; args: string[] } {
  switch (pm) {
    case "pnpm":
      return { command: "pnpm", args: ["run", scriptName] };
    case "yarn":
      return { command: "yarn", args: [scriptName] };
    case "bun":
      return { command: "bun", args: ["run", scriptName] };
    default:
      return { command: "npm", args: ["run", scriptName] };
  }
}
