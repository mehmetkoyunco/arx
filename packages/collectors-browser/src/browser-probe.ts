import type { ViewportConfig } from "@arx-hq/contracts";

export interface OverlapIssue {
  readonly selectorA: string;
  readonly selectorB: string;
}

export interface TapTargetIssue {
  readonly selector: string;
  readonly width: number;
  readonly height: number;
}

export interface BrokenImageIssue {
  readonly src: string;
}

export interface AxeViolationSummary {
  readonly id: string;
  readonly impact: "critical" | "serious" | "moderate" | "minor";
  readonly help: string;
  readonly nodesCount: number;
}

export interface CwvMetrics {
  readonly lcpMs?: number;
  readonly cls?: number;
  readonly ttfbMs?: number;
}

export interface ViewportProbeSnapshot {
  readonly viewport: ViewportConfig;
  readonly scrollWidth: number;
  readonly clientWidth: number;
  readonly overlaps: readonly OverlapIssue[];
  readonly smallTapTargets: readonly TapTargetIssue[];
  readonly brokenImages: readonly BrokenImageIssue[];
  readonly hasFavicon: boolean;
  readonly consoleErrors: readonly string[];
  readonly pageErrors: readonly string[];
  readonly axeViolations: readonly AxeViolationSummary[];
  readonly cwv: CwvMetrics;
}

export type BrowserProbeResult = {
  readonly url: string;
  readonly viewports: readonly ViewportProbeSnapshot[];
} & (
  | { readonly available: true }
  | { readonly available: false; readonly reason: string }
);

export interface BrowserProbe {
  probeUrl(
    url: string,
    viewports: readonly ViewportConfig[],
  ): Promise<BrowserProbeResult>;
}

interface PlaywrightLikePage {
  on(event: string, listener: (arg: unknown) => void): void;
  setViewportSize(size: { width: number; height: number }): Promise<void>;
  goto(
    url: string,
    options?: { waitUntil?: string; timeout?: number },
  ): Promise<unknown>;
  evaluate<T>(fn: () => T): Promise<T>;
  close(): Promise<void>;
}

interface PlaywrightLikeBrowser {
  newPage(): Promise<PlaywrightLikePage>;
  close(): Promise<void>;
}

interface PlaywrightLikeModule {
  chromium?: {
    launch(options?: { headless?: boolean }): Promise<PlaywrightLikeBrowser>;
  };
}

interface AxeBuilderLike {
  analyze(): Promise<{
    violations?: readonly {
      id: string;
      impact?: string;
      help: string;
      nodes?: readonly unknown[];
    }[];
  }>;
}

interface AxeModuleLike {
  default?: new (opts: { page: PlaywrightLikePage }) => AxeBuilderLike;
  AxeBuilder?: new (opts: { page: PlaywrightLikePage }) => AxeBuilderLike;
}

async function dynamicImportOptional<T>(moduleName: string): Promise<T | null> {
  try {
    return (await import(moduleName)) as T;
  } catch {
    return null;
  }
}

export function createPlaywrightBrowserProbe(
  loadPlaywright = () =>
    dynamicImportOptional<PlaywrightLikeModule>("playwright"),
): BrowserProbe {
  return {
    async probeUrl(url, viewports) {
      const pw = await loadPlaywright();
      if (!pw?.chromium) {
        return {
          available: false,
          reason:
            "Playwright is unavailable. Install the optional playwright dependency to run live T3 viewport checks.",
          url,
          viewports: [],
        };
      }

      const axeMod = await dynamicImportOptional<AxeModuleLike>(
        "@axe-core/playwright",
      );
      const AxeCtor = axeMod?.AxeBuilder ?? axeMod?.default;
      let browser: PlaywrightLikeBrowser;
      try {
        browser = await pw.chromium.launch({ headless: true });
      } catch {
        return {
          available: false,
          reason:
            "Playwright could not launch Chromium. Install Chromium and its runtime dependencies.",
          url,
          viewports: [],
        };
      }

      try {
        const snapshots: ViewportProbeSnapshot[] = [];

        for (const viewport of viewports) {
          const page = await browser.newPage();
          const consoleErrors: string[] = [];
          const pageErrors: string[] = [];

          page.on("console", (msg) => {
            if (
              typeof msg === "object" &&
              msg !== null &&
              "type" in msg &&
              "text" in msg &&
              typeof (msg as { type: () => string }).type === "function" &&
              (msg as { type: () => string }).type() === "error"
            ) {
              consoleErrors.push(
                String((msg as { text: () => string }).text()),
              );
            }
          });

          page.on("pageerror", (err) => {
            pageErrors.push(err instanceof Error ? err.message : String(err));
          });

          try {
            await page.setViewportSize({
              width: viewport.width,
              height: viewport.height,
            });
            await page.goto(url, { waitUntil: "networkidle", timeout: 25_000 });

            const domMetrics = await page.evaluate(() => {
              const doc = (
                globalThis as unknown as {
                  document: {
                    documentElement: {
                      scrollWidth: number;
                      clientWidth: number;
                    };
                    querySelector(s: string): unknown;
                    querySelectorAll(s: string): Iterable<{
                      tagName: string;
                      id?: string;
                      naturalWidth?: number;
                      complete?: boolean;
                      getAttribute(name: string): string | null;
                      getBoundingClientRect(): {
                        left: number;
                        right: number;
                        top: number;
                        bottom: number;
                        width: number;
                        height: number;
                      };
                    }>;
                  };
                  performance?: {
                    getEntriesByType(type: string): readonly {
                      responseStart?: number;
                      startTime?: number;
                      value?: number;
                      hadRecentInput?: boolean;
                    }[];
                  };
                }
              ).document;

              const scrollWidth = doc.documentElement.scrollWidth;
              const clientWidth = doc.documentElement.clientWidth;
              const hasFavicon = Boolean(
                doc.querySelector('link[rel*="icon"]'),
              );

              const brokenImages: { src: string }[] = [];
              for (const img of doc.querySelectorAll("img")) {
                if (img.complete && img.naturalWidth === 0) {
                  brokenImages.push({
                    src: img.getAttribute("src") ?? "<unknown>",
                  });
                }
              }

              const interactives = Array.from(
                doc.querySelectorAll("a, button, input, select, textarea"),
              );
              const smallTapTargets: {
                selector: string;
                width: number;
                height: number;
              }[] = [];
              const boxes: {
                selector: string;
                left: number;
                right: number;
                top: number;
                bottom: number;
              }[] = [];

              for (const el of interactives.slice(0, 60)) {
                const rect = el.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) {
                  continue;
                }
                const label = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}`;
                if (rect.width < 44 || rect.height < 44) {
                  smallTapTargets.push({
                    selector: label,
                    width: Math.round(rect.width),
                    height: Math.round(rect.height),
                  });
                }
                boxes.push({
                  selector: label,
                  left: rect.left,
                  right: rect.right,
                  top: rect.top,
                  bottom: rect.bottom,
                });
              }

              const overlaps: { selectorA: string; selectorB: string }[] = [];
              for (let i = 0; i < boxes.length; i += 1) {
                const a = boxes[i];
                if (!a) {
                  continue;
                }
                for (let j = i + 1; j < boxes.length; j += 1) {
                  const b = boxes[j];
                  if (!b) {
                    continue;
                  }
                  const overlapX =
                    Math.min(a.right, b.right) - Math.max(a.left, b.left);
                  const overlapY =
                    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
                  if (overlapX > 4 && overlapY > 4) {
                    overlaps.push({
                      selectorA: a.selector,
                      selectorB: b.selector,
                    });
                  }
                }
              }

              const perf = (
                globalThis as unknown as {
                  performance?: {
                    getEntriesByType(type: string): readonly {
                      responseStart?: number;
                      startTime?: number;
                      value?: number;
                      hadRecentInput?: boolean;
                    }[];
                  };
                }
              ).performance;

              const nav = perf?.getEntriesByType("navigation")?.[0];
              const lcpEntries =
                perf?.getEntriesByType("largest-contentful-paint") ?? [];
              const lastLcp = lcpEntries[lcpEntries.length - 1];
              const clsEntries = perf?.getEntriesByType("layout-shift") ?? [];
              let cls = 0;
              for (const entry of clsEntries) {
                if (!entry.hadRecentInput && typeof entry.value === "number") {
                  cls += entry.value;
                }
              }

              return {
                scrollWidth,
                clientWidth,
                hasFavicon,
                brokenImages,
                smallTapTargets,
                overlaps: overlaps.slice(0, 10),
                cwv: {
                  ...(typeof lastLcp?.startTime === "number"
                    ? { lcpMs: Math.round(lastLcp.startTime) }
                    : {}),
                  ...(typeof nav?.responseStart === "number"
                    ? { ttfbMs: Math.round(nav.responseStart) }
                    : {}),
                  cls: Math.round(cls * 1000) / 1000,
                },
              };
            });

            const axeViolations: AxeViolationSummary[] = [];
            if (AxeCtor) {
              const axeRes = await new AxeCtor({ page }).analyze();
              for (const v of axeRes.violations ?? []) {
                const impact =
                  v.impact === "critical" ||
                  v.impact === "serious" ||
                  v.impact === "moderate" ||
                  v.impact === "minor"
                    ? v.impact
                    : "moderate";
                axeViolations.push({
                  id: v.id,
                  impact,
                  help: v.help,
                  nodesCount: v.nodes?.length ?? 1,
                });
              }
            }

            snapshots.push({
              viewport,
              scrollWidth: domMetrics.scrollWidth,
              clientWidth: domMetrics.clientWidth,
              overlaps: domMetrics.overlaps,
              smallTapTargets: domMetrics.smallTapTargets,
              brokenImages: domMetrics.brokenImages,
              hasFavicon: domMetrics.hasFavicon,
              consoleErrors,
              pageErrors,
              axeViolations,
              cwv: domMetrics.cwv,
            });
          } finally {
            await page.close();
          }
        }

        return { available: true, url, viewports: snapshots };
      } finally {
        await browser.close();
      }
    },
  };
}
