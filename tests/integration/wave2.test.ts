import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { runCli } from "@arx-hq/cli";
import { EXIT_CODES, type ScorecardSnapshot } from "@arx-hq/contracts";
import { afterEach, describe, expect, it } from "vitest";

function createCaptureIo() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    io: {
      stdout: (line: string) => out.push(line),
      stderr: (line: string) => err.push(line),
    },
  };
}

describe("Wave 2 web & browser collectors integration", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("passes clean web project with DESIGN/UX/PERF/SEO green on arx audit", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-web-clean-"));
    tempDirs.push(dir);

    await mkdir(path.join(dir, "src/styles"), { recursive: true });
    await mkdir(path.join(dir, "public"), { recursive: true });
    await writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({
        name: "clean-web-app",
        type: "module",
        dependencies: { react: "19.0.0" },
      }),
      "utf8",
    );
    await writeFile(
      path.join(dir, "index.html"),
      [
        '<!doctype html><html lang="en"><head>',
        "<title>Clean Web App — Verified By Arx</title>",
        '<meta name="description" content="A clean accessible web application verified by Arx." />',
        '<meta property="og:title" content="Clean Web App" />',
        '<meta property="og:description" content="Verified by Arx" />',
        '<meta property="og:image" content="https://example.com/og.png" />',
        '<link rel="canonical" href="https://example.com/" />',
        '<link rel="icon" href="/favicon.ico" />',
        "</head><body><main><h1>Clean Web App</h1><h2>Features</h2></main></body></html>",
      ].join("\n"),
      "utf8",
    );
    await writeFile(
      path.join(dir, "public/robots.txt"),
      "User-agent: *\nAllow: /\n",
      "utf8",
    );
    await writeFile(
      path.join(dir, "public/sitemap.xml"),
      "<urlset></urlset>\n",
      "utf8",
    );
    await writeFile(
      path.join(dir, "src/styles/tokens.css"),
      ":root { --color-brand: #0f172a; }\n",
      "utf8",
    );
    await writeFile(
      path.join(dir, "src/App.tsx"),
      [
        "export function App() {",
        "  const isLoading = false;",
        "  const error: string | null = null;",
        "  if (isLoading) return <p>Loading</p>;",
        "  if (error) return <p>{error}</p>;",
        '  return <button type="button" className="text-brand">Ready</button>;',
        "}",
      ].join("\n"),
      "utf8",
    );

    const cap = createCaptureIo();
    const code = await runCli(
      ["audit", "--profile", "saas-web", "--json", "--cwd", dir],
      cap.io,
    );
    expect(code).toBe(EXIT_CODES.GREEN);

    const payload = JSON.parse(cap.out.join("\n")) as {
      scorecard: ScorecardSnapshot;
      executedCollectors: string[];
    };
    expect(payload.scorecard.status).toBe("green");
    expect(payload.scorecard.pillarScores.DESIGN.status).toBe("green");
    expect(payload.scorecard.pillarScores.UX_A11Y.status).toBe("green");
    expect(payload.scorecard.pillarScores.PERF.status).toBe("green");
    expect(payload.scorecard.pillarScores.SEO.status).toBe("green");
  });

  it("detects DESIGN, UX_A11Y, PERF, SEO, and live HTTP 404 link issues on broken web app", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-web-broken-"));
    tempDirs.push(dir);

    await mkdir(path.join(dir, "src"), { recursive: true });
    await writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({
        name: "broken-web-app",
        type: "module",
        dependencies: { react: "19.0.0" },
      }),
      "utf8",
    );
    await writeFile(
      path.join(dir, "src/Page.tsx"),
      [
        "export async function loadAll(ids: string[], db: { user: { findUnique: (id: string) => Promise<unknown>; findMany: () => Promise<unknown[]> } }) {",
        "  for (const id of ids) { await db.user.findUnique(id); }",
        "  setInterval(() => undefined, 1000);",
        "  return db.user.findMany();",
        "}",
        "export function Page() {",
        "  void fetch('/api/items');",
        '  return <div className="bg-[#ff00aa] p-[17px]" onClick={() => undefined}>Bad</div>;',
        "}",
      ].join("\n"),
      "utf8",
    );

    const server = createServer((req, res) => {
      if (req.url === "/dead-route") {
        res.writeHead(404);
        res.end("Not Found");
        return;
      }
      res.writeHead(200, { "content-type": "text/html" });
      res.end(
        '<!doctype html><html><head><title>Hi</title></head><body><img src="/logo.png" /><a href="/dead-route">Go</a></body></html>',
      );
    });

    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const { port } = server.address() as AddressInfo;
    const url = `http://127.0.0.1:${port}`;

    try {
      const cap = createCaptureIo();
      const code = await runCli(
        [
          "audit",
          "--profile",
          "saas-web",
          "--mode",
          "strict",
          "--url",
          url,
          "--json",
          "--cwd",
          dir,
        ],
        cap.io,
      );

      expect(code).not.toBe(EXIT_CODES.GREEN);
      const payload = JSON.parse(cap.out.join("\n")) as {
        scorecard: ScorecardSnapshot;
      };
      const ids = new Set(payload.scorecard.findings.map((f) => f.id));

      expect(ids.has("DES-01")).toBe(true);
      expect(ids.has("UX-01")).toBe(true);
      expect(ids.has("UX-02")).toBe(true);
      expect(ids.has("UX-04")).toBe(true);
      expect(ids.has("UX-06")).toBe(true);
      expect(ids.has("PERF-04")).toBe(true);
      expect(ids.has("PERF-05")).toBe(true);
      expect(ids.has("SEO-01")).toBe(true);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
