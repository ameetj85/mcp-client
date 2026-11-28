# Technical Documentation — MCP Chat Client

## Overview

**Claudette** is a browser-based chat application built with Next.js 16. It talks to Anthropic Claude models through the official Anthropic SDK, and to any OpenAI-compatible LLM (OpenAI, Azure OpenAI, OpenRouter, Gemini, Groq, Ollama, LM Studio, vLLM, …) over the Chat Completions protocol. It can connect to one or more Model Context Protocol (MCP) servers, and the model can call their tools automatically during a conversation (agentic tool-use loop).

---

## Technology Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router, React 19) |
| Language | TypeScript 5 |
| Styling | Tailwind CSS 4 + shadcn/ui components |
| LLM SDKs | `@anthropic-ai/sdk` (Claude); plain `fetch` for OpenAI-compatible APIs |
| MCP SDK | `@modelcontextprotocol/sdk` v1.29 |
| React compiler | Babel React Compiler plugin |

---

## Repository Structure

```
docs/diagrams/
├── chat-flow.mjs                    # Generates chat-flow.svg (run with node)
└── chat-flow.svg                    # End-to-end chat flow diagram (see "Chat Flow")
src/
├── app/
│   ├── layout.tsx                   # Root layout; inline theme script runs before first paint
│   ├── icon.svg                     # Favicon (silhouette logo; adapts to light/dark browser UI)
│   ├── page.tsx                     # Chat page (client component)
│   └── api/
│       ├── chat/route.ts            # POST /api/chat — tool-use loop
│       ├── config/route.ts          # GET/PUT /api/config — saved models + MCP servers
│       ├── config/env-status/route.ts  # GET — is each env var set? (never returns values)
│       ├── llm/probe/route.ts       # POST — test connection + list models
│       └── llm/models/route.ts      # GET — every model on every configured connection (composer picker)
├── components/
│   ├── brand-mark.tsx               # Header logo (same artwork as app/icon.svg; keep in sync)
│   ├── composer-model-picker.tsx    # Composer dropdown: all models, grouped by provider, searchable (Base UI Combobox)
│   ├── chat-sidebar.tsx             # Saved-chat list grouped by date; new/select/delete
│   ├── command-result-card.tsx      # Slash-command output cards (/mcp, /models, /help)
│   ├── copy-button.tsx              # "Copy to Clipboard" icon on replies (Clipboard API + execCommand fallback)
│   ├── pending-reply.tsx            # Placeholder bubble: status, elapsed time, live MCP tool calls
│   ├── model-picker.tsx             # LLM dialog's model ID field (Base UI Autocomplete); free text allowed
│   ├── theme-toggle.tsx             # Light / Dark / System dropdown
│   ├── llm-config-dialog.tsx        # LLM setup (owns its own form state)
│   ├── mcp-server-config-dialog.tsx # MCP server setup
│   └── ui/                          # shadcn/ui primitives
└── lib/
    ├── types.ts                     # Shared types (ChatMessage, Conversation, LlmConfig, McpServerConfig, …)
    ├── theme.ts                     # Theme preference storage + pre-paint init script
    ├── llm/providers.ts             # Provider registry (shared client/server, no secrets)
    ├── client/use-env-status.ts     # Hook: env var presence for the setup UI
    ├── client/chat-store.ts         # Saved chats in localStorage (useSyncExternalStore)
    ├── client/ndjson.ts             # Reads the /api/chat NDJSON progress stream
    ├── client/chat-commands.ts      # Slash-command definitions, parser, suggestions
    └── server/                      # Server-only modules (`import "server-only"`)
        ├── config-store.ts          # Read/validate/write mcp-client.config.json
        ├── request-guard.ts         # Cross-origin guard, body size cap, redacting logger
        ├── mcp.ts                   # MCP client lifecycle + tool result helpers
        └── llm/
            ├── types.ts             # LlmAdapter / LlmSession interfaces
            ├── index.ts             # createAdapter(config) — picks adapter by protocol
            ├── anthropic.ts         # Anthropic Messages API adapter (official SDK)
            └── openai.ts            # Chat Completions adapter (OpenAI, Azure, compatible)
```

---

## Configuration

### Storage

Model and MCP server configuration lives **server-side** in `mcp-client.config.json` in the project root (gitignored). Set `MCP_CLIENT_CONFIG_PATH` to use a different file. The file holds env var **names** only, never API key values.

- `GET /api/config` returns `{ models, servers, isNew }`. `isNew: true` means the file doesn't exist yet and the built-in defaults were returned.
- `PUT /api/config` takes `{ models?, servers? }`. Each list given replaces the stored list after validation (`normalizeConfig`). Writes are serialized and atomic (temp file + rename).
- On first load with no config file, the UI migrates any settings found in the old `localStorage` keys (`mcp-client.models`, `mcp-client.servers`) and then deletes them.

### Validation (`config-store.ts`)

- Env var names (`apiKeyEnvVar`, `authHeaderEnvVar`) must match `SECRET_ENV_VAR_PATTERN`: upper case, ending in `_API_KEY`, `_KEY`, `_TOKEN`, `_SECRET`, `_AUTH`, `_AUTH_HEADER` or `_HEADER`. This stops config from pointing at unrelated server env vars (for example `PATH`) and sending them upstream.
- Base URLs and endpoints must be `http`/`https`.
- `envJson` must be a JSON object. Exactly one model is the default.
- Unknown provider IDs from older configs fall back to `openai-compatible`.

### `LlmConfig`

| Field | Purpose |
|---|---|
| `id`, `label`, `isDefault` | Identity and display |
| `provider` | A `ProviderId` from the registry (`anthropic`, `openai`, `azure-openai`, `openrouter`, `ollama`, …) |
| `model` | Model ID (Azure: the deployment name) |
| `apiKeyEnvVar` | Name of the env var holding the key; empty for keyless local servers |
| `baseUrl` | Empty = the provider preset's default |
| `apiVersion` | Azure only (default `2024-10-21`) |
| `effort` | Anthropic only: `output_config.effort` (`low` … `max`); empty = model default |
| `temperature` | OpenAI-protocol only; `null` = omitted from the request |
| `maxTokens` | `null` = adapter default (Anthropic: 64000) |
| `systemPrompt` | Overrides the built-in system prompt |

### `McpServerConfig`

Unchanged from earlier versions: `name`, `transport` (`stdio` / `sse` / `http`), `command`, `args`, `endpoint`, `authHeaderEnvVar`, `envJson`, `timeoutMs`, `enabled`. `timeoutMs` is now enforced for connecting, listing tools and every tool call.

How `mcp.ts` uses these fields:

- **stdio:** the child process gets the app server's whole `process.env` (including `.env.local`), with `envJson` merged on top. `args` is split on whitespace, and quoted tokens are kept together. The working directory is `process.cwd()`. Because `envJson` is stored in plain text in the config file, document secrets as `.env.local` entries instead. For Docker-based servers, use `-e NAME` (no value) to forward one variable.
- **http / sse:** `process.env[authHeaderEnvVar]` is sent unchanged as the `Authorization` header, so the value must include the scheme (`Bearer …`). A missing variable fails the request with "Missing required environment variable".

### Browser-side state

These stay in `localStorage` and never reach the server config:

| Key | Contents |
|---|---|
| `mcp-client.chats.v1` | `{ version: 1, conversations: Conversation[] }`. Each `Conversation` has `id`, `title` (first message, max 60 chars), `createdAt`, `updatedAt` and `messages`. Sorted by `updatedAt`; synced across tabs via the `storage` event. |
| `mcp-client.selected-model` | JSON `{ configId, model }` picked in the composer dropdown. `page.tsx` sends it as `modelId` + `model`, or the default config if `configId` no longer exists. A bare config ID from earlier builds is still accepted. |
| `mcp-client.theme` | `light` or `dark`; absent = `system`. An inline script in `layout.tsx` applies it before hydration to avoid a flash. |

`chat-store.ts` keeps an in-memory cache so `useSyncExternalStore` gets a stable snapshot. If a write fails (usually `QuotaExceededError`), the in-memory copy is kept and the UI shows a warning.

---

## Provider Registry (`src/lib/llm/providers.ts`)

Each `ProviderPreset` declares its `protocol` (`anthropic` | `openai` | `azure-openai`), default base URL, default env var name, whether a key is required, suggested models, and capability flags (`supportsEffort`, `supportsTemperature`, `supportsModelList`). The setup UI and the server both read it.

**Adding an OpenAI-compatible provider is a single registry entry.** No adapter changes are needed.

---

## LLM Adapter Layer (`src/lib/server/llm/`)

```ts
interface LlmAdapter {
  start(opts: { system, messages, tools, signal }): LlmSession;
  listModels(signal?): Promise<string[]>;
  ping(signal?): Promise<string[]>;   // cheapest call proving endpoint + credentials
}
interface LlmSession {
  next(): Promise<{ text, toolCalls, stop: "done" | "tool_use" | "refusal" | "length" }>;
  addToolResults(results: { id, content, isError? }[]): void;
}
```

Each session keeps its **native** message history, so nothing is lost in translation between formats.

### Anthropic adapter

- Uses `client.beta.messages.stream(...).finalMessage()`. Streaming avoids HTTP timeouts with the 64K default `max_tokens`.
- `thinking` is omitted (current Claude models default to adaptive thinking). No `temperature` is sent, since current models reject sampling parameters.
- The full assistant `content` (thinking, fallback and `tool_use` blocks) is appended back to history unchanged.
- All tool results for a turn go back in a single `user` message as `tool_result` blocks, with `is_error` set from the MCP result.
- `cache_control: { type: "ephemeral" }` enables prompt caching. Tools and the system prompt stay the same across loop iterations, so later turns are cheaper.
- For `claude-opus-5-5`, `claude-opus-5`, `claude-sonnet-5-5` and `claude-fable-5-2`/`5-1`, the server-side refusal fallback is enabled (`fallbacks: "default"`, beta `server-side-fallback-2026-07-01`).
- `stop_reason: "refusal"` returns the explanation. With `stop_reason: "max_tokens"`, pending tool calls are not run (their input may be truncated).
- SDK errors are mapped to readable messages through the typed exception classes.

### OpenAI-compatible adapter

- `POST {baseUrl}/chat/completions` with `Authorization: Bearer`. Azure uses `{endpoint}/openai/deployments/{deployment}/chat/completions?api-version=…` and an `api-key` header.
- `temperature`/`max_tokens` are only sent when configured. Unreachable endpoints produce a "Could not connect to …" message.
- `listModels` uses `GET {baseUrl}/models`. Azure has no model list, so its `ping` sends a 1-token request instead.

---

## Chat Flow (`POST /api/chat`)

### End-to-end diagram

The diagram traces one message from the moment you press Enter until the reply appears. Each column is a group of code files, and each arrow is a call or return between them.

- **Phases:** each band is one phase, numbered 0–5. Phase 0 is the page load before you type, and 1–5 run from submit to the rendered reply.
- **Arrow styles:** solid arrows are calls, grey dashed arrows are return values, and teal dotted arrows are the NDJSON progress events streamed back to the browser.
- **Notes:** the boxes on a column are the work done inside that file. The amber box is the slash-command branch, where nothing is sent to the model. The green boxes are browser storage.
- **Loops:** the dashed frames are the agent loop (at most 6 model turns) and, inside it, one pass per MCP tool call.

[![Chat request flow, from typing a prompt to the reply](docs/diagrams/chat-flow.svg)](docs/diagrams/chat-flow.svg)

_Click the diagram to open it full size._ It is generated by [docs/diagrams/chat-flow.mjs](docs/diagrams/chat-flow.mjs). After changing the flow in `page.tsx` or `api/chat/route.ts`, update the step list in that script and run `node docs/diagrams/chat-flow.mjs`.

### Request and response

Body: `{ messages, modelId, model? }`. `modelId` picks a saved config. The optional `model` (validated against `MODEL_ID_PATTERN`) replaces that config's model ID, so any model on the same connection can be used. The connection (provider, base URL, key env var) and the enabled MCP servers always come from the config file.

### Slash commands (client-only)

`sendMessage` first runs `parseCommand(input)`. Input that is exactly one `/word` is a command. Known commands (`/mcp`, `/servers`, `/models`, `/llms`, `/help`) and unknown ones both produce a `CommandResult`; anything else goes to `/api/chat` as usual.

- **Never sent to the API:** results are kept in page state as `{ chatKey, result }`, where `chatKey` null means the unsaved new chat and is re-keyed when that chat is created. They're never persisted.
- **Ordering:** results are merged with messages by `createdAt` and rendered by `CommandResultCard` from the live `models`/`servers`/`catalog`.
- **Secrets:** key presence comes from `/api/config/env-status`. Values are never shown, and Environment JSON shows key names only.

### Response: NDJSON progress stream

Invalid requests (no messages, bad model ID, no model configured) get a JSON `{ error }` with a 4xx status. Otherwise the response is `application/x-ndjson`, one `ChatStreamEvent` (`src/lib/types.ts`) per line:

| Event | When |
|---|---|
| `connecting { serverCount }` | Before connecting to the enabled MCP servers (only if there are any) |
| `thinking { step }` | Before each model turn; `step > 1` means after tool results |
| `tool_start { id, server, tool }` | An MCP tool call begins |
| `tool_end { id, ok, ms }` | It finished; `ok: false` for MCP errors and failures |
| `done { content }` / `error { error }` | Exactly one of these ends the stream |

The client (`readNdjson` in `src/lib/client/ndjson.ts`) folds events into a per-chat `ChatProgress`, which `PendingReply` renders. A stream that closes without `done`/`error` is shown as an error.

### Model catalog (`GET /api/llm/models`)

- Saved configs are grouped by connection (`provider | resolved base URL | apiKeyEnvVar | apiVersion`), so each connection is listed once.
- Each group calls `adapter.listModels()` in parallel (15 s timeout). Azure has no model list, so only its saved deployments are shown.
- IDs matching `NON_CHAT_MODEL` (embeddings, speech/realtime, images, moderation, legacy completions) are dropped. Saved model IDs come first, then the live list.
- Each entry is `{ configId, model }`. `configId` is the saved config with that exact model ID, otherwise the group's default config, otherwise its first; its settings (effort, system prompt, max tokens) apply.
- A failed list sets `error` on the group and falls back to the saved models.
- The client fetches the catalog after loading config and after every model save. Opening the picker retries if any group failed.

On the client side, `messages` is the active chat's history with error notices (`isError: true`) filtered out. A new chat is saved when its first message is sent. Each chat with a request in flight is tracked separately (`pendingIds`), and the reply is appended to the chat it came from, even if the user has since switched chats.

```
Leading assistant messages (e.g. the welcome banner) are dropped
adapter = createAdapter(model)              // resolves the API key from process.env
emit connecting; open MCP clients           // tools carry the server's real descriptions
session = adapter.start(system, history, tools)
LOOP (max 6):
  emit thinking; turn = session.next()
  length  → done: text + "hit output token limit" note
  done / refusal → done: text
  tool_use → for each call: emit tool_start, call the MCP tool (with timeout;
             failures become is_error results), emit tool_end
             (robots.txt retry, see below)
             session.addToolResults(results)
```

### Robots.txt auto-retry

If a tool result mentions `robots.txt` together with `blocked`/`restriction`/`disallow`, and the tool's schema has an `ignoreRobotsTxt`-style parameter, the call is retried with that flag set to `true`. This behavior is unchanged from earlier versions. Consider making it opt-in per server.

---

## Security Controls

- **Secrets stay on the server.** Only env var names are stored or sent to the browser. `/api/config/env-status` reports `set` / `missing` / `invalid`, never values.
- **Server-side config.** `/api/chat` no longer accepts model URLs, env var names or commands from the request body.
- **Cross-origin guard.** `rejectCrossOrigin` returns 403 for requests whose `Origin` (or `Sec-Fetch-Site`) is not this host. This keeps other websites from driving the API through your browser. It is not authentication: anyone who can reach the server can change config, which can spawn processes. **Bind the server to localhost** (`next dev -H 127.0.0.1`) unless you add auth.
- **Request size cap.** 256 KB on all JSON bodies.
- **Log redaction.** Keys named `authorization`, `x-api-key`, `api-key` and `apikey` are redacted from structured logs.

---

## Environment Variables

```env
# .env.local (gitignored)
ANTHROPIC_API_KEY=sk-ant-...
OPENAI_API_KEY=sk-...
OPENROUTER_API_KEY=sk-or-...
MCP_SERVER_AUTH=Bearer eyJ...          # sent verbatim as the Authorization header
GITHUB_PERSONAL_ACCESS_TOKEN=github_pat_...  # read by a stdio MCP server via inherited env
# Optional: alternative config file location
# MCP_CLIENT_CONFIG_PATH=/path/to/mcp-client.config.json
```

Restart the server after changing `.env.local`.

---

## Build & Development

```bash
npm install          # install dependencies
npm run dev          # dev server on http://localhost:3000
npm run build        # production build
npm run start        # serve production build
npm run lint         # ESLint
```
