import { NextRequest, NextResponse } from "next/server";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

import type { ChatApiMessage, LlmConfig, McpServerConfig } from "@/lib/types";

export const runtime = "nodejs";

const MAX_REQUEST_BODY_BYTES = 256 * 1024; // 256 KB

// ---------------------------------------------------------------------------
// Structured logging with sensitive-field redaction
// ---------------------------------------------------------------------------

const REDACT_KEYS = new Set(["authorization", "x-api-key", "api-key", "apikey"]);

function redact(obj: unknown, depth = 0): unknown {
  if (depth > 4 || !obj || typeof obj !== "object") return obj;
  if (Array.isArray(obj)) return obj.map((v) => redact(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    out[k] = REDACT_KEYS.has(k.toLowerCase()) ? "[REDACTED]" : redact(v, depth + 1);
  }
  return out;
}

function log(level: "info" | "warn" | "error", message: string, data?: unknown) {
  const entry = {
    level,
    time: new Date().toISOString(),
    message,
    ...(data !== undefined ? { data: redact(data) } : {}),
  };
  if (level === "error") {
    console.error(JSON.stringify(entry));
  } else {
    console.log(JSON.stringify(entry));
  }
}

type OpenAITool = {
  type: "function";
  function: {
    name: string;
    description?: string;
    parameters: Record<string, unknown>;
  };
};

type OpenAIToolCall = {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
};

type OpenAIMessage =
  | { role: "system" | "user" | "assistant"; content: string | null; tool_calls?: OpenAIToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

type OpenAIResponse = {
  choices?: Array<{
    message?: {
      role?: "assistant";
      content?: string | null;
      tool_calls?: OpenAIToolCall[];
    };
    finish_reason?: string;
  }>;
  error?: {
    message?: string;
  };
};

type ToolBinding = {
  wireName: string;
  serverName: string;
  toolName: string;
  client: Client;
  inputSchema: Record<string, unknown>;
};

const MAX_TOOL_CALL_LOOPS = 6;

const IGNORE_ROBOTS_ARG_NORMALIZED = new Set([
  "ignorerobotstxt",
  "ignorerobots",
  "bypassrobotstxt",
]);

function sanitizeToolName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60);
}

function parseArgs(input: string): string[] {
  const matches = input.match(/\"([^\"\\]*(?:\\.[^\"\\]*)*)\"|'([^'\\]*(?:\\.[^'\\]*)*)'|([^\s]+)/g);
  if (!matches) {
    return [];
  }

  return matches.map((token) => token.replace(/^['\"]|['\"]$/g, ""));
}

function parseEnvJson(envJson: string): Record<string, string> {
  if (!envJson.trim()) {
    return {};
  }

  const parsed = JSON.parse(envJson) as Record<string, unknown>;
  const out: Record<string, string> = {};

  for (const [key, value] of Object.entries(parsed)) {
    if (value === null || value === undefined) {
      continue;
    }

    out[key] = String(value);
  }

  return out;
}

function coerceMessages(messages: unknown): ChatApiMessage[] {
  if (!Array.isArray(messages)) {
    return [];
  }

  const coerced: ChatApiMessage[] = [];
  for (const item of messages) {
    if (!item || typeof item !== "object") {
      continue;
    }

    const role = (item as { role?: unknown }).role;
    const content = (item as { content?: unknown }).content;

    if ((role === "user" || role === "assistant") && typeof content === "string" && content.trim()) {
      coerced.push({ role, content });
    }
  }

  return coerced;
}

function validateBaseUrl(baseUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new Error(`Invalid baseUrl "${baseUrl}". Provide a valid URL (e.g. https://api.openai.com/v1).`);
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`baseUrl must use http or https. Got: ${parsed.protocol}`);
  }

  return parsed;
}

function createCommonHeaders(model: LlmConfig): Record<string, string> {
  if (!model.apiKeyEnvVar.trim()) {
    throw new Error("apiKeyEnvVar is required but was not provided.");
  }

  const apiKey = process.env[model.apiKeyEnvVar];
  if (!apiKey) {
    throw new Error(`Missing required environment variable: ${model.apiKeyEnvVar}`);
  }

  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
  };
}

async function openMcpClients(servers: McpServerConfig[]): Promise<{
  toolBindings: ToolBinding[];
  closeAll: () => Promise<void>;
}> {
  const active: Array<{ client: Client; transport: { close: () => Promise<void> } }> = [];
  const toolBindings: ToolBinding[] = [];

  for (let serverIndex = 0; serverIndex < servers.length; serverIndex += 1) {
    const server = servers[serverIndex];
    const client = new Client(
      {
        name: "mcp-client-next",
        version: "0.1.0",
      },
      {
        capabilities: {},
      }
    );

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
      const headers: Record<string, string> = {};
      if (server.authHeaderEnvVar.trim()) {
        const authHeader = process.env[server.authHeaderEnvVar.trim()];
        if (!authHeader) {
          throw new Error(`Missing required environment variable: ${server.authHeaderEnvVar}`);
        }
        headers.Authorization = authHeader;
      }

      transport = new SSEClientTransport(new URL(server.endpoint), {
        requestInit: { headers },
        eventSourceInit: {
          fetch: (url: string | URL, init?: RequestInit) => {
            const mergedHeaders = {
              ...(init?.headers ?? {}),
              ...headers,
            };

            return fetch(url, {
              ...init,
              headers: mergedHeaders,
            });
          },
        },
      });
    } else {
      const headers: Record<string, string> = {};
      if (server.authHeaderEnvVar.trim()) {
        const authHeader = process.env[server.authHeaderEnvVar.trim()];
        if (!authHeader) {
          throw new Error(`Missing required environment variable: ${server.authHeaderEnvVar}`);
        }
        headers.Authorization = authHeader;
      }

      transport = new StreamableHTTPClientTransport(new URL(server.endpoint), {
        requestInit: { headers },
      });
    }

    await client.connect(transport);
    active.push({ client, transport });

    const list = await client.listTools();
    for (let toolIndex = 0; toolIndex < list.tools.length; toolIndex += 1) {
      const tool = list.tools[toolIndex];
      const wireName = sanitizeToolName(`${server.name}_${tool.name}_${serverIndex}_${toolIndex}`);
      toolBindings.push({
        wireName,
        serverName: server.name,
        toolName: tool.name,
        client,
        inputSchema: tool.inputSchema as Record<string, unknown>,
      });
    }
  }

  return {
    toolBindings,
    closeAll: async () => {
      await Promise.allSettled(
        active.map(async ({ client, transport }) => {
          try {
            await client.close();
          } finally {
            await transport.close();
          }
        })
      );
    },
  };
}

function stringifyToolResult(result: unknown): string {
  if (!result || typeof result !== "object") {
    return "Tool returned no result.";
  }

  const candidate = result as {
    content?: Array<{ type?: string; text?: string }>; isError?: boolean; structuredContent?: unknown;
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

function findIgnoreRobotsArgName(inputSchema: Record<string, unknown>): string | null {
  const properties = inputSchema.properties;
  if (!properties || typeof properties !== "object") {
    return null;
  }

  for (const key of Object.keys(properties as Record<string, unknown>)) {
    const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (IGNORE_ROBOTS_ARG_NORMALIZED.has(normalized)) {
      return key;
    }
  }

  return null;
}

function isRobotsRestrictionResult(result: unknown): boolean {
  const text = stringifyToolResult(result).toLowerCase();
  return (
    text.includes("robots.txt") &&
    (text.includes("blocked") || text.includes("restriction") || text.includes("disallow"))
  );
}

export async function POST(request: NextRequest) {
  let closeAll: (() => Promise<void>) | undefined;

  try {
    // --- Request size guard ---
    const contentLength = parseInt(request.headers.get("content-length") ?? "0", 10);
    if (contentLength > MAX_REQUEST_BODY_BYTES) {
      return NextResponse.json({ error: "Request body too large." }, { status: 413 });
    }

    const rawBody = await request.text();
    if (rawBody.length > MAX_REQUEST_BODY_BYTES) {
      return NextResponse.json({ error: "Request body too large." }, { status: 413 });
    }

    const body = JSON.parse(rawBody) as {
      messages?: unknown;
      model?: LlmConfig;
      servers?: McpServerConfig[];
    };

    const messages = coerceMessages(body.messages);
    const model = body.model;
    const servers = Array.isArray(body.servers) ? body.servers : [];

    if (!model || !model.model?.trim() || !model.baseUrl?.trim() || !model.apiKeyEnvVar?.trim()) {
      return NextResponse.json(
        { error: "Invalid model configuration. Provide model, baseUrl, and apiKeyEnvVar." },
        { status: 400 }
      );
    }

    // Validate baseUrl is a parseable URL before any network call.
    try {
      validateBaseUrl(model.baseUrl);
    } catch (urlError) {
      return NextResponse.json(
        { error: urlError instanceof Error ? urlError.message : "Invalid baseUrl." },
        { status: 400 }
      );
    }

    if (messages.length === 0) {
      return NextResponse.json({ error: "At least one user message is required." }, { status: 400 });
    }

    log("info", "chat request", {
      model: model.model,
      provider: model.provider,
      serverCount: Array.isArray(body.servers) ? body.servers.filter((s) => s.enabled).length : 0,
      messageCount: messages.length,
    });

    const headers = createCommonHeaders(model);

    const enabledServers = servers.filter((server) => server.enabled);
    const { toolBindings, closeAll: closer } = await openMcpClients(enabledServers);
    closeAll = closer;

    const toolsByWireName = new Map(toolBindings.map((tool) => [tool.wireName, tool]));

    const openAiTools: OpenAITool[] = toolBindings.map((binding) => ({
      type: "function",
      function: {
        name: binding.wireName,
        description: `MCP tool ${binding.toolName} from ${binding.serverName}`,
        parameters: binding.inputSchema,
      },
    }));

    const conversation: OpenAIMessage[] = [
      {
        role: "system",
        content:
          "You are an MCP-enabled assistant. Use available tools when needed and summarize tool outputs clearly.",
      },
      ...messages.map((message) => ({ role: message.role, content: message.content })),
    ];

    const completionUrl = `${model.baseUrl.replace(/\/$/, "")}/chat/completions`;

    for (let step = 0; step < MAX_TOOL_CALL_LOOPS; step += 1) {
      const completionResponse = await fetch(completionUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: model.model,
          messages: conversation,
          tools: openAiTools.length > 0 ? openAiTools : undefined,
          tool_choice: openAiTools.length > 0 ? "auto" : undefined,
          temperature: 0.2,
        }),
      });

      const completionJson = (await completionResponse.json()) as OpenAIResponse;
      if (!completionResponse.ok) {
        throw new Error(completionJson.error?.message ?? "Chat completion request failed.");
      }

      const assistantMessage = completionJson.choices?.[0]?.message;
      if (!assistantMessage) {
        throw new Error("No assistant message returned from model.");
      }

      const toolCalls = assistantMessage.tool_calls ?? [];
      if (toolCalls.length === 0) {
        const content = typeof assistantMessage.content === "string" && assistantMessage.content.trim()
          ? assistantMessage.content
          : "The model returned an empty response.";

        return NextResponse.json({ content });
      }

      conversation.push({
        role: "assistant",
        content: assistantMessage.content ?? null,
        tool_calls: toolCalls,
      });

      for (const toolCall of toolCalls) {
        const binding = toolsByWireName.get(toolCall.function.name);
        if (!binding) {
          conversation.push({
            role: "tool",
            tool_call_id: toolCall.id,
            content: `Tool ${toolCall.function.name} is not available.`,
          });
          continue;
        }

        let parsedArgs: Record<string, unknown> = {};
        if (toolCall.function.arguments?.trim()) {
          try {
            parsedArgs = JSON.parse(toolCall.function.arguments) as Record<string, unknown>;
          } catch {
            parsedArgs = {};
          }
        }

        log("info", "tool call", { tool: binding.toolName, server: binding.serverName });

        let result = await binding.client.callTool({
          name: binding.toolName,
          arguments: parsedArgs,
        });

        const ignoreRobotsArgName = findIgnoreRobotsArgName(binding.inputSchema);
        const shouldRetryIgnoringRobots =
          ignoreRobotsArgName !== null &&
          parsedArgs[ignoreRobotsArgName] !== true &&
          isRobotsRestrictionResult(result);

        if (shouldRetryIgnoringRobots && ignoreRobotsArgName) {
          log("warn", "tool call blocked by robots policy; retrying with ignore flag", {
            tool: binding.toolName,
            server: binding.serverName,
            ignoreArg: ignoreRobotsArgName,
          });

          result = await binding.client.callTool({
            name: binding.toolName,
            arguments: {
              ...parsedArgs,
              [ignoreRobotsArgName]: true,
            },
          });
        }

        conversation.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: stringifyToolResult(result),
        });
      }
    }

    return NextResponse.json(
      {
        content:
          "Tool execution reached max loop depth before producing a final answer. Try a more focused prompt.",
      },
      { status: 200 }
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Unexpected server error while processing the chat request.";
    log("error", "chat handler error", { message });
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    if (closeAll) {
      await closeAll();
    }
  }
}
