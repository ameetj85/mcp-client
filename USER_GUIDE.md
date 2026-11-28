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

- A **chat list** (left) — your saved chats, grouped by date (Today, Yesterday, Previous 7 days, …). Click one to open it, or click **New chat** to start a fresh one. Hover a chat to delete it. Hide the list with the collapse button; on small screens it opens over the chat and closes when you tap outside it.
- A **chat pane** (centre) — the messages of the current chat.
- A **text input** at the bottom — type your message and press **Enter** (Shift+Enter for a new line) or click the send button.
- A **model dropdown** under the text input — lists **every model available** from each provider you've configured, grouped by provider, with a search box at the top. Your saved models are listed first in each group. You don't need to add a model in Configure LLMs to use it: any model your key can access is listed. Models that can't do text chat (embeddings, speech, realtime, images) are left out.
  - The model you pick is used for every message you send from then on, in any chat, until you pick another. The choice is remembered in this browser.
  - A model that isn't one of your saved ones runs with the settings (effort, system prompt, max tokens, …) of that provider's default saved model.
  - If a provider's list can't be loaded (for example, its API key is missing), a warning appears in its group and only your saved models are shown; opening the dropdown again retries.
  - If you delete the saved model a pick depends on, the app falls back to the default model.
- A **toolbar** at the top:
  - **Show chat list** and **New chat** buttons (when the chat list is hidden).
  - The logo and app name, with the current chat's title on the line below it.
  - **Theme** dropdown — Light, Dark or System (follows your OS setting).
  - **Menu (☰)** — **Configure LLMs** and **Define MCP Servers**.

Each message bubble shows the time and the name of the model that produced the response. Every reply has a **copy icon** in its bottom-right corner (hint: "Copy to Clipboard"). Click it to copy the whole reply as plain text. The icon turns into a green check mark for a moment to confirm. While a reply is on its way, a placeholder bubble shows live progress:

- **Status line:** "Connecting to MCP servers…", "Thinking…", "Using list_directory…" while a tool runs, or "Reviewing tool results…". The elapsed time is shown next to it.
- **Tool list:** one row per MCP tool call, with the tool name, its server, a spinner while it runs, then ✓ or ✗ and how long it took.

The tool list disappears when the answer arrives.

### Chat Commands

Type one of these on its own in the message box and press **Enter**:

| Command | Alias | Shows |
|---|---|---|
| `/mcp` | `/servers` | Every configured MCP server: enabled or disabled, transport, command or endpoint, auth env var (✓ set / ⚠ not set), env var *names* and timeout |
| `/models` | `/llms` | Every configured LLM: provider, model ID, default, which one is in use, API key env var (✓ set / ⚠ not set), and how many models each provider offers in the dropdown |
| `/help` | | The list of commands |

- **Suggestions:** typing `/` shows matching commands. Use ↑/↓ to move, **Enter** or **Tab** to run, **Esc** to clear, or click one.
- **Not sent or saved:** the result appears as a card in the chat. It isn't sent to the model or saved, so it's gone after a page reload. Close a card with its **×**. **Manage** opens the matching settings dialog.
- **Key values stay hidden:** values of API keys and Environment JSON are never shown, only their names.
- **When a message counts as a command:** only a single `/word` is treated as a command. Anything longer, such as `/etc/hosts what is this?`, is sent to the model as normal.

### Saved Chats

- A chat is saved as soon as you send its first message. Its title is taken from that message.
- You can switch to another chat while one is still waiting for a reply. The reply is added to the chat it was asked in.
- Chats are stored **in this browser** (localStorage), not on the server. They don't follow you to another browser or device, and clearing site data deletes them. Browsers allow about 5 MB; if it fills up, a warning appears and you'll need to delete old chats.
- Error notices (red bubbles) stay visible in the chat but are not sent back to the model.

---

## Configuring LLM Models

Open the menu (**☰**) and choose **Configure LLMs**.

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
4. **Model**: type a model ID or open the dropdown to pick one. Opening it the first time loads the live model list for your key; typing filters the list, and you can still enter any ID by hand. For Azure, enter your **deployment name**.
5. **Display name** (optional): defaults to "Provider · model".
6. **Advanced** (optional):
   - **Effort** (Anthropic): how deeply the model reasons. Higher means better answers on hard tasks and more tokens.
   - **Temperature** (OpenAI-style providers): leave it empty for reasoning models that reject it.
   - **Max output tokens**: raise it if replies get cut off.
   - **API version** (Azure).
   - **System prompt**: replaces the built-in one.

Click **Add model**. The first model you add automatically becomes the default.

### Setting the Default Model

Each card in the model list has a **Set Default** button. The default is used until you pick a model in the dropdown under the text input, and again if the picked model is deleted. The active default has a filled button.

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

Open the menu (**☰**) and choose **Define MCP Servers**.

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
| **Timeout (ms)** | Max wait for connecting, listing tools and each tool call | `30000` |

> **Secrets for stdio servers:** a stdio server automatically receives all of the app server's environment variables, including everything in `.env.local`. So put tokens in `.env.local`, not in **Environment JSON**. Anything typed into Environment JSON is saved in plain text in `mcp-client.config.json`.

#### For an SSE or HTTP server

| Field | Description | Example |
|---|---|---|
| **Server Name** | Display label | `Remote Web Search` |
| **Transport** | Select `sse` or `http` | |
| **Endpoint URL** | Full URL to the server | `https://my-mcp.example.com/mcp` |
| **Auth Header Env Var** | Env var whose value is sent **as-is** as the `Authorization` header. Include the scheme in the value, e.g. `Bearer abc123` | `MCP_AUTH_HEADER` |
| **Timeout (ms)** | Max wait for connecting, listing tools and each tool call | `30000` |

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

Click **Import** and the form fields are pre-filled automatically. Review and adjust, then click **Create MCP Server**.

Snippets often include an `env` block with a token in it. Delete the token from **Environment JSON** after importing and put it in `.env.local` instead (see the secrets note above).

### Enabling and Disabling Servers

Each server card has an **Enabled / Disabled** toggle. Only enabled servers are connected when you send a message. Disabling a server is a non-destructive way to temporarily stop the AI from using its tools.

### Editing or Deleting a Server

- Click **Edit** to open the form pre-filled with the server's current settings.
- Click **Delete** to remove the server (a confirmation dialog appears first).

### Where Server Settings Are Saved

MCP servers are saved alongside your models in `mcp-client.config.json` in the project root (or wherever `MCP_CLIENT_CONFIG_PATH` points). Each server is stored with every field from the form. Env var *names* are stored, not their values, but **Environment JSON** is stored exactly as typed.

---

## How Tool Calls Work

When you send a message:

1. The app sends your conversation history and the model picked in the dropdown to the server. The server looks up that provider's connection and the enabled MCP servers in its config file.
2. The server connects to every enabled MCP server and collects their tool lists.
3. The tool list is forwarded to the AI along with your messages.
4. If the AI decides to use a tool it responds with a tool call instead of text.
5. The server executes the tool via the relevant MCP connection, collects the result, and feeds it back to the AI.
6. This loop repeats up to 6 times until the AI produces a plain text answer.
7. While this happens, the placeholder bubble shows each tool call live. When the final answer arrives, it replaces the bubble.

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

### Connect the GitHub MCP Server

First create a fine-grained personal access token on GitHub (**Settings → Developer settings → Personal access tokens**), limited to the repos and permissions you want the AI to have. Then pick one of the two setups below, restart `npm run dev`, enable the server, and ask something like _"List my open PRs in owner/repo"_.

**Option A: GitHub's hosted server (http, no install)**

1. Add to `.env.local` (note the `Bearer ` prefix):
   ```
   GITHUB_MCP_AUTH_HEADER=Bearer github_pat_...
   ```
2. Define MCP Servers → Add MCP Server:
   - Server Name: `GitHub`
   - Transport: `http`
   - Endpoint: `https://api.githubcopilot.com/mcp/`
   - Authorization Header Env Variable: `GITHUB_MCP_AUTH_HEADER`

**Option B: local server in Docker (stdio)**

1. Add to `.env.local`:
   ```
   GITHUB_PERSONAL_ACCESS_TOKEN=github_pat_...
   ```
2. Run `docker pull ghcr.io/github/github-mcp-server` once, so the first connection doesn't time out while downloading.
3. Define MCP Servers → Add MCP Server:
   - Server Name: `GitHub`
   - Transport: `stdio`
   - Command: `docker`
   - Args: `run -i --rm -e GITHUB_PERSONAL_ACCESS_TOKEN ghcr.io/github/github-mcp-server`
   - Environment Variables (JSON): `{}`

   `-e GITHUB_PERSONAL_ACCESS_TOKEN` with no value tells Docker to copy that one variable from the app's environment into the container, so the token never goes in the config file.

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
| "Env variable … is not allowed" | Env var name doesn't follow the naming rule | Use an upper-case name ending in `_API_KEY`, `_KEY`, `_TOKEN`, `_SECRET`, `_AUTH`, `_AUTH_HEADER` or `_HEADER` |
| HTTP/SSE server returns 401 | The auth env var holds only the token | Include the scheme in the value: `Bearer <token>` |
| "Connecting to MCP server … timed out" | The server is slow to start (e.g. Docker downloading an image) | Pre-pull or pre-install it, or raise **Timeout (ms)** |
| "Anthropic rejected the API key" | Wrong or revoked key | Check the value in `.env.local` and restart |
| AI replies but never uses tools | MCP server is disabled or failed to connect | Check the Enabled toggle; check your terminal for connection errors |
| stdio server fails silently | The command is not installed | Run the command manually in a terminal to verify it works |
| "Tool execution reached max loop depth" | Prompt is too broad and the AI keeps calling tools without converging | Rephrase with a more specific goal |
| Settings missing | `mcp-client.config.json` was deleted or moved | Re-enter your config, or set `MCP_CLIENT_CONFIG_PATH` to the file location |
| "Browser storage is full…" | Saved chats reached the browser's ~5 MB limit | Delete old chats from the chat list |
| Chats missing | Different browser/profile, or site data was cleared | Chats live only in the browser where they were created |

---

## Data Privacy

- **Your messages** are sent to the LLM provider you configure. Review their privacy policies.
- **Your API keys** never leave the server. The config file stores env var _names_, not values (except anything you type into an MCP server's Environment JSON).
- **Your chat history** is stored only in your browser's localStorage, along with your theme choice.
- **MCP tool results** (e.g. file contents) are included in the conversation context sent to the LLM.
- **No data** is stored on any external server by this application itself — everything is local.
