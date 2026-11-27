import "server-only";

import { promises as fs } from "node:fs";
import path from "node:path";

import { EFFORT_LEVELS, isProviderId, SECRET_ENV_VAR_PATTERN } from "@/lib/llm/providers";
import type { AppConfig, EffortLevel, LlmConfig, McpServerConfig } from "@/lib/types";

/**
 * Server-side source of truth for model and MCP server configuration.
 * Stored as JSON next to the app (gitignored). API keys are never stored here —
 * only the *names* of env vars that hold them.
 */
export const CONFIG_PATH = process.env.MCP_CLIENT_CONFIG_PATH
  ? path.resolve(process.env.MCP_CLIENT_CONFIG_PATH)
  : path.join(process.cwd(), "mcp-client.config.json");

export const DEFAULT_CONFIG: AppConfig = {
  models: [
    {
      id: "model-anthropic",
      label: "Claude Opus 5.5",
      provider: "anthropic",
      model: "claude-opus-5-5",
      apiKeyEnvVar: "ANTHROPIC_API_KEY",
      baseUrl: "",
      effort: "medium",
      isDefault: true,
    },
    {
      id: "model-openai",
      label: "OpenAI",
      provider: "openai",
      model: "gpt-4.1",
      apiKeyEnvVar: "OPENAI_API_KEY",
      baseUrl: "",
      isDefault: false,
    },
  ],
  servers: [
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
  ],
};

export class ConfigValidationError extends Error {}

const str = (value: unknown, max = 2000): string =>
  typeof value === "string" ? value.slice(0, max) : "";

function checkEnvVarName(name: string, field: string, owner: string): void {
  if (name && !SECRET_ENV_VAR_PATTERN.test(name)) {
    throw new ConfigValidationError(
      `${owner}: ${field} "${name}" must be an upper-case env var name ending in _API_KEY, _KEY, _TOKEN, _SECRET, _AUTH or _HEADER.`
    );
  }
}

function checkUrl(value: string, field: string, owner: string): void {
  if (!value) {
    return;
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new ConfigValidationError(`${owner}: ${field} "${value}" is not a valid URL.`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ConfigValidationError(`${owner}: ${field} must use http or https.`);
  }
}

export function normalizeModel(raw: unknown): LlmConfig {
  const m = (raw ?? {}) as Record<string, unknown>;
  const label = str(m.label, 200).trim();
  const owner = `Model "${label || "unnamed"}"`;

  // Configs saved by earlier versions may carry a provider id we no longer know.
  const provider = isProviderId(m.provider) ? m.provider : "openai-compatible";
  const model = str(m.model, 300).trim();
  const apiKeyEnvVar = str(m.apiKeyEnvVar, 200).trim();
  const baseUrl = str(m.baseUrl, 1000).trim();

  if (!label) throw new ConfigValidationError("Each model needs a name.");
  if (!model) throw new ConfigValidationError(`${owner}: model is required.`);
  checkEnvVarName(apiKeyEnvVar, "API key env variable", owner);
  checkUrl(baseUrl, "base URL", owner);

  const effort = EFFORT_LEVELS.includes(m.effort as EffortLevel) ? (m.effort as EffortLevel) : "";
  const temperature =
    typeof m.temperature === "number" && Number.isFinite(m.temperature)
      ? Math.min(2, Math.max(0, m.temperature))
      : null;
  const maxTokens =
    typeof m.maxTokens === "number" && Number.isInteger(m.maxTokens) && m.maxTokens > 0
      ? Math.min(m.maxTokens, 128000)
      : null;

  return {
    id: str(m.id, 100) || crypto.randomUUID(),
    label,
    provider,
    model,
    apiKeyEnvVar,
    baseUrl,
    isDefault: m.isDefault === true,
    apiVersion: str(m.apiVersion, 50).trim(),
    effort,
    temperature,
    maxTokens,
    systemPrompt: str(m.systemPrompt, 20000),
  };
}

export function normalizeServer(raw: unknown): McpServerConfig {
  const s = (raw ?? {}) as Record<string, unknown>;
  const name = str(s.name, 200).trim();
  const owner = `MCP server "${name || "unnamed"}"`;
  const transport = s.transport === "sse" || s.transport === "http" ? s.transport : "stdio";
  const command = str(s.command, 1000).trim();
  const endpoint = str(s.endpoint, 1000).trim();
  const authHeaderEnvVar = str(s.authHeaderEnvVar, 200).trim();
  const envJson = str(s.envJson, 20000) || "{}";

  if (!name) throw new ConfigValidationError("Each MCP server needs a name.");
  if (transport === "stdio" && !command) throw new ConfigValidationError(`${owner}: command is required.`);
  if (transport !== "stdio") {
    if (!endpoint) throw new ConfigValidationError(`${owner}: endpoint is required.`);
    checkUrl(endpoint, "endpoint", owner);
  }
  checkEnvVarName(authHeaderEnvVar, "auth header env variable", owner);
  try {
    const parsed = JSON.parse(envJson);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
  } catch {
    throw new ConfigValidationError(`${owner}: environment variables must be a JSON object.`);
  }

  return {
    id: str(s.id, 100) || crypto.randomUUID(),
    name,
    transport,
    command,
    args: str(s.args, 5000),
    endpoint,
    authHeaderEnvVar,
    envJson,
    timeoutMs: str(s.timeoutMs, 10) || "30000",
    enabled: s.enabled !== false,
  };
}

function ensureSingleDefault(models: LlmConfig[]): LlmConfig[] {
  if (models.length === 0) return models;
  const idx = Math.max(0, models.findIndex((m) => m.isDefault));
  return models.map((m, i) => ({ ...m, isDefault: i === idx }));
}

export function normalizeConfig(raw: unknown): AppConfig {
  const c = (raw ?? {}) as Record<string, unknown>;
  const models = Array.isArray(c.models) ? c.models.slice(0, 100).map(normalizeModel) : [];
  const servers = Array.isArray(c.servers) ? c.servers.slice(0, 100).map(normalizeServer) : [];
  return { models: ensureSingleDefault(models), servers };
}

export async function readConfig(): Promise<{ config: AppConfig; isNew: boolean }> {
  let text: string;
  try {
    text = await fs.readFile(CONFIG_PATH, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { config: structuredClone(DEFAULT_CONFIG), isNew: true };
    }
    throw error;
  }
  try {
    return { config: normalizeConfig(JSON.parse(text)), isNew: false };
  } catch (error) {
    throw new Error(
      `Could not load ${path.basename(CONFIG_PATH)}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

let writeQueue: Promise<unknown> = Promise.resolve();

/** Validates and persists a partial update. Writes are serialized and atomic (tmp + rename). */
export async function updateConfig(patch: Partial<AppConfig>): Promise<AppConfig> {
  const run = async () => {
    const { config: current } = await readConfig();
    const next = normalizeConfig({
      models: patch.models ?? current.models,
      servers: patch.servers ?? current.servers,
    });
    const tmp = `${CONFIG_PATH}.${process.pid}.tmp`;
    await fs.writeFile(tmp, `${JSON.stringify(next, null, 2)}\n`, "utf8");
    await fs.rename(tmp, CONFIG_PATH);
    return next;
  };
  const result = writeQueue.then(run, run);
  writeQueue = result.catch(() => undefined);
  return result;
}
