import "server-only";

import { getProvider, resolveBaseUrl, SECRET_ENV_VAR_PATTERN } from "@/lib/llm/providers";
import type { LlmConfig } from "@/lib/types";
import { createAnthropicAdapter } from "./anthropic";
import { createOpenAiAdapter } from "./openai";
import type { LlmAdapter } from "./types";

export type { LlmAdapter, LlmSession, NeutralTool, ToolCall, ToolResult, TurnResult } from "./types";

function validateBaseUrl(baseUrl: string): void {
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new Error(`Invalid base URL "${baseUrl}".`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`Base URL must use http or https. Got: ${parsed.protocol}`);
  }
}

function resolveApiKey(config: LlmConfig, required: boolean): string | null {
  const name = config.apiKeyEnvVar.trim();
  if (!name) {
    if (required) {
      throw new Error("This provider needs an API key env variable.");
    }
    return null;
  }
  if (!SECRET_ENV_VAR_PATTERN.test(name)) {
    throw new Error(
      `Env variable "${name}" is not allowed. Use an upper-case name ending in _API_KEY, _KEY, _TOKEN or _SECRET.`
    );
  }
  const value = process.env[name];
  if (!value) {
    if (required) {
      throw new Error(`Missing required environment variable: ${name} (add it to .env.local and restart).`);
    }
    return null;
  }
  return value;
}

/** Builds the adapter for a model config. Throws a user-readable error when misconfigured. */
export function createAdapter(config: LlmConfig): LlmAdapter {
  if (!config.model?.trim()) {
    throw new Error("Model is required.");
  }

  const provider = getProvider(config.provider);
  const baseUrl = resolveBaseUrl(provider, config.baseUrl ?? "");

  if (provider.protocol === "anthropic") {
    if (baseUrl) {
      validateBaseUrl(baseUrl);
    }
    const apiKey = resolveApiKey(config, true)!;
    return createAnthropicAdapter(config, apiKey, baseUrl);
  }

  if (!baseUrl) {
    throw new Error(`${provider.label} needs a base URL.`);
  }
  validateBaseUrl(baseUrl);
  const apiKey = resolveApiKey(config, provider.requiresApiKey);

  return createOpenAiAdapter(config, apiKey, baseUrl, {
    azure: provider.protocol === "azure-openai",
    supportsTemperature: provider.supportsTemperature,
  });
}
