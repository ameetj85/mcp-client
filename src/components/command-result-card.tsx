"use client";

import type { ReactNode } from "react";
import { HelpCircle, KeyRound, ServerCog, SlidersHorizontal, Terminal, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useEnvStatus, type EnvVarStatus } from "@/lib/client/use-env-status";
import { CHAT_COMMANDS, type CommandId } from "@/lib/client/chat-commands";
import { getProvider } from "@/lib/llm/providers";
import type { LlmConfig, McpServerConfig, ModelCatalogGroup, ModelChoice } from "@/lib/types";

/** `createdAt` (ISO 8601) places the card among the chat's messages. */
export type CommandResult = { id: string; createdAt: string } & ({ command: CommandId } | { unknown: string });

type CommandResultCardProps = {
  result: CommandResult;
  servers: McpServerConfig[];
  models: LlmConfig[];
  catalog: ModelCatalogGroup[] | null;
  activeChoice: ModelChoice | null;
  onDismiss: () => void;
  onManageServers: () => void;
  onManageModels: () => void;
};

/** Output of a slash command, shown in the chat. Built from the live config; never saved or sent to the model. */
export function CommandResultCard(props: CommandResultCardProps) {
  const { result } = props;
  if ("unknown" in result) {
    return (
      <Shell icon={<Terminal className="h-4 w-4" />} title={`Unknown command: /${result.unknown}`} onDismiss={props.onDismiss}>
        <CommandList />
      </Shell>
    );
  }
  switch (result.command) {
    case "mcp":
      return <McpServersCard {...props} />;
    case "models":
      return <ModelsCard {...props} />;
    case "help":
      return (
        <Shell icon={<HelpCircle className="h-4 w-4" />} title="Commands" onDismiss={props.onDismiss}>
          <CommandList />
        </Shell>
      );
  }
}

function Shell({
  icon,
  title,
  action,
  onDismiss,
  children,
}: {
  icon: ReactNode;
  title: string;
  action?: ReactNode;
  onDismiss: () => void;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className="w-full rounded-2xl border border-dashed border-border bg-card px-3 py-2.5 text-sm text-foreground md:max-w-[80%]"
    >
      <header className="mb-2 flex items-center gap-2">
        <span className="text-muted-foreground">{icon}</span>
        <h3 className="font-medium">{title}</h3>
        <span className="text-xs text-muted-foreground">· only visible to you, not sent to the model</span>
        <div className="ml-auto flex items-center gap-1">
          {action}
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onDismiss} aria-label="Dismiss" title="Dismiss">
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </header>
      {children}
    </section>
  );
}

function CommandList() {
  return (
    <ul className="grid gap-1">
      {CHAT_COMMANDS.map((c) => (
        <li key={c.id} className="flex flex-wrap items-baseline gap-x-2">
          <code className="font-mono text-foreground">/{c.name}</code>
          {c.aliases.length > 0 && (
            <span className="text-xs text-muted-foreground">({c.aliases.map((a) => `/${a}`).join(", ")})</span>
          )}
          <span className="text-muted-foreground">— {c.description}</span>
        </li>
      ))}
    </ul>
  );
}

function EnvVar({ name, status }: { name: string; status?: EnvVarStatus }) {
  return (
    <span className="inline-flex items-center gap-1">
      <KeyRound className="h-3 w-3 text-muted-foreground" aria-hidden />
      <code className="font-mono">{name}</code>
      {status === "set" && <span className="text-emerald-600 dark:text-emerald-400">✓ set</span>}
      {status === "missing" && <span className="text-amber-600 dark:text-amber-400">⚠ not set</span>}
      {status === "invalid" && <span className="text-red-600 dark:text-red-400">✗ name not allowed</span>}
    </span>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 gap-2 text-xs">
      <span className="w-20 shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 break-all">{children}</span>
    </div>
  );
}

function envKeys(envJson: string): string[] {
  try {
    const parsed = JSON.parse(envJson || "{}") as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? Object.keys(parsed) : [];
  } catch {
    return [];
  }
}

function McpServersCard({ servers, onDismiss, onManageServers }: CommandResultCardProps) {
  const status = useEnvStatus(servers.map((s) => s.authHeaderEnvVar));
  const enabledCount = servers.filter((s) => s.enabled).length;

  return (
    <Shell
      icon={<ServerCog className="h-4 w-4" />}
      title={`MCP servers (${enabledCount} of ${servers.length} enabled)`}
      onDismiss={onDismiss}
      action={
        <Button variant="outline" size="sm" className="h-7" onClick={onManageServers}>
          Manage
        </Button>
      }
    >
      {servers.length === 0 ? (
        <p className="text-muted-foreground">No MCP servers configured.</p>
      ) : (
        <ul className="grid gap-2">
          {servers.map((s) => {
            const keys = envKeys(s.envJson);
            return (
              <li key={s.id} className="grid gap-1 rounded-xl border border-border bg-muted/40 px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{s.name}</span>
                  <Badge variant={s.enabled ? "default" : "outline"}>{s.enabled ? "Enabled" : "Disabled"}</Badge>
                  <Badge variant="secondary">{s.transport}</Badge>
                </div>
                {s.transport === "stdio" ? (
                  <Row label="Command">
                    <code className="font-mono">{[s.command, s.args].filter(Boolean).join(" ")}</code>
                  </Row>
                ) : (
                  <Row label="Endpoint">
                    <code className="font-mono">{s.endpoint}</code>
                  </Row>
                )}
                {s.authHeaderEnvVar && (
                  <Row label="Auth header">
                    <EnvVar name={s.authHeaderEnvVar} status={status[s.authHeaderEnvVar]} />
                  </Row>
                )}
                {/* Names only: values in Environment JSON may be secrets. */}
                {keys.length > 0 && (
                  <Row label="Env vars">
                    <code className="font-mono">{keys.join(", ")}</code>
                  </Row>
                )}
                <Row label="Timeout">{Number(s.timeoutMs) > 0 ? `${Number(s.timeoutMs) / 1000} s` : "30 s (default)"}</Row>
              </li>
            );
          })}
        </ul>
      )}
    </Shell>
  );
}

function ModelsCard({ models, catalog, activeChoice, onDismiss, onManageModels }: CommandResultCardProps) {
  const status = useEnvStatus(models.map((m) => m.apiKeyEnvVar));

  return (
    <Shell
      icon={<SlidersHorizontal className="h-4 w-4" />}
      title={`Configured LLMs (${models.length})`}
      onDismiss={onDismiss}
      action={
        <Button variant="outline" size="sm" className="h-7" onClick={onManageModels}>
          Manage
        </Button>
      }
    >
      {models.length === 0 ? (
        <p className="text-muted-foreground">No models configured.</p>
      ) : (
        <ul className="grid gap-2">
          {models.map((m) => {
            const preset = getProvider(m.provider);
            const inUse = activeChoice?.configId === m.id && activeChoice.model === m.model;
            return (
              <li key={m.id} className="grid gap-1 rounded-xl border border-border bg-muted/40 px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{m.label}</span>
                  {m.isDefault && <Badge>Default</Badge>}
                  {inUse && <Badge variant="secondary">In use</Badge>}
                </div>
                <Row label="Provider">{preset.label}</Row>
                <Row label="Model">
                  <code className="font-mono">{m.model}</code>
                </Row>
                {m.baseUrl && (
                  <Row label="Base URL">
                    <code className="font-mono">{m.baseUrl}</code>
                  </Row>
                )}
                <Row label="API key">
                  {m.apiKeyEnvVar ? (
                    <EnvVar name={m.apiKeyEnvVar} status={status[m.apiKeyEnvVar]} />
                  ) : (
                    <span className="text-muted-foreground">none (local)</span>
                  )}
                </Row>
              </li>
            );
          })}
        </ul>
      )}

      {activeChoice && !models.some((m) => m.id === activeChoice.configId && m.model === activeChoice.model) && (
        <p className="mt-2 text-xs text-muted-foreground">
          In use: <code className="font-mono">{activeChoice.model}</code> (picked from the dropdown).
        </p>
      )}

      {catalog && catalog.length > 0 && (
        <div className="mt-3 grid gap-1 border-t border-border pt-2 text-xs">
          <p className="text-muted-foreground">Available in the model dropdown:</p>
          {catalog.map((g) => (
            <p key={g.key}>
              <span className="font-medium">{g.label}</span>
              <span className="text-muted-foreground"> — {g.models.length} models</span>
              {g.error && <span className="text-amber-600 dark:text-amber-400"> (list failed: {g.error})</span>}
            </p>
          ))}
        </div>
      )}
    </Shell>
  );
}
