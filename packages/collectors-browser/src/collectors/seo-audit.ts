import path from "node:path";
import {
  type CollectorPlugin,
  createFindingFingerprint,
  type MetricFinding,
} from "@arx-hq/contracts";
import { parseHtmlDocument } from "../utils/html-parser.js";
import { pathExists, readTextIfExists } from "../utils/walk.js";

const STATIC_HTML_CANDIDATES = [
  "index.html",
  "public/index.html",
  "dist/index.html",
];

export function evaluateSeoHtml(
  html: string,
  sourceLabel: string,
  options: {
    readonly hasRobotsTxt: boolean;
    readonly hasSitemapXml: boolean;
    readonly isUrl: boolean;
  },
): MetricFinding[] {
  const parsed = parseHtmlDocument(html);
  const findings: MetricFinding[] = [];
  const baseEvidence = options.isUrl
    ? { url: sourceLabel }
    : { file: sourceLabel };

  if (!parsed.title || parsed.title.length < 10 || parsed.title.length > 65) {
    findings.push({
      id: "SEO-01",
      fingerprint: createFindingFingerprint({
        id: "SEO-01",
        collector: "seo-audit",
        detail: `${sourceLabel}:title`,
      }),
      pillar: "SEO",
      tier: "T2",
      severity: "high",
      title: parsed.title
        ? `Page <title> length (${parsed.title.length} chars) outside ideal 10-65 range`
        : "Missing <title> tag",
      plainSummary:
        "Search engines rely on a clear, well-sized <title> tag to index and display this page.",
      evidence: {
        ...baseEvidence,
        ...(parsed.title ? { snippet: parsed.title } : {}),
      },
      autoFixable: false,
      repairHint: "Add a unique <title> between 10 and 65 characters.",
      collector: "seo-audit",
    });
  }

  if (!parsed.description) {
    findings.push({
      id: "SEO-01",
      fingerprint: createFindingFingerprint({
        id: "SEO-01",
        collector: "seo-audit",
        detail: `${sourceLabel}:meta-description`,
      }),
      pillar: "SEO",
      tier: "T2",
      severity: "medium",
      title: 'Missing <meta name="description"> tag',
      plainSummary:
        "Page lacks a meta description used in search engine result snippets.",
      evidence: baseEvidence,
      autoFixable: false,
      repairHint:
        'Add `<meta name="description" content="..." />` (120-160 characters).',
      collector: "seo-audit",
    });
  }

  const missingSocial: string[] = [];
  if (!parsed.ogTags["og:title"]) {
    missingSocial.push("og:title");
  }
  if (!parsed.ogTags["og:description"]) {
    missingSocial.push("og:description");
  }
  if (!parsed.ogTags["og:image"]) {
    missingSocial.push("og:image");
  }
  if (missingSocial.length > 0) {
    findings.push({
      id: "SEO-02",
      fingerprint: createFindingFingerprint({
        id: "SEO-02",
        collector: "seo-audit",
        detail: `${sourceLabel}:social:${missingSocial.join(",")}`,
      }),
      pillar: "SEO",
      tier: "T2",
      severity: "low",
      title: `Missing Open Graph tags: ${missingSocial.join(", ")}`,
      plainSummary: `Social share previews will look incomplete without ${missingSocial.join(", ")}.`,
      evidence: { ...baseEvidence, snippet: missingSocial.join(", ") },
      autoFixable: false,
      repairHint: `Add Open Graph meta tags (${missingSocial.join(", ")}) in document <head>.`,
      collector: "seo-audit",
    });
  }

  const h1Count = parsed.headings.filter((h) => h.level === 1).length;
  if (h1Count !== 1) {
    findings.push({
      id: "SEO-03",
      fingerprint: createFindingFingerprint({
        id: "SEO-03",
        collector: "seo-audit",
        detail: `${sourceLabel}:h1-count:${h1Count}`,
      }),
      pillar: "SEO",
      tier: "T2",
      severity: "medium",
      title:
        h1Count === 0
          ? "Missing <h1> heading"
          : `Multiple <h1> headings found (${h1Count})`,
      plainSummary:
        "Each page should have exactly one primary <h1> heading for semantic clarity.",
      evidence: baseEvidence,
      autoFixable: false,
      repairHint:
        "Use exactly one <h1> per page and nest subheadings cleanly (h2 -> h3).",
      collector: "seo-audit",
    });
  }

  for (let i = 1; i < parsed.headings.length; i += 1) {
    const prev = parsed.headings[i - 1];
    const cur = parsed.headings[i];
    if (prev && cur && cur.level > prev.level + 1) {
      findings.push({
        id: "SEO-03",
        fingerprint: createFindingFingerprint({
          id: "SEO-03",
          collector: "seo-audit",
          detail: `${sourceLabel}:heading-skip:h${prev.level}->h${cur.level}`,
        }),
        pillar: "SEO",
        tier: "T2",
        severity: "low",
        title: `Skipped heading level (h${prev.level} -> h${cur.level})`,
        plainSummary: `Heading hierarchy jumps from <h${prev.level}> directly to <h${cur.level}>.`,
        evidence: { ...baseEvidence, snippet: cur.text },
        autoFixable: false,
        repairHint: `Avoid skipping heading levels between <h${prev.level}> and <h${cur.level}>.`,
        collector: "seo-audit",
      });
      break;
    }
  }

  if (!parsed.hasMainLandmark) {
    findings.push({
      id: "SEO-03",
      fingerprint: createFindingFingerprint({
        id: "SEO-03",
        collector: "seo-audit",
        detail: `${sourceLabel}:missing-main`,
      }),
      pillar: "SEO",
      tier: "T2",
      severity: "low",
      title: "Missing semantic <main> landmark",
      plainSummary:
        "Wrapping primary page content in <main> improves both accessibility and search semantics.",
      evidence: baseEvidence,
      autoFixable: false,
      repairHint:
        "Wrap the primary page body content inside a <main> landmark.",
      collector: "seo-audit",
    });
  }

  if (!options.hasRobotsTxt || !options.hasSitemapXml || !parsed.canonical) {
    const missingCrawl: string[] = [];
    if (!options.hasRobotsTxt) {
      missingCrawl.push("robots.txt");
    }
    if (!options.hasSitemapXml) {
      missingCrawl.push("sitemap.xml");
    }
    if (!parsed.canonical) {
      missingCrawl.push("canonical link");
    }
    findings.push({
      id: "SEO-04",
      fingerprint: createFindingFingerprint({
        id: "SEO-04",
        collector: "seo-audit",
        detail: `${sourceLabel}:crawl:${missingCrawl.join(",")}`,
      }),
      pillar: "SEO",
      tier: "T2",
      severity: "low",
      title: `Incomplete crawlability metadata: missing ${missingCrawl.join(", ")}`,
      plainSummary: `Search crawlers need ${missingCrawl.join(", ")} for optimal indexing.`,
      evidence: { ...baseEvidence, snippet: missingCrawl.join(", ") },
      autoFixable: false,
      repairHint: `Provide ${missingCrawl.join(", ")} for public web pages.`,
      collector: "seo-audit",
    });
  }

  return findings;
}

async function fetchLiveSeoFindings(
  appUrl: string,
  fetchFn: typeof fetch,
): Promise<MetricFinding[] | null> {
  try {
    const base = new URL(appUrl);
    const [pageRes, robotsRes, sitemapRes] = await Promise.all([
      fetchFn(appUrl, { signal: AbortSignal.timeout(8_000) }),
      fetchFn(new URL("/robots.txt", base).toString(), {
        signal: AbortSignal.timeout(4_000),
      }).catch(() => null),
      fetchFn(new URL("/sitemap.xml", base).toString(), {
        signal: AbortSignal.timeout(4_000),
      }).catch(() => null),
    ]);
    if (!pageRes.ok) {
      return null;
    }
    const html = await pageRes.text();
    return evaluateSeoHtml(html, appUrl, {
      hasRobotsTxt: Boolean(robotsRes?.ok),
      hasSitemapXml: Boolean(sitemapRes?.ok),
      isUrl: true,
    });
  } catch (error) {
    return error instanceof Error ? null : null;
  }
}

export function createSeoAuditCollector(
  fetchFn: typeof fetch = fetch,
): CollectorPlugin {
  return {
    name: "seo-audit",
    pillar: "SEO",
    tier: "T2",
    supportedStacks: ["nextjs", "vite", "react", "web"],
    async detect(ctx) {
      if (ctx.config.appUrl) {
        return true;
      }
      for (const candidate of STATIC_HTML_CANDIDATES) {
        if (await pathExists(path.resolve(ctx.rootDir, candidate))) {
          return true;
        }
      }
      return false;
    },
    async run(ctx) {
      if (ctx.config.appUrl) {
        const liveFindings = await fetchLiveSeoFindings(
          ctx.config.appUrl,
          fetchFn,
        );
        if (liveFindings !== null) {
          return liveFindings;
        }
      }

      for (const candidate of STATIC_HTML_CANDIDATES) {
        const content = await readTextIfExists(
          path.resolve(ctx.rootDir, candidate),
        );
        if (content !== null) {
          const hasRobots =
            (await pathExists(
              path.resolve(ctx.rootDir, "public/robots.txt"),
            )) || (await pathExists(path.resolve(ctx.rootDir, "robots.txt")));
          const hasSitemap =
            (await pathExists(
              path.resolve(ctx.rootDir, "public/sitemap.xml"),
            )) || (await pathExists(path.resolve(ctx.rootDir, "sitemap.xml")));
          return evaluateSeoHtml(content, candidate, {
            hasRobotsTxt: hasRobots,
            hasSitemapXml: hasSitemap,
            isUrl: false,
          });
        }
      }

      return [];
    },
  };
}
