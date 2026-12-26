import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import {
  type ARX_MCP_TOOLS,
  computeNextAdrNumber,
  handleJsonRpcMessage,
  runStdioMcpServer,
} from "../src/index.js";

describe("@arx-hq/mcp local stdio MCP server", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("handles initialize, ping, tools/list, and unknown methods per JSON-RPC 2.0", async () => {
    const initResp = await handleJsonRpcMessage(
      { jsonrpc: "2.0", id: 1, method: "initialize", params: {} },
      { rootDir: process.cwd() },
    );
    expect(initResp?.result?.protocolVersion).toBe("2025-11-25");

    const notif = await handleJsonRpcMessage(
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { rootDir: process.cwd() },
    );
    expect(notif).toBeNull();

    const listResp = await handleJsonRpcMessage(
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      { rootDir: process.cwd() },
    );
    const tools = listResp?.result?.tools as typeof ARX_MCP_TOOLS;
    expect(tools.map((t) => t.name)).toEqual([
      "arx_run_gate",
      "arx_get_memory",
      "arx_record_decision",
      "arx_scorecard_summary",
    ]);

    const missing = await handleJsonRpcMessage(
      { jsonrpc: "2.0", id: 3, method: "does/notExist" },
      { rootDir: process.cwd() },
    );
    expect(missing?.error?.code).toBe(-32601);
  });

  it.each([
    ["2025-11-25", "2025-11-25"],
    ["2025-06-18", "2025-06-18"],
    ["2025-03-26", "2025-03-26"],
    ["2024-11-05", "2024-11-05"],
    ["2099-01-01", "2025-11-25"],
  ])("negotiates protocol version %s as %s", async (requested, expected) => {
    const response = await handleJsonRpcMessage(
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: requested },
      },
      { rootDir: process.cwd() },
    );
    expect(response).toMatchObject({
      jsonrpc: "2.0",
      id: 1,
      result: { protocolVersion: expected },
    });
    expect(response?.error).toBeUndefined();
  });

  it("executes all 4 arx_* tools end-to-end over stdio streams", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "arx-mcp-"));
    tempDirs.push(dir);

    await mkdir(path.join(dir, "docs"), { recursive: true });
    await mkdir(path.join(dir, "src"), { recursive: true });
    await writeFile(path.join(dir, "AGENTS.md"), "# Rules\n", "utf8");
    await writeFile(path.join(dir, "docs/STATUS.md"), "# Status\n", "utf8");
    await writeFile(
      path.join(dir, "docs/DECISIONS.md"),
      "# Decisions\n\n## ADR-001: Initial\n",
      "utf8",
    );
    await writeFile(
      path.join(dir, "package.json"),
      JSON.stringify({ name: "mcp-demo", type: "module" }),
      "utf8",
    );
    await writeFile(
      path.join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { strict: true, noEmit: true, target: "ES2022" },
        include: ["src"],
      }),
      "utf8",
    );
    await writeFile(
      path.join(dir, "src/index.ts"),
      "export const ready = true;\n",
      "utf8",
    );

    expect(computeNextAdrNumber("## ADR-001: A\n## ADR-004: B\n")).toBe(5);

    const input = new PassThrough();
    const output = new PassThrough();
    const lines: string[] = [];
    output.on("data", (chunk: Buffer) => {
      lines.push(chunk.toString("utf8"));
    });

    const serverPromise = runStdioMcpServer({
      rootDir: dir,
      input,
      output,
    });

    const requests = [
      {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "arx_get_memory", arguments: { cwd: dir } },
      },
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "arx_record_decision",
          arguments: {
            cwd: dir,
            title: "Use Zod at API Boundary",
            context: "External input needs strict runtime validation.",
            decision: "Validate all incoming JSON with Zod schemas.",
            consequences: "Predictable 400 responses and strong types.",
            date: "2026-11-28",
          },
        },
      },
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "arx_run_gate",
          arguments: { cwd: dir, tier: "T1", profile: "cli" },
        },
      },
      {
        jsonrpc: "2.0",
        id: 4,
        method: "tools/call",
        params: { name: "arx_scorecard_summary", arguments: { cwd: dir } },
      },
    ];

    for (const req of requests) {
      input.write(`${JSON.stringify(req)}\n`);
    }
    input.end();
    await serverPromise;

    const responses = lines
      .join("")
      .trim()
      .split("\n")
      .map(
        (line) =>
          JSON.parse(line) as {
            id: number;
            result: {
              isError: boolean;
              structuredContent: Record<string, unknown>;
            };
          },
      );

    expect(responses).toHaveLength(4);
    expect(responses.every((r) => r.result.isError === false)).toBe(true);

    const adrResult = responses[1]?.result.structuredContent;
    expect(adrResult?.adrId).toBe("ADR-002");

    const decisionsOnDisk = await readFile(
      path.join(dir, "docs/DECISIONS.md"),
      "utf8",
    );
    expect(decisionsOnDisk).toContain("## ADR-001: Initial");
    expect(decisionsOnDisk).toContain("## ADR-002: Use Zod at API Boundary");

    const gateResult = responses[2]?.result.structuredContent;
    expect(gateResult?.status).toBe("green");
    expect(gateResult?.blocked).toBe(false);

    const summaryResult = responses[3]?.result.structuredContent;
    expect(summaryResult?.exists).toBe(true);
    expect(summaryResult?.overallScore).toBe(100);
  });
});
