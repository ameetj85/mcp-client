import { NextRequest, NextResponse } from "next/server";

import { getProvider, resolveBaseUrl } from "@/lib/llm/providers";
import { readConfig } from "@/lib/server/config-store";
import { createAdapter } from "@/lib/server/llm";
import { log, rejectCrossOrigin } from "@/lib/server/request-guard";
import type { LlmConfig, ModelCatalogGroup } from "@/lib/types";

export const runtime = "nodejs";

const LIST_TIMEOUT_MS = 15000;

/** IDs that model-list endpoints return but that can't do text chat (embeddings, speech/voice, images, moderation, legacy). */
const NON_CHAT_MODEL = /(embed|whisper|tts|dall-e|moderation|transcribe|davinci|babbage|image|rerank|audio|realtime|gpt-live)/i;

function connectionKey(config: LlmConfig): string {
  const preset = getProvider(config.provider);
  return [config.provider, resolveBaseUrl(preset, config.baseUrl), config.apiKeyEnvVar, config.apiVersion ?? ""].join("|");
}

/**
 * GET /api/llm/models — every model available on every configured connection, grouped by connection.
 * Configs that share a provider, base URL and key are listed once. Each model is mapped to the saved
 * config whose settings (effort, system prompt, …) it runs with: the config with that exact model ID,
 * otherwise the group's default config, otherwise its first.
 */
export async function GET(request: NextRequest) {
  const blocked = rejectCrossOrigin(request);
  if (blocked) return blocked;

  try {
    const { config } = await readConfig();

    const byConnection = new Map<string, LlmConfig[]>();
    for (const model of config.models) {
      const key = connectionKey(model);
      byConnection.set(key, [...(byConnection.get(key) ?? []), model]);
    }

    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(LIST_TIMEOUT_MS)]);

    const groups = await Promise.all(
      [...byConnection.entries()].map(async ([key, configs]): Promise<ModelCatalogGroup> => {
        const base = configs.find((c) => c.isDefault) ?? configs[0];
        const preset = getProvider(base.provider);
        const savedIds = configs.map((c) => c.model);

        let live: string[] = [];
        let error: string | undefined;
        if (preset.supportsModelList) {
          try {
            live = (await createAdapter(base).listModels(signal)).filter((id) => !NON_CHAT_MODEL.test(id));
          } catch (err) {
            error =
              err instanceof Error && err.name === "TimeoutError"
                ? `No response within ${LIST_TIMEOUT_MS / 1000}s.`
                : err instanceof Error
                  ? err.message
                  : String(err);
            log("warn", "model list failed", { provider: base.provider, error });
          }
        }

        // Saved models first (in config order), then the rest of the live list.
        const ids = [...new Set([...savedIds, ...live])];
        return {
          key,
          label: preset.label,
          models: ids.map((model) => ({
            configId: (configs.find((c) => c.model === model) ?? base).id,
            model,
          })),
          ...(error ? { error } : {}),
        };
      })
    );

    // Two connections to the same provider (e.g. two OpenRouter keys): tell them apart by a config label.
    const labelCounts = new Map<string, number>();
    for (const g of groups) labelCounts.set(g.label, (labelCounts.get(g.label) ?? 0) + 1);
    for (const g of groups) {
      if ((labelCounts.get(g.label) ?? 0) > 1) {
        const first = config.models.find((m) => m.id === g.models[0]?.configId);
        if (first) g.label = `${g.label} · ${first.label}`;
      }
    }

    return NextResponse.json({ groups });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}
