import "server-only";

import type { LlmConfig } from "@/lib/types";
import type { LlmAdapter, LlmSession, StartOptions, ToolCall, TurnResult } from "./types";

type OpenAITool = {
  type: "function";
  function: { name: string; description?: string; parameters: Record<string, unknown> };
};

type OpenAIToolCall = {
  id: string;
  type: "function";
  function: { name: string; arguments: string };
};

type OpenAIMessage =
  | { role: "system" | "user" | "assistant"; content: string | null; tool_calls?: OpenAIToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };

type OpenAIResponse = {
  choices?: Array<{
    message?: { role?: "assistant"; content?: string | null; tool_calls?: OpenAIToolCall[] };
    finish_reason?: string;
  }>;
  error?: { message?: string } | string;
};

const DEFAULT_AZURE_API_VERSION = "2024-10-21";

function errorMessage(json: unknown, status: number): string {
  const err = (json as OpenAIResponse | null)?.error;
  const detail = typeof err === "string" ? err : err?.message;
  return `Provider returned HTTP ${status}${detail ? `: ${detail}` : ""}`;
}

/** fetch() with a readable error when the endpoint can't be reached at all. */
async function request(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")) {
      throw error;
    }
    const origin = (() => {
      try {
        return new URL(url).origin;
      } catch {
        return url;
      }
    })();
    const rawCause = error instanceof Error ? (error.cause as { code?: unknown; message?: unknown } | undefined) : undefined;
    const causeText = [rawCause?.code, rawCause?.message].find((v) => typeof v === "string" && v.trim());
    const cause = causeText ? ` (${causeText})` : "";
    throw new Error(`Could not connect to ${origin}${cause}. Is the server running and the base URL correct?`);
  }
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    return { error: text.slice(0, 500) };
  }
}

/**
 * Adapter for the OpenAI Chat Completions protocol. Covers OpenAI, Azure OpenAI
 * (`azure` = true) and every OpenAI-compatible server (OpenRouter, Gemini, Groq,
 * Ollama, LM Studio, vLLM, ...).
 */
export function createOpenAiAdapter(
  config: LlmConfig,
  apiKey: string | null,
  baseUrl: string,
  options: { azure: boolean; supportsTemperature: boolean }
): LlmAdapter {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (apiKey) {
    if (options.azure) {
      headers["api-key"] = apiKey;
    } else {
      headers.Authorization = `Bearer ${apiKey}`;
    }
  }

  const apiVersion = config.apiVersion?.trim() || DEFAULT_AZURE_API_VERSION;
  const completionUrl = options.azure
    ? `${baseUrl}/openai/deployments/${encodeURIComponent(config.model)}/chat/completions?api-version=${encodeURIComponent(apiVersion)}`
    : `${baseUrl}/chat/completions`;

  async function complete(body: Record<string, unknown>, signal?: AbortSignal): Promise<OpenAIResponse> {
    const response = await request(completionUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal,
    });
    const json = await readJson(response);
    if (!response.ok) {
      throw new Error(errorMessage(json, response.status));
    }
    return json as OpenAIResponse;
  }

  async function listModels(signal?: AbortSignal): Promise<string[]> {
    if (options.azure) {
      return [];
    }
    const response = await request(`${baseUrl}/models`, { headers, signal });
    const json = await readJson(response);
    if (!response.ok) {
      throw new Error(errorMessage(json, response.status));
    }
    const data = (json as { data?: Array<{ id?: unknown }> }).data;
    return Array.isArray(data)
      ? data.map((m) => m.id).filter((id): id is string => typeof id === "string").sort()
      : [];
  }

  return {
    listModels,
    async ping(signal) {
      if (!options.azure) {
        return listModels(signal);
      }
      // Azure has no per-deployment model list; send a 1-token request to the deployment.
      await complete({ messages: [{ role: "user", content: "ping" }], max_tokens: 1 }, signal);
      return [config.model];
    },
    start(startOptions: StartOptions): LlmSession {
      const conversation: OpenAIMessage[] = [
        { role: "system", content: startOptions.system },
        ...startOptions.messages.map((m) => ({ role: m.role, content: m.content })),
      ];

      const tools: OpenAITool[] = startOptions.tools.map((tool) => ({
        type: "function",
        function: { name: tool.name, description: tool.description, parameters: tool.inputSchema },
      }));

      return {
        async next(): Promise<TurnResult> {
          const json = await complete(
            {
              ...(options.azure ? {} : { model: config.model }),
              messages: conversation,
              ...(tools.length > 0 ? { tools, tool_choice: "auto" } : {}),
              ...(options.supportsTemperature && typeof config.temperature === "number"
                ? { temperature: config.temperature }
                : {}),
              ...(config.maxTokens ? { max_tokens: config.maxTokens } : {}),
            },
            startOptions.signal
          );

          const choice = json.choices?.[0];
          const message = choice?.message;
          if (!message) {
            throw new Error("No assistant message returned from model.");
          }

          const rawCalls = message.tool_calls ?? [];
          conversation.push({
            role: "assistant",
            content: message.content ?? null,
            ...(rawCalls.length > 0 ? { tool_calls: rawCalls } : {}),
          });

          const text = typeof message.content === "string" ? message.content.trim() : "";

          if (choice?.finish_reason === "length" && rawCalls.length > 0) {
            return { text, toolCalls: [], stop: "length" };
          }

          const toolCalls: ToolCall[] = rawCalls.map((call) => {
            let input: Record<string, unknown> = {};
            if (call.function.arguments?.trim()) {
              try {
                input = JSON.parse(call.function.arguments) as Record<string, unknown>;
              } catch {
                input = {};
              }
            }
            return { id: call.id, name: call.function.name, input };
          });

          if (toolCalls.length > 0) {
            return { text, toolCalls, stop: "tool_use" };
          }
          return { text, toolCalls: [], stop: choice?.finish_reason === "length" ? "length" : "done" };
        },

        addToolResults(results) {
          for (const result of results) {
            conversation.push({
              role: "tool",
              tool_call_id: result.id,
              content: result.isError ? `Error: ${result.content}` : result.content,
            });
          }
        },
      };
    },
  };
}
