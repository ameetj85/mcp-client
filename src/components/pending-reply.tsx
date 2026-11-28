"use client";

import { useEffect, useState } from "react";
import { Bot, Loader2 } from "lucide-react";

function statusText(seconds: number): string {
  if (seconds < 5) return "Thinking…";
  if (seconds < 20) return "Working on it… the model may be using tools";
  return "Still working… longer tasks can take a minute";
}

/** Placeholder assistant bubble shown while a chat request is in flight. Mount it only while waiting. */
export function PendingReply({ modelName }: { modelName: string }) {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);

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
        <Loader2 className="h-4 w-4 animate-spin text-blue-500" aria-hidden />
        <span>{statusText(seconds)}</span>
        {seconds > 0 && <span className="tabular-nums text-xs text-muted-foreground/70">{seconds}s</span>}
      </div>
    </div>
  );
}
