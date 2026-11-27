import path from "node:path";

import { NextRequest, NextResponse } from "next/server";

import { CONFIG_PATH, ConfigValidationError, readConfig, updateConfig } from "@/lib/server/config-store";
import { log, readJsonBody, rejectCrossOrigin } from "@/lib/server/request-guard";
import type { AppConfig } from "@/lib/types";

export const runtime = "nodejs";

/** GET /api/config — saved models and MCP servers. `isNew` = no config file yet (defaults returned). */
export async function GET(request: NextRequest) {
  const blocked = rejectCrossOrigin(request);
  if (blocked) return blocked;

  try {
    const { config, isNew } = await readConfig();
    return NextResponse.json({ ...config, isNew, configFile: path.basename(CONFIG_PATH) });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}

/** PUT /api/config — body: { models?, servers? }. Replaces the given lists after validation. */
export async function PUT(request: NextRequest) {
  const blocked = rejectCrossOrigin(request);
  if (blocked) return blocked;

  const parsed = await readJsonBody<Partial<AppConfig>>(request);
  if ("error" in parsed) return parsed.error;

  const { models, servers } = parsed.body ?? {};
  if (models !== undefined && !Array.isArray(models)) {
    return NextResponse.json({ error: "models must be an array." }, { status: 400 });
  }
  if (servers !== undefined && !Array.isArray(servers)) {
    return NextResponse.json({ error: "servers must be an array." }, { status: 400 });
  }

  try {
    const next = await updateConfig({ models, servers });
    return NextResponse.json(next);
  } catch (error) {
    if (error instanceof ConfigValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    const message = error instanceof Error ? error.message : String(error);
    log("error", "config write failed", { message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
