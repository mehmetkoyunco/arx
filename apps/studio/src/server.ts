import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { detectEnvironment } from "@arx-hq/adapters";
import { createBrowserCollectors } from "@arx-hq/collectors-browser";
import { applySafeFixes, createCoreCollectors } from "@arx-hq/collectors-core";
import { createProCollectors } from "@arx-hq/collectors-pro";
import { TIERS, type Tier } from "@arx-hq/contracts";
import {
  loadArxConfig,
  loadRepairState,
  readLatestScorecard,
  readScorecardHistory,
  runOrchestrator,
} from "@arx-hq/core";
import { z } from "zod";
import { renderStudioCertificatePage } from "./certificate.js";
import {
  BodyTooLargeError,
  createMutationQueue,
  isAllowedRequest,
  isLoopbackHost,
  isMutatingRequest,
  readRequestBody,
} from "./http-boundary.js";
import { applyInterviewWizard } from "./interview.js";
import { renderStudioCockpitHtml } from "./ui-html.js";
import { buildStudioViewModel, STUDIO_HISTORY_LIMIT } from "./view-model.js";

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

async function buildStatePayload(rootDir: string) {
  const [env, config, scorecard, history, repairState] = await Promise.all([
    detectEnvironment(rootDir),
    loadArxConfig(rootDir),
    readLatestScorecard(rootDir),
    readScorecardHistory(rootDir, STUDIO_HISTORY_LIMIT),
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
  const host = options.host === "::1" ? "[::1]" : (options.host ?? "127.0.0.1");
  if (!isLoopbackHost(host)) {
    throw new Error("Studio can only listen on a loopback host.");
  }
  const requestedPort = options.port ?? 4310;
  const env = await detectEnvironment(options.rootDir);
  const enqueueMutation = createMutationQueue();

  const server = createServer((req, res) => {
    void (async () => {
      const { port } = server.address() as AddressInfo;
      if (!isAllowedRequest(req, port)) {
        res.setHeader("connection", "close");
        sendJson(res, 403, {
          error: "Forbidden Studio request origin or host.",
        });
        return;
      }
      const body = await readRequestBody(req);
      const handle = () =>
        handleStudioRequest(req, res, options.rootDir, env.projectName, body);
      await (isMutatingRequest(req) ? enqueueMutation(handle) : handle());
    })().catch((error: unknown) => {
      if (res.destroyed || res.writableEnded) {
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      if (error instanceof BodyTooLargeError) {
        res.setHeader("connection", "close");
        sendJson(res, 413, { error: message });
      } else {
        sendJson(res, 500, { error: message });
      }
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(requestedPort, host === "[::1]" ? "::1" : host, () =>
      resolve(),
    );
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
  rawBody: string,
): Promise<void> {
  const method = req.method ?? "GET";
  const { pathname: reqPath, searchParams } = new URL(
    req.url ?? "/",
    "http://127.0.0.1",
  );

  if (method === "GET" && reqPath === "/") {
    sendHtml(res, 200, renderStudioCockpitHtml(projectName));
    return;
  }

  if (method === "GET" && reqPath === "/api/state") {
    sendJson(res, 200, await buildStatePayload(rootDir));
    return;
  }

  if (method === "POST" && reqPath === "/api/check") {
    let body: { tier?: string } | null;
    try {
      body = rawBody ? (JSON.parse(rawBody) as { tier?: string } | null) : {};
    } catch (error) {
      sendJson(res, 400, {
        error: error instanceof Error ? error.message : "Invalid request JSON.",
      });
      return;
    }
    const tier: Tier =
      body?.tier && (TIERS as readonly string[]).includes(body.tier)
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
    const [env, config] = await Promise.all([
      detectEnvironment(rootDir),
      loadArxConfig(rootDir),
    ]);
    const fixes = await applySafeFixes(rootDir, {
      ignorePaths: config.ignorePaths,
    });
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
    let body: unknown;
    try {
      body = rawBody ? JSON.parse(rawBody) : {};
      const result = await applyInterviewWizard(rootDir, body);
      sendJson(res, 200, result);
    } catch (error) {
      if (error instanceof z.ZodError) {
        sendJson(res, 400, {
          error: "Invalid interview answers",
          fieldErrors: error.issues.map((issue) => {
            const field = issue.path[0];
            const value =
              typeof field === "string" && body && typeof body === "object"
                ? (body as Record<string, unknown>)[field]
                : undefined;
            return {
              field,
              code:
                value === undefined || value === "" ? "required" : issue.code,
              ...((issue.code === "too_small" || issue.code === "too_big") &&
              issue.origin === "string"
                ? {
                    limit:
                      issue.code === "too_small"
                        ? issue.minimum
                        : issue.maximum,
                  }
                : {}),
            };
          }),
        });
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      sendJson(res, 400, { error: message });
    }
    return;
  }

  if (method === "GET" && reqPath === "/api/certificate") {
    const latest = await readLatestScorecard(rootDir);
    const lang = searchParams.get("lang") === "tr" ? "tr" : "en";
    sendHtml(
      res,
      latest ? 200 : 404,
      renderStudioCertificatePage(latest, lang),
    );
    return;
  }

  sendJson(res, 404, { error: `Not found: ${method} ${reqPath}` });
}
