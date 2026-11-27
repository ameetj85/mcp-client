import "server-only";

import Anthropic from "@anthropic-ai/sdk";

import type { LlmConfig } from "@/lib/types";
import type { LlmAdapter, LlmSession, StartOptions, ToolCall, TurnResult } from "./types";

const DEFAULT_MAX_TOKENS = 64000;

/**
 * Models that accept the server-side refusal fallback (`fallbacks: "default"`).
 * When Claude's safety classifiers decline a request, the API re-runs it on a
 * suitable fallback model inside the same call.
 */
const FALLBACK_MODELS = new Set([
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-sonnet-5-5",
  "claude-fable-5-2",
  "claude-fable-5-1",
]);
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

export function describeAnthropicError(error: unknown, apiKeyEnvVar: string): Error {
  if (error instanceof Anthropic.AuthenticationError) {
    return new Error(`Anthropic rejected the API key in ${apiKeyEnvVar} (401). Check the key's value.`);
  }
  if (error instanceof Anthropic.PermissionDeniedError) {
    return new Error(`Anthropic denied access (403): ${error.message}`);
  }
  if (error instanceof Anthropic.NotFoundError) {
    return new Error(`Anthropic returned 404 — check the model ID. ${error.message}`);
  }
  if (error instanceof Anthropic.RateLimitError) {
    return new Error("Anthropic rate limit reached (429). Try again shortly.");
  }
  if (error instanceof Anthropic.BadRequestError) {
    return new Error(`Anthropic rejected the request (400): ${error.message}`);
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return new Error(`Could not reach Anthropic: ${error.message}`);
  }
  if (error instanceof Anthropic.APIError) {
    return new Error(`Anthropic API error ${error.status ?? ""}: ${error.message}`);
  }
  return error instanceof Error ? error : new Error(String(error));
}

export function createAnthropicAdapter(config: LlmConfig, apiKey: string, baseUrl: string): LlmAdapter {
  const client = new Anthropic({
    apiKey,
    ...(baseUrl ? { baseURL: baseUrl } : {}),
  });

  const listModels = async (signal?: AbortSignal) => {
    try {
      const ids: string[] = [];
      for await (const model of client.models.list({ limit: 100 }, { signal })) {
        ids.push(model.id);
      }
      return ids;
    } catch (error) {
      throw describeAnthropicError(error, config.apiKeyEnvVar);
    }
  };

  return {
    listModels,
    ping: listModels,
    start(options: StartOptions): LlmSession {
      const history: Anthropic.Beta.BetaMessageParam[] = options.messages.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const tools: Anthropic.Beta.BetaTool[] = options.tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        input_schema: { type: "object", ...tool.inputSchema } as Anthropic.Beta.BetaTool.InputSchema,
      }));

      const useFallbacks = FALLBACK_MODELS.has(config.model);

      return {
        async next(): Promise<TurnResult> {
          let message: Anthropic.Beta.BetaMessage;
          try {
            // Streaming + finalMessage() avoids HTTP timeouts with a large max_tokens.
            // `thinking` is omitted: current Claude models default to adaptive thinking.
            message = await client.beta.messages
              .stream(
                {
                  model: config.model,
                  max_tokens: config.maxTokens || DEFAULT_MAX_TOKENS,
                  system: options.system,
                  messages: history,
                  ...(tools.length > 0 ? { tools } : {}),
                  // Tools + system prompt are identical across turns, so caching
                  // makes multi-step tool loops much cheaper.
                  cache_control: { type: "ephemeral" },
                  ...(config.effort ? { output_config: { effort: config.effort } } : {}),
                  ...(useFallbacks ? { betas: [FALLBACK_BETA], fallbacks: "default" as const } : {}),
                },
                { signal: options.signal }
              )
              .finalMessage();
          } catch (error) {
            throw describeAnthropicError(error, config.apiKeyEnvVar);
          }

          // Append the full content (thinking, fallback and tool_use blocks included).
          history.push({ role: "assistant", content: message.content });

          const text = message.content
            .filter((block): block is Anthropic.Beta.BetaTextBlock => block.type === "text")
            .map((block) => block.text)
            .join("\n")
            .trim();

          if (message.stop_reason === "refusal") {
            const explanation = message.stop_details?.explanation;
            return {
              text: text || `The model declined this request.${explanation ? ` ${explanation}` : ""}`,
              toolCalls: [],
              stop: "refusal",
            };
          }

          // A tool_use block cut off by max_tokens may carry incomplete input — don't run it.
          if (message.stop_reason === "max_tokens") {
            return { text, toolCalls: [], stop: "length" };
          }

          const toolCalls: ToolCall[] = message.content
            .filter((block): block is Anthropic.Beta.BetaToolUseBlock => block.type === "tool_use")
            .map((block) => ({
              id: block.id,
              name: block.name,
              input: (block.input ?? {}) as Record<string, unknown>,
            }));

          return { text, toolCalls, stop: toolCalls.length > 0 ? "tool_use" : "done" };
        },

        addToolResults(results) {
          // All results for one turn go back in a single user message.
          history.push({
            role: "user",
            content: results.map((result) => ({
              type: "tool_result" as const,
              tool_use_id: result.id,
              content: result.content,
              ...(result.isError ? { is_error: true } : {}),
            })),
          });
        },
      };
    },
  };
}
