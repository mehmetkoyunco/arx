import {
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

export function evaluateDesignProbe(
  probeResult: BrowserProbeResult,
): MetricFinding[] {
  if (!probeResult.available) {
    return [];
  }

  const findings: MetricFinding[] = [];
  let reportedMissingFavicon = false;

  for (const snap of probeResult.viewports) {
    const vpLabel = `${snap.viewport.width}x${snap.viewport.height}`;

    if (snap.scrollWidth > snap.clientWidth) {
      const overflowPx = snap.scrollWidth - snap.clientWidth;
      const isMobile = snap.viewport.width <= 480;
      findings.push({
        id: "DES-02",
        fingerprint: createFindingFingerprint({
          id: "DES-02",
          collector: "design-browser",
          detail: `${probeResult.url}:${vpLabel}:overflow`,
        }),
        pillar: "DESIGN",
        tier: "T3",
        severity: isMobile ? "critical" : "high",
        title: `Horizontal overflow (+${overflowPx}px) at ${vpLabel}`,
        plainSummary: `The page overflows horizontally by ${overflowPx}px on ${snap.viewport.name} (${vpLabel}), causing unwanted sideways scrolling.`,
        evidence: {
          url: probeResult.url,
          viewport: vpLabel,
          snippet: `scrollWidth=${snap.scrollWidth} > clientWidth=${snap.clientWidth}`,
        },
        autoFixable: false,
        repairHint: `Inspect wide elements at viewport ${vpLabel} and apply responsive width/overflow constraints.`,
        collector: "design-browser",
      });
    }

    for (const overlap of snap.overlaps.slice(0, 5)) {
      findings.push({
        id: "DES-03",
        fingerprint: createFindingFingerprint({
          id: "DES-03",
          collector: "design-browser",
          detail: `${vpLabel}:${overlap.selectorA}:${overlap.selectorB}`,
        }),
        pillar: "DESIGN",
        tier: "T3",
        severity: "high",
        title: `Overlapping interactive elements at ${vpLabel}`,
        plainSummary: `Interactive controls (${overlap.selectorA} and ${overlap.selectorB}) overlap on ${snap.viewport.name}.`,
        evidence: {
          url: probeResult.url,
          viewport: vpLabel,
          snippet: `${overlap.selectorA} overlaps ${overlap.selectorB}`,
        },
        autoFixable: false,
        repairHint: `Adjust layout spacing/z-index so ${overlap.selectorA} and ${overlap.selectorB} do not collide at ${vpLabel}.`,
        collector: "design-browser",
      });
    }

    for (const brokenImg of snap.brokenImages) {
      findings.push({
        id: "DES-06",
        fingerprint: createFindingFingerprint({
          id: "DES-06",
          collector: "design-browser",
          detail: `broken-img:${brokenImg.src}`,
        }),
        pillar: "DESIGN",
        tier: "T3",
        severity: "high",
        title: `Broken image asset: ${brokenImg.src}`,
        plainSummary: `Image "${brokenImg.src}" failed to load (naturalWidth === 0).`,
        evidence: {
          url: probeResult.url,
          viewport: vpLabel,
          snippet: brokenImg.src,
        },
        autoFixable: false,
        repairHint: `Verify image path/asset for "${brokenImg.src}" and ensure it loads with HTTP 200.`,
        collector: "design-browser",
      });
    }

    if (!snap.hasFavicon && !reportedMissingFavicon) {
      reportedMissingFavicon = true;
      findings.push({
        id: "DES-06",
        fingerprint: createFindingFingerprint({
          id: "DES-06",
          collector: "design-browser",
          detail: `missing-favicon:${probeResult.url}`,
        }),
        pillar: "DESIGN",
        tier: "T3",
        severity: "low",
        title: "Missing favicon link",
        plainSummary: "No favicon icon is declared in the document <head>.",
        evidence: { url: probeResult.url },
        autoFixable: false,
        repairHint:
          'Add `<link rel="icon" href="/favicon.ico" />` to the HTML document head.',
        collector: "design-browser",
      });
    }
  }

  return findings;
}

export function createDesignBrowserCollector(
  probe: BrowserProbe = createPlaywrightBrowserProbe(),
): CollectorPlugin {
  return {
    name: "design-browser",
    pillar: "DESIGN",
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
      return evaluateDesignProbe(result);
    },
  };
}
