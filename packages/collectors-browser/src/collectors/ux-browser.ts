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
import { parseHtmlDocument } from "../utils/html-parser.js";

export function evaluateUxProbe(
  probeResult: BrowserProbeResult,
): MetricFinding[] {
  if (!probeResult.available) {
    return [];
  }

  const findings: MetricFinding[] = [];
  const seenErrors = new Set<string>();

  for (const snap of probeResult.viewports) {
    const vpLabel = `${snap.viewport.width}x${snap.viewport.height}`;

    for (const violation of snap.axeViolations) {
      if (violation.impact !== "critical" && violation.impact !== "serious") {
        continue;
      }
      const key = `axe:${violation.id}`;
      if (seenErrors.has(key)) {
        continue;
      }
      seenErrors.add(key);

      findings.push({
        id: "UX-01",
        fingerprint: createFindingFingerprint({
          id: "UX-01",
          collector: "ux-browser",
          detail: key,
        }),
        pillar: "UX_A11Y",
        tier: "T3",
        severity: violation.impact === "critical" ? "critical" : "high",
        title: `WCAG AA (${violation.impact}): ${violation.id}`,
        plainSummary: `Accessibility check failed: ${violation.help} (${violation.nodesCount} element(s)).`,
        evidence: {
          url: probeResult.url,
          viewport: vpLabel,
          snippet: violation.help,
        },
        autoFixable: false,
        repairHint: `Resolve axe-core rule "${violation.id}": ${violation.help}`,
        collector: "ux-browser",
      });
    }

    if (snap.viewport.width <= 480) {
      for (const small of snap.smallTapTargets.slice(0, 5)) {
        findings.push({
          id: "UX-03",
          fingerprint: createFindingFingerprint({
            id: "UX-03",
            collector: "ux-browser",
            detail: `${vpLabel}:${small.selector}:${small.width}x${small.height}`,
          }),
          pillar: "UX_A11Y",
          tier: "T3",
          severity: "medium",
          title: `Mobile tap target too small (${small.width}x${small.height}px): ${small.selector}`,
          plainSummary: `Button/link "${small.selector}" is ${small.width}x${small.height}px on mobile; touch targets should be at least 44x44px.`,
          evidence: {
            url: probeResult.url,
            viewport: vpLabel,
            snippet: `${small.selector} (${small.width}x${small.height}px)`,
          },
          autoFixable: false,
          repairHint: `Increase hit area/padding of ${small.selector} to at least 44x44px on mobile viewports.`,
          collector: "ux-browser",
        });
      }
    }

    for (const errMsg of [...snap.consoleErrors, ...snap.pageErrors]) {
      const key = `runtime:${errMsg.slice(0, 120)}`;
      if (seenErrors.has(key)) {
        continue;
      }
      seenErrors.add(key);
      findings.push({
        id: "UX-05",
        fingerprint: createFindingFingerprint({
          id: "UX-05",
          collector: "ux-browser",
          detail: key,
        }),
        pillar: "UX_A11Y",
        tier: "T3",
        severity: "critical",
        title: "Browser runtime or hydration error",
        plainSummary: `The page threw a runtime error in the browser: ${errMsg.slice(0, 120)}`,
        evidence: {
          url: probeResult.url,
          viewport: vpLabel,
          snippet: errMsg.slice(0, 240),
        },
        autoFixable: false,
        repairHint: `Fix the browser console/runtime error at ${probeResult.url}: ${errMsg.slice(0, 160)}`,
        collector: "ux-browser",
      });
    }
  }

  return findings;
}

export async function crawlInternalLinks(
  appUrl: string,
  fetchFn: typeof fetch = fetch,
): Promise<MetricFinding[]> {
  const findings: MetricFinding[] = [];
  let html: string;
  try {
    const res = await fetchFn(appUrl, { signal: AbortSignal.timeout(8_000) });
    if (res.status >= 400) {
      return [
        {
          id: "UX-04",
          fingerprint: createFindingFingerprint({
            id: "UX-04",
            collector: "ux-browser",
            detail: `root-status:${res.status}`,
          }),
          pillar: "UX_A11Y",
          tier: "T3",
          severity: "critical",
          title: `App URL returned HTTP ${res.status}`,
          plainSummary: `Main page ${appUrl} responded with HTTP error ${res.status}.`,
          evidence: { url: appUrl },
          autoFixable: false,
          repairHint: `Fix server route error returning HTTP ${res.status} at ${appUrl}.`,
          collector: "ux-browser",
        },
      ];
    }
    html = await res.text();
  } catch {
    return [];
  }

  const parsed = parseHtmlDocument(html);
  if (!parsed.htmlLang) {
    findings.push({
      id: "UX-01",
      fingerprint: createFindingFingerprint({
        id: "UX-01",
        collector: "ux-browser",
        detail: `missing-html-lang:${appUrl}`,
      }),
      pillar: "UX_A11Y",
      tier: "T3",
      severity: "high",
      title: "Missing lang attribute on <html>",
      plainSummary:
        "Screen readers cannot determine the document language because <html lang> is missing.",
      evidence: { url: appUrl },
      autoFixable: true,
      repairHint: 'Add a valid language attribute such as `<html lang="en">`.',
      collector: "ux-browser",
    });
  }

  for (const imgSrc of parsed.imagesWithoutAlt) {
    findings.push({
      id: "UX-01",
      fingerprint: createFindingFingerprint({
        id: "UX-01",
        collector: "ux-browser",
        detail: `missing-alt:${imgSrc}`,
      }),
      pillar: "UX_A11Y",
      tier: "T3",
      severity: "critical",
      title: `Image missing alt attribute: ${imgSrc}`,
      plainSummary: `Image "${imgSrc}" has no alt text for screen reader accessibility.`,
      evidence: { url: appUrl, snippet: imgSrc },
      autoFixable: false,
      repairHint: `Add descriptive alt text (or alt="" for decorative images) to "${imgSrc}".`,
      collector: "ux-browser",
    });
  }

  const base = new URL(appUrl);
  for (const relHref of parsed.internalLinks.slice(0, 25)) {
    const targetUrl = new URL(relHref, base).toString();
    try {
      const linkRes = await fetchFn(targetUrl, {
        signal: AbortSignal.timeout(5_000),
      });
      if (linkRes.status >= 400) {
        findings.push({
          id: "UX-04",
          fingerprint: createFindingFingerprint({
            id: "UX-04",
            collector: "ux-browser",
            detail: `broken-link:${relHref}:${linkRes.status}`,
          }),
          pillar: "UX_A11Y",
          tier: "T3",
          severity: "high",
          title: `Broken internal link ${relHref} (HTTP ${linkRes.status})`,
          plainSummary: `Internal link "${relHref}" returns HTTP ${linkRes.status}.`,
          evidence: { url: targetUrl, snippet: `HTTP ${linkRes.status}` },
          autoFixable: false,
          repairHint: `Fix or remove broken internal route "${relHref}" returning HTTP ${linkRes.status}.`,
          collector: "ux-browser",
        });
      }
    } catch {
      findings.push({
        id: "UX-04",
        fingerprint: createFindingFingerprint({
          id: "UX-04",
          collector: "ux-browser",
          detail: `unreachable-link:${relHref}`,
        }),
        pillar: "UX_A11Y",
        tier: "T3",
        severity: "high",
        title: `Unreachable internal link ${relHref}`,
        plainSummary: `Internal route "${relHref}" failed to respond.`,
        evidence: { url: targetUrl },
        autoFixable: false,
        repairHint: `Verify route "${relHref}" responds cleanly without crashing.`,
        collector: "ux-browser",
      });
    }
  }

  return findings;
}

export function createUxBrowserCollector(
  probe: BrowserProbe = createPlaywrightBrowserProbe(),
  fetchFn: typeof fetch = fetch,
): CollectorPlugin {
  return {
    name: "ux-browser",
    pillar: "UX_A11Y",
    tier: "T3",
    supportedStacks: ["nextjs", "vite", "react", "web"],
    async detect(ctx) {
      return Boolean(ctx.config.appUrl);
    },
    async run(ctx) {
      if (!ctx.config.appUrl) {
        return [];
      }
      const [linkFindings, probeResult] = await Promise.all([
        crawlInternalLinks(ctx.config.appUrl, fetchFn),
        probe.probeUrl(ctx.config.appUrl, ctx.config.viewports),
      ]);
      if (!probeResult.available) {
        throw new CollectorUnavailableError(probeResult.reason, linkFindings);
      }
      return [...linkFindings, ...evaluateUxProbe(probeResult)];
    },
  };
}
