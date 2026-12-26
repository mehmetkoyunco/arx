import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { detectEnvironment } from "@arx-hq/adapters";
import { EXIT_CODES, type ExitCode } from "@arx-hq/contracts";
import {
  computeSha256,
  formatSarifReport,
  loadArxConfig,
  loadManifest,
  readLatestScorecard,
} from "@arx-hq/core";
import type { ParsedCliArgs } from "../args.js";
import { renderCertificateHtml } from "../certificate.js";
import { renderHtmlReport, renderMarkdownReport } from "../formatters.js";
import type { CliIo } from "../types.js";

export async function runReportCommand(
  args: ParsedCliArgs,
  rootDir: string,
  io: CliIo,
): Promise<ExitCode> {
  const scorecard = await readLatestScorecard(rootDir);
  if (scorecard === null) {
    io.stderr(
      "No scorecard found at .arx/scorecard.json. Run `arx check` first.",
    );
    return EXIT_CODES.CONFIG_ERROR;
  }

  const format = args.json ? "json" : (args.format ?? "md");
  let output: string;
  if (format === "json") {
    output = `${JSON.stringify(scorecard, null, 2)}\n`;
  } else if (format === "html") {
    output = renderHtmlReport(scorecard);
  } else if (format === "certificate") {
    output = renderCertificateHtml(scorecard);
  } else if (format === "sarif") {
    output = formatSarifReport(scorecard);
  } else {
    output = renderMarkdownReport(scorecard);
  }

  if (args.out) {
    const outPath = path.resolve(rootDir, args.out);
    await mkdir(path.dirname(outPath), { recursive: true });
    await writeFile(outPath, output, "utf8");
    if (!args.quiet) {
      io.stdout(`Report written (${format}) -> ${args.out}`);
    }
    return EXIT_CODES.GREEN;
  }

  io.stdout(output.trimEnd());
  return EXIT_CODES.GREEN;
}

interface DoctorCheckItem {
  readonly name: string;
  readonly status: "ok" | "warn" | "error";
  readonly detail: string;
}

async function readTextIfExists(absPath: string): Promise<string | null> {
  try {
    return await readFile(absPath, "utf8");
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: unknown }).code === "ENOENT"
    ) {
      return null;
    }
    throw error;
  }
}

function countLines(content: string): number {
  const trimmed = content.replace(/\r?\n$/, "");
  return trimmed.length === 0 ? 0 : trimmed.split(/\r?\n/).length;
}

async function readAgentsFile(rootDir: string): Promise<string | null> {
  const entries = await readdir(rootDir, { withFileTypes: true });
  const names = entries
    .filter(
      (entry) =>
        (entry.isFile() || entry.isSymbolicLink()) &&
        entry.name.toLowerCase() === "agents.md",
    )
    .map((entry) => entry.name)
    .sort();
  const name = names.includes("AGENTS.md") ? "AGENTS.md" : names[0];
  return name ? readTextIfExists(path.resolve(rootDir, name)) : null;
}

export async function runDoctorCommand(
  args: ParsedCliArgs,
  rootDir: string,
  io: CliIo,
): Promise<ExitCode> {
  const checks: DoctorCheckItem[] = [];
  const nodeMajor = Number(process.versions.node.split(".")[0] ?? "0");
  checks.push({
    name: "node-version",
    status: nodeMajor >= 20 ? "ok" : "error",
    detail: `Node.js v${process.versions.node} (requires >= 20 LTS)`,
  });

  const env = await detectEnvironment(rootDir);
  checks.push({
    name: "environment",
    status: "ok",
    detail: `project=${env.projectName} pm=${env.packageManager} stacks=[${env.stacks.join(",")}] git=${env.hasGit}`,
  });

  let statusMax = 50;
  let agentsMax = 200;
  try {
    const cfg = await loadArxConfig(rootDir);
    statusMax = cfg.budgets.statusMaxLines;
    agentsMax = cfg.budgets.agentsMaxLines;
    checks.push({
      name: "arx-config",
      status: "ok",
      detail: `profile=${cfg.profile} mode=${cfg.mode}`,
    });
  } catch (error) {
    checks.push({
      name: "arx-config",
      status: "error",
      detail: error instanceof Error ? error.message : String(error),
    });
  }

  const agentsContent = await readAgentsFile(rootDir);
  if (agentsContent === null) {
    checks.push({
      name: "agents-md",
      status: "warn",
      detail: "AGENTS.md not found (run `arx init`).",
    });
  } else {
    const lines = countLines(agentsContent);
    checks.push({
      name: "agents-md",
      status: lines <= agentsMax ? "ok" : "error",
      detail: `${lines} / ${agentsMax} lines`,
    });
  }

  const statusContent = await readTextIfExists(
    path.resolve(rootDir, "docs/STATUS.md"),
  );
  if (statusContent === null) {
    checks.push({
      name: "status-md",
      status: "warn",
      detail: "docs/STATUS.md not found (run `arx init`).",
    });
  } else {
    const lines = countLines(statusContent);
    checks.push({
      name: "status-md",
      status: lines <= statusMax ? "ok" : "error",
      detail: `${lines} / ${statusMax} lines`,
    });
  }

  const claudeSettings = await readTextIfExists(
    path.resolve(rootDir, ".claude/settings.json"),
  );
  if (claudeSettings !== null) {
    try {
      JSON.parse(claudeSettings);
      checks.push({
        name: "claude-hooks",
        status: "ok",
        detail: ".claude/settings.json is valid JSON",
      });
    } catch {
      checks.push({
        name: "claude-hooks",
        status: "error",
        detail: ".claude/settings.json contains invalid JSON",
      });
    }
  }

  try {
    const manifest = await loadManifest(rootDir);
    if (manifest === null) {
      checks.push({
        name: "manifest",
        status: "warn",
        detail: ".arx/manifest.json not initialized yet.",
      });
    } else {
      let modifiedManaged = 0;
      for (const entry of Object.values(manifest.files)) {
        if (entry.ownership !== "managed") {
          continue;
        }
        const disk = await readTextIfExists(path.resolve(rootDir, entry.path));
        if (disk !== null && computeSha256(disk) !== entry.sha256) {
          modifiedManaged += 1;
        }
      }
      checks.push({
        name: "manifest",
        status: modifiedManaged > 0 ? "warn" : "ok",
        detail:
          modifiedManaged > 0
            ? `${modifiedManaged} managed file(s) locally modified`
            : `${Object.keys(manifest.files).length} tracked file(s) verified`,
      });
    }
  } catch (error) {
    checks.push({
      name: "manifest",
      status: "error",
      detail: `Manifest unreadable: ${error instanceof Error ? error.message : String(error)}`,
    });
  }

  const hasError = checks.some((c) => c.status === "error");
  const hasWarn = checks.some((c) => c.status === "warn");
  const exitCode: ExitCode = hasError
    ? EXIT_CODES.RED
    : hasWarn
      ? EXIT_CODES.YELLOW
      : EXIT_CODES.GREEN;

  if (args.json) {
    io.stdout(JSON.stringify({ exitCode, checks }, null, 2));
    return exitCode;
  }

  if (!args.quiet) {
    const header = hasError
      ? "🔴 ARX DOCTOR: issues detected"
      : hasWarn
        ? "🟡 ARX DOCTOR: warnings found"
        : "🟢 ARX DOCTOR: environment healthy";
    io.stdout(header);
    for (const item of checks) {
      const icon =
        item.status === "ok" ? "✓" : item.status === "warn" ? "!" : "×";
      io.stdout(`  [${icon}] ${item.name}: ${item.detail}`);
    }
  }

  return exitCode;
}
