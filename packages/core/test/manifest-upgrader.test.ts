import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  applySafeUpgrade,
  mergeJsonHooksContent,
  mergeMarkedBlock,
} from "../src/manifest-upgrader.js";

describe("@arx-hq/core SHA-256 manifest upgrader & file ownership", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("never overwrites user-owned docs/, silently updates unmodified managed files, and preserves modified managed files with diff", async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "arx-upgrade-"));
    tempDirs.push(tempDir);

    const initial = await applySafeUpgrade(tempDir, [
      {
        path: "docs/PROJECT.md",
        ownership: "user-owned",
        content: "# Initial Project\n",
      },
      {
        path: ".arx/workflows/check.md",
        ownership: "managed",
        content: "v1 workflow\n",
      },
      {
        path: ".cursor/rules/arx-core.mdc",
        ownership: "managed",
        content: "v1 cursor rule\n",
      },
      {
        path: "AGENTS.md",
        ownership: "merged",
        content: "# Arx Rules v1",
        mergeStyle: "markdown",
      },
    ]);

    expect(initial.conflicts).toHaveLength(0);
    expect(initial.actions.every((a) => a.action === "create")).toBe(true);

    const customProjectDoc = "# My Custom Hand-Written Project Spec\n";
    await writeFile(
      path.join(tempDir, "docs/PROJECT.md"),
      customProjectDoc,
      "utf8",
    );
    await writeFile(
      path.join(tempDir, ".cursor/rules/arx-core.mdc"),
      "user customized rule\n",
      "utf8",
    );
    const existingAgents = await readFile(
      path.join(tempDir, "AGENTS.md"),
      "utf8",
    );
    await writeFile(
      path.join(tempDir, "AGENTS.md"),
      `# Team Prefix\n\n${existingAgents}\n# Team Suffix\n`,
      "utf8",
    );

    const upgrade = await applySafeUpgrade(tempDir, [
      {
        path: "docs/PROJECT.md",
        ownership: "user-owned",
        content: "# New Template That Must Never Overwrite\n",
      },
      {
        path: ".arx/workflows/check.md",
        ownership: "managed",
        content: "v2 workflow\n",
      },
      {
        path: ".cursor/rules/arx-core.mdc",
        ownership: "managed",
        content: "v2 cursor rule\n",
      },
      {
        path: "AGENTS.md",
        ownership: "merged",
        content: "# Arx Rules v2",
        mergeStyle: "markdown",
      },
    ]);

    const byPath = new Map(upgrade.actions.map((a) => [a.path, a]));
    expect(byPath.get("docs/PROJECT.md")?.action).toBe("preserve");
    expect(byPath.get(".arx/workflows/check.md")?.action).toBe("update");
    expect(byPath.get(".cursor/rules/arx-core.mdc")?.action).toBe("conflict");
    expect(byPath.get(".cursor/rules/arx-core.mdc")?.diffPreview).toContain(
      "-L1: user customized rule",
    );
    expect(byPath.get("AGENTS.md")?.action).toBe("merge");

    expect(await readFile(path.join(tempDir, "docs/PROJECT.md"), "utf8")).toBe(
      customProjectDoc,
    );
    expect(
      await readFile(path.join(tempDir, ".arx/workflows/check.md"), "utf8"),
    ).toBe("v2 workflow\n");
    expect(
      await readFile(path.join(tempDir, ".cursor/rules/arx-core.mdc"), "utf8"),
    ).toBe("user customized rule\n");

    const updatedAgents = await readFile(
      path.join(tempDir, "AGENTS.md"),
      "utf8",
    );
    expect(updatedAgents).toContain("# Team Prefix");
    expect(updatedAgents).toContain("# Arx Rules v2");
    expect(updatedAgents).toContain("# Team Suffix");
    expect(updatedAgents).not.toContain("# Arx Rules v1");
  });

  it("merges markdown blocks and Claude JSON hooks idempotently", () => {
    const once = mergeMarkedBlock("User Header\n", "Arx Body", "markdown");
    const twice = mergeMarkedBlock(once, "Arx Body", "markdown");
    expect(twice).toBe(once);

    const existingJson = JSON.stringify(
      {
        permissions: { allow: ["Read"] },
        hooks: {
          PostToolUse: [
            {
              matcher: "Edit",
              hooks: [{ type: "command", command: "echo user-hook" }],
            },
          ],
        },
      },
      null,
      2,
    );
    const incomingJson = JSON.stringify({
      hooks: {
        PostToolUse: [
          {
            arxManaged: true,
            matcher: "Write|Edit",
            hooks: [{ type: "command", command: "npx arx check --tier T1" }],
          },
        ],
      },
    });

    const mergedOnce = mergeJsonHooksContent(existingJson, incomingJson);
    const mergedTwice = mergeJsonHooksContent(mergedOnce, incomingJson);
    expect(mergedTwice).toBe(mergedOnce);

    const parsed = JSON.parse(mergedTwice) as {
      permissions: { allow: string[] };
      hooks: { PostToolUse: unknown[] };
    };
    expect(parsed.permissions.allow).toEqual(["Read"]);
    expect(parsed.hooks.PostToolUse).toHaveLength(2);
  });
});
