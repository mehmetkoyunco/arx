import { createHash } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { detectEnvironment } from "@arx-hq/adapters";
import { createBrowserCollectors } from "@arx-hq/collectors-browser";
import { createCoreCollectors } from "@arx-hq/collectors-core";
import { createProCollectors } from "@arx-hq/collectors-pro";
import {
  PILLARS,
  type ScorecardSnapshot,
  TIERS,
  type Tier,
} from "@arx-hq/contracts";
import {
  loadArxConfig,
  loadRepairState,
  readLatestScorecard,
  readScorecardHistory,
  runOrchestrator,
} from "@arx-hq/core";
import { applyInterviewWizard } from "./interview.js";
import { runStudioSafeFix } from "./safe-fix.js";
import { renderStudioCockpitHtml } from "./ui-html.js";
import { buildStudioViewModel, renderStudioRadarSvg } from "./view-model.js";

export interface StartStudioOptions {
  readonly rootDir: string;
  readonly port?: number;
  readonly host?: string;
}

export interface StudioServerHandle {
  readonly url: string;
  readonly port: number;
  close(): Promise<void>;
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  payload: unknown,
): void {
  res.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "x-content-type-options": "nosniff",
    "x-frame-options": "SAMEORIGIN",
    "referrer-policy": "no-referrer",
  });
  res.end(`${JSON.stringify(payload, null, 2)}\n`);
}

function sendHtml(res: ServerResponse, statusCode: number, html: string): void {
  res.writeHead(statusCode, {
    "content-type": "text/html; charset=utf-8",
    "x-content-type-options": "nosniff",
    "x-frame-options": "SAMEORIGIN",
    "referrer-policy": "no-referrer",
  });
  res.end(html);
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) {
    return {};
  }
  return JSON.parse(raw) as unknown;
}

function renderStudioCertificatePage(scorecard: ScorecardSnapshot): string {
  const digest = createHash("sha256")
    .update(JSON.stringify(scorecard), "utf8")
    .digest("hex");
  const radar = renderStudioRadarSvg(scorecard);
  const badge = scorecard.blocked
    ? "RELEASE BLOCKED"
    : scorecard.status === "green"
      ? "VERIFIED PRODUCTION READY"
      : "QUALITY DEBT DETECTED";

  const rows = PILLARS.map((p) => {
    const s = scorecard.pillarScores[p];
    const scoreCell = s.status === "skipped" ? "—" : `${s.score}/100`;
    return `<tr><td>${p}</td><td>${s.status.toUpperCase()}</td><td>${scoreCell}</td><td>${s.counts.blocker}</td></tr>`;
  }).join("");

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"/><title>Arx Certificate</title><style>@page{size:A4;margin:14mm;}body{font-family:'Segoe UI',system-ui,sans-serif;max-width:820px;margin:1.5rem auto;padding:1.75rem;background:#0f172a;color:#f8fafc;border-radius:12px;}table{width:100%;border-collapse:collapse;margin-top:1rem;}th,td{border:1px solid #334155;padding:0.45rem;text-align:left;}.print-btn{background:#3b82f6;color:#fff;border:none;padding:0.5rem 1rem;border-radius:8px;font-weight:600;cursor:pointer;float:right;}@media print{body{background:#fff;color:#0f172a;margin:0;padding:0;}th,td{border-color:#cbd5e1;}.print-btn{display:none;}}</style></head><body><button class="print-btn" type="button" onclick="window.print()">Print / Save PDF</button><h1>Arx Production Quality &amp; Security Certificate</h1><p><strong>${badge}</strong> — PRI: <strong>${scorecard.overallScore}/100</strong></p><div>${radar}</div><table><thead><tr><th>Pillar</th><th>Status</th><th>Score</th><th>Blockers</th></tr></thead><tbody>${rows}</tbody></table><p style="font-family:monospace;font-size:0.8rem;word-break:break-all;">SHA-256: ${digest}</p></body></html>`;
}

async function buildStatePayload(rootDir: string) {
  const [env, config, scorecard, history, repairState] = await Promise.all([
    detectEnvironment(rootDir),
    loadArxConfig(rootDir),
    readLatestScorecard(rootDir),
    readScorecardHistory(rootDir),
    loadRepairState(rootDir),
  ]);

  return {
    project: env,
    profile: config.profile,
    mode: config.mode,
    appUrl: config.appUrl ?? null,
    scorecard,
    viewModel: scorecard ? buildStudioViewModel(scorecard, history) : null,
    repairState,
  };
}

export async function startStudioServer(
  options: StartStudioOptions,
): Promise<StudioServerHandle> {
  const host = options.host ?? "127.0.0.1";
  const requestedPort = options.port ?? 4310;
  const env = await detectEnvironment(options.rootDir);

  const server = createServer((req, res) => {
    void handleStudioRequest(req, res, options.rootDir, env.projectName).catch(
      (error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        sendJson(res, 500, { error: message });
      },
    );
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(requestedPort, host, () => resolve());
  });

  const address = server.address() as AddressInfo;
  const url = `http://${host}:${address.port}`;

  return {
    url,
    port: address.port,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        });
      }),
  };
}

async function handleStudioRequest(
  req: IncomingMessage,
  res: ServerResponse,
  rootDir: string,
  projectName: string,
): Promise<void> {
  const method = req.method ?? "GET";
  const reqPath = new URL(req.url ?? "/", "http://127.0.0.1").pathname;

  if (method === "GET" && reqPath === "/") {
    sendHtml(res, 200, renderStudioCockpitHtml(projectName));
    return;
  }

  if (method === "GET" && reqPath === "/api/state") {
    sendJson(res, 200, await buildStatePayload(rootDir));
    return;
  }

  if (method === "POST" && reqPath === "/api/check") {
    const body = (await readJsonBody(req)) as { tier?: string };
    const tier: Tier =
      body.tier && (TIERS as readonly string[]).includes(body.tier)
        ? (body.tier as Tier)
        : "T2";

    const [env, config] = await Promise.all([
      detectEnvironment(rootDir),
      loadArxConfig(rootDir),
    ]);

    await runOrchestrator({
      project: {
        rootDir,
        config,
        stacks: env.stacks,
        packageManager: env.packageManager,
        hasGit: env.hasGit,
      },
      collectors: [
        ...createCoreCollectors(),
        ...createBrowserCollectors(),
        ...createProCollectors(),
      ],
      tier,
      ci: false,
      persistState: true,
      trackRepair: true,
    });

    sendJson(res, 200, await buildStatePayload(rootDir));
    return;
  }

  if (method === "POST" && reqPath === "/api/fix") {
    const fixes = await runStudioSafeFix(rootDir);
    const [env, config] = await Promise.all([
      detectEnvironment(rootDir),
      loadArxConfig(rootDir),
    ]);
    await runOrchestrator({
      project: {
        rootDir,
        config,
        stacks: env.stacks,
        packageManager: env.packageManager,
        hasGit: env.hasGit,
      },
      collectors: [
        ...createCoreCollectors(),
        ...createBrowserCollectors(),
        ...createProCollectors(),
      ],
      tier: "T2",
      ci: false,
      persistState: true,
      trackRepair: true,
    });
    const state = await buildStatePayload(rootDir);
    sendJson(res, 200, { ...state, fixes });
    return;
  }

  if (method === "POST" && reqPath === "/api/interview") {
    try {
      const body = await readJsonBody(req);
      const result = await applyInterviewWizard(rootDir, body);
      sendJson(res, 200, result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      sendJson(res, 400, { error: message });
    }
    return;
  }

  if (method === "GET" && reqPath === "/api/certificate") {
    const latest = await readLatestScorecard(rootDir);
    if (!latest) {
      sendHtml(
        res,
        404,
        "<!doctype html><html><body><h1>No scorecard found yet. Run Check first.</h1></body></html>",
      );
      return;
    }
    sendHtml(res, 200, renderStudioCertificatePage(latest));
    return;
  }

  sendJson(res, 404, { error: `Not found: ${method} ${reqPath}` });
}
