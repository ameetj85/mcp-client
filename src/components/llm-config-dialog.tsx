"use client";

import type { Dispatch, SetStateAction } from "react";
import { Check, KeyRound, Pencil, Trash2 } from "lucide-react";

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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import type { LlmConfig } from "@/lib/types";

type LlmDraft = Omit<LlmConfig, "id" | "isDefault">;

type LlmConfigDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  models: LlmConfig[];
  editingModelId: string | null;
  llmDraft: LlmDraft;
  llmUseCustomModel: boolean;
  providerModels: Record<LlmConfig["provider"], string[]>;
  setDefaultModel: (id: string) => void;
  startEditLlm: (model: LlmConfig) => void;
  deleteLlm: (id: string) => void;
  setLlmDraft: Dispatch<SetStateAction<LlmDraft>>;
  setLlmUseCustomModel: Dispatch<SetStateAction<boolean>>;
  resetLlmDraft: () => void;
  updateLlm: () => void;
  addLlm: () => void;
};

export function LlmConfigDialog({
  open,
  onOpenChange,
  models,
  editingModelId,
  llmDraft,
  llmUseCustomModel,
  providerModels,
  setDefaultModel,
  startEditLlm,
  deleteLlm,
  setLlmDraft,
  setLlmUseCustomModel,
  resetLlmDraft,
  updateLlm,
  addLlm,
}: LlmConfigDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>LLM Configuration</DialogTitle>
          <DialogDescription>
            Add multiple model providers and choose one default model for chat. API keys stay on the server via environment variables.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3">
          {models.map((model) => (
            <Card key={model.id} className={`border-slate-200 ${editingModelId === model.id ? "ring-2 ring-blue-400" : ""}`}>
              <CardContent className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm font-semibold text-slate-900">{model.label}</p>
                  <p className="text-xs text-slate-600">
                    {model.provider} • {model.model}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    variant={model.isDefault ? "default" : "outline"}
                    className="gap-1"
                    size="sm"
                    onClick={() => setDefaultModel(model.id)}
                  >
                    {model.isDefault ? <Check className="h-3.5 w-3.5" /> : null}
                    {model.isDefault ? "Default" : "Set Default"}
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8 shrink-0"
                    onClick={() => startEditLlm(model)}
                    aria-label="Edit"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8 shrink-0 text-red-500 hover:bg-red-50 hover:text-red-600"
                    onClick={() => deleteLlm(model.id)}
                    aria-label="Delete"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <Separator />

        <div className="grid gap-3">
          <div className="grid gap-2">
            <Label htmlFor="llm-label">Configuration Name</Label>
            <Input
              id="llm-label"
              value={llmDraft.label}
              onChange={(event) =>
                setLlmDraft((prev) => ({ ...prev, label: event.target.value }))
              }
              placeholder="Production GPT"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="llm-provider">Provider</Label>
              <Select
                value={llmDraft.provider}
                onValueChange={(value) => {
                  const provider = (value ?? "openai") as LlmConfig["provider"];
                  setLlmDraft((prev) => ({ ...prev, provider, model: "" }));
                  setLlmUseCustomModel(false);
                }}
              >
                <SelectTrigger id="llm-provider">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="openai">openai</SelectItem>
                  <SelectItem value="azure-openai">azure-openai</SelectItem>
                  <SelectItem value="openai-compatible">openai-compatible</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="llm-model">Model</Label>
              <Select
                value={llmUseCustomModel ? "__custom__" : llmDraft.model}
                onValueChange={(value) => {
                  if (value === "__custom__") {
                    setLlmUseCustomModel(true);
                    setLlmDraft((prev) => ({ ...prev, model: "" }));
                  } else {
                    setLlmUseCustomModel(false);
                    setLlmDraft((prev) => ({ ...prev, model: value ?? "" }));
                  }
                }}
              >
                <SelectTrigger id="llm-model">
                  <SelectValue placeholder="Select a model" />
                </SelectTrigger>
                <SelectContent>
                  {providerModels[llmDraft.provider].map((m) => (
                    <SelectItem key={m} value={m}>{m}</SelectItem>
                  ))}
                  <SelectItem value="__custom__">Custom...</SelectItem>
                </SelectContent>
              </Select>
              {llmUseCustomModel && (
                <Input
                  value={llmDraft.model}
                  onChange={(event) =>
                    setLlmDraft((prev) => ({ ...prev, model: event.target.value }))
                  }
                  placeholder="Enter custom model name"
                />
              )}
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="llm-base-url">Base URL</Label>
            <Input
              id="llm-base-url"
              value={llmDraft.baseUrl}
              onChange={(event) =>
                setLlmDraft((prev) => ({ ...prev, baseUrl: event.target.value }))
              }
              placeholder="https://api.openai.com/v1"
            />
          </div>

          <div className="grid gap-2 md:grid-cols-[1fr_auto] md:items-center">
            <div className="grid gap-2">
              <Label htmlFor="llm-api-key-env">API Key Env Variable</Label>
              <Input
                id="llm-api-key-env"
                value={llmDraft.apiKeyEnvVar}
                onChange={(event) =>
                  setLlmDraft((prev) => ({ ...prev, apiKeyEnvVar: event.target.value }))
                }
                placeholder="OPENAI_API_KEY"
              />
            </div>
            <Badge variant="outline" className="gap-1 rounded-full px-3 py-1">
              <KeyRound className="h-3.5 w-3.5" />
              Server-only secret
            </Badge>
          </div>
        </div>

        <DialogFooter className="gap-2">
          {editingModelId ? (
            <>
              <Button variant="outline" onClick={resetLlmDraft}>Cancel</Button>
              <Button onClick={updateLlm}>Update LLM Configuration</Button>
            </>
          ) : (
            <Button onClick={addLlm}>Add LLM Configuration</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
