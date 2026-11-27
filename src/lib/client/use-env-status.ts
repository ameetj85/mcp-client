"use client";

import { useEffect, useState } from "react";

export type EnvVarStatus = "set" | "missing" | "invalid";

/**
 * Asks the server whether the named env vars are set (values are never returned).
 * Debounced so typing in an input doesn't fire a request per keystroke.
 */
export function useEnvStatus(names: string[], enabled = true): Record<string, EnvVarStatus> {
  const key = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean))).sort().join(",");
  const [status, setStatus] = useState<Record<string, EnvVarStatus>>({});

  useEffect(() => {
    if (!enabled || !key) {
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/config/env-status?names=${encodeURIComponent(key)}`, {
          signal: controller.signal,
        });
        if (!response.ok) return;
        const json = (await response.json()) as { status?: Record<string, EnvVarStatus> };
        setStatus((prev) => ({ ...prev, ...(json.status ?? {}) }));
      } catch {
        // Aborted or offline: keep the previous status.
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, enabled]);

  return status;
}
