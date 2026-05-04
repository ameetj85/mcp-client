# Technical Documentation — MCP Chat Client

## Overview

**Claudette** is a browser-based chat application built with Next.js 16. It lets users talk to any OpenAI-compatible LLM while optionally connecting to one or more Model Context Protocol (MCP) servers. The LLM can invoke MCP tools automatically during a conversation (agentic tool-use loop), so the model can read files, call APIs, query databases, or perform any other action that an MCP server exposes.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router, React 19) |
| Language | TypeScript 5 |
| Styling | Tailwind CSS 4 + shadcn/ui components |
| MCP SDK | `@modelcontextprotocol/sdk` v1.29 |
| Fonts | Space Grotesk (sans), IBM Plex Mono (mono) |
| React compiler | Babel React Compiler plugin (experimental) |

---

## Repository Structure

```
src/
├── app/
│   ├── layout.tsx          # Root layout — metadata, fonts, global CSS
│   ├── page.tsx            # Main chat page (entire client-side UI)
│   ├── globals.css         # Tailwind base styles
│   └── api/
│       └── chat/
│           └── route.ts    # POST /api/chat — server-side chat handler
├── components/
│   ├── llm-config-dialog.tsx        # LLM management dialog (pure presentational)
│   ├── mcp-server-config-dialog.tsx # MCP server management dialogs (pure presentational)
│   └── ui/                          # shadcn/ui primitives (Badge, Button, Card, …)
└── lib/
    ├── types.ts            # Shared TypeScript types
    └── utils.ts            # Tailwind class merge helper (cn)
```

---

## Data Types (`src/lib/types.ts`)

### `LlmConfig`
Describes a single LLM endpoint configuration saved by the user.

| Field | Type | Purpose |
|---|---|---|
| `id` | `string` | UUID, client-generated |
| `label` | `string` | Human-friendly display name |
| `provider` | `"openai" \| "azure-openai" \| "openai-compatible"` | Determines routing logic |
| `model` | `string` | Model identifier sent to the API |
| `apiKeyEnvVar` | `string` | Name of the server-side env var holding the API key |
| `baseUrl` | `string` | Root URL of the chat completions API |
| `isDefault` | `boolean` | Whether this model is used for new messages |

### `McpServerConfig`
Describes a single MCP server connection.

| Field | Type | Purpose |
|---|---|---|
| `id` | `string` | UUID, client-generated |
| `name` | `string` | Display name; also used to namespace tool wire names |
| `transport` | `"stdio" \| "sse" \| "http"` | Connection method |
| `command` | `string` | Executable for stdio transport |
| `args` | `string` | Space-separated arguments for the command |
| `endpoint` | `string` | URL for SSE or HTTP transports |
| `authHeaderEnvVar` | `string` | Env var name whose value is sent as `Authorization` header |
| `envJson` | `string` | JSON object of extra env vars injected into the stdio child process |
| `timeoutMs` | `string` | Per-request timeout (currently stored but not yet enforced in the SDK call) |
| `enabled` | `boolean` | Whether this server is included in requests |

### `ChatMessage`
UI-layer message with display metadata.

### `ChatApiMessage`
Wire format sent to `/api/chat` — only `{ role, content }`.

---

## Client — `src/app/page.tsx`

The entire UI lives in a single `"use client"` component (`Home`).

### State Management

All state is local React `useState`. There is no external state library.

| State | Purpose |
|---|---|
| `messages` | Array of `ChatMessage` objects displayed in the chat pane |
| `input` | Current value of the text area |
| `models` | Array of `LlmConfig` objects; persisted to `localStorage` |
| `servers` | Array of `McpServerConfig` objects; persisted to `localStorage` |
| `isSending` | Prevents duplicate submissions |
| `isHydrated` | Guards against writing stale defaults back to `localStorage` before hydration |
| Draft/editing state | Controlled form state for the LLM and MCP dialogs |

### localStorage Persistence

Two keys are used:
- `mcp-client.models` — serialised `LlmConfig[]`
- `mcp-client.servers` — serialised `McpServerConfig[]`

These are read on mount (inside a `try/finally` so a corrupt value never crashes the page) and written back whenever the arrays change, but only after hydration.

### `sendMessage()` Flow

1. User's text is appended to `messages` as a `user` message.
2. The full conversation history (mapped to `ChatApiMessage[]`) plus the active `LlmConfig` and all enabled `McpServerConfig` entries are POSTed to `/api/chat`.
3. On success the returned `content` string is appended as an `assistant` message.
4. On failure an error string is shown in the chat as an assistant message.

### JSON Import for MCP Servers (`parseMcpJson`)

Accepts three JSON shapes:
- Full Claude Desktop / Cursor config: `{ mcpServers: { name: { command, args, env } } }`
- Just the inner map: `{ name: { command, args, env } }`
- A bare server object: `{ command, args, env }`

The parser maps `command`/`args`/`env` fields to `McpServerConfig` and pre-fills the server form.

### Dialogs

Both config dialogs are extracted to `LlmConfigDialog` and `McpServerConfigDialog`. All business logic (CRUD handlers) lives in `page.tsx`; the dialog components receive props and fire callbacks — they hold no state of their own.

---

## Server — `src/app/api/chat/route.ts`

Handles `POST /api/chat`. Runs under the Node.js runtime (`export const runtime = "nodejs"` is required for `StdioClientTransport`).

### Security Controls

- **Request size guard**: Rejects bodies larger than 256 KB (checked via both `Content-Length` header and raw text length).
- **URL validation**: `validateBaseUrl` ensures `baseUrl` is a syntactically valid `http`/`https` URL before making any outbound request.
- **Sensitive-field redaction**: The `redact()` function strips values for keys matching `authorization`, `x-api-key`, `api-key`, `apikey` from all structured log output (up to 4 levels deep).
- **API key isolation**: Keys never appear in the browser. The client sends only the env var _name_; the server resolves the actual value from `process.env`.

### MCP Client Lifecycle (`openMcpClients`)

For each enabled `McpServerConfig`:

1. A fresh `Client` from the MCP SDK is created.
2. A transport is instantiated based on `transport`:
   - **stdio**: `StdioClientTransport` — spawns the configured process, merges the server's `envJson` over `process.env`.
   - **sse**: `SSEClientTransport` — connects to `endpoint`, optionally adding an `Authorization` header resolved from `authHeaderEnvVar`.
   - **http**: `StreamableHTTPClientTransport` — same auth logic as SSE.
3. `client.connect(transport)` is awaited.
4. `client.listTools()` enumerates available tools.
5. Each tool gets a _wire name_ of the form `{serverName}_{toolName}_{serverIndex}_{toolIndex}` (sanitised to `[a-zA-Z0-9_-]`, max 60 chars) to avoid collisions across servers.
6. A `closeAll()` function is returned and called in `finally` to cleanly disconnect all sessions.

### Agentic Tool-Call Loop

The handler runs up to `MAX_TOOL_CALL_LOOPS = 6` iterations:

```
Build conversation array (system prompt + history)
LOOP:
  POST to {baseUrl}/chat/completions with tools list
  If no tool_calls in response → return content to client
  For each tool_call:
    Look up binding by wire name
    Parse arguments JSON
    Call MCP tool
    (Robots.txt retry: if result indicates robots block and tool has an ignoreRobots param, retry with that flag set to true)
    Append tool result to conversation
  Continue loop
If max loops reached → return "max loop depth" message
```

### Tool Name Sanitisation

`sanitizeToolName(name)` replaces characters outside `[a-zA-Z0-9_-]` with underscores and truncates to 60 characters — required by OpenAI's API.

### Robots.txt Auto-Retry

If a tool result's text contains both `"robots.txt"` and a block indicator (`"blocked"`, `"restriction"`, `"disallow"`), and the tool's input schema has a parameter whose normalised name matches `ignorerobotstxt`, `ignorerobots`, or `bypassrobotstxt`, the tool call is automatically retried with that parameter set to `true`.

### Logging

Structured JSON logs are emitted via `console.log` / `console.error`. All log objects go through `redact()` before serialisation, so auth headers and API keys are never logged.

---

## Environment Variables

All secrets live in `.env.local` (never committed). The variable _names_ are stored in the browser; the _values_ are only accessed server-side in `route.ts`.

```env
# Example .env.local
OPENAI_API_KEY=sk-...
OPENROUTER_API_KEY=sk-or-...
MCP_SERVER_AUTH=Bearer eyJ...
```

---

## Adding a New LLM Provider

Because every provider is called via the OpenAI Chat Completions API format, adding a new provider only requires:

1. Adding a new entry to the `provider` union in `types.ts`.
2. Adding a default model list entry in `PROVIDER_MODELS` in `page.tsx`.
3. The `route.ts` handler already works for any base URL that speaks the OpenAI `/chat/completions` wire format.

---

## Build & Development

```bash
npm install          # install dependencies
npm run dev          # start dev server on http://localhost:3000
npm run build        # production build
npm run start        # serve production build
npm run lint         # ESLint
```
