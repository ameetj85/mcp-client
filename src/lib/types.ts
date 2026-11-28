import type { ProviderId } from "@/lib/llm/providers";

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  modelName: string;
  /** ISO 8601 timestamp. */
  createdAt: string;
  /** Error notices are shown in the chat but never sent back to the model. */
  isError?: boolean;
};

/** A saved chat (stored in the browser's localStorage). */
export type Conversation = {
  id: string;
  title: string;
  /** ISO 8601 timestamps. */
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
};

export type EffortLevel = "low" | "medium" | "high" | "xhigh" | "max";

export type LlmConfig = {
  id: string;
  label: string;
  provider: ProviderId;
  /** Model ID (or deployment name for Azure OpenAI). */
  model: string;
  /** Name of the server-side env var holding the API key. Empty = no key (e.g. local Ollama). */
  apiKeyEnvVar: string;
  /** Empty = the provider preset's default base URL. */
  baseUrl: string;
  isDefault: boolean;
  /** Azure OpenAI only. */
  apiVersion?: string;
  /** Anthropic only: output_config.effort. Empty/undefined = model default. */
  effort?: EffortLevel | "";
  /** OpenAI-protocol only. Undefined/null = provider default (omitted from the request). */
  temperature?: number | null;
  /** Undefined = adapter default. */
  maxTokens?: number | null;
  /** Overrides the built-in system prompt when non-empty. */
  systemPrompt?: string;
};

export type McpServerConfig = {
  id: string;
  name: string;
  transport: "stdio" | "sse" | "http";
  command: string;
  args: string;
  endpoint: string;
  authHeaderEnvVar: string;
  envJson: string;
  timeoutMs: string;
  enabled: boolean;
};

export type ChatApiMessage = {
  role: "user" | "assistant";
  content: string;
};

export type AppConfig = {
  models: LlmConfig[];
  servers: McpServerConfig[];
};

/**
 * Progress events streamed by POST /api/chat as NDJSON (one JSON object per line).
 * The stream always ends with exactly one `done` or `error` event.
 */
export type ChatStreamEvent =
  /** Connecting to the enabled MCP servers. */
  | { type: "connecting"; serverCount: number }
  /** The model is working on its next turn (`step` counts from 1). */
  | { type: "thinking"; step: number }
  | { type: "tool_start"; id: string; server: string; tool: string }
  | { type: "tool_end"; id: string; ok: boolean; ms: number }
  | { type: "done"; content: string }
  | { type: "error"; error: string };

/** One pickable model in the composer: a model ID run on a saved config's connection. */
export type ModelChoice = {
  /** The saved LlmConfig whose connection (provider, URL, key) and settings are used. */
  configId: string;
  /** Model ID sent to the provider. */
  model: string;
};

/** A provider connection's models, from GET /api/llm/models. */
export type ModelCatalogGroup = {
  /** Stable key for the connection (provider + base URL + key env var). */
  key: string;
  label: string;
  models: ModelChoice[];
  /** Set when the live list couldn't be loaded; `models` then holds only the saved configs' models. */
  error?: string;
};

/** Result of POST /api/llm/probe. */
export type ProbeResult = {
  ok: boolean;
  latencyMs: number;
  models: string[];
  error?: string;
};
