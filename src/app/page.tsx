"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bot,
  Menu,
  PanelLeftOpen,
  SendHorizontal,
  ServerCog,
  SlidersHorizontal,
  SquarePen,
  User,
} from "lucide-react";

import { BrandMark } from "@/components/brand-mark";
import { ChatSidebar } from "@/components/chat-sidebar";
import { CommandResultCard, type CommandResult } from "@/components/command-result-card";
import { CopyButton } from "@/components/copy-button";
import { parseCommand, suggestCommands, type ParsedCommand } from "@/lib/client/chat-commands";
import { ComposerModelPicker, type PickerGroup, type PickerItem } from "@/components/composer-model-picker";
import { LlmConfigDialog } from "@/components/llm-config-dialog";
import { McpServerConfigDialog } from "@/components/mcp-server-config-dialog";
import { PendingReply, type ChatProgress } from "@/components/pending-reply";
import { readNdjson } from "@/lib/client/ndjson";
import { ThemeToggle } from "@/components/theme-toggle";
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
import {
  appendMessage,
  createConversation,
  deleteConversation,
  useChatSaveError,
  useConversations,
} from "@/lib/client/chat-store";
import type {
  AppConfig,
  ChatApiMessage,
  ChatStreamEvent,
  ChatMessage,
  LlmConfig,
  McpServerConfig,
  ModelCatalogGroup,
  ModelChoice,
} from "@/lib/types";
import { getProvider } from "@/lib/llm/providers";

type LlmDraft = Omit<LlmConfig, "id" | "isDefault">;

/** Pre-server-config versions stored settings here; read once to migrate them. */
const MODELS_STORAGE_KEY = "mcp-client.models";
const SERVERS_STORAGE_KEY = "mcp-client.servers";
const EMPTY_PROGRESS: ChatProgress = { phase: "starting", step: 0, tools: [] };

/** The model picked in the composer, remembered in this browser as a JSON ModelChoice. */
const SELECTED_MODEL_STORAGE_KEY = "mcp-client.selected-model";

function readSelectedChoice(): ModelChoice | null {
  try {
    const raw = localStorage.getItem(SELECTED_MODEL_STORAGE_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<ModelChoice>;
      if (typeof parsed.configId === "string" && typeof parsed.model === "string") {
        return { configId: parsed.configId, model: parsed.model };
      }
    } catch {
      // Earlier builds stored just the config id; its saved model is used.
    }
    return { configId: raw, model: "" };
  } catch {
    return null;
  }
}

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

const NO_MESSAGES: ChatMessage[] = [];

/** Message times: "14:05" today, "Mar 3, 14:05" otherwise. Tolerates legacy non-ISO values. */
function formatMessageTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const sameDay = date.toDateString() === new Date().toDateString();
  return new Intl.DateTimeFormat(undefined, {
    ...(sameDay ? {} : { month: "short", day: "numeric" }),
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

const isMobileViewport = () => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;

export default function Home() {
  const [isHydrated, setIsHydrated] = useState(false);
  const conversations = useConversations();
  const chatSaveError = useChatSaveError();
  /** null = a new, not-yet-saved chat. */
  const [activeId, setActiveId] = useState<string | null>(null);
  /** Chats with a request in flight. */
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(() => new Set());
  /** Live progress (MCP connection, tool calls) of each chat with a request in flight. */
  const [progressById, setProgressById] = useState<Record<string, ChatProgress>>({});
  /** Slash-command cards per chat (`chatKey` null = the new, unsaved chat). Kept in memory only. */
  const [commandResults, setCommandResults] = useState<Array<{ chatKey: string | null; result: CommandResult }>>([]);
  /** Highlighted entry in the slash-command suggestions. */
  const [commandHighlight, setCommandHighlight] = useState(0);
  /** "auto": shown on desktop, hidden on mobile until opened. */
  const [sidebarMode, setSidebarMode] = useState<"auto" | "open" | "closed">("auto");
  const activeConversation = conversations.find((c) => c.id === activeId) ?? null;
  const messages = activeConversation?.messages ?? NO_MESSAGES;
  const isActivePending = activeId !== null && pendingIds.has(activeId);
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

  /** Model picked in the composer's dropdown; null = use the configured default. */
  const [selectedChoice, setSelectedChoice] = useState<ModelChoice | null>(null);
  /** Live model lists per provider connection; null until loaded. */
  const [catalog, setCatalog] = useState<ModelCatalogGroup[] | null>(null);
  const [isCatalogLoading, setIsCatalogLoading] = useState(false);
  const defaultModel = useMemo(
    () => models.find((model) => model.isDefault) ?? models[0],
    [models]
  );

  /** The config + model ID used for new messages. Falls back to the default if the picked config was deleted. */
  const activeConfig = models.find((model) => model.id === selectedChoice?.configId) ?? defaultModel;
  const activeChoice: ModelChoice | null = activeConfig
    ? {
        configId: activeConfig.id,
        model: (selectedChoice?.configId === activeConfig.id && selectedChoice.model) || activeConfig.model,
      }
    : null;

  const loadCatalog = async () => {
    setIsCatalogLoading(true);
    try {
      const response = await fetch("/api/llm/models");
      const json = (await response.json()) as { groups?: ModelCatalogGroup[]; error?: string };
      if (response.ok && json.groups) setCatalog(json.groups);
    } catch {
      // Keep whatever list we have; the saved models are always pickable.
    } finally {
      setIsCatalogLoading(false);
    }
  };

  const toPickerItem = (choice: ModelChoice): PickerItem => {
    const config = models.find((m) => m.id === choice.configId);
    const isSaved = config?.model === choice.model && config.label !== choice.model;
    return {
      ...choice,
      key: `${choice.configId}::${choice.model}`,
      title: isSaved ? config.label : choice.model,
      ...(isSaved ? { subtitle: choice.model } : {}),
    };
  };

  // Until the live lists arrive (or if loading fails), offer the saved models.
  const sourceGroups: ModelCatalogGroup[] =
    catalog ??
    models.map((m) => ({ key: m.id, label: getProvider(m.provider).label, models: [{ configId: m.id, model: m.model }] }));
  const pickerGroups: PickerGroup[] = sourceGroups.map((group) => ({
    value: group.key,
    label: group.label,
    ...(group.error ? { error: group.error } : {}),
    items: group.models.map(toPickerItem),
  }));

  const selectModel = (choice: ModelChoice) => {
    const next = { configId: choice.configId, model: choice.model };
    setSelectedChoice(next);
    try {
      localStorage.setItem(SELECTED_MODEL_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage unavailable (private mode): the choice still applies for this session.
    }
  };
  /** PUTs a config patch; on success adopts the normalized config the server returns. */
  const saveConfig = async (patch: Partial<AppConfig>): Promise<string | null> => {
    const result = await putConfig(patch);
    if ("error" in result) {
      return result.error;
    }
    setModels(result.config.models);
    setServers(result.config.servers);
    setConfigError("");
    // Saved models changed (added, edited, deleted): reload the live model lists.
    if (patch.models) void loadCatalog();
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

        setSelectedChoice(readSelectedChoice());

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
        if (!cancelled) {
          setIsHydrated(true);
          // Live model lists for the composer's picker (the server reads the config itself).
          void loadCatalog();
        }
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
  }, [messages, isActivePending, activeId, commandResults]);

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

  const visibleCommandResults = commandResults.filter((e) => e.chatKey === activeId).map((e) => e.result);
  /** Messages and command cards of the current chat, in time order. */
  const timeline: Array<
    { kind: "message"; at: string; message: ChatMessage } | { kind: "command"; at: string; result: CommandResult }
  > = [
    ...messages.map((message) => ({ kind: "message" as const, at: message.createdAt, message })),
    ...visibleCommandResults.map((result) => ({ kind: "command" as const, at: result.createdAt, result })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  const commandSuggestions = suggestCommands(input);
  const highlightedSuggestion = Math.min(commandHighlight, Math.max(commandSuggestions.length - 1, 0));
  const parseCommandIsKnown = (text: string) => parseCommand(text)?.kind === "command";

  /** Runs a slash command locally: shows its card in the current chat. Never sent to the model. */
  const runCommand = (parsed: NonNullable<ParsedCommand>) => {
    const base = { id: crypto.randomUUID(), createdAt: new Date().toISOString() };
    const result: CommandResult =
      parsed.kind === "command" ? { ...base, command: parsed.id } : { ...base, unknown: parsed.name };
    setCommandResults((prev) => [...prev, { chatKey: activeId, result }]);
    setInput("");
  };

  const dismissCommandResult = (id: string) =>
    setCommandResults((prev) => prev.filter((entry) => entry.result.id !== id));

  const sendMessage = async () => {
    const trimmed = input.trim();
    // Slash commands work even while a reply is pending, and with no model configured.
    const command = parseCommand(trimmed);
    if (command) {
      runCommand(command);
      return;
    }
    if (!trimmed || !activeChoice || (activeId !== null && pendingIds.has(activeId))) {
      return;
    }

    // Captured now, so switching models mid-request doesn't affect this message.
    const choice = activeChoice;
    const modelName = toPickerItem(choice).title;
    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: trimmed,
      modelName,
      createdAt: new Date().toISOString(),
    };

    // History for the API: earlier turns of this chat (minus error notices) + the new message.
    const history = [...messages, userMessage].filter((m) => !m.isError);
    const apiMessages: ChatApiMessage[] = history.map((m) => ({ role: m.role, content: m.content }));

    // A brand-new chat is saved the moment its first message is sent.
    let chatId = activeId;
    if (chatId === null) {
      chatId = createConversation(userMessage);
      setActiveId(chatId);
      // Command cards shown before the first message move into the new chat.
      const newId = chatId;
      setCommandResults((prev) => prev.map((e) => (e.chatKey === null ? { ...e, chatKey: newId } : e)));
    } else {
      appendMessage(chatId, userMessage);
    }
    const targetId = chatId;

    setInput("");
    setPendingIds((prev) => new Set(prev).add(targetId));

    // The reply is written to the chat it was asked in, even if the user has switched chats meanwhile.
    const reply = (content: string, isError = false) =>
      appendMessage(targetId, {
        id: crypto.randomUUID(),
        role: "assistant",
        content,
        modelName,
        createdAt: new Date().toISOString(),
        ...(isError ? { isError: true } : {}),
      });

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: apiMessages, modelId: choice.configId, model: choice.model }),
      });

      // Bad requests come back as plain JSON errors; everything else is an NDJSON event stream.
      if (!response.ok || !response.body || !response.headers.get("content-type")?.includes("ndjson")) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error ?? `Chat request failed (HTTP ${response.status}).`);
      }

      const updateProgress = (change: (p: ChatProgress) => ChatProgress) =>
        setProgressById((prev) => ({ ...prev, [targetId]: change(prev[targetId] ?? EMPTY_PROGRESS) }));

      let outcome: { content: string } | { error: string } | null = null;
      await readNdjson<ChatStreamEvent>(response.body, (event) => {
        switch (event.type) {
          case "connecting":
            updateProgress((p) => ({ ...p, phase: "connecting" }));
            break;
          case "thinking":
            updateProgress((p) => ({ ...p, phase: "thinking", step: event.step }));
            break;
          case "tool_start":
            updateProgress((p) => ({
              ...p,
              tools: [...p.tools, { id: event.id, server: event.server, tool: event.tool, status: "running" }],
            }));
            break;
          case "tool_end":
            updateProgress((p) => ({
              ...p,
              tools: p.tools.map((t) =>
                t.id === event.id ? { ...t, status: event.ok ? "ok" : "error", ms: event.ms } : t
              ),
            }));
            break;
          case "done":
            outcome = { content: event.content };
            break;
          case "error":
            outcome = { error: event.error };
            break;
        }
      });

      const result = outcome as { content: string } | { error: string } | null;
      if (!result) throw new Error("The connection closed before the reply finished.");
      if ("error" in result) throw new Error(result.error);
      reply(result.content || "No response content.");
    } catch (error) {
      reply(
        error instanceof Error ? `Error: ${error.message}` : "Unexpected error while contacting the server.",
        true
      );
    } finally {
      setPendingIds((prev) => {
        const next = new Set(prev);
        next.delete(targetId);
        return next;
      });
      setProgressById((prev) => {
        const next = { ...prev };
        delete next[targetId];
        return next;
      });
    }
  };

  const startNewChat = () => {
    setActiveId(null);
    setInput("");
    if (isMobileViewport()) setSidebarMode("auto");
  };

  const selectChat = (id: string) => {
    setActiveId(id);
    if (isMobileViewport()) setSidebarMode("auto");
  };

  const removeChat = (id: string) => {
    deleteConversation(id);
    if (activeId === id) setActiveId(null);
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
    <main className="relative min-h-screen overflow-hidden bg-[radial-gradient(circle_at_20%_20%,#fce7f3_0%,transparent_38%),radial-gradient(circle_at_80%_0%,#dbeafe_0%,transparent_36%),linear-gradient(160deg,#f8fafc_0%,#fefce8_48%,#eef2ff_100%)] dark:bg-[radial-gradient(circle_at_20%_20%,#4a044e66_0%,transparent_38%),radial-gradient(circle_at_80%_0%,#1e3a8a66_0%,transparent_36%),linear-gradient(160deg,#020617_0%,#0b1120_48%,#1e1b4b_100%)] px-3 py-4 md:px-8 md:py-8">
      <div className="relative mx-auto flex h-[calc(100vh-2rem)] max-w-7xl gap-4 overflow-hidden rounded-2xl border border-border/70 bg-card/80 p-3 shadow-2xl shadow-slate-200/80 dark:shadow-black/40 backdrop-blur md:h-[calc(100vh-4rem)] md:p-5">
        {sidebarMode !== "closed" && (
          <>
            {/* Mobile: the opened list overlays the chat; tap outside to close. */}
            {sidebarMode === "open" && (
              <button
                type="button"
                aria-label="Close chat list"
                className="absolute inset-0 z-30 bg-black/30 md:hidden"
                onClick={() => setSidebarMode("auto")}
              />
            )}
            <ChatSidebar
              conversations={conversations}
              activeId={activeId}
              pendingIds={pendingIds}
              onSelect={selectChat}
              onNewChat={startNewChat}
              onDelete={removeChat}
              onCollapse={() => setSidebarMode("closed")}
              className={`${sidebarMode === "auto" ? "hidden md:flex" : ""} absolute inset-y-0 left-0 z-40 w-72 border-r border-border bg-card p-3 md:static md:z-auto md:w-64 md:shrink-0 md:bg-transparent md:p-0 md:pr-4`}
            />
          </>
        )}
        <Card className="flex min-h-0 min-w-0 flex-1 border-0 bg-transparent shadow-none">
          <CardHeader className="py-2 pb-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2">
                {sidebarMode !== "open" && (
                  <div className={`flex items-center ${sidebarMode === "auto" ? "md:hidden" : ""}`}>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 shrink-0"
                      onClick={() => setSidebarMode("open")}
                      aria-label="Show chat list"
                      title="Show chat list"
                    >
                      <PanelLeftOpen className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 shrink-0"
                      onClick={startNewChat}
                      aria-label="New chat"
                      title="New chat"
                    >
                      <SquarePen className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              <BrandMark className="h-9 w-9 text-foreground" />
              <div className="flex min-w-0 flex-col">
                <CardTitle className="text-lg font-heading tracking-tight text-foreground">
                  Claudette - MCP Chat Client
                </CardTitle>
                {activeConversation && (
                  <CardDescription className="truncate text-xs text-muted-foreground" title={activeConversation.title}>
                    {activeConversation.title}
                  </CardDescription>
                )}
              </div>
              </div>
              <div className="relative flex shrink-0 items-center gap-2" ref={menuRef}>
                <ThemeToggle />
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
                  <div className="absolute right-0 top-full z-50 mt-1 w-52 overflow-hidden rounded-xl border border-border bg-card shadow-lg">
                    <button
                      className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-foreground/80 hover:bg-muted"
                      onClick={() => { setIsLlmDialogOpen(true); setIsMenuOpen(false); }}
                    >
                      <SlidersHorizontal className="h-4 w-4 text-muted-foreground/70" />
                      Configure LLMs
                    </button>
                    <Separator />
                    <button
                      className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-foreground/80 hover:bg-muted"
                      onClick={() => { setIsMcpDialogOpen(true); setIsMenuOpen(false); }}
                    >
                      <ServerCog className="h-4 w-4 text-muted-foreground/70" />
                      Define MCP Servers
                    </button>
                  </div>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent className="flex min-h-0 flex-1 flex-col gap-2 pt-0">
            {configError && (
              <div className="flex items-start justify-between gap-3 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-sm text-red-800 dark:text-red-200">
                <span>{configError}</span>
                <button className="shrink-0 text-xs underline" onClick={() => setConfigError("")}>
                  Dismiss
                </button>
              </div>
            )}
            {chatSaveError && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
                {chatSaveError}
              </div>
            )}
            {isHydrated && models.length === 0 && !configError && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
                No models configured.{" "}
                <button className="underline" onClick={() => setIsLlmDialogOpen(true)}>
                  Add one
                </button>{" "}
                to start chatting.
              </div>
            )}
            <ScrollArea ref={scrollRootRef} className="min-h-0 flex-1 rounded-xl border border-border bg-card/70 p-4">
              <div className="flex min-h-full flex-col justify-end gap-3 pr-2">
                {messages.length === 0 && !isActivePending && visibleCommandResults.length === 0 && (
                  <div className="m-auto flex max-w-sm flex-col items-center gap-2 py-10 text-center">
                    <Bot className="h-8 w-8 text-muted-foreground/70" />
                    <p className="text-base font-medium text-foreground">Start a new chat</p>
                    <p className="text-sm text-muted-foreground">
                      Ask anything below. Chats are saved in this browser automatically; manage them in the list on
                      the left. Configure models and MCP servers from the menu (☰).
                    </p>
                  </div>
                )}
                {timeline.map((entry) => {
                  if (entry.kind === "command") {
                    return (
                      <CommandResultCard
                        key={entry.result.id}
                        result={entry.result}
                        servers={servers}
                        models={models}
                        catalog={catalog}
                        activeChoice={activeChoice}
                        onDismiss={() => dismissCommandResult(entry.result.id)}
                        onManageServers={() => setIsMcpDialogOpen(true)}
                        onManageModels={() => setIsLlmDialogOpen(true)}
                      />
                    );
                  }
                  const message = entry.message;
                  const isUser = message.role === "user";

                  return (
                    <div
                      key={message.id}
                      className={`max-w-[92%] rounded-2xl border px-3 py-2 text-sm md:max-w-[80%] ${
                        isUser
                          ? "ml-auto border-blue-200 dark:border-blue-900 bg-blue-50 dark:bg-blue-950/50 text-blue-950 dark:text-blue-100"
                          : message.isError
                            ? "mr-auto border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200"
                            : "mr-auto border-border bg-muted/50 text-foreground"
                      }`}
                    >
                      <div className="mb-2 flex items-center gap-2 text-xs uppercase tracking-wide opacity-70">
                        {isUser ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
                        <span>{message.role}</span>
                        <span>•</span>
                        <span>{message.modelName}</span>
                        <span>•</span>
                        <span>{formatMessageTime(message.createdAt)}</span>
                      </div>
                      <p className="whitespace-pre-wrap leading-6">{message.content}</p>
                      {!isUser && (
                        <div className="-mr-1.5 -mb-1 mt-1 flex justify-end">
                          <CopyButton text={message.content} />
                        </div>
                      )}
                    </div>
                  );
                })}
                {isActivePending && (
                  <PendingReply
                    key={activeId}
                    modelName={activeChoice ? toPickerItem(activeChoice).title : "model"}
                    progress={activeId ? progressById[activeId] : undefined}
                  />
                )}
              </div>
            </ScrollArea>

            {/* overflow-visible: the slash-command suggestions pop up above this card. */}
            <Card className="relative overflow-visible rounded-2xl border-border bg-muted/60">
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
                  {commandSuggestions.length > 0 && (
                    <ul
                      id="command-suggestions"
                      role="listbox"
                      aria-label="Commands"
                      className="absolute right-0 bottom-full left-0 z-20 mb-2 overflow-hidden rounded-xl border border-border bg-popover p-1 text-sm shadow-md"
                    >
                      {commandSuggestions.map((c, index) => (
                        <li
                          key={c.id}
                          role="option"
                          aria-selected={index === highlightedSuggestion}
                          onMouseDown={(event) => {
                            event.preventDefault(); // keep focus in the textarea
                            runCommand({ kind: "command", id: c.id });
                          }}
                          onMouseEnter={() => setCommandHighlight(index)}
                          className={`flex cursor-pointer items-baseline gap-2 rounded-lg px-2 py-1.5 ${
                            index === highlightedSuggestion ? "bg-accent text-accent-foreground" : ""
                          }`}
                        >
                          <code className="font-mono font-medium">/{c.name}</code>
                          <span className="text-muted-foreground">{c.description}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <Textarea
                    value={input}
                    onChange={(event) => {
                      setInput(event.target.value);
                      setCommandHighlight(0);
                    }}
                    placeholder="Ask your MCP-enabled assistant… (type / for commands)"
                    className="min-h-[72px] resize-none border-border bg-card pr-14"
                    aria-controls={commandSuggestions.length > 0 ? "command-suggestions" : undefined}
                    onKeyDown={(event) => {
                      if (commandSuggestions.length > 0) {
                        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                          event.preventDefault();
                          const step = event.key === "ArrowDown" ? 1 : -1;
                          setCommandHighlight(
                            (highlightedSuggestion + step + commandSuggestions.length) % commandSuggestions.length
                          );
                          return;
                        }
                        // Tab, or Enter on a partial name like "/mo", runs the highlighted command.
                        if (event.key === "Tab" || (event.key === "Enter" && !event.shiftKey && !parseCommandIsKnown(input))) {
                          event.preventDefault();
                          runCommand({ kind: "command", id: commandSuggestions[highlightedSuggestion].id });
                          return;
                        }
                        if (event.key === "Escape") {
                          event.preventDefault();
                          setInput("");
                          return;
                        }
                      }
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
                    disabled={isActivePending}
                    aria-label="Send message"
                  >
                    <SendHorizontal className="h-4 w-4" />
                  </Button>
                </div>

                {activeChoice && (
                  <div className="mt-2 flex items-center justify-end">
                    <ComposerModelPicker
                      groups={pickerGroups}
                      value={toPickerItem(activeChoice)}
                      onChange={selectModel}
                      isLoading={isCatalogLoading}
                      onOpen={() => {
                        // Retry lists that failed (e.g. a key added to .env.local since).
                        if (!isCatalogLoading && (!catalog || catalog.some((g) => g.error))) void loadCatalog();
                      }}
                    />
                  </div>
                )}
              </CardContent>
            </Card>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
