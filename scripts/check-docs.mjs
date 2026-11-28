import { readFile } from "node:fs/promises";
import path from "node:path";

const BUDGETS = [
  { file: "AGENTS.md", maxLines: 200 },
  { file: "docs/STATUS.md", maxLines: 50 },
];

const REQUIRED_DOCS = [
  "AGENTS.md",
  "CLAUDE.md",
  "docs/PROJECT.md",
  "docs/ARCHITECTURE.md",
  "docs/DECISIONS.md",
  "docs/STATUS.md",
];

async function main() {
  const cwd = process.cwd();
  let failed = false;

  for (const relPath of REQUIRED_DOCS) {
    const absPath = path.resolve(cwd, relPath);
    try {
      const content = await readFile(absPath, "utf8");
      const normalized = content.replace(/\r?\n$/, "");
      const lines =
        normalized.length === 0 ? 0 : normalized.split(/\r?\n/).length;
      const budget = BUDGETS.find((entry) => entry.file === relPath);

      if (budget && lines > budget.maxLines) {
        console.error(
          `[FAIL] ${relPath}: ${lines} lines exceeds budget of ${budget.maxLines}`,
        );
        failed = true;
      } else {
        const suffix = budget ? ` / ${budget.maxLines}` : "";
        console.log(`[OK]   ${relPath}: ${lines}${suffix} lines`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[FAIL] ${relPath}: unable to read (${message})`);
      failed = true;
    }
  }

  if (failed) {
    process.exitCode = 1;
  }
}

await main();
