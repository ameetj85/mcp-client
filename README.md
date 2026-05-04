# MCP Client (Next.js)

This project is a Next.js chat client with:

- A single main chat page
- LLM configuration for multiple models, with a default model selection
- MCP server configuration for stdio, SSE, and HTTP transports
- Real backend chat calls through [src/app/api/chat/route.ts](src/app/api/chat/route.ts)
- Local persistence of model and server configs in browser local storage
- Server-only secret handling using environment variables

## Security Note

If any API key was previously committed in this repository, rotate it immediately in your provider console.

## Secrets (Server-Side Only)

Do not enter raw keys in the UI. In the UI, provide the environment variable name only.

Examples:

- Model API key env var: OPENAI_API_KEY
- MCP auth header env var: MCP_SERVER_AUTH_HEADER

Create a local env file:

```bash
cp .env.example .env.local
```

Then populate values in .env.local.

## Getting Started

Install dependencies:

```bash
npm install
```

Run development server:

```bash
npm run dev
```

Open http://localhost:3000.

## Build and Validate

```bash
npm run lint
npm run build
```

## Implementation Overview

- Chat UI: [src/app/page.tsx](src/app/page.tsx)
- Chat API route (LLM + MCP tool loop): [src/app/api/chat/route.ts](src/app/api/chat/route.ts)
- Shared config types: [src/lib/types.ts](src/lib/types.ts)

## How MCP Tool Calling Works

1. Enabled servers from UI are sent to the backend route.
2. Backend connects to each MCP server transport and discovers tools.
3. Tools are exposed to the model as function tools.
4. When the model requests a tool call, backend executes it through MCP.
5. Tool results are fed back to the model until final assistant content is returned.

## Current Provider Support

The backend route targets OpenAI-compatible chat completions at:

<baseUrl>/chat/completions

Use providers that support this interface (for example OpenAI-compatible endpoints).

## Recommended Next Steps

1. Rotate any previously exposed keys immediately
- The repository history may contain old plaintext keys.
- Revoke/rotate those keys in your provider console before any further testing.

2. Complete your local server environment setup

```bash
cp .env.example .env.local
```

- Set real values in `.env.local` for all env vars used by your model/server configs.
- Restart `npm run dev` after env changes.

3. Run an end-to-end MCP tool-call test
- Open the app and configure one default LLM model using `apiKeyEnvVar`.
- Configure and enable one MCP server.
- Send a prompt that should trigger a known MCP tool.
- Confirm that tool calls execute and the final assistant response includes tool-informed output.

4. Verify SSE auth behavior if using SSE transport
- If your MCP SSE server requires authorization headers, confirm the initial SSE connection succeeds.
- If it fails, verify the value in the configured `authHeaderEnvVar` and server-side logs.

5. Add stronger provider validation
- Return clearer errors when a selected provider/endpoint is not OpenAI-compatible.
- Validate required fields (`model`, `baseUrl`, `apiKeyEnvVar`) before request execution.

6. Improve tool schema fidelity
- Map MCP `inputSchema` from `listTools()` into OpenAI tool `parameters`.
- This improves tool argument quality and reduces malformed tool-call payloads.

7. Optional production hardening
- Add request/response logging with sensitive-field redaction.
- Add rate limiting and request size limits to `/api/chat`.
- Add basic integration tests for model calls plus MCP tool-call loop behavior.
