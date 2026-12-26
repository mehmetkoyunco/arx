import {
  ARX_VERSION,
  MATURITY_MODES,
  type MaturityMode,
  PILLARS,
  type Pillar,
  PROFILES,
  type Profile,
  TIERS,
  type Tier,
} from "@arx-hq/contracts";

export type CliCommand =
  | "init"
  | "check"
  | "audit"
  | "fix"
  | "report"
  | "doctor"
  | "update"
  | "mcp"
  | "ui"
  | "help"
  | "version";

export type ReportFormat = "md" | "json" | "html" | "certificate" | "sarif";

export interface ParsedCliArgs {
  readonly command: CliCommand;
  readonly cwd?: string;
  readonly json: boolean;
  readonly ci: boolean;
  readonly quiet: boolean;
  readonly dryRun: boolean;
  readonly full: boolean;
  readonly safe: boolean;
  readonly trackRepair: boolean;
  readonly profile?: Profile;
  readonly mode?: MaturityMode;
  readonly tier?: Tier;
  readonly pillars?: readonly Pillar[];
  readonly format?: ReportFormat;
  readonly out?: string;
  readonly url?: string;
  readonly port?: number;
}

export class CliUsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CliUsageError";
  }
}

const VALID_COMMANDS = new Set<string>([
  "init",
  "check",
  "audit",
  "fix",
  "report",
  "doctor",
  "update",
  "mcp",
  "ui",
  "help",
]);

function readNextValue(
  argv: readonly string[],
  index: number,
  flag: string,
): { value: string; nextIndex: number } {
  const value = argv[index + 1];
  if (!value || value.startsWith("-")) {
    throw new CliUsageError(`Missing value for flag ${flag}`);
  }
  return { value, nextIndex: index + 1 };
}

function parseEnum<T extends string>(
  raw: string,
  allowed: readonly T[],
  flag: string,
): T {
  if ((allowed as readonly string[]).includes(raw)) {
    return raw as T;
  }
  throw new CliUsageError(
    `Invalid value "${raw}" for ${flag}. Expected one of: ${allowed.join(", ")}`,
  );
}

export function parseCliArgs(argv: readonly string[]): ParsedCliArgs {
  if (argv.length === 0) {
    return {
      command: "help",
      json: false,
      ci: false,
      quiet: false,
      dryRun: false,
      full: false,
      safe: true,
      trackRepair: false,
    };
  }

  const first = argv[0];
  if (first === "--version" || first === "-v") {
    return {
      command: "version",
      json: false,
      ci: false,
      quiet: false,
      dryRun: false,
      full: false,
      safe: true,
      trackRepair: false,
    };
  }

  if (first === "--help" || first === "-h") {
    return {
      command: "help",
      json: false,
      ci: false,
      quiet: false,
      dryRun: false,
      full: false,
      safe: true,
      trackRepair: false,
    };
  }

  if (!first || !VALID_COMMANDS.has(first)) {
    throw new CliUsageError(
      `Unknown command "${first ?? ""}". Run "arx --help" to see available commands.`,
    );
  }

  let cwd: string | undefined;
  let json = false;
  let ci = false;
  let quiet = false;
  let dryRun = false;
  let full = false;
  let safe = true;
  let trackRepair = false;
  let profile: Profile | undefined;
  let mode: MaturityMode | undefined;
  let tier: Tier | undefined;
  const pillars: Pillar[] = [];
  let format: ReportFormat | undefined;
  let out: string | undefined;
  let url: string | undefined;
  let port: number | undefined;

  for (let i = 1; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token) {
      continue;
    }

    if (token === "--help" || token === "-h") {
      return {
        command: "help",
        json,
        ci,
        quiet,
        dryRun,
        full,
        safe,
        trackRepair,
      };
    }

    switch (token) {
      case "--json":
        json = true;
        break;
      case "--ci":
        ci = true;
        break;
      case "--quiet":
      case "-q":
        quiet = true;
        break;
      case "--dry-run":
        dryRun = true;
        break;
      case "--full":
        full = true;
        break;
      case "--safe":
        safe = true;
        break;
      case "--track-repair":
        trackRepair = true;
        break;
      case "--cwd": {
        const res = readNextValue(argv, i, "--cwd");
        cwd = res.value;
        i = res.nextIndex;
        break;
      }
      case "--profile": {
        const res = readNextValue(argv, i, "--profile");
        profile = parseEnum(res.value, PROFILES, "--profile");
        i = res.nextIndex;
        break;
      }
      case "--mode": {
        const res = readNextValue(argv, i, "--mode");
        mode = parseEnum(res.value, MATURITY_MODES, "--mode");
        i = res.nextIndex;
        break;
      }
      case "--tier": {
        const res = readNextValue(argv, i, "--tier");
        tier = parseEnum(res.value.toUpperCase(), TIERS, "--tier");
        i = res.nextIndex;
        break;
      }
      case "--pillar": {
        const res = readNextValue(argv, i, "--pillar");
        for (const piece of res.value.split(",")) {
          const clean = piece.trim().toUpperCase();
          if (clean) {
            pillars.push(parseEnum(clean, PILLARS, "--pillar"));
          }
        }
        i = res.nextIndex;
        break;
      }
      case "--format": {
        const res = readNextValue(argv, i, "--format");
        format = parseEnum(
          res.value.toLowerCase(),
          ["md", "json", "html", "certificate", "sarif"] as const,
          "--format",
        );
        i = res.nextIndex;
        break;
      }
      case "--out": {
        const res = readNextValue(argv, i, "--out");
        out = res.value;
        i = res.nextIndex;
        break;
      }
      case "--url": {
        const res = readNextValue(argv, i, "--url");
        url = res.value;
        i = res.nextIndex;
        break;
      }
      case "--port": {
        const res = readNextValue(argv, i, "--port");
        const parsedPort = Number(res.value);
        if (
          !Number.isInteger(parsedPort) ||
          parsedPort < 0 ||
          parsedPort > 65535
        ) {
          throw new CliUsageError(
            `Invalid port "${res.value}". Expected an integer between 0 and 65535.`,
          );
        }
        port = parsedPort;
        i = res.nextIndex;
        break;
      }
      default:
        throw new CliUsageError(`Unknown option "${token}".`);
    }
  }

  return {
    command: first as CliCommand,
    ...(cwd ? { cwd } : {}),
    json,
    ci,
    quiet,
    dryRun,
    full,
    safe,
    trackRepair,
    ...(profile ? { profile } : {}),
    ...(mode ? { mode } : {}),
    ...(tier ? { tier } : {}),
    ...(pillars.length > 0 ? { pillars } : {}),
    ...(format ? { format } : {}),
    ...(out ? { out } : {}),
    ...(url ? { url } : {}),
    ...(port !== undefined ? { port } : {}),
  };
}

export function renderHelpText(): string {
  return [
    `arx ${ARX_VERSION} — 360-degree deterministic quality, security & production harness`,
    "",
    "Usage: arx <command> [options]",
    "",
    "Commands:",
    "  init       Detect stack and install Arx docs, adapters, hooks, and CI",
    "  check      Run tiered quality gate (default T2: T1+T2) and emit repair queue",
    "  audit      Run deep audit across all enabled pillars",
    "  fix        Apply safe deterministic auto-fixes (format, .gitignore, .env.example)",
    "  report     Generate a report from .arx/scorecard.json (md, json, html, certificate, sarif)",
    "  doctor     Diagnose environment, docs budgets, hooks, and manifest health",
    "  update     Hash-protected update of Arx-managed rules (never overwrites docs/)",
    "  mcp        Start local stdio MCP server for AI coding agents",
    "  ui         Launch Arx Studio Local zero-jargon Traffic Light cockpit",
    "",
    "Global Options:",
    "  --json                 Output structured JSON",
    "  --ci                   Non-interactive CI mode",
    "  --profile <name>       saas-web | landing | backend-api | mobile | cli",
    "  --mode <name>          prototype | production | strict",
    "  --quiet, -q            Minimal output",
    "  --cwd <path>           Target project directory",
    "  --format <name>        Report format: md | json | html | certificate | sarif",
    "",
    "Exit Codes:",
    "  0 = GREEN  |  1 = YELLOW / warning  |  2 = RED / Blocker  |  3 = Config/CLI error",
  ].join("\n");
}
