# User Guide — Claudette MCP Chat Client

## What Is This?

Claudette is a web-based chat application that lets you talk to any OpenAI-compatible AI model. What makes it different from a plain chat interface is its support for **MCP (Model Context Protocol) servers** — external tools the AI can call automatically to read files, browse the web, query databases, run code, and much more.

You configure which AI models and which MCP servers to use entirely through the UI. Your settings are saved in your browser and survive page refreshes.

---

## Getting Started

### 1. Prerequisites

- **Node.js 18 or later** installed on your machine
- An API key from at least one LLM provider (e.g. OpenAI, OpenRouter, Azure OpenAI)

### 2. Install & Run

```bash
# Clone or download the project, then:
cd mcp-client
npm install
```

Create a `.env.local` file in the project root to hold your API keys:

```bash
# .env.local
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

Click the **sliders icon** in the top toolbar to open the LLM Configuration dialog.

### Understanding the Defaults

Two example configurations are included out of the box:

| Label | Provider | Model | Env Var |
|---|---|---|---|
| OpenAI Production | openai | gpt-4.1 | `OPENAI_API_KEY` |
| OpenAI Compatible | openai-compatible | openai/gpt-4.1-mini | `OPENROUTER_API_KEY` |

These are just starting points — edit or delete them freely.

### Adding a New Model

Fill in the form at the bottom of the dialog:

| Field | Description | Example |
|---|---|---|
| **Configuration Name** | A friendly label shown in the UI | `My GPT-4o` |
| **Provider** | Select `openai`, `azure-openai`, or `openai-compatible` | `openai` |
| **Model** | Pick from the dropdown or choose **Custom…** to type any model ID | `gpt-4o` |
| **Base URL** | Root URL of the API (no trailing slash) | `https://api.openai.com/v1` |
| **API Key Env Var** | The name of the env variable in `.env.local` that holds your key | `OPENAI_API_KEY` |

Click **Add Model**. The first model added automatically becomes the default.

### Setting the Default Model

Each card in the model list has a **Set Default** button. Click it to make that model active for all new messages. The active default is highlighted with a filled button.

### Editing or Deleting a Model

- Click the **pencil icon** on a model card to load it into the edit form. Change the fields and click **Update Model**.
- Click the **trash icon** to delete. If you delete the current default, the first remaining model becomes the new default automatically.

### Provider Reference

| Provider value | When to use | Example base URL |
|---|---|---|
| `openai` | Direct OpenAI API | `https://api.openai.com/v1` |
| `azure-openai` | Azure OpenAI Service | `https://<resource>.openai.azure.com/openai/deployments/<deployment>` |
| `openai-compatible` | Any proxy or aggregator that speaks the OpenAI chat format (OpenRouter, Ollama, LM Studio, Together AI, etc.) | `https://openrouter.ai/api/v1` |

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

1. The app sends your full conversation history plus the active model config and all enabled server configs to the server.
2. The server connects to every enabled MCP server and collects their tool lists.
3. The tool list is forwarded to the AI along with your messages.
4. If the AI decides to use a tool it responds with a tool call instead of text.
5. The server executes the tool via the relevant MCP connection, collects the result, and feeds it back to the AI.
6. This loop repeats up to 6 times until the AI produces a plain text answer.
7. That final answer is shown in the chat.

You do not need to do anything special to trigger tool use — just ask naturally ("list the files in the current directory", "search the web for…", etc.) and the AI will use available tools when appropriate.

---

## Common Recipes

### Use OpenAI GPT-4o with Filesystem Access

1. Add `OPENAI_API_KEY=sk-...` to `.env.local`.
2. Ensure the **OpenAI Production** model config is present and set as default.
3. Open MCP Servers → the pre-configured **Filesystem Tools** stdio server should already be there and enabled (it runs `npx @modelcontextprotocol/server-filesystem ./`).
4. Ask: _"What files are in the current directory?"_

### Use OpenRouter with a Community MCP Server

1. Add `OPENROUTER_API_KEY=sk-or-...` to `.env.local`.
2. Set the **OpenAI Compatible** model as default (or add a new one pointing to `https://openrouter.ai/api/v1`).
3. Open MCP Servers → Add MCP Server → paste your server's JSON snippet → Import.
4. Chat away.

### Add an Azure OpenAI Deployment

1. Add your key to `.env.local`:
   ```
   AZURE_OAI_KEY=...
   ```
2. Open LLM Configuration → fill in:
   - Provider: `azure-openai`
   - Base URL: `https://<resource>.openai.azure.com/openai/deployments/<deployment-name>`
   - API Key Env Var: `AZURE_OAI_KEY`
3. Set as default and start chatting.

---

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| "Missing required environment variable: OPENAI_API_KEY" | The env var is not set | Add it to `.env.local` and restart `npm run dev` |
| "Invalid baseUrl" error | Typo in the Base URL field | Check for trailing slashes, correct scheme (`https://`) |
| AI replies but never uses tools | MCP server is disabled or failed to connect | Check the Enabled toggle; check your terminal for connection errors |
| stdio server fails silently | The command is not installed | Run the command manually in a terminal to verify it works |
| "Tool execution reached max loop depth" | Prompt is too broad and the AI keeps calling tools without converging | Rephrase with a more specific goal |
| Settings lost after refresh | localStorage was cleared | Re-enter your config; settings save automatically going forward |

---

## Data Privacy

- **Your messages** are sent to the LLM provider you configure. Review their privacy policies.
- **Your API keys** never leave the server. The browser only stores env var _names_, not values.
- **MCP tool results** (e.g. file contents) are included in the conversation context sent to the LLM.
- **No data** is stored on any external server by this application itself — everything is local.
