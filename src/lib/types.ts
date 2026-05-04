export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  modelName: string;
  createdAt: string;
};

export type LlmConfig = {
  id: string;
  label: string;
  provider: "openai" | "azure-openai" | "openai-compatible";
  model: string;
  apiKeyEnvVar: string;
  baseUrl: string;
  isDefault: boolean;
};

export type McpServerConfig = {
  id: string;
  name: string;
  transport: "stdio" | "sse" | "http";
  command: string;
  args: string;
  endpoint: string;
  authHeaderEnvVar: string;
  envJson: string;
  timeoutMs: string;
  enabled: boolean;
};

export type ChatApiMessage = {
  role: "user" | "assistant";
  content: string;
};
