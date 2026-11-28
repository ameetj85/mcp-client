"use client";

import { useEffect, useState } from "react";
import { Bot, CheckCircle2, Loader2, Wrench, XCircle } from "lucide-react";

export type ToolActivity = {
  id: string;
  server: string;
  tool: string;
  status: "running" | "ok" | "error";
  ms?: number;
};

/** Live progress of one chat request, built from the /api/chat event stream. */
export type ChatProgress = {
  phase: "starting" | "connecting" | "thinking";
  /** Model turn number (1 = first answer attempt; >1 = after tool results). */
  step: number;
  tools: ToolActivity[];
};

function statusText(progress: ChatProgress | undefined, seconds: number): string {
  const running = progress?.tools.filter((t) => t.status === "running") ?? [];
  if (running.length > 0) return `Using ${running.map((t) => t.tool).join(", ")}…`;
  if (progress?.phase === "connecting") return "Connecting to MCP servers…";
  if (progress && progress.step > 1) return "Reviewing tool results…";
  if (seconds < 20) return "Thinking…";
  return "Still thinking… longer tasks can take a minute";
}

function formatMs(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** Placeholder assistant bubble shown while a chat request is in flight. Mount it only while waiting. */
export function PendingReply({ modelName, progress }: { modelName: string; progress?: ChatProgress }) {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);

  const tools = progress?.tools ?? [];

  return (
    <div
      role="status"
      aria-live="polite"
      className="mr-auto max-w-[92%] rounded-2xl border border-border bg-muted/50 px-3 py-2 text-sm text-foreground md:max-w-[80%]"
    >
      <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-wide opacity-70">
        <Bot className="h-3.5 w-3.5" />
        <span>assistant</span>
        <span>•</span>
        <span>{modelName}</span>
      </div>
      <div className="flex items-center gap-2 text-muted-foreground">
        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-blue-500" aria-hidden />
        <span>{statusText(progress, seconds)}</span>
        {seconds > 0 && <span className="tabular-nums text-xs text-muted-foreground/70">{seconds}s</span>}
      </div>

      {tools.length > 0 && (
        <ul className="mt-2 grid gap-1 border-t border-border pt-2" aria-label="MCP tool calls">
          {tools.map((t) => (
            <li key={t.id} className="flex items-center gap-2 text-xs">
              <Wrench className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 truncate">
                <span className="font-medium text-foreground">{t.tool}</span>
                <span className="text-muted-foreground"> · {t.server}</span>
              </span>
              <span className="ml-auto flex shrink-0 items-center gap-1 tabular-nums text-muted-foreground">
                {t.status === "running" && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-label="running" />}
                {t.status === "ok" && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-label="done" />}
                {t.status === "error" && <XCircle className="h-3.5 w-3.5 text-red-600 dark:text-red-400" aria-label="failed" />}
                {t.ms !== undefined && formatMs(t.ms)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
