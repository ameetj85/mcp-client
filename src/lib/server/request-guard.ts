import "server-only";

import { NextRequest, NextResponse } from "next/server";

export const MAX_REQUEST_BODY_BYTES = 256 * 1024; // 256 KB

/**
 * Rejects cross-site browser requests to the config and chat APIs, which can
 * spawn processes and send API keys upstream. This stops other websites from
 * driving the app through your browser. It is not authentication: keep the
 * server bound to localhost (e.g. `next dev -H 127.0.0.1`).
 */
export function rejectCrossOrigin(request: NextRequest): NextResponse | null {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");

  if (origin) {
    let originHost: string | null = null;
    try {
      originHost = new URL(origin).host;
    } catch {
      originHost = null;
    }
    if (!originHost || originHost !== host) {
      return NextResponse.json({ error: "Cross-origin requests are not allowed." }, { status: 403 });
    }
    return null;
  }

  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return NextResponse.json({ error: "Cross-origin requests are not allowed." }, { status: 403 });
  }
  return null;
}

/** Reads and parses a JSON body with a size cap. Returns a NextResponse on failure. */
export async function readJsonBody<T>(request: NextRequest): Promise<{ body: T } | { error: NextResponse }> {
  const contentLength = Number.parseInt(request.headers.get("content-length") ?? "0", 10);
  if (contentLength > MAX_REQUEST_BODY_BYTES) {
    return { error: NextResponse.json({ error: "Request body too large." }, { status: 413 }) };
  }
  const raw = await request.text();
  if (raw.length > MAX_REQUEST_BODY_BYTES) {
    return { error: NextResponse.json({ error: "Request body too large." }, { status: 413 }) };
  }
  try {
    return { body: JSON.parse(raw) as T };
  } catch {
    return { error: NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }) };
  }
}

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

export function log(level: "info" | "warn" | "error", message: string, data?: unknown) {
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
