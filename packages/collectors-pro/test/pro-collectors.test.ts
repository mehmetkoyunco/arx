import {
  ARX_SCHEMA_VERSION,
  ARX_VERSION,
  PILLARS,
  type ScorecardSnapshot,
} from "@arx-hq/contracts";
import { describe, expect, it } from "vitest";
import { isRestrictedLicense } from "../src/collectors/ops-license.js";
import { scanDestructiveSqlMigration } from "../src/collectors/ops-migration-safety.js";
import { scanPiiLogLeaks } from "../src/collectors/sec-pii-log.js";
import { scanSqlMigrationsForRls } from "../src/collectors/sec-rls-sql.js";
import { scanVibeAuthAst } from "../src/collectors/sec-vibe-auth.js";
import { scanWebhookSignature } from "../src/collectors/sec-webhook.js";
import { analyzeScorecardTrend } from "../src/collectors/telemetry-trends.js";

describe("@arx-hq/collectors-pro security, ops, and telemetry collectors", () => {
  it("SEC-04 flags unauthenticated API routes and Server Actions as blocker while passing authenticated ones", () => {
    const unprotected =
      "export async function POST(req: Request) { return Response.json(await req.json()); }\n";
    const findings = scanVibeAuthAst(
      "src/app/api/orders/route.ts",
      unprotected,
    );
    expect(findings).toHaveLength(1);
    expect(findings[0]?.id).toBe("SEC-04");
    expect(findings[0]?.severity).toBe("blocker");
    expect(
      scanVibeAuthAst("examples/app/api/orders/route.ts", unprotected)[0]
        ?.severity,
    ).toBe("low");

    const protectedRoute =
      "export async function POST(req: Request) { const session = await getSession(req); if (!session) return new Response('401', { status: 401 }); return Response.json({ ok: true }); }\n";
    expect(
      scanVibeAuthAst("src/app/api/orders/route.ts", protectedRoute),
    ).toEqual([]);

    const serverAction =
      '"use server";\nexport async function deleteAccount(id: string) { return id; }\n';
    expect(
      scanVibeAuthAst("src/actions/account.ts", serverAction),
    ).toHaveLength(1);
  });

  it("SEC-05 flags SQL tables missing RLS/policies and passes fully protected tables", () => {
    const bad = scanSqlMigrationsForRls([
      {
        file: "supabase/migrations/001_init.sql",
        content: "CREATE TABLE public.invoices (id uuid primary key);\n",
      },
    ]);
    expect(bad).toHaveLength(1);
    expect(bad[0]?.id).toBe("SEC-05");
    expect(bad[0]?.severity).toBe("critical");
    expect(
      scanSqlMigrationsForRls([
        {
          file: "supabase/migrations/001_init.sql",
          content: "CREATE TABLE invoices (id int);",
        },
        {
          file: "examples/db/schema.sql",
          content:
            "ALTER TABLE invoices ENABLE ROW LEVEL SECURITY; CREATE POLICY example ON invoices USING (true); CREATE TABLE sample (id int);",
        },
      ]).map(({ severity }) => severity),
    ).toEqual(["critical", "low"]);

    const good = scanSqlMigrationsForRls([
      {
        file: "supabase/migrations/001_init.sql",
        content: [
          "CREATE TABLE public.invoices (id uuid primary key);",
          "ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;",
          "CREATE POLICY owner_only ON public.invoices USING (auth.uid() = id);",
        ].join("\n"),
      },
    ]);
    expect(good).toEqual([]);
  });

  it("SEC-07 detects unsigned webhooks as blocker and passes verified handlers", () => {
    const unsigned =
      "export async function POST(req: Request) { const body = await req.json(); return Response.json(body); }\n";
    const bad = scanWebhookSignature(
      "src/app/api/webhooks/stripe/route.ts",
      unsigned,
    );
    expect(bad).toHaveLength(1);
    expect(bad[0]?.id).toBe("SEC-07");
    expect(bad[0]?.severity).toBe("blocker");
    expect(
      scanWebhookSignature(
        "fixtures/src/app/api/webhooks/stripe/route.ts",
        unsigned,
      )[0]?.severity,
    ).toBe("low");

    const signed =
      'export async function POST(req: Request) { const sig = req.headers.get("stripe-signature"); return stripe.webhooks.constructEvent(await req.text(), sig, secret); }\n';
    expect(
      scanWebhookSignature("src/app/api/webhooks/stripe/route.ts", signed),
    ).toEqual([]);
  });

  it("SEC-10 detects PII/credential logging and passes safe logs", () => {
    const leaky =
      "export function login(user: { id: string; password: string }) { console.log(user.password); }\n";
    const bad = scanPiiLogLeaks("src/auth/login.ts", leaky);
    expect(bad).toHaveLength(1);
    expect(bad[0]?.id).toBe("SEC-10");
    expect(scanPiiLogLeaks("benchmarks/login.ts", leaky)[0]?.severity).toBe(
      "low",
    );

    const safe =
      "export function login(user: { id: string }) { console.log('logged in', user.id); }\n";
    expect(scanPiiLogLeaks("src/auth/login.ts", safe)).toEqual([]);
  });

  it("OPS-05 and OPS-06 catch restricted copyleft licenses and destructive SQL migrations", () => {
    expect(isRestrictedLicense("AGPL-3.0")).toBe(true);
    expect(isRestrictedLicense("MIT")).toBe(false);
    expect(isRestrictedLicense("Apache-2.0")).toBe(false);
    expect(isRestrictedLicense("(MIT OR GPL-3.0)")).toBe(false);

    const destructive = scanDestructiveSqlMigration(
      "migrations/002_drop.sql",
      "DROP TABLE users;\n",
    );
    expect(destructive).toHaveLength(1);
    expect(destructive[0]?.id).toBe("OPS-06");
    expect(destructive[0]?.severity).toBe("critical");
    expect(
      scanDestructiveSqlMigration(
        "examples/tutorial/schema.sql",
        "DROP TABLE users;",
      )[0],
    ).toMatchObject({
      severity: "low",
      plainSummary: expect.stringContaining("Non-production path"),
    });

    const approved = scanDestructiveSqlMigration(
      "migrations/002_drop.sql",
      '-- arx-ignore OPS-06 --reason "deprecated temp table backed up"\nDROP TABLE temp_cache;\n',
    );
    expect(approved).toEqual([]);
  });

  it("TEL-01/02 computes PRI delta and regression rate from scorecard history", () => {
    const emptyCounts = {
      blocker: 0,
      critical: 0,
      high: 0,
      medium: 0,
      low: 0,
      info: 0,
    };
    const pillarScores = Object.fromEntries(
      PILLARS.map((p) => [
        p,
        {
          score: 100,
          weight: 0.1,
          status: "green" as const,
          counts: emptyCounts,
        },
      ]),
    ) as ScorecardSnapshot["pillarScores"];

    const base: ScorecardSnapshot = {
      schemaVersion: ARX_SCHEMA_VERSION,
      arxVersion: ARX_VERSION,
      timestamp: "2026-11-28T10:00:00.000Z",
      profile: "cli",
      mode: "production",
      status: "green",
      blocked: false,
      overallScore: 100,
      pillarScores,
      findings: [],
      repairQueue: [],
      durationMs: 100,
    };

    const trend = analyzeScorecardTrend([
      base,
      { ...base, status: "yellow", overallScore: 82 },
      { ...base, status: "green", overallScore: 96 },
    ]);
    expect(trend?.runs).toBe(3);
    expect(trend?.priDelta).toBe(14);
    expect(trend?.regressionRatePct).toBe(50);
    const incomplete: ScorecardSnapshot = {
      ...base,
      status: "yellow",
      overallScore: 0,
      coverage: { status: "incomplete", reason: "No checks", collectors: [] },
    };
    expect(analyzeScorecardTrend([incomplete])).toBeNull();
    expect(analyzeScorecardTrend([base, incomplete, base])).toMatchObject({
      runs: 2,
      priDelta: 0,
      regressionRatePct: 0,
    });
  });
});
