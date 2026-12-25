import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import * as collectors from "@arx-hq/collectors-core";
import { EXIT_CODES } from "@arx-hq/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ARX_PR_COMMENT_MARKER,
  buildVerifiedBadgeMarkdown,
  runGithubAction,
  runGithubActionFromEnv,
  upsertPrComment,
} from "../src/index.js";

describe("@arx-hq/github-action PR gate, badge & comment upsert", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("passes the captured token to GitHub but not to collector subprocesses", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-gha-isolation-"));
    tempDirs.push(dir);
    const eventPath = path.join(dir, "event.json");
    await writeFile(eventPath, '{"pull_request":{"number":42}}');
    vi.stubEnv("GITHUB_TOKEN", "test-fallback");
    vi.stubEnv("INPUT_GITHUB_TOKEN", "test-comment");
    vi.stubEnv("INPUT_GITHUB-TOKEN", "test-comment");
    vi.stubEnv("ARX_TEST_ENV_VAR", "retained");
    vi.stubEnv("GITHUB_WORKSPACE", dir);
    vi.stubEnv("GITHUB_REPOSITORY", "arx-hq/demo");
    vi.stubEnv("GITHUB_EVENT_PATH", eventPath);
    vi.stubEnv("INPUT_TIER", "T1");
    vi.stubEnv("INPUT_COMMENT_PR", "true");
    const observed: string[] = [];
    const factory = vi
      .spyOn(collectors, "createCoreCollectors")
      .mockReturnValue([
        {
          name: "env-probe",
          pillar: "CODE",
          tier: "T1",
          supportedStacks: ["*"],
          detect: async () => true,
          async run() {
            const probe = await collectors.runExternalCommand(
              process.execPath,
              [
                "-p",
                `JSON.stringify([process.env.GITHUB_TOKEN !== undefined,
                process.env.INPUT_GITHUB_TOKEN !== undefined,
                process.env["INPUT_GITHUB-TOKEN"] !== undefined,
                process.env.ARX_TEST_ENV_VAR])`,
              ],
              { cwd: dir },
            );
            observed.push(probe.stdout);
            return [];
          },
        },
      ]);
    const fetchFn = vi.fn<typeof fetch>(async (_input, init) =>
      init?.method === "POST"
        ? new Response('{"id":10}', { status: 201 })
        : new Response("[]", { status: 200 }),
    );
    try {
      const result = await runGithubActionFromEnv(process.env, fetchFn);
      expect(observed).toEqual(['[false,false,false,"retained"]']);
      expect(result.commentAction).toBe("created");
      expect(fetchFn).toHaveBeenCalledTimes(2);
      for (const [, request] of fetchFn.mock.calls) {
        expect(new Headers(request?.headers).get("authorization")).toBe(
          "Bearer test-comment",
        );
      }
    } finally {
      factory.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it("reports an unavailable audit as incomplete without a verified badge", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-gha-incomplete-"));
    tempDirs.push(dir);
    await mkdir(path.join(dir, ".arx/cache"), { recursive: true });
    await writeFile(path.join(dir, ".arx/cache/audit.json"), "invalid audit");
    const outputPath = path.join(dir, "github-output.txt");
    const result = await runGithubAction({
      rootDir: dir,
      tier: "T2",
      githubOutputPath: outputPath,
    });
    expect(result.exitCode).toBe(EXIT_CODES.YELLOW);
    expect(result.commentMarkdown).toContain("Incomplete coverage");
    expect(result.commentMarkdown).toContain("UNAVAILABLE");
    expect(result.commentMarkdown).toContain(
      "Cached dependency audit report is invalid",
    );
    expect(result.commentMarkdown).toContain("NOT APPLICABLE");
    expect(result.commentMarkdown).not.toContain(
      "All active quality and security checks passed",
    );
    expect(buildVerifiedBadgeMarkdown(result.scorecard)).not.toContain(
      "Verified_by_Arx",
    );
    expect(await readFile(outputPath, "utf8")).toContain("exit-code=1");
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

  it("parses INPUT_* and GITHUB_EVENT_PATH cleanly via runGithubActionFromEnv", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-gha-env-"));
    tempDirs.push(dir);
    await mkdir(path.join(dir, "src"), { recursive: true });
    await writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({ name: "gha-env-demo", type: "module" }),
      "utf8",
    );
    await writeFile(
      path.join(dir, "src/index.ts"),
      "export const ready = true;\n",
      "utf8",
    );
    const eventPath = path.join(dir, "event.json");
    const outputPath = path.join(dir, "out.txt");
    await writeFile(
      eventPath,
      JSON.stringify({ pull_request: { number: 42 } }),
      "utf8",
    );

    const postedUrls: string[] = [];
    const mockFetch: typeof fetch = async (input, init) => {
      const url = String(input);
      if ((init?.method ?? "GET") === "GET") {
        return new Response("[]", { status: 200 });
      }
      postedUrls.push(url);
      return new Response(JSON.stringify({ id: 55 }), { status: 201 });
    };

    const res = await runGithubActionFromEnv(
      {
        GITHUB_WORKSPACE: dir,
        GITHUB_OUTPUT: outputPath,
        GITHUB_REPOSITORY: "mehmetkoyunco/arx",
        GITHUB_EVENT_PATH: eventPath,
        INPUT_TIER: "T1",
        INPUT_PROFILE: "cli",
        INPUT_COMMENT_PR: "true",
        INPUT_GITHUB_TOKEN: "ghs_test_token",
      },
      mockFetch,
    );

    expect(res.exitCode).toBe(EXIT_CODES.GREEN);
    expect(res.commentAction).toBe("created");
    expect(postedUrls[0]).toContain(
      "/repos/mehmetkoyunco/arx/issues/42/comments",
    );
    const outText = await readFile(outputPath, "utf8");
    expect(outText).toContain("exit-code=0");
  });
});
