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
  ChatApiMessage,
  ChatMessage,
  LlmConfig,
  McpServerConfig,
} from "@/lib/types";

const MODELS_STORAGE_KEY = "mcp-client.models";
const SERVERS_STORAGE_KEY = "mcp-client.servers";

const initialModels: LlmConfig[] = [
  {
    id: "model-openai",
    label: "OpenAI Production",
    provider: "openai",
    model: "gpt-4.1",
    apiKeyEnvVar: "OPENAI_API_KEY",
    baseUrl: "https://api.openai.com/v1",
    isDefault: true,
  },
  {
    id: "model-openrouter",
    label: "OpenAI Compatible",
    provider: "openai-compatible",
    model: "openai/gpt-4.1-mini",
    apiKeyEnvVar: "OPENROUTER_API_KEY",
    baseUrl: "https://openrouter.ai/api/v1",
    isDefault: false,
  },
];

const PROVIDER_MODELS: Record<LlmConfig["provider"], string[]> = {
  openai: [
    "gpt-4.1",
    "gpt-4.1-mini",
    "gpt-4.1-nano",
    "gpt-4o",
    "gpt-4o-mini",
    "o1",
    "o1-mini",
    "o3",
    "o3-mini",
    "o4-mini",
  ],
  "azure-openai": [
    "gpt-4.1",
    "gpt-4.1-mini",
    "gpt-4.1-nano",
    "gpt-4o",
    "gpt-4o-mini",
    "o1",
    "o1-mini",
    "o3",
    "o3-mini",
    "o4-mini",
  ],
  "openai-compatible": [
    "openai/gpt-4.1",
    "openai/gpt-4.1-mini",
    "openai/gpt-4o",
    "openai/gpt-4o-mini",
    "anthropic/claude-opus-4-5",
    "anthropic/claude-sonnet-4-5",
    "anthropic/claude-3-5-haiku",
    "google/gemini-2.5-pro",
    "google/gemini-2.5-flash",
    "meta-llama/llama-4-maverick",
    "meta-llama/llama-4-scout",
  ],
};

const initialServers: McpServerConfig[] = [
  {
    id: "server-filesystem",
    name: "Filesystem Tools",
    transport: "stdio",
    command: "npx",
    args: "@modelcontextprotocol/server-filesystem ./",
    endpoint: "",
    authHeaderEnvVar: "",
    envJson: '{"NODE_ENV":"production"}',
    timeoutMs: "30000",
    enabled: true,
  },
];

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
  const [models, setModels] = useState<LlmConfig[]>(initialModels);
  const [servers, setServers] = useState<McpServerConfig[]>(initialServers);

  const [editingModelId, setEditingModelId] = useState<string | null>(null);
  const [editingServerId, setEditingServerId] = useState<string | null>(null);
  const [llmUseCustomModel, setLlmUseCustomModel] = useState(false);

  const [llmDraft, setLlmDraft] = useState<Omit<LlmConfig, "id" | "isDefault">>({
    label: "",
    provider: "openai",
    model: "",
    apiKeyEnvVar: "",
    baseUrl: "",
  });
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
  const enabledServers = useMemo(() => servers.filter((server) => server.enabled), [servers]);

  useEffect(() => {
    try {
      const modelsRaw = localStorage.getItem(MODELS_STORAGE_KEY);
      const serversRaw = localStorage.getItem(SERVERS_STORAGE_KEY);

      if (modelsRaw) {
        const parsed = JSON.parse(modelsRaw) as LlmConfig[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setModels(parsed);
        }
      }

      if (serversRaw) {
        const parsed = JSON.parse(serversRaw) as McpServerConfig[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setServers(parsed);
        }
      }
    } finally {
      setIsHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!isHydrated) {
      return;
    }

    localStorage.setItem(MODELS_STORAGE_KEY, JSON.stringify(models));
  }, [isHydrated, models]);

  useEffect(() => {
    if (!isHydrated) {
      return;
    }

    localStorage.setItem(SERVERS_STORAGE_KEY, JSON.stringify(servers));
  }, [isHydrated, servers]);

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
          model: defaultModel,
          servers: enabledServers,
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

  const resetLlmDraft = () => {
    setLlmDraft({ label: "", provider: "openai", model: "", apiKeyEnvVar: "", baseUrl: "" });
    setLlmUseCustomModel(false);
    setEditingModelId(null);
  };

  const addLlm = () => {
    if (!llmDraft.label.trim() || !llmDraft.model.trim()) {
      return;
    }

    setModels((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        ...llmDraft,
        isDefault: prev.length === 0,
      },
    ]);

    resetLlmDraft();
  };

  const startEditLlm = (model: LlmConfig) => {
    setEditingModelId(model.id);
    setLlmUseCustomModel(!PROVIDER_MODELS[model.provider].includes(model.model));
    setLlmDraft({
      label: model.label,
      provider: model.provider,
      model: model.model,
      apiKeyEnvVar: model.apiKeyEnvVar,
      baseUrl: model.baseUrl,
    });
  };

  const updateLlm = () => {
    if (!editingModelId || !llmDraft.label.trim() || !llmDraft.model.trim()) {
      return;
    }
    setModels((prev) => prev.map((m) => (m.id === editingModelId ? { ...m, ...llmDraft } : m)));
    resetLlmDraft();
  };

  const deleteLlm = (id: string) => {
    setModels((prev) => {
      const next = prev.filter((m) => m.id !== id);
      const wasDefault = prev.find((m) => m.id === id)?.isDefault ?? false;
      if (wasDefault && next.length > 0) {
        return next.map((m, i) => ({ ...m, isDefault: i === 0 }));
      }
      return next;
    });
    if (editingModelId === id) {
      resetLlmDraft();
    }
  };

  const setDefaultModel = (id: string) => {
    setModels((prev) => prev.map((model) => ({ ...model, isDefault: model.id === id })));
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

  const addServer = () => {
    if (!serverDraft.name.trim()) {
      return;
    }

    if (serverDraft.transport === "stdio" && !serverDraft.command.trim()) {
      return;
    }

    if (serverDraft.transport !== "stdio" && !serverDraft.endpoint.trim()) {
      return;
    }

    setServers((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        ...serverDraft,
        enabled: true,
      },
    ]);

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
    setIsServerFormDialogOpen(true);
  };

  const updateServer = () => {
    if (!editingServerId || !serverDraft.name.trim()) {
      return;
    }

    if (serverDraft.transport === "stdio" && !serverDraft.command.trim()) {
      return;
    }

    if (serverDraft.transport !== "stdio" && !serverDraft.endpoint.trim()) {
      return;
    }

    setServers((prev) =>
      prev.map((server) =>
        server.id === editingServerId
          ? {
              ...server,
              ...serverDraft,
            }
          : server
      )
    );

    setIsServerFormDialogOpen(false);
    resetServerDraft();
    setMcpJsonImport("");
    setMcpJsonImportError("");
    setShowMcpJsonImport(false);
  };

  const openCreateServerDialog = () => {
    resetServerDraft();
    setMcpJsonImport("");
    setMcpJsonImportError("");
    setShowMcpJsonImport(false);
    setIsServerFormDialogOpen(true);
  };

  const closeServerFormDialog = () => {
    setIsServerFormDialogOpen(false);
    resetServerDraft();
    setMcpJsonImport("");
    setMcpJsonImportError("");
    setShowMcpJsonImport(false);
  };

  const requestDeleteServer = (id: string) => {
    setPendingDeleteServerId(id);
    setIsDeleteServerDialogOpen(true);
  };

  const confirmDeleteServer = () => {
    if (!pendingDeleteServerId) {
      return;
    }

    setServers((prev) => prev.filter((server) => server.id !== pendingDeleteServerId));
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
    setServers((prev) =>
      prev.map((server) =>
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
                  editingModelId={editingModelId}
                  llmDraft={llmDraft}
                  llmUseCustomModel={llmUseCustomModel}
                  providerModels={PROVIDER_MODELS}
                  setDefaultModel={setDefaultModel}
                  startEditLlm={startEditLlm}
                  deleteLlm={deleteLlm}
                  setLlmDraft={setLlmDraft}
                  setLlmUseCustomModel={setLlmUseCustomModel}
                  resetLlmDraft={resetLlmDraft}
                  updateLlm={updateLlm}
                  addLlm={addLlm}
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
