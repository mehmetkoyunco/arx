import { ARX_SCHEMA_VERSION, type CollectorPlugin } from "@arx-hq/contracts";
import {
  type BrowserProbe,
  createPlaywrightBrowserProbe,
} from "./browser-probe.js";
import { createDesignBrowserCollector } from "./collectors/design-browser.js";
import { createDesignTokensCollector } from "./collectors/design-tokens.js";
import { createPerfAstCollector } from "./collectors/perf-ast.js";
import { createPerfBundleCollector } from "./collectors/perf-bundle.js";
import { createPerfCwvCollector } from "./collectors/perf-cwv.js";
import { createSeoAuditCollector } from "./collectors/seo-audit.js";
import { createUxBrowserCollector } from "./collectors/ux-browser.js";
import { createUxStaticCollector } from "./collectors/ux-states.js";

export const COLLECTORS_BROWSER_SCHEMA_VERSION = ARX_SCHEMA_VERSION;

export * from "./browser-probe.js";
export * from "./collectors/design-browser.js";
export * from "./collectors/design-tokens.js";
export * from "./collectors/perf-ast.js";
export * from "./collectors/perf-bundle.js";
export * from "./collectors/perf-cwv.js";
export * from "./collectors/seo-audit.js";
export * from "./collectors/ux-browser.js";
export * from "./collectors/ux-states.js";
export * from "./utils/html-parser.js";
export * from "./utils/walk.js";

export interface BrowserCollectorOptions {
  readonly probe?: BrowserProbe;
  readonly fetchFn?: typeof fetch;
}

export function createBrowserCollectors(
  options: BrowserCollectorOptions = {},
): CollectorPlugin[] {
  const probe = options.probe ?? createPlaywrightBrowserProbe();
  const fetchFn = options.fetchFn ?? fetch;

  return [
    createDesignTokensCollector(),
    createDesignBrowserCollector(probe),
    createUxStaticCollector(),
    createUxBrowserCollector(probe, fetchFn),
    createPerfBundleCollector(),
    createPerfAstCollector(),
    createPerfCwvCollector(probe),
    createSeoAuditCollector(fetchFn),
  ];
}
