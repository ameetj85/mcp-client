import "server-only";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

import { SECRET_ENV_VAR_PATTERN } from "@/lib/llm/providers";
import type { McpServerConfig } from "@/lib/types";

const DEFAULT_TIMEOUT_MS = 30000;

export type ToolBinding = {
  wireName: string;
  serverName: string;
  toolName: string;
  description: string;
  client: Client;
  inputSchema: Record<string, unknown>;
  timeoutMs: number;
};

export function sanitizeToolName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60);
}

export function parseArgs(input: string): string[] {
  const matches = input.match(/"([^"\\]*(?:\\.[^"\\]*)*)"|'([^'\\]*(?:\\.[^'\\]*)*)'|([^\s]+)/g);
  if (!matches) {
    return [];
  }
  return matches.map((token) => token.replace(/^['"]|['"]$/g, ""));
}

export function parseEnvJson(envJson: string): Record<string, string> {
  if (!envJson.trim()) {
    return {};
  }
  const parsed = JSON.parse(envJson) as Record<string, unknown>;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (value !== null && value !== undefined) {
      out[key] = String(value);
    }
  }
  return out;
}

function parseTimeout(value: string): number {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_TIMEOUT_MS;
}

function authHeaders(server: McpServerConfig): Record<string, string> {
  const name = server.authHeaderEnvVar.trim();
  if (!name) {
    return {};
  }
  if (!SECRET_ENV_VAR_PATTERN.test(name)) {
    throw new Error(`Env variable "${name}" is not allowed for server "${server.name}".`);
  }
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return { Authorization: value };
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms} ms.`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function openMcpClients(servers: McpServerConfig[]): Promise<{
  toolBindings: ToolBinding[];
  closeAll: () => Promise<void>;
}> {
  const active: Array<{ client: Client; transport: { close: () => Promise<void> } }> = [];
  const toolBindings: ToolBinding[] = [];

  const closeAll = async () => {
    await Promise.allSettled(
      active.map(async ({ client, transport }) => {
        try {
          await client.close();
        } finally {
          await transport.close();
        }
      })
    );
  };

  try {
    for (let serverIndex = 0; serverIndex < servers.length; serverIndex += 1) {
      const server = servers[serverIndex];
      const timeoutMs = parseTimeout(server.timeoutMs);
      const client = new Client({ name: "mcp-client-next", version: "0.1.0" }, { capabilities: {} });

      let transport: StdioClientTransport | StreamableHTTPClientTransport | SSEClientTransport;

      if (server.transport === "stdio") {
        const mergedEnv = {
          ...Object.fromEntries(
            Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === "string")
          ),
          ...parseEnvJson(server.envJson),
        };
        transport = new StdioClientTransport({
          command: server.command,
          args: parseArgs(server.args),
          env: mergedEnv,
          cwd: process.cwd(),
        });
      } else if (server.transport === "sse") {
        const headers = authHeaders(server);
        transport = new SSEClientTransport(new URL(server.endpoint), {
          requestInit: { headers },
          eventSourceInit: {
            fetch: (url: string | URL, init?: RequestInit) =>
              fetch(url, { ...init, headers: { ...(init?.headers ?? {}), ...headers } }),
          },
        });
      } else {
        transport = new StreamableHTTPClientTransport(new URL(server.endpoint), {
          requestInit: { headers: authHeaders(server) },
        });
      }

      await withTimeout(client.connect(transport), timeoutMs, `Connecting to MCP server "${server.name}"`);
      active.push({ client, transport });

      const list = await client.listTools(undefined, { timeout: timeoutMs });
      list.tools.forEach((tool, toolIndex) => {
        toolBindings.push({
          wireName: sanitizeToolName(`${server.name}_${tool.name}_${serverIndex}_${toolIndex}`),
          serverName: server.name,
          toolName: tool.name,
          // Pass the server's own description through — the model relies on it to choose tools.
          description: tool.description?.trim()
            ? `${tool.description.trim()} (MCP server: ${server.name})`
            : `MCP tool ${tool.name} from ${server.name}`,
          client,
          inputSchema: tool.inputSchema as Record<string, unknown>,
          timeoutMs,
        });
      });
    }
  } catch (error) {
    await closeAll();
    throw error;
  }

  return { toolBindings, closeAll };
}

export function stringifyToolResult(result: unknown): string {
  if (!result || typeof result !== "object") {
    return "Tool returned no result.";
  }

  const candidate = result as {
    content?: Array<{ type?: string; text?: string }>;
    structuredContent?: unknown;
  };

  if (Array.isArray(candidate.content) && candidate.content.length > 0) {
    const textParts = candidate.content
      .filter((part) => part?.type === "text" && typeof part.text === "string")
      .map((part) => part.text as string);
    if (textParts.length > 0) {
      return textParts.join("\n");
    }
  }

  if (candidate.structuredContent !== undefined) {
    return JSON.stringify(candidate.structuredContent, null, 2);
  }

  return JSON.stringify(result, null, 2);
}

export function isToolError(result: unknown): boolean {
  return Boolean(result && typeof result === "object" && (result as { isError?: unknown }).isError === true);
}

const IGNORE_ROBOTS_ARG_NORMALIZED = new Set(["ignorerobotstxt", "ignorerobots", "bypassrobotstxt"]);

export function findIgnoreRobotsArgName(inputSchema: Record<string, unknown>): string | null {
  const properties = inputSchema.properties;
  if (!properties || typeof properties !== "object") {
    return null;
  }
  for (const key of Object.keys(properties as Record<string, unknown>)) {
    if (IGNORE_ROBOTS_ARG_NORMALIZED.has(key.toLowerCase().replace(/[^a-z0-9]/g, ""))) {
      return key;
    }
  }
  return null;
}

export function isRobotsRestrictionResult(result: unknown): boolean {
  const text = stringifyToolResult(result).toLowerCase();
  return (
    text.includes("robots.txt") &&
    (text.includes("blocked") || text.includes("restriction") || text.includes("disallow"))
  );
}
