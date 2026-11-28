import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { defineArxConfig } from "@arx-hq/contracts";
import { describe, expect, it } from "vitest";
import { scanPerfAstPatterns } from "../src/collectors/perf-ast.js";
import { evaluateCwvProbe } from "../src/collectors/perf-cwv.js";
import {
  createSeoAuditCollector,
  evaluateSeoHtml,
} from "../src/collectors/seo-audit.js";
import { crawlInternalLinks } from "../src/collectors/ux-browser.js";

describe("@arx-hq/collectors-browser PERF & SEO collectors", () => {
  it("PERF-04 & PERF-05 detect N+1 loops, unbounded findMany, and uncleaned timers/listeners", () => {
    const clean = [
      "export async function load(db: { user: { findMany: (o: { take: number }) => Promise<unknown[]> } }) {",
      "  const timer = setInterval(() => undefined, 1000);",
      "  clearInterval(timer);",
      "  return db.user.findMany({ take: 20 });",
      "}",
    ].join("\n");
    expect(scanPerfAstPatterns("src/clean.ts", clean)).toEqual([]);

    const bad = [
      "export async function bad(ids: string[], db: { user: { findUnique: (id: string) => Promise<unknown>; findMany: () => Promise<unknown[]> } }) {",
      "  for (const id of ids) { await db.user.findUnique(id); }",
      "  setInterval(() => undefined, 5000);",
      "  return db.user.findMany();",
      "}",
    ].join("\n");
    const findings = scanPerfAstPatterns("src/bad.ts", bad);
    expect(findings.map((f) => f.id).sort()).toEqual([
      "PERF-04",
      "PERF-04",
      "PERF-05",
    ]);
  });

  it("PERF-01 evaluates LCP and CLS against configured budgets", () => {
    const budgets = defineArxConfig().budgets;
    const findings = evaluateCwvProbe(
      {
        available: true,
        url: "http://localhost:3000",
        viewports: [
          {
            viewport: { name: "desktop", width: 1440, height: 900 },
            scrollWidth: 1440,
            clientWidth: 1440,
            overlaps: [],
            smallTapTargets: [],
            brokenImages: [],
            hasFavicon: true,
            consoleErrors: [],
            pageErrors: [],
            axeViolations: [],
            cwv: { lcpMs: 3600, cls: 0.25, ttfbMs: 400 },
          },
        ],
      },
      budgets,
    );
    expect(findings.map((f) => f.id)).toEqual(["PERF-01", "PERF-01"]);
  });

  it("SEO-01..04 passes complete semantic HTML and detects missing SEO metadata + live broken links", async () => {
    const perfectHtml = [
      '<!doctype html><html lang="en"><head>',
      "<title>Arx — Production Quality & Security Harness</title>",
      '<meta name="description" content="360-degree deterministic quality and security harness." />',
      '<meta property="og:title" content="Arx" />',
      '<meta property="og:description" content="Deterministic quality harness" />',
      '<meta property="og:image" content="https://example.com/og.png" />',
      '<link rel="canonical" href="https://example.com/" />',
      '<link rel="icon" href="/favicon.ico" />',
      "</head><body><main><h1>Arx</h1><h2>Overview</h2></main></body></html>",
    ].join("");

    expect(
      evaluateSeoHtml(perfectHtml, "index.html", {
        hasRobotsTxt: true,
        hasSitemapXml: true,
        isUrl: false,
      }),
    ).toEqual([]);

    const server = createServer((req, res) => {
      if (req.url === "/robots.txt") {
        res.writeHead(200, { "content-type": "text/plain" });
        res.end("User-agent: *\nAllow: /\n");
        return;
      }
      if (req.url === "/missing-page") {
        res.writeHead(404);
        res.end("Not Found");
        return;
      }
      res.writeHead(200, { "content-type": "text/html" });
      res.end(
        '<!doctype html><html><head><title>Hi</title></head><body><img src="/a.png" /><a href="/missing-page">Broken</a></body></html>',
      );
    });

    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const seoCollector = createSeoAuditCollector();
      const seoFindings = await seoCollector.run({
        rootDir: process.cwd(),
        config: defineArxConfig({ profile: "landing", appUrl: baseUrl }),
        stacks: ["web"],
        packageManager: "pnpm",
        hasGit: false,
        tier: "T2",
        tiersToRun: ["T1", "T2"],
        ci: false,
      });
      const seoIds = new Set(seoFindings.map((f) => f.id));
      expect(seoIds.has("SEO-01")).toBe(true);
      expect(seoIds.has("SEO-02")).toBe(true);
      expect(seoIds.has("SEO-03")).toBe(true);
      expect(seoIds.has("SEO-04")).toBe(true);

      const linkFindings = await crawlInternalLinks(baseUrl);
      const uxIds = new Set(linkFindings.map((f) => f.id));
      expect(uxIds.has("UX-01")).toBe(true);
      expect(uxIds.has("UX-04")).toBe(true);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
