import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { EXIT_CODES } from "@arx-hq/contracts";
import { afterEach, describe, expect, it } from "vitest";
import {
  ARX_PR_COMMENT_MARKER,
  buildVerifiedBadgeMarkdown,
  runGithubAction,
  upsertPrComment,
} from "../src/index.js";

describe("@arx-hq/github-action PR gate, badge & comment upsert", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("runs gate, writes GITHUB_OUTPUT & step summary, and creates/updates PR comments idempotently", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-gha-"));
    tempDirs.push(dir);
    await mkdir(path.join(dir, "src"), { recursive: true });
    await writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({ name: "gha-demo", type: "module" }),
      "utf8",
    );
    await writeFile(
      path.join(dir, "src/index.ts"),
      "export const ok = true;\n",
      "utf8",
    );

    const outputPath = path.join(dir, "github-output.txt");
    const summaryPath = path.join(dir, "summary.md");
    const commentsStore: { id: number; body: string }[] = [];

    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (method === "GET" && url.includes("/comments")) {
        return new Response(JSON.stringify(commentsStore), { status: 200 });
      }
      if (method === "POST") {
        const parsed = JSON.parse(String(init?.body ?? "{}")) as {
          body: string;
        };
        const created = { id: 101, body: parsed.body };
        commentsStore.push(created);
        return new Response(JSON.stringify(created), { status: 201 });
      }
      if (method === "PATCH") {
        const parsed = JSON.parse(String(init?.body ?? "{}")) as {
          body: string;
        };
        if (commentsStore[0]) {
          commentsStore[0].body = parsed.body;
        }
        return new Response(JSON.stringify(commentsStore[0]), { status: 200 });
      }
      return new Response("Not Found", { status: 404 });
    };

    const res = await runGithubAction({
      rootDir: dir,
      tier: "T1",
      profile: "cli",
      githubOutputPath: outputPath,
      githubStepSummaryPath: summaryPath,
      prComment: {
        owner: "arx-hq",
        repo: "demo",
        prNumber: 7,
        token: "test-token",
        fetchFn: mockFetch,
      },
    });

    expect(res.exitCode).toBe(EXIT_CODES.GREEN);
    expect(res.commentAction).toBe("created");
    expect(res.commentMarkdown).toContain(ARX_PR_COMMENT_MARKER);
    expect(buildVerifiedBadgeMarkdown(res.scorecard)).toContain(
      "Verified_by_Arx-100%2F100-16a34a",
    );

    const outFile = await readFile(outputPath, "utf8");
    expect(outFile).toContain("status=green");
    expect(outFile).toContain("pri-score=100");

    const secondUpsert = await upsertPrComment({
      owner: "arx-hq",
      repo: "demo",
      prNumber: 7,
      token: "test-token",
      body: res.commentMarkdown,
      fetchFn: mockFetch,
    });
    expect(secondUpsert.action).toBe("updated");
    expect(secondUpsert.commentId).toBe(101);
  });
});
