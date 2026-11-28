"use client";

import { useState } from "react";
import { AlertTriangle, Check, CheckCircle2, KeyRound, Loader2, Pencil, PlugZap, Trash2, XCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModelPicker } from "@/components/model-picker";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { useEnvStatus, type EnvVarStatus } from "@/lib/client/use-env-status";
import { EFFORT_LEVELS, getProvider, PROVIDERS, type ProviderId } from "@/lib/llm/providers";
import type { EffortLevel, LlmConfig, ProbeResult } from "@/lib/types";

type LlmDraft = Omit<LlmConfig, "id" | "isDefault">;

const PROVIDER_ITEMS = Object.fromEntries(PROVIDERS.map((p) => [p.id, p.label]));
const PROVIDER_GROUPS = (["Hosted", "Local", "Custom"] as const).map((group) => ({
  group,
  providers: PROVIDERS.filter((p) => p.group === group),
}));
const EFFORT_ITEMS: Record<string, string> = {
  default: "Model default",
  ...Object.fromEntries(EFFORT_LEVELS.map((e) => [e, e])),
};

function draftForProvider(providerId: ProviderId): LlmDraft {
  const preset = getProvider(providerId);
  return {
    label: "",
    provider: providerId,
    model: preset.defaultModel,
    apiKeyEnvVar: preset.defaultApiKeyEnvVar,
    baseUrl: "",
    apiVersion: "",
    effort: preset.supportsEffort ? "medium" : "",
    temperature: null,
    maxTokens: null,
    systemPrompt: "",
  };
}

const EMPTY_DRAFT = draftForProvider("anthropic");

function EnvStatusBadge({ name, status }: { name: string; status?: EnvVarStatus }) {
  if (!name) return null;
  if (status === "set") {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="h-3.5 w-3.5" /> {name} is set on the server
      </span>
    );
  }
  if (status === "missing") {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
        <AlertTriangle className="h-3.5 w-3.5" /> {name} is not set — add it to .env.local and restart the server
      </span>
    );
  }
  if (status === "invalid") {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-red-600 dark:text-red-400">
        <XCircle className="h-3.5 w-3.5" /> Use an upper-case name ending in _API_KEY, _KEY, _TOKEN or _SECRET
      </span>
    );
  }
  return null;
}

type LlmConfigDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  models: LlmConfig[];
  /** Persists a new or edited model. Resolves to an error message, or null on success. */
  onSave: (model: LlmDraft, id: string | null) => Promise<string | null>;
  onDelete: (id: string) => void;
  onSetDefault: (id: string) => void;
};

export function LlmConfigDialog({ open, onOpenChange, models, onSave, onDelete, onSetDefault }: LlmConfigDialogProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<LlmDraft>(EMPTY_DRAFT);
  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [isProbing, setIsProbing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const preset = getProvider(draft.provider);
  const envStatus = useEnvStatus([...models.map((m) => m.apiKeyEnvVar), draft.apiKeyEnvVar], open);
  const modelOptions = probe?.ok && probe.models.length > 0 ? probe.models : preset.suggestedModels;

  const set = <K extends keyof LlmDraft>(key: K, value: LlmDraft[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const reset = () => {
    setEditingId(null);
    setDraft(EMPTY_DRAFT);
    setProbe(null);
    setError("");
  };

  const startEdit = (model: LlmConfig) => {
    const { id, isDefault, ...rest } = model;
    void isDefault;
    setEditingId(id);
    setDraft({ ...EMPTY_DRAFT, ...rest });
    setProbe(null);
    setError("");
  };

  const changeProvider = (providerId: ProviderId) => {
    const prevPreset = getProvider(draft.provider);
    const next = draftForProvider(providerId);
    setDraft((prev) => ({
      ...next,
      // Keep a name the user typed; keep a custom env var name rather than overwriting it.
      label: prev.label,
      apiKeyEnvVar:
        prev.apiKeyEnvVar && prev.apiKeyEnvVar !== prevPreset.defaultApiKeyEnvVar
          ? prev.apiKeyEnvVar
          : next.apiKeyEnvVar,
      systemPrompt: prev.systemPrompt,
    }));
    setProbe(null);
    setError("");
  };

  const runProbe = async () => {
    setIsProbing(true);
    setProbe(null);
    try {
      const response = await fetch("/api/llm/probe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: draft }),
      });
      setProbe((await response.json()) as ProbeResult);
    } catch (probeError) {
      setProbe({
        ok: false,
        latencyMs: 0,
        models: [],
        error: probeError instanceof Error ? probeError.message : "Request failed.",
      });
    } finally {
      setIsProbing(false);
    }
  };

  const save = async () => {
    const label = draft.label.trim() || `${preset.label} · ${draft.model.trim()}`;
    if (!draft.model.trim()) {
      setError(preset.protocol === "azure-openai" ? "Enter your deployment name." : "Choose or type a model.");
      return;
    }
    if (preset.protocol !== "anthropic" && !preset.defaultBaseUrl && !draft.baseUrl.trim()) {
      setError(`${preset.label} needs a base URL.`);
      return;
    }
    if (preset.requiresApiKey && !draft.apiKeyEnvVar.trim()) {
      setError("Enter the name of the env variable that holds the API key.");
      return;
    }
    setIsSaving(true);
    const saveError = await onSave({ ...draft, label }, editingId);
    setIsSaving(false);
    if (saveError) {
      setError(saveError);
    } else {
      reset();
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>LLM Configuration</DialogTitle>
          <DialogDescription>
            Pick a provider, test the connection, and choose a default model. API keys stay on the server in
            environment variables; only their names are saved.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3">
          {models.length === 0 && <p className="text-sm text-muted-foreground">No models yet. Add one below.</p>}
          {models.map((model) => {
            const status = model.apiKeyEnvVar ? envStatus[model.apiKeyEnvVar] : undefined;
            return (
              <Card key={model.id} className={`border-border ${editingId === model.id ? "ring-2 ring-blue-400" : ""}`}>
                <CardContent className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm font-semibold text-foreground">{model.label}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {getProvider(model.provider).label} • {model.model}
                    </p>
                    {status === "missing" && (
                      <p className="flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="h-3 w-3" /> {model.apiKeyEnvVar} not set
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      variant={model.isDefault ? "default" : "outline"}
                      className="gap-1"
                      size="sm"
                      onClick={() => onSetDefault(model.id)}
                    >
                      {model.isDefault ? <Check className="h-3.5 w-3.5" /> : null}
                      {model.isDefault ? "Default" : "Set Default"}
                    </Button>
                    <Button variant="outline" size="icon" className="h-8 w-8 shrink-0" onClick={() => startEdit(model)} aria-label="Edit">
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8 shrink-0 text-red-500 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-300"
                      onClick={() => {
                        onDelete(model.id);
                        if (editingId === model.id) reset();
                      }}
                      aria-label="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <Separator />

        <div className="grid gap-3">
          <p className="text-sm font-medium text-foreground">{editingId ? "Edit model" : "Add a model"}</p>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="llm-provider">Provider</Label>
              <Select
                items={PROVIDER_ITEMS}
                value={draft.provider}
                onValueChange={(value) => changeProvider((value ?? "anthropic") as ProviderId)}
              >
                <SelectTrigger id="llm-provider" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PROVIDER_GROUPS.map(({ group, providers }) => (
                    <SelectGroup key={group}>
                      <SelectLabel>{group}</SelectLabel>
                      {providers.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="llm-label">Display name</Label>
              <Input
                id="llm-label"
                value={draft.label}
                onChange={(event) => set("label", event.target.value)}
                placeholder={draft.model ? `${preset.label} · ${draft.model}` : "e.g. Claude for research"}
              />
            </div>
          </div>
          {preset.hint && <p className="-mt-1 text-xs text-muted-foreground">{preset.hint}</p>}

          <div className="grid gap-2">
            <Label htmlFor="llm-base-url">
              Base URL{" "}
              {preset.defaultBaseUrl || preset.protocol === "anthropic" ? (
                <span className="font-normal text-muted-foreground/70">(optional)</span>
              ) : null}
            </Label>
            <Input
              id="llm-base-url"
              value={draft.baseUrl}
              onChange={(event) => set("baseUrl", event.target.value)}
              placeholder={preset.baseUrlPlaceholder}
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="llm-api-key-env">
              API key env variable{" "}
              {!preset.requiresApiKey && <span className="font-normal text-muted-foreground/70">(optional)</span>}
            </Label>
            <div className="flex items-center gap-2">
              <Input
                id="llm-api-key-env"
                value={draft.apiKeyEnvVar}
                onChange={(event) => set("apiKeyEnvVar", event.target.value.toUpperCase())}
                placeholder={preset.defaultApiKeyEnvVar || "Not required"}
              />
              <Badge variant="outline" className="shrink-0 gap-1 rounded-full px-3 py-1">
                <KeyRound className="h-3.5 w-3.5" />
                Server-only
              </Badge>
            </div>
            <EnvStatusBadge name={draft.apiKeyEnvVar.trim()} status={envStatus[draft.apiKeyEnvVar.trim()]} />
          </div>

          <div className="grid gap-2">
            <div className="flex items-end justify-between gap-2">
              <Label htmlFor="llm-model">{preset.protocol === "azure-openai" ? "Deployment name" : "Model"}</Label>
              <Button type="button" variant="outline" size="sm" className="gap-1" onClick={runProbe} disabled={isProbing}>
                {isProbing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PlugZap className="h-3.5 w-3.5" />}
                {preset.supportsModelList ? "Test & load models" : "Test connection"}
              </Button>
            </div>
            <ModelPicker
              id="llm-model"
              value={draft.model}
              onChange={(value) => set("model", value)}
              models={modelOptions}
              isLoading={isProbing}
              onOpen={() => {
                // Load the live list the first time the dropdown opens.
                if (!probe && !isProbing && preset.supportsModelList) void runProbe();
              }}
              placeholder={preset.defaultModel || (preset.protocol === "azure-openai" ? "my-gpt-deployment" : "Type or pick a model")}
            />
            {probe &&
              (probe.ok ? (
                <p className="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Connected in {probe.latencyMs} ms
                  {probe.models.length > 0 ? ` · ${probe.models.length} models available (pick from the list)` : ""}
                </p>
              ) : (
                <p className="flex items-start gap-1 text-xs text-red-600 dark:text-red-400">
                  <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {probe.error}
                </p>
              ))}
          </div>

          <details className="rounded-lg border border-border px-3 py-2">
            <summary className="cursor-pointer text-sm text-foreground/80">Advanced</summary>
            <div className="mt-3 grid gap-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {preset.supportsEffort && (
                  <div className="grid gap-2">
                    <Label htmlFor="llm-effort">Effort</Label>
                    <Select
                      items={EFFORT_ITEMS}
                      value={draft.effort || "default"}
                      onValueChange={(value) =>
                        set("effort", !value || value === "default" ? "" : (value as EffortLevel))
                      }
                    >
                      <SelectTrigger id="llm-effort" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(EFFORT_ITEMS).map(([value, label]) => (
                          <SelectItem key={value} value={value}>
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">Higher effort = deeper reasoning, more tokens.</p>
                  </div>
                )}
                {preset.supportsTemperature && (
                  <div className="grid gap-2">
                    <Label htmlFor="llm-temperature">Temperature</Label>
                    <Input
                      id="llm-temperature"
                      type="number"
                      min={0}
                      max={2}
                      step={0.1}
                      value={draft.temperature ?? ""}
                      onChange={(event) =>
                        set("temperature", event.target.value === "" ? null : Number(event.target.value))
                      }
                      placeholder="Provider default"
                    />
                    <p className="text-xs text-muted-foreground">Leave empty for reasoning models that reject it.</p>
                  </div>
                )}
                <div className="grid gap-2">
                  <Label htmlFor="llm-max-tokens">Max output tokens</Label>
                  <Input
                    id="llm-max-tokens"
                    type="number"
                    min={1}
                    step={1}
                    value={draft.maxTokens ?? ""}
                    onChange={(event) =>
                      set("maxTokens", event.target.value === "" ? null : Math.trunc(Number(event.target.value)))
                    }
                    placeholder={preset.protocol === "anthropic" ? "64000" : "Provider default"}
                  />
                </div>
                {preset.protocol === "azure-openai" && (
                  <div className="grid gap-2">
                    <Label htmlFor="llm-api-version">API version</Label>
                    <Input
                      id="llm-api-version"
                      value={draft.apiVersion ?? ""}
                      onChange={(event) => set("apiVersion", event.target.value)}
                      placeholder="2024-10-21"
                    />
                  </div>
                )}
              </div>
              <div className="grid gap-2">
                <Label htmlFor="llm-system-prompt">System prompt</Label>
                <Textarea
                  id="llm-system-prompt"
                  value={draft.systemPrompt ?? ""}
                  onChange={(event) => set("systemPrompt", event.target.value)}
                  placeholder="Leave empty to use the built-in MCP assistant prompt."
                  className="min-h-[72px]"
                />
              </div>
            </div>
          </details>

          {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
        </div>

        <DialogFooter className="gap-2">
          {editingId && (
            <Button variant="outline" onClick={reset}>
              Cancel
            </Button>
          )}
          <Button onClick={save} disabled={isSaving}>
            {isSaving ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : null}
            {editingId ? "Update model" : "Add model"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
