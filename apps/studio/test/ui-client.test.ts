import { runInNewContext } from "node:vm";
import { expect, it, vi } from "vitest";
import { STUDIO_TEXT } from "../src/i18n.js";
import { renderStudioCockpitHtml } from "../src/ui-html.js";
import { renderPriTrend, type StudioHistoryPoint } from "../src/ui-trends.js";

class Element {
  readonly attributes = new Map<string, string>();
  readonly dataset: Record<string, string> = {};
  readonly listeners = new Map<
    string,
    (target?: object) => void | Promise<void>
  >();
  textContent = "";
  innerHTML = "";
  hidden = false;
  open = false;
  disabled = false;
  href = "";
  value = "";

  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }

  addEventListener(
    type: string,
    invoke: (event: object) => void | Promise<void>,
  ) {
    this.listeners.set(type, (target = this) =>
      invoke({ preventDefault: vi.fn(), currentTarget: this, target }),
    );
  }

  fire(type: string, target?: object) {
    return this.listeners.get(type)?.(target);
  }
}

function openCockpit(
  fetch: (url: string) => Promise<Response>,
  storage = new Map<string, string>(),
) {
  const html = renderStudioCockpitHtml('demo "</script>');
  const ids = new Map<string, Element>();
  const attributes = new Map<string, Element[]>();
  for (const [tag] of html.split("<script>")[0]?.matchAll(/<[a-z][^>]*>/g) ??
    []) {
    const element = new Element();
    const id = /\sid="([^"]+)"/.exec(tag)?.[1];
    if (id) ids.set(id, element);
    for (const [, key, value] of tag.matchAll(/\sdata-([a-z]+)="([^"]+)"/g)) {
      if (!key || !value) continue;
      element.dataset[key] = value;
      attributes.set(key, [...(attributes.get(key) ?? []), element]);
    }
  }
  const document = {
    documentElement: Object.assign(new Element(), { lang: "" }),
    title: "",
    addEventListener: vi.fn(),
    getElementById: (id: string) => ids.get(id),
    querySelectorAll: (selector: string) =>
      attributes.get(selector.slice(6, -1)) ?? [],
  };
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
  const ready = runInNewContext(script, {
    document,
    fetch,
    navigator: { platform: "Linux" },
    localStorage: {
      getItem: storage.get.bind(storage),
      setItem: storage.set.bind(storage),
    },
    FormData: class {
      *[Symbol.iterator]() {
        yield ["productName", "demo"];
      }
    },
  }) as Promise<void>;
  const get = (id: string) => {
    const node = ids.get(id);
    if (!node) throw new Error(`Missing element: ${id}`);
    return node;
  };
  const texts = (key: string) => attributes.get(key) ?? [];
  return { ready, get, document, texts };
}

const state = {
  viewModel: {
    status: "yellow",
    overallScore: 70,
    verdictTr: "Kapsam eksik",
    verdictEn: "Incomplete coverage",
    gauges: [],
    unavailableChecks: [],
    notApplicablePillars: [],
    repairCards: [],
    historyPoints: [
      {
        timestamp: "2026-01-01T08:00:00Z",
        score: 100,
        status: "green",
        coverage: "unknown",
        executedCollectors: null,
      },
      {
        timestamp: "2026-01-02T08:00:00Z",
        score: 70,
        status: "yellow",
        coverage: "incomplete",
        executedCollectors: 4,
      },
    ],
  },
  repairState: {
    escalated: true,
    attempts: 4,
    maxAttempts: 3,
    repeatedFingerprints: ["first"],
  },
};

it("defaults to dark, switches to light, restores the theme, and localizes the toggle", async () => {
  const html = renderStudioCockpitHtml("demo");
  expect(html).toContain('<html lang="tr" data-theme="dark">');
  expect(html).toContain('[data-theme="light"]');
  expect(html).toContain("prefers-reduced-motion");
  expect(html).toContain('pathLength="100" stroke-dashoffset="100"');
  const fetchState = async () => Response.json(state);
  const storage = new Map<string, string>();
  const cockpit = openCockpit(fetchState, storage);
  await cockpit.ready;
  expect(cockpit.document.documentElement.attributes.get("data-theme")).toBe(
    "dark",
  );
  cockpit.get("btn-theme").fire("click");
  expect(storage.get("arx-studio-theme")).toBe("light");
  expect(cockpit.get("btn-theme").attributes.get("aria-label")).toBe(
    STUDIO_TEXT.tr.switchToDark,
  );
  const reopened = openCockpit(fetchState, storage);
  await reopened.ready;
  expect(reopened.document.documentElement.attributes.get("data-theme")).toBe(
    "light",
  );
  reopened.get("btn-lang").fire("click");
  expect(reopened.get("btn-theme").attributes.get("aria-label")).toBe(
    STUDIO_TEXT.en.switchToDark,
  );
  reopened.get("btn-theme").fire("click");
  expect(storage.get("arx-studio-theme")).toBe("dark");
});

it("updates the ring, delta, and trend readout with the selected language", async () => {
  const history: readonly StudioHistoryPoint[] = [
    {
      timestamp: "2026-01-02T08:00:00Z",
      score: 91.2,
      status: "green",
      coverage: "complete",
      executedCollectors: 4,
    },
  ];
  const cockpit = openCockpit(async () =>
    Response.json({
      viewModel: {
        ...state.viewModel,
        status: "green",
        overallScore: 91.2,
        historyPoints: history,
        runDelta: { pri: 4.2, findings: -2, provisional: false },
        trendSvg: renderPriTrend(history, "en"),
        trendSvgTr: renderPriTrend(history, "tr"),
      },
    }),
  );
  await cockpit.ready;
  expect(cockpit.get("pri-ring").attributes.get("data-status")).toBe("green");
  expect(
    Number(cockpit.get("pri-progress").attributes.get("stroke-dashoffset")),
  ).toBeCloseTo(8.8);
  expect(cockpit.get("pri-value").textContent).toBe("91,2");
  expect(cockpit.get("run-delta").innerHTML).toContain("+4,2 PRI");
  expect(cockpit.get("run-delta").innerHTML).toContain("Bulgu: -2");
  expect(cockpit.get("trend-chart").innerHTML).toContain(
    STUDIO_TEXT.tr.trendTitle,
  );
  const summary = "Selected run";
  cockpit
    .get("trend-chart")
    .fire("focusin", { closest: () => ({ dataset: { runSummary: summary } }) });
  expect(cockpit.get("trend-readout").textContent).toBe(summary);
  cockpit.get("btn-lang").fire("click");
  expect(cockpit.get("run-delta").innerHTML).toContain("+4.2 PRI");
  expect(cockpit.get("trend-chart").innerHTML).toContain(
    STUDIO_TEXT.en.trendTitle,
  );
});

it("switches all marked copy, form attributes, history, escalation, and the certificate link both ways", async () => {
  const cockpit = openCockpit(async () => Response.json(state));
  await cockpit.ready;
  expect(Object.keys(STUDIO_TEXT.tr).sort()).toEqual(
    Object.keys(STUDIO_TEXT.en).sort(),
  );
  for (const lang of ["tr", "en", "tr"] as const) {
    expect(cockpit.document.documentElement.lang).toBe(lang);
    const t = STUDIO_TEXT[lang];
    for (const element of cockpit.texts("i18n")) {
      expect(element.textContent).toBe(
        t[element.dataset.i18n as keyof typeof t],
      );
    }
    expect(cockpit.get("audience").attributes.get("placeholder")).toBe(
      t.audienceExample,
    );
    expect(cockpit.get("preview-frame").attributes.get("title")).toBe(
      t.previewTitle,
    );
    expect(cockpit.get("btn-cert").href).toBe(`/api/certificate?lang=${lang}`);
    const history = cockpit.get("history-list").innerHTML;
    expect(history).toContain(t.executed);
    expect(history).toContain(t.incomplete);
    expect(history).toContain(t.unknown);
    expect(history).toContain("70/100");
    expect(history).toContain(">4</td>");
    expect(history.indexOf("2026-01-02")).toBeLessThan(
      history.indexOf("2026-01-01"),
    );
    const escalation = cockpit.get("repair-escalation");
    expect(escalation.hidden).toBe(false);
    expect(escalation.innerHTML).toContain(t.repairEscalated);
    expect(escalation.innerHTML).toContain(t.repairLimit);
    expect(escalation.innerHTML).toContain("4 / 3");
    cockpit.get("btn-lang").fire("click");
  }
});

it("localizes busy and error states, keeps the last good scorecard, and recovers after failures", async () => {
  let checkResponse = (response: Response) => response;
  let attempts = 0;
  const cockpit = openCockpit(async (url) => {
    if (url === "/api/state") return Response.json(state);
    if (url === "/api/fix") throw new Error("offline");
    if (url === "/api/interview")
      return new Response("not-json", { status: 400 });
    if (++attempts > 1)
      return Response.json({ viewModel: null, repairState: null });
    return new Promise((resolve) => {
      checkResponse = (response) => {
        resolve(response);
        return response;
      };
    });
  });
  await cockpit.ready;
  const check = cockpit.get("btn-check");
  const fix = cockpit.get("btn-fix");
  const pending = check.fire("click");
  expect(check.textContent).toBe(STUDIO_TEXT.tr.checking);
  cockpit.get("btn-lang").fire("click");
  expect(check.textContent).toBe(STUDIO_TEXT.en.checking);
  expect(fix.disabled).toBe(true);
  checkResponse(Response.json({ error: "<test-error>" }, { status: 500 }));
  await pending;
  const toast = cockpit.get("toast-bar");
  expect(toast.innerHTML).toContain(STUDIO_TEXT.en.checkError);
  expect(toast.innerHTML).toContain("HTTP 500");
  expect(toast.innerHTML).toContain("&lt;test-error&gt;");
  expect(check.disabled).toBe(false);
  expect(check.textContent).toBe(STUDIO_TEXT.en.check);
  expect(cockpit.get("history-list").innerHTML).toContain("70/100");
  await fix.fire("click");
  expect(toast.innerHTML).toContain(STUDIO_TEXT.en.fixError);
  expect(toast.innerHTML).toContain(STUDIO_TEXT.en.networkError);
  await cockpit.get("interview-form").fire("submit");
  expect(cockpit.get("interview-result").innerHTML).toContain(
    STUDIO_TEXT.en.interviewError,
  );
  expect(cockpit.get("interview-result").innerHTML).toContain(
    STUDIO_TEXT.en.responseError,
  );
  expect(cockpit.get("btn-save").disabled).toBe(false);
  await check.fire("click");
  expect(toast.innerHTML).toContain(STUDIO_TEXT.en.checkSuccess);
  expect(cockpit.get("history-list").innerHTML).toContain(
    STUDIO_TEXT.en.historyEmpty,
  );
  expect(cockpit.get("repair-escalation").hidden).toBe(true);
  expect(cockpit.get("run-delta").hidden).toBe(true);
  expect(cockpit.get("pri-ring").attributes.get("data-status")).toBe(
    "unavailable",
  );
  expect(cockpit.get("trend-readout").textContent).toBe(
    STUDIO_TEXT.en.historyEmpty,
  );
});

it("shows field-specific Interview guidance in both languages", async () => {
  const cockpit = openCockpit(async (url) =>
    url === "/api/interview"
      ? Response.json(
          {
            error: "Too small: expected string to have >=2 characters",
            fieldErrors: [
              { field: "productName", code: "too_small", limit: 2 },
              { field: "targetAudience", code: "required" },
              { field: "coreFlows", code: "too_big", limit: 400 },
              { field: "profile", code: "invalid_value" },
            ],
          },
          { status: 400 },
        )
      : Response.json(state),
  );
  await cockpit.ready;
  await cockpit.get("interview-form").fire("submit");
  const result = cockpit.get("interview-result");
  expect(result.innerHTML).toContain("Ürün adı: En az 2 karakter girin.");
  expect(result.innerHTML).toContain(
    "Hedef kullanıcı kitlesi: Bu alan zorunludur.",
  );
  expect(result.innerHTML).toContain(
    "Kullanıcı akışları: En fazla 400 karakter girin.",
  );
  expect(result.innerHTML).toContain("Ürün tipi: Geçerli bir değer girin.");
  expect(result.innerHTML).not.toContain("Too small");
  cockpit.get("btn-lang").fire("click");
  expect(result.innerHTML).toContain(
    "Product name: Enter at least 2 characters.",
  );
  expect(result.innerHTML).toContain(
    "Target audience: This field is required.",
  );
  expect(cockpit.get("btn-save").disabled).toBe(false);
});

it("shows a localized initial-load error instead of a stale loading state", async () => {
  const fetch = vi.fn(async () => new Response("failed", { status: 502 }));
  const cockpit = openCockpit(fetch);
  await cockpit.ready;
  expect(cockpit.get("toast-bar").innerHTML).toContain(
    STUDIO_TEXT.tr.loadError,
  );
  expect(cockpit.get("toast-bar").innerHTML).toContain("HTTP 502");
  expect(cockpit.get("btn-check").disabled).toBe(false);
  expect(cockpit.get("verdict-banner").innerHTML).toContain(
    STUDIO_TEXT.tr.noScore,
  );
});
