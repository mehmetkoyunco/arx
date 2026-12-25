import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";
import { ARX_VERSION, type CollectorPlugin } from "@arx-hq/contracts";
import { ARX_MCP_TOOLS, executeMcpTool } from "./tools.js";

const SUPPORTED_MCP_PROTOCOL_VERSIONS = [
  "2025-11-25",
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
] as const;

export const MCP_PROTOCOL_VERSION = SUPPORTED_MCP_PROTOCOL_VERSIONS[0];

export interface JsonRpcRequest {
  readonly jsonrpc?: string;
  readonly id?: string | number | null;
  readonly method: string;
  readonly params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  readonly jsonrpc: "2.0";
  readonly id: string | number | null;
  readonly result?: Record<string, unknown>;
  readonly error?: {
    readonly code: number;
    readonly message: string;
  };
}

export interface McpServerOptions {
  readonly rootDir: string;
  readonly input?: Readable;
  readonly output?: Writable;
  readonly extraCollectors?: readonly CollectorPlugin[];
}

export async function handleJsonRpcMessage(
  rawMessage: unknown,
  options: {
    readonly rootDir: string;
    readonly extraCollectors?: readonly CollectorPlugin[];
  },
): Promise<JsonRpcResponse | null> {
  if (
    typeof rawMessage !== "object" ||
    rawMessage === null ||
    Array.isArray(rawMessage)
  ) {
    return {
      jsonrpc: "2.0",
      id: null,
      error: { code: -32600, message: "Invalid JSON-RPC request object" },
    };
  }

  const req = rawMessage as JsonRpcRequest;
  const hasId = req.id !== undefined;
  const responseId = req.id ?? null;

  if (typeof req.method !== "string" || req.method.length === 0) {
    return {
      jsonrpc: "2.0",
      id: responseId,
      error: { code: -32600, message: "Missing JSON-RPC method" },
    };
  }

  if (req.method === "notifications/initialized" || !hasId) {
    return null;
  }

  if (req.method === "initialize") {
    const requestedVersion = req.params?.protocolVersion;
    const protocolVersion =
      SUPPORTED_MCP_PROTOCOL_VERSIONS.find(
        (version) => version === requestedVersion,
      ) ?? MCP_PROTOCOL_VERSION;
    return {
      jsonrpc: "2.0",
      id: responseId,
      result: {
        protocolVersion,
        capabilities: {
          tools: {},
        },
        serverInfo: {
          name: "arx-mcp",
          version: ARX_VERSION,
        },
      },
    };
  }

  if (req.method === "ping") {
    return {
      jsonrpc: "2.0",
      id: responseId,
      result: {},
    };
  }

  if (req.method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id: responseId,
      result: {
        tools: ARX_MCP_TOOLS,
      },
    };
  }

  if (req.method === "tools/call") {
    const params = req.params ?? {};
    const toolName = params.name;
    if (typeof toolName !== "string" || toolName.length === 0) {
      return {
        jsonrpc: "2.0",
        id: responseId,
        error: { code: -32602, message: "tools/call requires a tool name" },
      };
    }

    const execution = await executeMcpTool(toolName, params.arguments, {
      defaultRootDir: options.rootDir,
      ...(options.extraCollectors
        ? { extraCollectors: options.extraCollectors }
        : {}),
    });

    return {
      jsonrpc: "2.0",
      id: responseId,
      result: {
        content: [
          {
            type: "text",
            text: JSON.stringify(execution.data, null, 2),
          },
        ],
        structuredContent: execution.data,
        isError: execution.isError,
      },
    };
  }

  return {
    jsonrpc: "2.0",
    id: responseId,
    error: { code: -32601, message: `Method not found: ${req.method}` },
  };
}

export async function runStdioMcpServer(
  options: McpServerOptions,
): Promise<void> {
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const rl = createInterface({ input, crlfDelay: Number.POSITIVE_INFINITY });

  for await (const rawLine of rl) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      continue;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      const parseErr: JsonRpcResponse = {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error: invalid JSON" },
      };
      output.write(`${JSON.stringify(parseErr)}\n`);
      continue;
    }

    const response = await handleJsonRpcMessage(parsed, {
      rootDir: options.rootDir,
      ...(options.extraCollectors
        ? { extraCollectors: options.extraCollectors }
        : {}),
    });

    if (response !== null) {
      output.write(`${JSON.stringify(response)}\n`);
    }
  }
}
