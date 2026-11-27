# User Guide — Claudette MCP Chat Client

## What Is This?

Claudette is a web-based chat application that lets you talk to Anthropic Claude models or any OpenAI-compatible AI model (OpenAI, Azure, OpenRouter, Gemini, Ollama, and more). What makes it different from a plain chat interface is its support for **MCP (Model Context Protocol) servers** — external tools the AI can call automatically to read files, browse the web, query databases, run code, and much more.

You configure which AI models and which MCP servers to use entirely through the UI. Your settings are saved on the server in `mcp-client.config.json`.

---

## Getting Started

### 1. Prerequisites

- **Node.js 18 or later** installed on your machine
- An API key from at least one LLM provider (e.g. Anthropic, OpenAI, OpenRouter, Azure OpenAI), or a local model server such as Ollama

### 2. Install & Run

```bash
# Clone or download the project, then:
cd mcp-client
npm install
```

Create a `.env.local` file in the project root to hold your API keys:

```bash
# .env.local
ANTHROPIC_API_KEY=sk-ant-...
OPENAI_API_KEY=sk-...
```

Start the development server:

```bash
npm run dev
```

Open **http://localhost:3000** in your browser.

> **Security note:** Never paste raw API keys into the UI. The UI only stores the _name_ of an environment variable. The actual key value is read server-side from `.env.local` and is never sent to the browser.

---

## The Chat Interface

When you open the app you will see:

- A **chat history pane** (centre) — messages appear here.
- A **text input** at the bottom — type your message and press **Enter** or click the send button.
- A **toolbar** at the top with three controls:
  - **Hamburger menu (≡)** — quick-access shortcuts.
  - **LLM button** (slider icon) — opens the LLM configuration dialog.
  - **MCP Servers button** (server icon) — opens the MCP server configuration dialog.

Each message bubble shows the timestamp and the name of the model that produced the response.

---

## Configuring LLM Models

Open the menu (**≡**) and choose **Configure LLMs**.

### Understanding the Defaults

Two configurations are included out of the box:

| Label | Provider | Model | Env Var |
|---|---|---|---|
| Claude Opus 5.5 (default) | Anthropic (Claude) | `claude-opus-5-5` | `ANTHROPIC_API_KEY` |
| OpenAI | OpenAI | `gpt-4.1` | `OPENAI_API_KEY` |

These are just starting points. Edit or delete them freely.

### Adding a New Model

1. **Provider**: pick one from the list. The base URL and API key env variable fill in automatically.
2. **API key env variable**: the name of the variable in `.env.local` that holds your key. A status line underneath tells you whether the server can see it (✓ set / ⚠ not set).
3. **Test & load models**: checks the connection with your key and loads the models available to it. This costs no tokens; Azure sends a 1-token request instead.
4. **Model**: type a model ID or pick one from the suggestions. For Azure, enter your **deployment name**.
5. **Display name** (optional): defaults to "Provider · model".
6. **Advanced** (optional):
   - **Effort** (Anthropic): how deeply the model reasons. Higher means better answers on hard tasks and more tokens.
   - **Temperature** (OpenAI-style providers): leave it empty for reasoning models that reject it.
   - **Max output tokens**: raise it if replies get cut off.
   - **API version** (Azure).
   - **System prompt**: replaces the built-in one.

Click **Add model**. The first model you add automatically becomes the default.

### Setting the Default Model

Each card in the model list has a **Set Default** button. Click it to use that model for all new messages. The active default has a filled button.

### Editing or Deleting a Model

- Click the **pencil icon** on a model card to load it into the form. Change the fields and click **Update model**.
- Click the **trash icon** to delete it. If you delete the current default, the first remaining model becomes the default.

### Provider Reference

| Provider | Notes | Base URL (auto-filled) |
|---|---|---|
| Anthropic (Claude) | Native Claude API via the official SDK | Default |
| OpenAI | | `https://api.openai.com/v1` |
| Azure OpenAI | Model = deployment name | `https://<resource>.openai.azure.com` (you enter it) |
| OpenRouter, Gemini, Groq, Mistral, DeepSeek, xAI, Together | OpenAI-compatible endpoints | Pre-filled |
| Ollama / LM Studio | Local, no API key needed. Use a model that supports tool calling. | `http://localhost:11434/v1` / `http://localhost:1234/v1` |
| Other OpenAI-compatible | vLLM, LiteLLM, any `/chat/completions` server | You enter it |

### Where Settings Are Saved

Settings are saved on the server in `mcp-client.config.json` in the project root. That file is gitignored and contains env var **names**, never key values. Settings from older versions that lived in your browser are imported automatically the first time you open the app.

---

## Configuring MCP Servers

Click the **server icon** in the top toolbar to open the MCP Server Configuration dialog.

MCP servers extend what the AI can do. Each server exposes a set of **tools** — the AI decides on its own when to call them based on your prompt.

### Transport Types

| Transport | What it is | Use when |
|---|---|---|
| **stdio** | Spawns a local process | Running an MCP server installed via `npx` or a local binary |
| **sse** | Connects to a remote server via HTTP Server-Sent Events | Connecting to a hosted MCP service using the legacy SSE protocol |
| **http** | Connects to a remote server via Streamable HTTP | Connecting to a hosted MCP service using the modern HTTP transport |

### Adding a Server Manually

Click **Add MCP Server** inside the MCP dialog, then fill in the form:

#### For a stdio server

| Field | Description | Example |
|---|---|---|
| **Server Name** | Display label | `Filesystem Tools` |
| **Transport** | Select `stdio` | |
| **Command** | The executable to run | `npx` |
| **Arguments** | Space-separated args; quote args that contain spaces | `@modelcontextprotocol/server-filesystem ./` |
| **Environment JSON** | Extra env vars for the child process as a JSON object | `{"NODE_ENV":"production"}` |
| **Auth Header Env Var** | Leave blank for stdio | |
| **Timeout (ms)** | Max wait time | `30000` |

#### For an SSE or HTTP server

| Field | Description | Example |
|---|---|---|
| **Server Name** | Display label | `Remote Web Search` |
| **Transport** | Select `sse` or `http` | |
| **Endpoint URL** | Full URL to the server | `https://my-mcp.example.com/mcp` |
| **Auth Header Env Var** | Env var whose value is sent as the `Authorization` header | `MCP_AUTH_TOKEN` |

### Quick Import from JSON

Instead of filling the form manually, click **Quick import from JSON** and paste a config snippet from [mcpservers.org](https://mcpservers.org) or from your Cursor / Claude Desktop config file. Three formats are accepted:

**Full config file format:**
```json
{
  "mcpServers": {
    "airbnb": {
      "command": "npx",
      "args": ["-y", "@openbnb/mcp-server-airbnb"]
    }
  }
}
```

**Just the mcpServers object:**
```json
{
  "airbnb": {
    "command": "npx",
    "args": ["-y", "@openbnb/mcp-server-airbnb"]
  }
}
```

**Bare server object:**
```json
{
  "command": "npx",
  "args": ["-y", "@openbnb/mcp-server-airbnb"]
}
```

Click **Import** and the form fields are pre-filled automatically. Review and adjust, then click **Add Server**.

### Enabling and Disabling Servers

Each server card has an **Enabled / Disabled** toggle. Only enabled servers are connected when you send a message. Disabling a server is a non-destructive way to temporarily stop the AI from using its tools.

### Editing or Deleting a Server

- Click **Edit** to open the form pre-filled with the server's current settings.
- Click **Delete** to remove the server (a confirmation dialog appears first).

---

## How Tool Calls Work

When you send a message:

1. The app sends your conversation history and the ID of the selected model to the server, which loads that model and the enabled MCP servers from its config file.
2. The server connects to every enabled MCP server and collects their tool lists.
3. The tool list is forwarded to the AI along with your messages.
4. If the AI decides to use a tool it responds with a tool call instead of text.
5. The server executes the tool via the relevant MCP connection, collects the result, and feeds it back to the AI.
6. This loop repeats up to 6 times until the AI produces a plain text answer.
7. That final answer is shown in the chat.

You do not need to do anything special to trigger tool use — just ask naturally ("list the files in the current directory", "search the web for…", etc.) and the AI will use available tools when appropriate.

---

## Common Recipes

### Use Claude with Filesystem Access

1. Add `ANTHROPIC_API_KEY=sk-ant-...` to `.env.local` and restart the server.
2. Ensure the **Claude Opus 5.5** model config is present and set as default.
3. Open MCP Servers → the pre-configured **Filesystem Tools** stdio server should already be there and enabled (it runs `npx @modelcontextprotocol/server-filesystem ./`).
4. Ask: _"What files are in the current directory?"_

### Use OpenRouter with a Community MCP Server

1. Add `OPENROUTER_API_KEY=sk-or-...` to `.env.local`.
2. Add a model with Provider **OpenRouter**, click **Test & load models**, pick a model, and set it as default.
3. Open MCP Servers → Add MCP Server → paste your server's JSON snippet → Import.
4. Chat away.

### Add an Azure OpenAI Deployment

1. Add your key to `.env.local`:
   ```
   AZURE_OPENAI_API_KEY=...
   ```
2. Open LLM Configuration → fill in:
   - Provider: **Azure OpenAI**
   - Base URL: `https://<resource>.openai.azure.com`
   - Deployment name: your deployment
   - API version (Advanced): leave the default or set your own
3. Set as default and start chatting.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| "Missing required environment variable: OPENAI_API_KEY" | The env var is not set | Add it to `.env.local` and restart `npm run dev` |
| "Invalid base URL" / "Could not connect to …" | Typo in the Base URL, or the local server isn't running | Check the scheme (`https://`); use **Test & load models** to verify |
| "Env variable … is not allowed" | Env var name doesn't follow the naming rule | Use an upper-case name ending in `_API_KEY`, `_KEY`, `_TOKEN`, `_SECRET`, `_AUTH` or `_HEADER` |
| "Anthropic rejected the API key" | Wrong or revoked key | Check the value in `.env.local` and restart |
| AI replies but never uses tools | MCP server is disabled or failed to connect | Check the Enabled toggle; check your terminal for connection errors |
| stdio server fails silently | The command is not installed | Run the command manually in a terminal to verify it works |
| "Tool execution reached max loop depth" | Prompt is too broad and the AI keeps calling tools without converging | Rephrase with a more specific goal |
| Settings missing | `mcp-client.config.json` was deleted or moved | Re-enter your config, or set `MCP_CLIENT_CONFIG_PATH` to the file location |

---

## Data Privacy

- **Your messages** are sent to the LLM provider you configure. Review their privacy policies.
- **Your API keys** never leave the server. The config file stores env var _names_, not values.
- **MCP tool results** (e.g. file contents) are included in the conversation context sent to the LLM.
- **No data** is stored on any external server by this application itself — everything is local.
