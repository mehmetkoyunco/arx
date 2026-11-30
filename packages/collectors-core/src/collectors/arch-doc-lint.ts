import path from "node:path";
import {
  type CollectorPlugin,
  createFindingFingerprint,
  type MetricFinding,
} from "@arx-hq/contracts";
import {
  pathExists,
  readPackageJson,
  readTextIfExists,
  toPosixPath,
} from "../utils/files.js";

function countLines(content: string): number {
  const normalized = content.replace(/\r?\n$/, "");
  if (normalized.length === 0) {
    return 0;
  }
  return normalized.split(/\r?\n/).length;
}

const MARKDOWN_LINK_REGEX = /\[[^\]]+\]\(([^)\s]+)\)/g;
const PUBLISHED_VERSION_CLAIM_REGEX =
  /(?:published\s+version|current\s+release|latest\s+release|released\s+version|yayımdaki\s+sürüm|yayındaki\s+sürüm|güncel\s+sürüm)\s*[:—-]\s*`?v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)`?/i;

export function findStaleStatusVersionClaim(
  statusContent: string,
  packageVersion: string,
): { readonly declared: string; readonly line: number } | null {
  const lines = statusContent.replace(/\r\n/g, "\n").split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    const match = PUBLISHED_VERSION_CLAIM_REGEX.exec(line);
    const declared = match?.[1];
    if (declared && declared !== packageVersion) {
      return { declared, line: i + 1 };
    }
  }
  return null;
}

export function extractRelativeDocLinks(markdown: string): {
  readonly target: string;
  readonly line: number;
}[] {
  const links: { target: string; line: number }[] = [];
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    MARKDOWN_LINK_REGEX.lastIndex = 0;
    let match = MARKDOWN_LINK_REGEX.exec(line);
    while (match !== null) {
      const rawTarget = match[1]?.trim();
      if (
        rawTarget &&
        !rawTarget.startsWith("http://") &&
        !rawTarget.startsWith("https://") &&
        !rawTarget.startsWith("mailto:") &&
        !rawTarget.startsWith("#") &&
        !rawTarget.startsWith("file://")
      ) {
        const cleanTarget = rawTarget.split("#")[0]?.split("?")[0] ?? "";
        if (cleanTarget.length > 0) {
          links.push({ target: cleanTarget, line: i + 1 });
        }
      }
      match = MARKDOWN_LINK_REGEX.exec(line);
    }
  }
  return links;
}

export function createArchDocLintCollector(): CollectorPlugin {
  return {
    name: "arx-doc-lint",
    pillar: "ARCH",
    tier: "T1",
    supportedStacks: ["*"],
    async detect(ctx) {
      const hasAgents = await pathExists(
        path.resolve(ctx.rootDir, "AGENTS.md"),
      );
      const hasStatus = await pathExists(
        path.resolve(ctx.rootDir, "docs/STATUS.md"),
      );
      const hasArch = await pathExists(
        path.resolve(ctx.rootDir, "docs/ARCHITECTURE.md"),
      );
      return hasAgents || hasStatus || hasArch;
    },
    async run(ctx) {
      const findings: MetricFinding[] = [];
      const statusMax = ctx.config.budgets.statusMaxLines;
      const agentsMax = ctx.config.budgets.agentsMaxLines;
      const docBudgetSeverity = ctx.config.budgets.docBudgetSeverity;

      const statusPath = path.resolve(ctx.rootDir, "docs/STATUS.md");
      const statusContent = await readTextIfExists(statusPath);
      if (statusContent !== null) {
        const lineCount = countLines(statusContent);
        if (lineCount > statusMax) {
          findings.push({
            id: "ARCH-03",
            fingerprint: createFindingFingerprint({
              id: "ARCH-03",
              collector: "arx-doc-lint",
              file: "docs/STATUS.md",
              detail: "status-max-lines",
            }),
            pillar: "ARCH",
            tier: "T1",
            severity: docBudgetSeverity,
            title: `Documentation budget: docs/STATUS.md has ${lineCount} lines (budget: <= ${statusMax})`,
            plainSummary: `Observed: docs/STATUS.md is ${lineCount} lines, exceeding the configured ${statusMax}-line documentation budget. Impact: oversized status files add agent context overhead (configurable via budgets.docBudgetSeverity).`,
            evidence: { file: "docs/STATUS.md", line: statusMax + 1 },
            autoFixable: false,
            repairHint: `Condense docs/STATUS.md to ${statusMax} lines or fewer, archiving historical detail elsewhere (or adjust budgets.statusMaxLines / budgets.docBudgetSeverity in arx.config.ts).`,
            collector: "arx-doc-lint",
          });
        }

        const pkg = await readPackageJson(ctx.rootDir);
        const pkgVersion =
          pkg && "version" in pkg && typeof pkg.version === "string"
            ? pkg.version
            : undefined;
        if (pkgVersion) {
          const stale = findStaleStatusVersionClaim(statusContent, pkgVersion);
          if (stale) {
            findings.push({
              id: "ARCH-03",
              fingerprint: createFindingFingerprint({
                id: "ARCH-03",
                collector: "arx-doc-lint",
                file: "docs/STATUS.md",
                line: stale.line,
                detail: "status-stale-version",
              }),
              pillar: "ARCH",
              tier: "T1",
              severity: "medium",
              title: `Stale published version in docs/STATUS.md:${stale.line} (${stale.declared} vs package.json ${pkgVersion})`,
              plainSummary: `Observed: docs/STATUS.md:${stale.line} states published version "${stale.declared}" while package.json is "${pkgVersion}". Impact: readers and agents rely on outdated release status.`,
              evidence: { file: "docs/STATUS.md", line: stale.line },
              autoFixable: false,
              repairHint: `Update the current/published version declaration at docs/STATUS.md:${stale.line} to ${pkgVersion}.`,
              collector: "arx-doc-lint",
            });
          }
        }
      }

      const agentsPath = path.resolve(ctx.rootDir, "AGENTS.md");
      const agentsContent = await readTextIfExists(agentsPath);
      if (agentsContent !== null) {
        const lineCount = countLines(agentsContent);
        if (lineCount > agentsMax) {
          findings.push({
            id: "ARCH-04",
            fingerprint: createFindingFingerprint({
              id: "ARCH-04",
              collector: "arx-doc-lint",
              file: "AGENTS.md",
              detail: "agents-max-lines",
            }),
            pillar: "ARCH",
            tier: "T1",
            severity: docBudgetSeverity,
            title: `Documentation budget: AGENTS.md has ${lineCount} lines (budget: <= ${agentsMax})`,
            plainSummary: `Observed: AGENTS.md is ${lineCount} lines, exceeding the configured ${agentsMax}-line budget. Impact: large rule files add agent context overhead (configurable via budgets.docBudgetSeverity).`,
            evidence: { file: "AGENTS.md", line: agentsMax + 1 },
            autoFixable: false,
            repairHint: `Trim AGENTS.md to ${agentsMax} lines or fewer and move deep references to docs/ (or adjust budgets.agentsMaxLines / budgets.docBudgetSeverity in arx.config.ts).`,
            collector: "arx-doc-lint",
          });
        }
      }

      const archRel = "docs/ARCHITECTURE.md";
      const archPath = path.resolve(ctx.rootDir, archRel);
      const archContent = await readTextIfExists(archPath);
      if (archContent !== null) {
        const links = extractRelativeDocLinks(archContent);
        for (const link of links) {
          const resolved = path.resolve(path.dirname(archPath), link.target);
          if (!(await pathExists(resolved))) {
            const relDisplay = toPosixPath(
              path.relative(ctx.rootDir, resolved),
            );
            findings.push({
              id: "ARCH-05",
              fingerprint: createFindingFingerprint({
                id: "ARCH-05",
                collector: "arx-doc-lint",
                file: archRel,
                line: link.line,
                detail: link.target,
              }),
              pillar: "ARCH",
              tier: "T1",
              severity: "medium",
              title: `Broken architecture reference: ${link.target}`,
              plainSummary: `Observed: docs/ARCHITECTURE.md points to "${relDisplay}", which does not exist.`,
              evidence: {
                file: archRel,
                line: link.line,
                snippet: link.target,
              },
              autoFixable: false,
              repairHint: `Update or remove broken link "${link.target}" at ${archRel}:${link.line}.`,
              collector: "arx-doc-lint",
            });
          }
        }
      }

      return findings;
    },
  };
}
