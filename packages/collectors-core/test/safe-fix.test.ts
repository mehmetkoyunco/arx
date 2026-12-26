import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { applySafeFixes } from "../src/safe-fix.js";

it("plans and applies env fixes without copying values, then reports no changes", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "arx-safe-fix-"));
  try {
    await writeFile(path.join(root, ".env"), "ONE=local-value\n");
    await writeFile(path.join(root, ".env.example"), "ONE=\n");
    await writeFile(path.join(root, ".gitignore"), "dist/\n");
    await writeFile(
      path.join(root, "app.ts"),
      "process.env.ONE; process.env.TWO;",
    );
    await writeFile(path.join(root, "app.test.ts"), "process.env.TEST_ONLY;");
    await mkdir(path.join(root, "generated"));
    await writeFile(
      path.join(root, "generated/out.ts"),
      "process.env.IGNORED;",
    );
    const options = { ignorePaths: ["generated/**"] };
    const plan = await applySafeFixes(root, { ...options, dryRun: true });
    expect(plan.map(({ id, applied }) => [id, applied])).toEqual([
      ["SEC-02", false],
      ["OPS-02", false],
    ]);
    expect(await readFile(path.join(root, ".gitignore"), "utf8")).toBe(
      "dist/\n",
    );
    expect(await readFile(path.join(root, ".env.example"), "utf8")).toBe(
      "ONE=\n",
    );
    expect(await applySafeFixes(root, options)).toEqual(
      plan.map((fix) => ({ ...fix, applied: true })),
    );
    expect(await readFile(path.join(root, ".env.example"), "utf8")).toBe(
      "ONE=\nTWO=\n",
    );
    expect(await readFile(path.join(root, ".gitignore"), "utf8")).toContain(
      "\n.env\n.env.*\n!.env.example\n",
    );
    expect(await applySafeFixes(root, options)).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("keeps the CLI ESLint fallback in the shared dry-run plan", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "arx-safe-fix-eslint-"));
  try {
    await writeFile(path.join(root, "eslint.config.js"), "export default [];");
    expect(
      await applySafeFixes(root, { ignorePaths: [], dryRun: true }),
    ).toEqual([
      expect.objectContaining({
        id: "CODE-02",
        file: "eslint",
        applied: false,
      }),
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
