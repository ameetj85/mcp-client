import { NextRequest, NextResponse } from "next/server";

import { normalizeModel } from "@/lib/server/config-store";
import { createAdapter } from "@/lib/server/llm";
import { readJsonBody, rejectCrossOrigin } from "@/lib/server/request-guard";
import type { ProbeResult } from "@/lib/types";

export const runtime = "nodejs";

const PROBE_TIMEOUT_MS = 15000;

/**
 * POST /api/llm/probe — body: { model: <LlmConfig draft> }.
 * Checks the endpoint and credentials and returns the provider's model list.
 * Uses list-models where available, so it costs no tokens (Azure sends a 1-token request).
 */
export async function POST(request: NextRequest) {
  const blocked = rejectCrossOrigin(request);
  if (blocked) return blocked;

  const parsed = await readJsonBody<{ model?: Record<string, unknown> }>(request);
  if ("error" in parsed) return parsed.error;

  const started = Date.now();
  const respond = (result: Omit<ProbeResult, "latencyMs">) =>
    NextResponse.json({ ...result, latencyMs: Date.now() - started } satisfies ProbeResult);

  try {
    // The model ID isn't needed to list models; fill a placeholder so a fresh draft can be probed.
    const draft = normalizeModel({
      ...parsed.body.model,
      label: (parsed.body.model?.label as string) || "probe",
      model: (parsed.body.model?.model as string) || "probe",
    });
    const adapter = createAdapter(draft);
    const models = await adapter.ping(AbortSignal.any([request.signal, AbortSignal.timeout(PROBE_TIMEOUT_MS)]));
    return respond({ ok: true, models });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.name === "TimeoutError"
          ? `No response within ${PROBE_TIMEOUT_MS / 1000}s.`
          : error.message
        : String(error);
    return respond({ ok: false, models: [], error: message });
  }
}
