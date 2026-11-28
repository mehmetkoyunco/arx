import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { startStudioServer } from "../src/server.js";

describe("@arx-hq/studio local cockpit HTTP API, interview wizard, and certificate", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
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
