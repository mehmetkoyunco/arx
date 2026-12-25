import {
  type BudgetsConfig,
  type CollectorPlugin,
  CollectorUnavailableError,
  createFindingFingerprint,
  type MetricFinding,
} from "@arx-hq/contracts";
import {
  type BrowserProbe,
  type BrowserProbeResult,
  createPlaywrightBrowserProbe,
} from "../browser-probe.js";

export function evaluateCwvProbe(
  probeResult: BrowserProbeResult,
  budgets: BudgetsConfig,
): MetricFinding[] {
  if (!probeResult.available) {
    return [];
  }

  const findings: MetricFinding[] = [];
  for (const snap of probeResult.viewports) {
    const vpLabel = `${snap.viewport.width}x${snap.viewport.height}`;

    if (snap.cwv.lcpMs !== undefined && snap.cwv.lcpMs > budgets.lcpMs) {
      findings.push({
        id: "PERF-01",
        fingerprint: createFindingFingerprint({
          id: "PERF-01",
          collector: "perf-cwv",
          detail: `${vpLabel}:lcp`,
        }),
        pillar: "PERF",
        tier: "T3",
        severity: "high",
        title: `LCP (${snap.cwv.lcpMs}ms) exceeds ${budgets.lcpMs}ms budget at ${vpLabel}`,
        plainSummary: `Main page content took ${snap.cwv.lcpMs}ms to paint on ${snap.viewport.name} (target <= ${budgets.lcpMs}ms).`,
        evidence: {
          url: probeResult.url,
          viewport: vpLabel,
          snippet: `LCP=${snap.cwv.lcpMs}ms`,
        },
        autoFixable: false,
        repairHint:
          "Preload hero image/font, minimize render-blocking scripts, and reduce server TTFB.",
        collector: "perf-cwv",
      });
    }

    if (snap.cwv.cls !== undefined && snap.cwv.cls > budgets.cls) {
      findings.push({
        id: "PERF-01",
        fingerprint: createFindingFingerprint({
          id: "PERF-01",
          collector: "perf-cwv",
          detail: `${vpLabel}:cls`,
        }),
        pillar: "PERF",
        tier: "T3",
        severity: "high",
        title: `CLS (${snap.cwv.cls}) exceeds ${budgets.cls} budget at ${vpLabel}`,
        plainSummary: `Page layout shifted visibly during load (CLS=${snap.cwv.cls}, target <= ${budgets.cls}).`,
        evidence: {
          url: probeResult.url,
          viewport: vpLabel,
          snippet: `CLS=${snap.cwv.cls}`,
        },
        autoFixable: false,
        repairHint:
          "Reserve explicit width/height dimensions on images, embeds, and dynamic banners.",
        collector: "perf-cwv",
      });
    }
  }

  return findings;
}

export function createPerfCwvCollector(
  probe: BrowserProbe = createPlaywrightBrowserProbe(),
): CollectorPlugin {
  return {
    name: "perf-cwv",
    pillar: "PERF",
    tier: "T3",
    supportedStacks: ["nextjs", "vite", "react", "web"],
    async detect(ctx) {
      return Boolean(ctx.config.appUrl);
    },
    async run(ctx) {
      if (!ctx.config.appUrl) {
        return [];
      }
      const result = await probe.probeUrl(
        ctx.config.appUrl,
        ctx.config.viewports,
      );
      if (!result.available) {
        throw new CollectorUnavailableError(result.reason);
      }
      return evaluateCwvProbe(result, ctx.config.budgets);
    },
  };
}
