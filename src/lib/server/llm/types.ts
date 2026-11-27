import "server-only";

import type { ChatApiMessage } from "@/lib/types";

/** Provider-neutral tool definition (an MCP tool, already given a wire-safe name). */
export type NeutralTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export type ToolCall = {
  id: string;
  name: string;
  input: Record<string, unknown>;
};

export type ToolResult = {
  id: string;
  content: string;
  isError?: boolean;
};

export type TurnStop = "done" | "tool_use" | "refusal" | "length";

export type TurnResult = {
  text: string;
  toolCalls: ToolCall[];
  stop: TurnStop;
};

/**
 * One conversation with a model. Each adapter keeps its own native message
 * history so nothing is lost in translation (e.g. Anthropic thinking and
 * fallback blocks must be sent back unchanged).
 */
export interface LlmSession {
  /** Runs one model turn over the current history and appends the assistant turn to it. */
  next(): Promise<TurnResult>;
  /** Appends results for every tool call from the previous turn. */
  addToolResults(results: ToolResult[]): void;
}

export type StartOptions = {
  system: string;
  messages: ChatApiMessage[];
  tools: NeutralTool[];
  signal?: AbortSignal;
};

export interface LlmAdapter {
  start(options: StartOptions): LlmSession;
  /** Lists model IDs available to the configured credentials. */
  listModels(signal?: AbortSignal): Promise<string[]>;
  /** Cheapest call that proves the endpoint + credentials work. */
  ping(signal?: AbortSignal): Promise<string[]>;
}
