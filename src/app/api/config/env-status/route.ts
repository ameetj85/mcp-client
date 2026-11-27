import { NextRequest, NextResponse } from "next/server";

import { SECRET_ENV_VAR_PATTERN } from "@/lib/llm/providers";
import { rejectCrossOrigin } from "@/lib/server/request-guard";

export const runtime = "nodejs";

/**
 * GET /api/config/env-status?names=A_API_KEY,B_TOKEN
 * Reports whether each env var is set. Never returns values.
 * `invalid` = the name isn't allowed to be referenced from config.
 */
export async function GET(request: NextRequest) {
  const blocked = rejectCrossOrigin(request);
  if (blocked) return blocked;

  const names = (request.nextUrl.searchParams.get("names") ?? "")
    .split(",")
    .map((n) => n.trim())
    .filter(Boolean)
    .slice(0, 50);

  const status: Record<string, "set" | "missing" | "invalid"> = {};
  for (const name of names) {
    if (!SECRET_ENV_VAR_PATTERN.test(name)) {
      status[name] = "invalid";
    } else {
      status[name] = process.env[name] ? "set" : "missing";
    }
  }
  return NextResponse.json({ status });
}
