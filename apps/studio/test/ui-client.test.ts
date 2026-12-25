import { runInNewContext } from "node:vm";
import { expect, it, vi } from "vitest";
import { STUDIO_TEXT } from "../src/i18n.js";
import { renderStudioCockpitHtml } from "../src/ui-html.js";

class Element {
  readonly attributes = new Map<string, string>();
  readonly dataset: Record<string, string> = {};
  readonly listeners = new Map<string, () => void | Promise<void>>();
  textContent = "";
  innerHTML = "";
  hidden = false;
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
    this.listeners.set(type, () =>
      invoke({ preventDefault: vi.fn(), currentTarget: this }),
    );
  }

  fire(type: string) {
    return this.listeners.get(type)?.();
  }
}

function openCockpit(fetch: (url: string) => Promise<Response>) {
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
    documentElement: { lang: "" },
    title: "",
    getElementById: (id: string) => ids.get(id),
    querySelectorAll: (selector: string) =>
      attributes.get(selector.slice(6, -1)) ?? [],
  };
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
  const ready = runInNewContext(script, {
    document,
    fetch,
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
