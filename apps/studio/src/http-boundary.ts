import type { IncomingMessage } from "node:http";

const LOOPBACK_HOSTS = ["127.0.0.1", "localhost", "[::1]"];
const MAX_BODY_BYTES = 1024 * 1024;
const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export class BodyTooLargeError extends Error {
  constructor() {
    super("Request body exceeds 1 MiB.");
  }
}

export function isLoopbackHost(host: string): boolean {
  return LOOPBACK_HOSTS.includes(host.toLowerCase());
}

export function isMutatingRequest(req: IncomingMessage): boolean {
  return MUTATING_METHODS.has(req.method ?? "");
}

export function isAllowedRequest(req: IncomingMessage, port: number): boolean {
  const [host, duplicate] = req.headersDistinct.host ?? [];
  if (!host || duplicate !== undefined) {
    return false;
  }
  const authority = host.toLowerCase();
  const allowed = LOOPBACK_HOSTS.some(
    (loopback) =>
      authority === `${loopback}:${port}` ||
      (port === 80 && authority === loopback),
  );
  if (!allowed) {
    return false;
  }

  const origins = req.headersDistinct.origin ?? [];
  const originAuthority =
    port === 80 ? authority.replace(/:80$/, "") : authority;
  return (
    origins.length === 0 ||
    (origins.length === 1 &&
      origins[0]?.toLowerCase() === `http://${originAuthority}`)
  );
}

export async function readRequestBody(req: IncomingMessage): Promise<string> {
  if (Number(req.headers["content-length"]) > MAX_BODY_BYTES) {
    throw new BodyTooLargeError();
  }

  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += buffer.length;
    if (bytes > MAX_BODY_BYTES) {
      throw new BodyTooLargeError();
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString("utf8").trim();
}

export function createMutationQueue() {
  let tail = Promise.resolve();
  return (mutate: () => Promise<void>): Promise<void> => {
    const current = tail.then(mutate);
    tail = current.then(
      () => undefined,
      () => undefined,
    );
    return current;
  };
}
