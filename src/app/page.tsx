"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  Menu,
  SendHorizontal,
  ServerCog,
  SlidersHorizontal,
  User,
} from "lucide-react";

import { LlmConfigDialog } from "@/components/llm-config-dialog";
import { McpServerConfigDialog } from "@/components/mcp-server-config-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import type {
  AppConfig,
  ChatApiMessage,
  ChatMessage,
  LlmConfig,
  McpServerConfig,
} from "@/lib/types";

type LlmDraft = Omit<LlmConfig, "id" | "isDefault">;

/** Pre-server-config versions stored settings here; read once to migrate them. */
const MODELS_STORAGE_KEY = "mcp-client.models";
const SERVERS_STORAGE_KEY = "mcp-client.servers";

function readLegacyConfig(): Partial<AppConfig> | null {
  try {
    const models = JSON.parse(localStorage.getItem(MODELS_STORAGE_KEY) ?? "null");
    const servers = JSON.parse(localStorage.getItem(SERVERS_STORAGE_KEY) ?? "null");
    const patch: Partial<AppConfig> = {};
    if (Array.isArray(models) && models.length > 0) patch.models = models;
    if (Array.isArray(servers) && servers.length > 0) patch.servers = servers;
    return patch.models || patch.servers ? patch : null;
  } catch {
    return null;
  }
}

async function putConfig(patch: Partial<AppConfig>): Promise<{ config: AppConfig } | { error: string }> {
  try {
    const response = await fetch("/api/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const json = (await response.json()) as AppConfig & { error?: string };
    if (!response.ok) {
      return { error: json.error ?? "Could not save configuration." };
    }
    return { config: json };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not save configuration." };
  }
}

const nowLabel = () =>
  new Intl.DateTimeFormat("en", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date());

export default function Home() {
  const [isHydrated, setIsHydrated] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: crypto.randomUUID(),
      role: "assistant",
      content:
        "MCP client is online. Configure your LLMs and MCP servers using the controls below, then send your first query.",
      modelName: "system",
      createdAt: nowLabel(),
    },
  ]);
  const [input, setInput] = useState("");
  const [models, setModels] = useState<LlmConfig[]>([]);
  const [servers, setServers] = useState<McpServerConfig[]>([]);
  const [configError, setConfigError] = useState("");
  const [serverFormError, setServerFormError] = useState("");

  const [editingServerId, setEditingServerId] = useState<string | null>(null);
  const [serverDraft, setServerDraft] = useState<Omit<McpServerConfig, "id" | "enabled">>({
    name: "",
    transport: "stdio",
    command: "",
    args: "",
    endpoint: "",
    authHeaderEnvVar: "",
    envJson: "{}",
    timeoutMs: "30000",
  });
  const [mcpJsonImport, setMcpJsonImport] = useState("");
  const [mcpJsonImportError, setMcpJsonImportError] = useState("");
  const [showMcpJsonImport, setShowMcpJsonImport] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isLlmDialogOpen, setIsLlmDialogOpen] = useState(false);
  const [isMcpDialogOpen, setIsMcpDialogOpen] = useState(false);
  const [isServerFormDialogOpen, setIsServerFormDialogOpen] = useState(false);
  const [isDeleteServerDialogOpen, setIsDeleteServerDialogOpen] = useState(false);
  const [pendingDeleteServerId, setPendingDeleteServerId] = useState<string | null>(null);

  const scrollRootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const defaultModel = useMemo(
    () => models.find((model) => model.isDefault) ?? models[0],
    [models]
  );
  /** PUTs a config patch; on success adopts the normalized config the server returns. */
  const saveConfig = async (patch: Partial<AppConfig>): Promise<string | null> => {
    const result = await putConfig(patch);
    if ("error" in result) {
      return result.error;
    }
    setModels(result.config.models);
    setServers(result.config.servers);
    setConfigError("");
    return null;
  };

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const response = await fetch("/api/config");
        const json = (await response.json()) as AppConfig & { isNew?: boolean; error?: string };
        if (!response.ok) {
          throw new Error(json.error ?? "Could not load configuration.");
        }
        if (cancelled) return;

        // One-time migration: configs used to live in this browser's localStorage.
        if (json.isNew) {
          const legacy = readLegacyConfig();
          if (legacy) {
            const migrated = await putConfig(legacy);
            if (cancelled) return;
            if ("config" in migrated) {
              localStorage.removeItem(MODELS_STORAGE_KEY);
              localStorage.removeItem(SERVERS_STORAGE_KEY);
              setModels(migrated.config.models);
              setServers(migrated.config.servers);
              return;
            }
            setConfigError(`Could not import settings saved in this browser: ${migrated.error}`);
          }
        }

        setModels(json.models);
        setServers(json.servers);
      } catch (error) {
        if (!cancelled) {
          setConfigError(error instanceof Error ? error.message : "Could not load configuration.");
        }
      } finally {
        if (!cancelled) setIsHydrated(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const viewport = scrollRootRef.current?.querySelector<HTMLElement>(
      '[data-slot="scroll-area-viewport"]'
    );

    if (viewport) {
      viewport.scrollTop = viewport.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    }
    if (isMenuOpen) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isMenuOpen]);

  const sendMessage = async () => {
    const trimmed = input.trim();
    if (!trimmed || !defaultModel || isSending) {
      return;
    }

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: trimmed,
      modelName: defaultModel.label,
      createdAt: nowLabel(),
    };

    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setInput("");

    const apiMessages: ChatApiMessage[] = nextMessages.map((message) => ({
      role: message.role,
      content: message.content,
    }));

    setIsSending(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messages: apiMessages,
          modelId: defaultModel.id,
        }),
      });

      const payload = (await response.json()) as { content?: string; error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Chat request failed.");
      }

      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: payload.content ?? "No response content.",
          modelName: defaultModel.label,
          createdAt: nowLabel(),
        },
      ]);
    } catch (error) {
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content:
            error instanceof Error
              ? `Error: ${error.message}`
              : "Unexpected error while contacting the server.",
          modelName: defaultModel.label,
          createdAt: nowLabel(),
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const saveLlm = async (draft: LlmDraft, id: string | null): Promise<string | null> => {
    const next: LlmConfig[] = id
      ? models.map((m) => (m.id === id ? { ...m, ...draft } : m))
      : [...models, { id: crypto.randomUUID(), ...draft, isDefault: models.length === 0 }];
    return saveConfig({ models: next });
  };

  const deleteLlm = async (id: string) => {
    const next = models.filter((m) => m.id !== id);
    const error = await saveConfig({ models: next });
    if (error) setConfigError(error);
  };

  const setDefaultModel = async (id: string) => {
    const error = await saveConfig({
      models: models.map((model) => ({ ...model, isDefault: model.id === id })),
    });
    if (error) setConfigError(error);
  };

  /** Saves the server list; on failure the error is shown and the form stays open. */
  const commitServers = async (next: McpServerConfig[]): Promise<boolean> => {
    const error = await saveConfig({ servers: next });
    setServerFormError(error ?? "");
    if (error) setConfigError(error);
    return !error;
  };

  const parseMcpJson = () => {
    setMcpJsonImportError("");
    let raw: unknown;
    try {
      raw = JSON.parse(mcpJsonImport);
    } catch {
      setMcpJsonImportError("Invalid JSON — please check the syntax and try again.");
      return;
    }

    // Accept three formats:
    // 1. { mcpServers: { name: { ... } } }  — full Cursor/Claude Desktop config
    // 2. { name: { command|url: ... } }      — just the mcpServers object
    // 3. { command|url: ... }                — bare server config
    type RawServer = { command?: string; args?: unknown; url?: string; env?: unknown };
    let serverName = "";
    let serverConfig: RawServer | null = null;

    const obj = raw as Record<string, unknown>;
    if (obj && typeof obj === "object" && !Array.isArray(obj)) {
      if ("mcpServers" in obj && obj.mcpServers && typeof obj.mcpServers === "object") {
        const entries = Object.entries(obj.mcpServers as Record<string, unknown>);
        if (entries.length === 0) {
          setMcpJsonImportError("No servers found in mcpServers.");
          return;
        }
        [serverName, serverConfig] = entries[0] as [string, RawServer];
      } else if ("command" in obj || "url" in obj) {
        serverConfig = obj as RawServer;
      } else {
        const entries = Object.entries(obj);
        const firstVal = entries[0]?.[1];
        if (firstVal && typeof firstVal === "object" && !Array.isArray(firstVal) &&
            ("command" in (firstVal as object) || "url" in (firstVal as object))) {
          serverName = entries[0][0];
          serverConfig = firstVal as RawServer;
        }
      }
    }

    if (!serverConfig) {
      setMcpJsonImportError("Could not detect a server config. Paste a { mcpServers: { ... } } snippet.");
      return;
    }

    const argsArray = Array.isArray(serverConfig.args)
      ? (serverConfig.args as unknown[]).map(String)
      : [];
    const argsString = argsArray.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ");

    const envObj = serverConfig.env && typeof serverConfig.env === "object" && !Array.isArray(serverConfig.env)
      ? serverConfig.env as Record<string, string>
      : {};
    const envJsonString = Object.keys(envObj).length > 0 ? JSON.stringify(envObj, null, 2) : "{}";

    if (serverConfig.command) {
      setServerDraft((prev) => ({
        ...prev,
        name: serverName || serverConfig!.command!,
        transport: "stdio",
        command: serverConfig!.command!,
        args: argsString,
        endpoint: "",
        envJson: envJsonString,
      }));
    } else if (serverConfig.url) {
      setServerDraft((prev) => ({
        ...prev,
        name: serverName || new URL(serverConfig!.url!).hostname,
        transport: "http",
        command: "",
        args: "",
        endpoint: serverConfig!.url!,
        envJson: envJsonString,
      }));
    } else {
      setMcpJsonImportError("Server config must have a 'command' (stdio) or 'url' (http/sse) field.");
      return;
    }

    setMcpJsonImport("");
    setShowMcpJsonImport(false);
  };

  const addServer = async () => {
    if (!serverDraft.name.trim()) {
      return;
    }

    if (serverDraft.transport === "stdio" && !serverDraft.command.trim()) {
      return;
    }

    if (serverDraft.transport !== "stdio" && !serverDraft.endpoint.trim()) {
      return;
    }

    const saved = await commitServers([
      ...servers,
      {
        id: crypto.randomUUID(),
        ...serverDraft,
        enabled: true,
      },
    ]);
    if (!saved) {
      return;
    }

    setIsServerFormDialogOpen(false);
    resetServerDraft();
    setMcpJsonImport("");
    setMcpJsonImportError("");
    setShowMcpJsonImport(false);
  };

  const resetServerDraft = () => {
    setServerDraft({
      name: "",
      transport: "stdio",
      command: "",
      args: "",
      endpoint: "",
      authHeaderEnvVar: "",
      envJson: "{}",
      timeoutMs: "30000",
    });
    setEditingServerId(null);
  };

  const startEditServer = (server: McpServerConfig) => {
    setEditingServerId(server.id);
    setServerDraft({
      name: server.name,
      transport: server.transport,
      command: server.command,
      args: server.args,
      endpoint: server.endpoint,
      authHeaderEnvVar: server.authHeaderEnvVar,
      envJson: server.envJson,
      timeoutMs: server.timeoutMs,
    });
    setMcpJsonImport("");
    setMcpJsonImportError("");
    setShowMcpJsonImport(false);
    setServerFormError("");
    setIsServerFormDialogOpen(true);
  };

  const updateServer = async () => {
    if (!editingServerId || !serverDraft.name.trim()) {
      return;
    }

    if (serverDraft.transport === "stdio" && !serverDraft.command.trim()) {
      return;
    }

    if (serverDraft.transport !== "stdio" && !serverDraft.endpoint.trim()) {
      return;
    }

    const saved = await commitServers(
      servers.map((server) =>
        server.id === editingServerId
          ? {
              ...server,
              ...serverDraft,
            }
          : server
      )
    );
    if (!saved) {
      return;
    }

    setIsServerFormDialogOpen(false);
    resetServerDraft();
    setMcpJsonImport("");
    setMcpJsonImportError("");
    setShowMcpJsonImport(false);
  };

  const openCreateServerDialog = () => {
    resetServerDraft();
    setServerFormError("");
    setMcpJsonImport("");
    setMcpJsonImportError("");
    setShowMcpJsonImport(false);
    setIsServerFormDialogOpen(true);
  };

  const closeServerFormDialog = () => {
    setIsServerFormDialogOpen(false);
    setServerFormError("");
    resetServerDraft();
    setMcpJsonImport("");
    setMcpJsonImportError("");
    setShowMcpJsonImport(false);
  };

  const requestDeleteServer = (id: string) => {
    setPendingDeleteServerId(id);
    setIsDeleteServerDialogOpen(true);
  };

  const confirmDeleteServer = async () => {
    if (!pendingDeleteServerId) {
      return;
    }

    await commitServers(servers.filter((server) => server.id !== pendingDeleteServerId));
    if (editingServerId === pendingDeleteServerId) {
      resetServerDraft();
    }
    setPendingDeleteServerId(null);
    setIsDeleteServerDialogOpen(false);
  };

  const cancelDeleteServer = () => {
    setPendingDeleteServerId(null);
    setIsDeleteServerDialogOpen(false);
  };

  const handleServerFormDialogOpenChange = (open: boolean) => {
    if (!open) {
      closeServerFormDialog();
      return;
    }
    setIsServerFormDialogOpen(true);
  };

  const handleDeleteServerDialogOpenChange = (open: boolean) => {
    if (!open) {
      cancelDeleteServer();
      return;
    }
    setIsDeleteServerDialogOpen(true);
  };

  const toggleServer = (id: string) => {
    void commitServers(
      servers.map((server) =>
        server.id === id ? { ...server, enabled: !server.enabled } : server
      )
    );
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[radial-gradient(circle_at_20%_20%,#fce7f3_0%,transparent_38%),radial-gradient(circle_at_80%_0%,#dbeafe_0%,transparent_36%),linear-gradient(160deg,#f8fafc_0%,#fefce8_48%,#eef2ff_100%)] px-3 py-4 md:px-8 md:py-8">
      <div className="mx-auto flex h-[calc(100vh-2rem)] max-w-5xl flex-col rounded-2xl border border-slate-300/70 bg-white/80 p-3 shadow-2xl shadow-slate-200/80 backdrop-blur md:h-[calc(100vh-4rem)] md:p-5">
        <Card className="flex min-h-0 flex-1 border-0 bg-transparent shadow-none">
          <CardHeader className="py-2 pb-2">
            <div className="flex items-center justify-between">
              <div className="flex items-baseline gap-3">
                <CardTitle className="text-lg font-heading tracking-tight text-slate-900">
                  Claudette - MCP Chat Client
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  {defaultModel?.label ?? "none"}{defaultModel ? ` · ${defaultModel.model}` : ""}
                </CardDescription>
              </div>
              <div className="relative" ref={menuRef}>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 rounded-full"
                  onClick={() => setIsMenuOpen((v) => !v)}
                  aria-label="Open menu"
                >
                  <Menu className="h-4 w-4" />
                </Button>
                {isMenuOpen && (
                  <div className="absolute right-0 top-full z-50 mt-1 w-52 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                    <button
                      className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50"
                      onClick={() => { setIsLlmDialogOpen(true); setIsMenuOpen(false); }}
                    >
                      <SlidersHorizontal className="h-4 w-4 text-slate-400" />
                      Configure LLMs
                    </button>
                    <Separator />
                    <button
                      className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50"
                      onClick={() => { setIsMcpDialogOpen(true); setIsMenuOpen(false); }}
                    >
                      <ServerCog className="h-4 w-4 text-slate-400" />
                      Define MCP Servers
                    </button>
                  </div>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent className="flex min-h-0 flex-1 flex-col gap-2 pt-0">
            {configError && (
              <div className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                <span>{configError}</span>
                <button className="shrink-0 text-xs underline" onClick={() => setConfigError("")}>
                  Dismiss
                </button>
              </div>
            )}
            {isHydrated && models.length === 0 && !configError && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                No models configured.{" "}
                <button className="underline" onClick={() => setIsLlmDialogOpen(true)}>
                  Add one
                </button>{" "}
                to start chatting.
              </div>
            )}
            <ScrollArea ref={scrollRootRef} className="min-h-0 flex-1 rounded-xl border border-slate-200 bg-white/70 p-4">
              <div className="flex min-h-full flex-col justify-end gap-3 pr-2">
                {messages.map((message) => {
                  const isUser = message.role === "user";

                  return (
                    <div
                      key={message.id}
                      className={`max-w-[92%] rounded-2xl border px-3 py-2 text-sm md:max-w-[80%] ${
                        isUser
                          ? "ml-auto border-blue-200 bg-blue-50 text-blue-950"
                          : "mr-auto border-slate-200 bg-slate-50 text-slate-900"
                      }`}
                    >
                      <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-wide opacity-70">
                        {isUser ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
                        <span>{message.role}</span>
                        <span>•</span>
                        <span>{message.modelName}</span>
                        <span>•</span>
                        <span>{message.createdAt}</span>
                      </div>
                      <p className="whitespace-pre-wrap leading-6">{message.content}</p>
                    </div>
                  );
                })}
              </div>
            </ScrollArea>

            <Card className="relative rounded-2xl border-slate-300/80 bg-slate-50/95">
              <CardContent className="p-2 md:p-3">
                <LlmConfigDialog
                  open={isLlmDialogOpen}
                  onOpenChange={setIsLlmDialogOpen}
                  models={models}
                  onSave={saveLlm}
                  onDelete={deleteLlm}
                  onSetDefault={setDefaultModel}
                />

                <McpServerConfigDialog
                  isMcpDialogOpen={isMcpDialogOpen}
                  setIsMcpDialogOpen={setIsMcpDialogOpen}
                  servers={servers}
                  openCreateServerDialog={openCreateServerDialog}
                  toggleServer={toggleServer}
                  startEditServer={startEditServer}
                  requestDeleteServer={requestDeleteServer}
                  isServerFormDialogOpen={isServerFormDialogOpen}
                  handleServerFormDialogOpenChange={handleServerFormDialogOpenChange}
                  editingServerId={editingServerId}
                  showMcpJsonImport={showMcpJsonImport}
                  setShowMcpJsonImport={setShowMcpJsonImport}
                  mcpJsonImport={mcpJsonImport}
                  setMcpJsonImport={setMcpJsonImport}
                  mcpJsonImportError={mcpJsonImportError}
                  setMcpJsonImportError={setMcpJsonImportError}
                  parseMcpJson={parseMcpJson}
                  serverDraft={serverDraft}
                  setServerDraft={setServerDraft}
                  closeServerFormDialog={closeServerFormDialog}
                  updateServer={updateServer}
                  addServer={addServer}
                  serverFormError={serverFormError}
                  isDeleteServerDialogOpen={isDeleteServerDialogOpen}
                  handleDeleteServerDialogOpenChange={handleDeleteServerDialogOpenChange}
                  cancelDeleteServer={cancelDeleteServer}
                  confirmDeleteServer={confirmDeleteServer}
                />

                <div className="relative">
                  <Textarea
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    placeholder="Ask your MCP-enabled assistant..."
                    className="min-h-[72px] resize-none border-slate-300 bg-white pr-14"
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        sendMessage();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    size="icon"
                    className="absolute right-3 bottom-3 h-9 w-9 rounded-full"
                    onClick={sendMessage}
                    disabled={isSending}
                    aria-label="Send message"
                  >
                    <SendHorizontal className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
