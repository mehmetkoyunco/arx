import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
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

describe("Wave 3 Pro security collectors & Production Certificate integration", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("blocks vulnerable SaaS API (SEC-04/05/07/10 + OPS-06) and generates SVG certificate", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-wave3-"));
    tempDirs.push(dir);

    await mkdir(path.join(dir, "src/app/api/orders"), { recursive: true });
    await mkdir(path.join(dir, "src/app/api/webhooks/stripe"), {
      recursive: true,
    });
    await mkdir(path.join(dir, "supabase/migrations"), { recursive: true });

    await writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({
        name: "vibe-saas-demo",
        type: "module",
        dependencies: { next: "15.0.0", react: "19.0.0" },
      }),
      "utf8",
    );
    await writeFile(
      path.join(dir, "src/app/api/orders/route.ts"),
      [
        "export async function POST(req: Request) {",
        "  const body = (await req.json()) as { password: string };",
        "  console.log('creating order', body.password);",
        "  return Response.json({ ok: true });",
        "}",
      ].join("\n"),
      "utf8",
    );
    await writeFile(
      path.join(dir, "src/app/api/webhooks/stripe/route.ts"),
      "export async function POST(req: Request) { return Response.json(await req.json()); }\n",
      "utf8",
    );
    await writeFile(
      path.join(dir, "supabase/migrations/001_orders.sql"),
      "CREATE TABLE public.orders (id uuid primary key);\nDROP TABLE legacy_orders;\n",
      "utf8",
    );

    const checkCap = createCaptureIo();
    const exitCode = await runCli(
      ["check", "--profile", "saas-web", "--json", "--cwd", dir],
      checkCap.io,
    );

    expect(exitCode).toBe(EXIT_CODES.RED);
    const payload = JSON.parse(checkCap.out.join("\n")) as {
      scorecard: ScorecardSnapshot;
    };
    expect(payload.scorecard.blocked).toBe(true);

    const ids = new Set(payload.scorecard.findings.map((f) => f.id));
    expect(ids.has("SEC-04")).toBe(true);
    expect(ids.has("SEC-05")).toBe(true);
    expect(ids.has("SEC-07")).toBe(true);
    expect(ids.has("SEC-10")).toBe(true);
    expect(ids.has("OPS-06")).toBe(true);

    const certOutPath = path.join(dir, "out/arx-certificate.html");
    const certCap = createCaptureIo();
    expect(
      await runCli(
        [
          "report",
          "--format",
          "certificate",
          "--out",
          certOutPath,
          "--cwd",
          dir,
        ],
        certCap.io,
      ),
    ).toBe(EXIT_CODES.GREEN);

    const certHtml = await readFile(certOutPath, "utf8");
    expect(certHtml).toContain("Production Quality &amp; Security Certificate");
    expect(certHtml).toContain("<svg viewBox=");
    expect(certHtml).toContain("SHA-256 Integrity Digest:");
    expect(certHtml).toContain("RELEASE BLOCKED");
  });
});
