import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { request } from "node:http";
import os from "node:os";
import path from "node:path";
import { setTimeout } from "node:timers/promises";
import { ARX_SCHEMA_VERSION } from "@arx-hq/contracts";
import * as core from "@arx-hq/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { startStudioServer } from "../src/server.js";
import type { StudioViewModel } from "../src/view-model.js";

describe("@arx-hq/studio local cockpit HTTP API, interview wizard, and certificate", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("rejects non-loopback or wrong-port Host headers and cross-origin mutations", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-studio-origin-"));
    tempDirs.push(dir);
    const handle = await startStudioServer({ rootDir: dir, port: 0 });
    const send = (method: string, headers: Record<string, string>) =>
      new Promise<number | undefined>((resolve, reject) => {
        const req = request(
          `${handle.url}/api/check`,
          { method, headers },
          (res) => {
            res.resume();
            resolve(res.statusCode);
          },
        );
        req.on("error", reject);
        req.end();
      });
    try {
      expect(await send("GET", { Host: `example.test:${handle.port}` })).toBe(
        403,
      );
      expect(await send("GET", { Host: "localhost:0" })).toBe(403);
      expect(await send("GET", { Origin: "https://example.test" })).toBe(403);
      expect(
        await send("POST", { Origin: `http://localhost:${handle.port}` }),
      ).toBe(403);
      expect(await send("PUT", { Origin: "https://example.test" })).toBe(403);
      expect(await send("DELETE", { Origin: "null" })).toBe(403);
      expect(
        await send("POST", {
          Host: `localhost:${handle.port}`,
          Origin: `http://localhost:${handle.port}`,
        }),
      ).toBe(200);
    } finally {
      await handle.close();
    }
  });

  it("returns 413 for oversized declared and chunked bodies, including Fix", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-studio-body-"));
    tempDirs.push(dir);
    const handle = await startStudioServer({ rootDir: dir, port: 0 });
    try {
      const body = "x".repeat(1024 * 1024 + 1);
      const response = await fetch(`${handle.url}/api/interview`, {
        method: "POST",
        body,
      });
      expect(response.status).toBe(413);
      expect(await response.json()).toEqual({
        error: "Request body exceeds 1 MiB.",
      });
      const status = await new Promise<number | undefined>(
        (resolve, reject) => {
          const req = request(
            `${handle.url}/api/fix`,
            { method: "POST" },
            (res) => {
              res.resume();
              resolve(res.statusCode);
            },
          );
          req.on("error", reject);
          req.write(body.slice(0, 512 * 1024));
          req.end(body.slice(512 * 1024));
        },
      );
      expect(status).toBe(413);
      await expect(
        readFile(path.join(dir, ".arx", "scorecard.json")),
      ).rejects.toMatchObject({ code: "ENOENT" });
    } finally {
      await handle.close();
    }
  });

  it("runs concurrent Check and Fix requests one at a time, even after a failure", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-studio-queue-"));
    tempDirs.push(dir);
    const handle = await startStudioServer({ rootDir: dir, port: 0 });
    const run = core.runOrchestrator;
    let active = 0;
    let maxActive = 0;
    let attempts = 0;
    const spy = vi
      .spyOn(core, "runOrchestrator")
      .mockImplementation(async (options) => {
        maxActive = Math.max(maxActive, ++active);
        const attempt = ++attempts;
        try {
          await setTimeout(50);
          if (attempt === 1) {
            throw new Error("test check failure");
          }
          return await run(options);
        } finally {
          active -= 1;
        }
      });
    try {
      const results = await Promise.all(
        ["check", "fix", "check"].map((endpoint) =>
          fetch(`${handle.url}/api/${endpoint}`, { method: "POST" }),
        ),
      );
      expect(results.map((res) => res.status).sort()).toEqual([200, 200, 500]);
      expect(spy).toHaveBeenCalledTimes(3);
      expect(maxActive).toBe(1);
    } finally {
      spy.mockRestore();
      await handle.close();
    }
  });

  it("shows unavailable and not-applicable gauges and withholds the production-ready certificate", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-studio-incomplete-"));
    tempDirs.push(dir);
    await core.writeScorecardState(
      dir,
      core.evaluateScorecard({
        profile: "cli",
        mode: "production",
        findings: [],
        activePillars: new Set(["CODE"]),
        collectorCoverage: [
          { name: "lint", pillar: "CODE", status: "passed" },
          {
            name: "sec-dep-audit",
            pillar: "SEC",
            status: "unavailable",
            reason: "Audit timed out.",
          },
        ],
        durationMs: 0,
      }),
    );
    const handle = await startStudioServer({ rootDir: dir, port: 0 });
    try {
      const state = await fetch(`${handle.url}/api/state`);
      expect(await state.json()).toMatchObject({
        viewModel: {
          canPublish: false,
          incomplete: true,
          gauges: expect.arrayContaining([
            {
              id: "security",
              status: "unavailable",
              score: null,
              labelTr: expect.any(String),
              labelEn: expect.any(String),
              summaryTr: expect.any(String),
              summaryEn: expect.any(String),
            },
            expect.objectContaining({
              id: "designSpeed",
              status: "not_applicable",
              score: null,
            }),
          ]),
          unavailableChecks: [
            expect.objectContaining({
              name: "sec-dep-audit",
              reason: "Audit timed out.",
            }),
          ],
        },
      });
      const certificate = await fetch(`${handle.url}/api/certificate`);
      const html = await certificate.text();
      expect(html).toContain("NOT VERIFIED — INCOMPLETE COVERAGE");
      expect(html).toContain("UNAVAILABLE");
      expect(html).toContain("NOT APPLICABLE");
      expect(html).not.toContain("VERIFIED PRODUCTION READY");
    } finally {
      await handle.close();
    }
  });

  it("returns structured Interview field errors without exposing the Zod message", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-studio-interview-"));
    tempDirs.push(dir);
    const handle = await startStudioServer({ rootDir: dir, port: 0 });
    try {
      const response = await fetch(`${handle.url}/api/interview`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          productName: "X",
          targetAudience: "",
          profile: "cli",
          coreFlows: "x".repeat(401),
          brandColor: "not a color",
        }),
      });
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        error: "Invalid interview answers",
        fieldErrors: [
          { field: "productName", code: "too_small", limit: 2 },
          { field: "targetAudience", code: "required" },
          { field: "coreFlows", code: "too_big", limit: 400 },
          { field: "brandColor", code: "invalid_format" },
        ],
      });
    } finally {
      await handle.close();
    }
  });

  it("returns 12 recent runs with collector coverage alongside persisted repair escalation", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-studio-history-"));
    tempDirs.push(dir);
    for (let day = 1; day <= 14; day += 1) {
      await core.writeScorecardState(
        dir,
        core.evaluateScorecard({
          profile: "cli",
          mode: "production",
          findings: [],
          activePillars: new Set(["CODE"]),
          collectorCoverage: [
            { name: "lint", pillar: "CODE", status: "passed" },
            { name: "browser", pillar: "DESIGN", status: "not_applicable" },
          ],
          timestamp: new Date(Date.UTC(2026, 0, day)).toISOString(),
          durationMs: 0,
        }),
      );
    }
    await core.saveRepairState(dir, {
      schemaVersion: ARX_SCHEMA_VERSION,
      updatedAt: "2026-01-14T00:00:00.000Z",
      attempts: 4,
      maxAttempts: 3,
      escalated: true,
      lastFingerprints: [],
      repeatedFingerprints: [],
    });

    const handle = await startStudioServer({ rootDir: dir, port: 0 });
    try {
      const response = await fetch(`${handle.url}/api/state`);
      const data = (await response.json()) as {
        repairState: unknown;
        viewModel: StudioViewModel;
      };
      expect(data.repairState).toMatchObject({
        escalated: true,
        attempts: 4,
        maxAttempts: 3,
      });
      expect(data.viewModel.historyPoints).toHaveLength(12);
      expect(data.viewModel.historyPoints[0]?.timestamp).toBe(
        "2026-01-03T00:00:00.000Z",
      );
      expect(data.viewModel.historyPoints.at(-1)).toEqual({
        timestamp: "2026-01-14T00:00:00.000Z",
        score: 100,
        status: "green",
        coverage: "complete",
        executedCollectors: 1,
      });
    } finally {
      await handle.close();
    }
  });

  it("serves cockpit UI, runs 5-question interview wizard, executes gate check, and serves certificate", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-studio-"));
    tempDirs.push(dir);

    await mkdir(path.join(dir, "src"), { recursive: true });
    await writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({ name: "studio-demo", type: "module" }),
      "utf8",
    );
    await writeFile(
      path.join(dir, "src/index.ts"),
      "export const ready = true;\n",
      "utf8",
    );

    const handle = await startStudioServer({ rootDir: dir, port: 0 });
    try {
      const htmlRes = await fetch(`${handle.url}/`);
      expect(htmlRes.status).toBe(200);
      expect(htmlRes.headers.get("x-content-type-options")).toBe("nosniff");
      const html = await htmlRes.text();
      expect(html).toContain("ARX STUDIO LOCAL");
      expect(html).toContain("10 Eksenli Sağlık Radarı");

      const interviewRes = await fetch(`${handle.url}/api/interview`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          productName: "Acme SaaS",
          profile: "saas-web",
          targetAudience: "Indie founders",
          coreFlows: "Sign up, Billing, Dashboard",
          brandColor: "#2563eb",
          mode: "production",
        }),
      });
      expect(interviewRes.status).toBe(200);

      const projectDoc = await readFile(
        path.join(dir, "docs/PROJECT.md"),
        "utf8",
      );
      expect(projectDoc).toContain("Acme SaaS");
      expect(projectDoc).toContain("Indie founders");

      const tokensCss = await readFile(
        path.join(dir, "src/styles/tokens.css"),
        "utf8",
      );
      expect(tokensCss).toContain("--arx-color-brand: #2563eb;");

      const checkRes = await fetch(`${handle.url}/api/check`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tier: "T1" }),
      });
      expect(checkRes.status).toBe(200);
      const state = (await checkRes.json()) as {
        viewModel: {
          status: string;
          canPublish: boolean;
          gauges: unknown[];
          radarSvg: string;
        };
      };
      expect(state.viewModel.status).toBe("green");
      expect(state.viewModel.canPublish).toBe(true);
      expect(state.viewModel.gauges).toHaveLength(4);
      expect(state.viewModel.radarSvg).toContain("<svg");

      const certRes = await fetch(`${handle.url}/api/certificate`);
      expect(certRes.status).toBe(200);
      const certHtml = await certRes.text();
      expect(certHtml).toContain("VERIFIED PRODUCTION READY");
      expect(certHtml).toContain("Print / Save PDF");
      expect(certHtml).toContain("SHA-256:");

      const turkishCert = await fetch(`${handle.url}/api/certificate?lang=tr`);
      const turkishHtml = await turkishCert.text();
      expect(turkishHtml).toContain('<html lang="tr">');
      expect(turkishHtml).toContain("DOĞRULANDI — YAYINA HAZIR");
      expect(turkishHtml).toContain("Yazdır / PDF Kaydet");
      expect(turkishHtml).not.toContain("Print / Save PDF");

      await writeFile(path.join(dir, ".env"), "LOCAL_DEV=1\n", "utf8");
      await writeFile(
        path.join(dir, "src/env.ts"),
        "export const stripeKey = process.env.STRIPE_SECRET_KEY;\n",
        "utf8",
      );
      const fixRes = await fetch(`${handle.url}/api/fix`, { method: "POST" });
      expect(fixRes.status).toBe(200);
      const fixPayload = (await fixRes.json()) as {
        fixes: { id: string }[];
      };
      expect(fixPayload.fixes.map((f) => f.id).sort()).toEqual([
        "OPS-02",
        "SEC-02",
      ]);
      const envEx = await readFile(path.join(dir, ".env.example"), "utf8");
      expect(envEx).toContain("STRIPE_SECRET_KEY=");
    } finally {
      await handle.close();
    }
  });
});
