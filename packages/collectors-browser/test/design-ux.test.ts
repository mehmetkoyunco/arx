import { defineArxConfig, type ExecutionContext } from "@arx-hq/contracts";
import { describe, expect, it } from "vitest";
import {
  type BrowserProbeResult,
  createPlaywrightBrowserProbe,
} from "../src/browser-probe.js";
import {
  createDesignBrowserCollector,
  evaluateDesignProbe,
} from "../src/collectors/design-browser.js";
import { scanDesignTokens } from "../src/collectors/design-tokens.js";
import { createPerfCwvCollector } from "../src/collectors/perf-cwv.js";
import {
  createUxBrowserCollector,
  evaluateUxProbe,
} from "../src/collectors/ux-browser.js";
import { scanUxStaticAst } from "../src/collectors/ux-states.js";

describe("@arx-hq/collectors-browser DESIGN & UX_A11Y collectors", () => {
  it("reports missing Playwright as unavailable through each live browser collector", async () => {
    const url = "http://localhost:3000";
    const ctx: ExecutionContext = {
      rootDir: process.cwd(),
      config: defineArxConfig({ appUrl: url }),
      stacks: ["web"],
      packageManager: "npm",
      hasGit: false,
      tier: "T3",
      tiersToRun: ["T1", "T2", "T3"],
      ci: false,
    };
    const probe = createPlaywrightBrowserProbe(async () => null);
    await expect(
      probe.probeUrl(url, ctx.config.viewports),
    ).resolves.toMatchObject({
      available: false,
      reason: expect.stringContaining("Playwright is unavailable"),
      viewports: [],
    });

    const collectors = [
      createDesignBrowserCollector(probe),
      createPerfCwvCollector(probe),
      createUxBrowserCollector(
        probe,
        async () => new Response("<html></html>", { status: 500 }),
      ),
    ];
    for (const collector of collectors) {
      await expect(collector.run(ctx)).rejects.toMatchObject({
        name: "CollectorUnavailableError",
        message: expect.stringContaining("Playwright is unavailable"),
        findings:
          collector.name === "ux-browser"
            ? [expect.objectContaining({ id: "UX-04" })]
            : [],
      });
    }
  });

  it("reports Chromium launch failure as unavailable and includes remediation", async () => {
    const probe = createPlaywrightBrowserProbe(async () => ({
      chromium: {
        async launch() {
          throw new Error("Chromium binary not installed");
        },
      },
    }));
    await expect(
      probe.probeUrl("http://localhost:3000", []),
    ).resolves.toMatchObject({
      available: false,
      reason: expect.stringContaining("could not launch Chromium"),
      viewports: [],
    });
  });

  it("DES-01 detects hardcoded hex/Tailwind colors outside token files while allowing CSS custom properties", () => {
    const tokenFile = ":root { --brand: #3b82f6; }\n";
    expect(
      scanDesignTokens("src/styles/tokens.css", tokenFile).findings,
    ).toEqual([]);

    const component = [
      'export const Card = () => <div className="bg-[#ff00aa] p-[17px]">Hi</div>;',
    ].join("\n");
    const scanned = scanDesignTokens("src/components/Card.tsx", component);
    expect(scanned.findings).toHaveLength(1);
    expect(scanned.findings[0]?.id).toBe("DES-01");
  });

  it("DES-02/03/06 and UX-01/03/05 convert BrowserProbe viewport snapshots into structured findings", () => {
    const mockProbe: BrowserProbeResult = {
      available: true,
      url: "http://localhost:3000",
      viewports: [
        {
          viewport: { name: "mobile", width: 375, height: 812 },
          scrollWidth: 440,
          clientWidth: 375,
          overlaps: [{ selectorA: "button#cta", selectorB: "a#nav" }],
          smallTapTargets: [{ selector: "button#tiny", width: 24, height: 24 }],
          brokenImages: [{ src: "/img/missing.png" }],
          hasFavicon: false,
          consoleErrors: ["Hydration failed because initial UI did not match"],
          pageErrors: [],
          axeViolations: [
            {
              id: "color-contrast",
              impact: "serious",
              help: "Elements must meet minimum color contrast ratio thresholds",
              nodesCount: 2,
            },
          ],
          cwv: { lcpMs: 1800, cls: 0.02, ttfbMs: 120 },
        },
      ],
    };

    const designFindings = evaluateDesignProbe(mockProbe);
    expect(designFindings.map((f) => f.id).sort()).toEqual([
      "DES-02",
      "DES-03",
      "DES-06",
      "DES-06",
    ]);

    const uxFindings = evaluateUxProbe(mockProbe);
    expect(uxFindings.map((f) => f.id).sort()).toEqual([
      "UX-01",
      "UX-03",
      "UX-05",
    ]);
  });

  it("UX-02 & UX-06 detect clickable divs without keyboard support and async views missing loading/error states", () => {
    const cleanView = [
      "export function Users() {",
      "  const isLoading = false; const error = null;",
      "  void fetch('/api/users');",
      "  if (isLoading) return <p>Loading</p>;",
      "  if (error) return <p>Error</p>;",
      '  return <button type="button" onClick={() => undefined}>Reload</button>;',
      "}",
    ].join("\n");
    expect(scanUxStaticAst("src/Users.tsx", cleanView)).toEqual([]);

    const sloppyView = [
      "export function BrokenUsers() {",
      "  void fetch('/api/users');",
      "  return <div onClick={() => undefined}>Click me</div>;",
      "}",
    ].join("\n");
    const findings = scanUxStaticAst("src/BrokenUsers.tsx", sloppyView);
    expect(findings.map((f) => f.id).sort()).toEqual(["UX-02", "UX-06"]);
  });
});
