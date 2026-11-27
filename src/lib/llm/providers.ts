/**
 * Provider registry — shared by the client (setup UI) and the server (adapters).
 * Contains no secrets: only defaults and capability flags.
 *
 * Adding a new OpenAI-compatible provider is usually a single entry here.
 */

export type Protocol = "anthropic" | "openai" | "azure-openai";

export type ProviderId =
  | "anthropic"
  | "openai"
  | "azure-openai"
  | "openrouter"
  | "gemini"
  | "groq"
  | "mistral"
  | "deepseek"
  | "xai"
  | "together"
  | "ollama"
  | "lmstudio"
  | "openai-compatible";

export type ProviderPreset = {
  id: ProviderId;
  label: string;
  protocol: Protocol;
  /** Used when LlmConfig.baseUrl is empty. Empty here = must be supplied by the user. */
  defaultBaseUrl: string;
  baseUrlPlaceholder: string;
  defaultApiKeyEnvVar: string;
  requiresApiKey: boolean;
  /** Shown before live models are loaded; the live list from the provider takes priority. */
  suggestedModels: string[];
  defaultModel: string;
  supportsEffort: boolean;
  supportsTemperature: boolean;
  /** Whether the provider exposes a model list endpoint. */
  supportsModelList: boolean;
  docsUrl?: string;
  hint?: string;
  group: "Hosted" | "Local" | "Custom";
};

export const PROVIDERS: ProviderPreset[] = [
  {
    id: "anthropic",
    label: "Anthropic (Claude)",
    protocol: "anthropic",
    defaultBaseUrl: "",
    baseUrlPlaceholder: "Default (https://api.anthropic.com)",
    defaultApiKeyEnvVar: "ANTHROPIC_API_KEY",
    requiresApiKey: true,
    suggestedModels: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-fable-5-2"],
    defaultModel: "claude-opus-5-5",
    supportsEffort: true,
    supportsTemperature: false,
    supportsModelList: true,
    docsUrl: "https://platform.claude.com/docs",
    group: "Hosted",
  },
  {
    id: "openai",
    label: "OpenAI",
    protocol: "openai",
    defaultBaseUrl: "https://api.openai.com/v1",
    baseUrlPlaceholder: "https://api.openai.com/v1",
    defaultApiKeyEnvVar: "OPENAI_API_KEY",
    requiresApiKey: true,
    suggestedModels: ["gpt-4.1", "gpt-4.1-mini", "gpt-4o", "gpt-4o-mini", "o3", "o4-mini"],
    defaultModel: "gpt-4.1",
    supportsEffort: false,
    supportsTemperature: true,
    supportsModelList: true,
    group: "Hosted",
  },
  {
    id: "azure-openai",
    label: "Azure OpenAI",
    protocol: "azure-openai",
    defaultBaseUrl: "",
    baseUrlPlaceholder: "https://<resource>.openai.azure.com",
    defaultApiKeyEnvVar: "AZURE_OPENAI_API_KEY",
    requiresApiKey: true,
    suggestedModels: [],
    defaultModel: "",
    supportsEffort: false,
    supportsTemperature: true,
    supportsModelList: false,
    hint: "Model = your deployment name. Base URL = your resource endpoint.",
    group: "Hosted",
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    protocol: "openai",
    defaultBaseUrl: "https://openrouter.ai/api/v1",
    baseUrlPlaceholder: "https://openrouter.ai/api/v1",
    defaultApiKeyEnvVar: "OPENROUTER_API_KEY",
    requiresApiKey: true,
    suggestedModels: [],
    defaultModel: "",
    supportsEffort: false,
    supportsTemperature: true,
    supportsModelList: true,
    group: "Hosted",
  },
  {
    id: "gemini",
    label: "Google Gemini (OpenAI-compatible)",
    protocol: "openai",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    baseUrlPlaceholder: "https://generativelanguage.googleapis.com/v1beta/openai",
    defaultApiKeyEnvVar: "GEMINI_API_KEY",
    requiresApiKey: true,
    suggestedModels: ["gemini-2.5-pro", "gemini-2.5-flash"],
    defaultModel: "gemini-2.5-flash",
    supportsEffort: false,
    supportsTemperature: true,
    supportsModelList: true,
    group: "Hosted",
  },
  {
    id: "groq",
    label: "Groq",
    protocol: "openai",
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    baseUrlPlaceholder: "https://api.groq.com/openai/v1",
    defaultApiKeyEnvVar: "GROQ_API_KEY",
    requiresApiKey: true,
    suggestedModels: [],
    defaultModel: "",
    supportsEffort: false,
    supportsTemperature: true,
    supportsModelList: true,
    group: "Hosted",
  },
  {
    id: "mistral",
    label: "Mistral",
    protocol: "openai",
    defaultBaseUrl: "https://api.mistral.ai/v1",
    baseUrlPlaceholder: "https://api.mistral.ai/v1",
    defaultApiKeyEnvVar: "MISTRAL_API_KEY",
    requiresApiKey: true,
    suggestedModels: [],
    defaultModel: "",
    supportsEffort: false,
    supportsTemperature: true,
    supportsModelList: true,
    group: "Hosted",
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    protocol: "openai",
    defaultBaseUrl: "https://api.deepseek.com/v1",
    baseUrlPlaceholder: "https://api.deepseek.com/v1",
    defaultApiKeyEnvVar: "DEEPSEEK_API_KEY",
    requiresApiKey: true,
    suggestedModels: [],
    defaultModel: "",
    supportsEffort: false,
    supportsTemperature: true,
    supportsModelList: true,
    group: "Hosted",
  },
  {
    id: "xai",
    label: "xAI",
    protocol: "openai",
    defaultBaseUrl: "https://api.x.ai/v1",
    baseUrlPlaceholder: "https://api.x.ai/v1",
    defaultApiKeyEnvVar: "XAI_API_KEY",
    requiresApiKey: true,
    suggestedModels: [],
    defaultModel: "",
    supportsEffort: false,
    supportsTemperature: true,
    supportsModelList: true,
    group: "Hosted",
  },
  {
    id: "together",
    label: "Together AI",
    protocol: "openai",
    defaultBaseUrl: "https://api.together.xyz/v1",
    baseUrlPlaceholder: "https://api.together.xyz/v1",
    defaultApiKeyEnvVar: "TOGETHER_API_KEY",
    requiresApiKey: true,
    suggestedModels: [],
    defaultModel: "",
    supportsEffort: false,
    supportsTemperature: true,
    supportsModelList: true,
    group: "Hosted",
  },
  {
    id: "ollama",
    label: "Ollama",
    protocol: "openai",
    defaultBaseUrl: "http://localhost:11434/v1",
    baseUrlPlaceholder: "http://localhost:11434/v1",
    defaultApiKeyEnvVar: "",
    requiresApiKey: false,
    suggestedModels: [],
    defaultModel: "",
    supportsEffort: false,
    supportsTemperature: true,
    supportsModelList: true,
    hint: "Use a model that supports tool calling for MCP tools to work.",
    group: "Local",
  },
  {
    id: "lmstudio",
    label: "LM Studio",
    protocol: "openai",
    defaultBaseUrl: "http://localhost:1234/v1",
    baseUrlPlaceholder: "http://localhost:1234/v1",
    defaultApiKeyEnvVar: "",
    requiresApiKey: false,
    suggestedModels: [],
    defaultModel: "",
    supportsEffort: false,
    supportsTemperature: true,
    supportsModelList: true,
    group: "Local",
  },
  {
    id: "openai-compatible",
    label: "Other OpenAI-compatible",
    protocol: "openai",
    defaultBaseUrl: "",
    baseUrlPlaceholder: "https://your-endpoint/v1",
    defaultApiKeyEnvVar: "",
    requiresApiKey: false,
    suggestedModels: [],
    defaultModel: "",
    supportsEffort: false,
    supportsTemperature: true,
    supportsModelList: true,
    hint: "Any server exposing /chat/completions (vLLM, LiteLLM, etc.).",
    group: "Custom",
  },
];

const PROVIDER_MAP = new Map(PROVIDERS.map((p) => [p.id, p]));

export function getProvider(id: string): ProviderPreset {
  return PROVIDER_MAP.get(id as ProviderId) ?? PROVIDER_MAP.get("openai-compatible")!;
}

export function isProviderId(id: unknown): id is ProviderId {
  return typeof id === "string" && PROVIDER_MAP.has(id as ProviderId);
}

export function resolveBaseUrl(provider: ProviderPreset, baseUrl: string): string {
  return (baseUrl.trim() || provider.defaultBaseUrl).replace(/\/+$/, "");
}

/** Env var names that may be referenced from config (they're read server-side and sent upstream). */
export const SECRET_ENV_VAR_PATTERN = /^[A-Z][A-Z0-9_]*_(API_KEY|KEY|TOKEN|SECRET|AUTH|AUTH_HEADER|HEADER)$/;

export const EFFORT_LEVELS = ["low", "medium", "high", "xhigh", "max"] as const;
