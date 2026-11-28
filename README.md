# MCP Client (Next.js)

This project is a Next.js chat client with:

- A single main chat page with a sidebar of saved chats (stored in browser localStorage)
- Light / Dark / System theme
- Support for **Anthropic Claude** (official SDK) and **any OpenAI-compatible LLM**: OpenAI, Azure OpenAI, OpenRouter, Gemini, Groq, Mistral, DeepSeek, xAI, Together, Ollama, LM Studio, vLLM, …
- A model dropdown in the composer listing **every model available** on every configured provider (grouped, searchable); the pick applies to all later messages
- Preset-driven LLM setup: pick a provider and the base URL and env var name are filled in; **Test & load models** checks the connection and lists the models available to your key
- MCP server configuration for stdio, SSE, and HTTP transports
- Live progress while a reply is pending: MCP connection, model turns, and each tool call (tool, server, status, duration)
- Chat commands: `/mcp` lists MCP servers, `/models` lists configured LLMs, `/help` lists commands (local only, never sent to the model)
- "Copy to Clipboard" button on every reply
- Server-side config file (`mcp-client.config.json`, gitignored); API keys stay in environment variables

## Security Note

If any API key was previously committed in this repository, rotate it immediately in your provider console.

Config writes can start local processes (stdio MCP servers), so keep the server bound to localhost unless you add authentication:

```bash
npx next dev -H 127.0.0.1
```

## Math MCP Server
https://github.com/clouatre-labs/math-mcp-learning-server/blob/main/docs/EXAMPLES.md
https://mcpservers.org/servers/clouatre-labs/math-mcp-learning-server
Use calc_expression("")


## Secrets (Server-Side Only)

Do not enter raw keys in the UI. In the UI, provide the environment variable **name** only. The setup dialog shows whether that variable is set on the server.

Create `.env.local` in the project root:

```env
ANTHROPIC_API_KEY=sk-ant-...
OPENAI_API_KEY=sk-...
MCP_SERVER_AUTH_HEADER=Bearer ...
```

Env var names must be upper case and end in `_API_KEY`, `_KEY`, `_TOKEN`, `_SECRET`, `_AUTH`, `_AUTH_HEADER` or `_HEADER`. Restart the server after editing `.env.local`.

- **HTTP/SSE MCP servers:** the auth env var's value is sent as-is as the `Authorization` header, so include the scheme (`Bearer ...`).
- **stdio MCP servers** get the app server's whole environment, so their tokens also belong in `.env.local`. Don't put tokens in a server's Environment JSON field: it is saved in plain text in `mcp-client.config.json`.

See [USER_GUIDE.md](USER_GUIDE.md#connect-the-github-mcp-server) for a worked example (GitHub MCP server).

## Getting Started

```bash
npm install
npm run dev
```

Open http://localhost:3000. The default model is **Claude Opus 5.5** (`claude-opus-5-5`). Set `ANTHROPIC_API_KEY`, or add another provider under **Configure LLMs**. Switch models at any time from the dropdown under the message box.

Models and MCP servers are saved in `mcp-client.config.json` in the project root (override with `MCP_CLIENT_CONFIG_PATH`). Settings saved by earlier versions in browser localStorage are imported into it automatically on first load. Chat history and the theme choice stay in the browser.

## Build and Validate

```bash
npm run lint
npm run build
```

## Implementation Overview

- Chat UI: [src/app/page.tsx](src/app/page.tsx), sidebar in [src/components/chat-sidebar.tsx](src/components/chat-sidebar.tsx)
- Saved chats (localStorage): [src/lib/client/chat-store.ts](src/lib/client/chat-store.ts)
- Chat commands: [src/lib/client/chat-commands.ts](src/lib/client/chat-commands.ts), cards in [src/components/command-result-card.tsx](src/components/command-result-card.tsx)
- Pending reply / live tool progress: [src/components/pending-reply.tsx](src/components/pending-reply.tsx)
- Composer model picker: [src/components/composer-model-picker.tsx](src/components/composer-model-picker.tsx), fed by [src/app/api/llm/models/route.ts](src/app/api/llm/models/route.ts)
- Chat API route (tool-use loop): [src/app/api/chat/route.ts](src/app/api/chat/route.ts)
- Config API: [src/app/api/config/route.ts](src/app/api/config/route.ts), store in [src/lib/server/config-store.ts](src/lib/server/config-store.ts)
- Provider registry: [src/lib/llm/providers.ts](src/lib/llm/providers.ts)
- LLM adapters: [src/lib/server/llm/](src/lib/server/llm/) (`anthropic.ts`, `openai.ts`)
- MCP client helpers: [src/lib/server/mcp.ts](src/lib/server/mcp.ts)

See [TECHNICAL.md](TECHNICAL.md) for details.

## How MCP Tool Calling Works

1. The browser sends the conversation, the ID of a saved model config, and the model ID picked in the composer.
2. The backend loads that config's connection (provider, URL, key) and the enabled MCP servers from the config file, and runs the picked model on that connection.
3. It connects to each MCP server and discovers tools, using each tool's own description.
4. The provider adapter (Anthropic or OpenAI-compatible) exposes the tools in that provider's native format.
5. When the model requests a tool call, the backend executes it through MCP (with the server's timeout) and feeds the result back, up to 6 rounds.
6. Throughout, the backend streams progress events (NDJSON) that the UI shows in the pending reply bubble; the final answer arrives as the last event.

## Adding a Provider

Any provider that speaks OpenAI Chat Completions only needs a new entry in [src/lib/llm/providers.ts](src/lib/llm/providers.ts). Alternatively, use **Other OpenAI-compatible** in the UI with a custom base URL.

## Recommended Next Steps

1. Redesign the MCP setup dialog: import/export of multiple servers, key/value editors for args/env/headers, and **Connect & list tools**.
2. Pool MCP connections across requests instead of spawning stdio servers per message.
3. Stream the answer text token by token (progress events already stream; the text arrives all at once at the end).
4. Make the robots.txt auto-retry an explicit per-server opt-in.
5. Add integration tests for both adapters and the tool-call loop.
