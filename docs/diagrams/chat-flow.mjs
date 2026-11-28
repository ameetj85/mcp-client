// Generates docs/diagrams/chat-flow.svg — the request flow from typing a prompt to the reply.
// Run: node docs/diagrams/chat-flow.mjs
// Keep it in sync with src/app/page.tsx and src/app/api/chat/route.ts when the flow changes.

import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// ---------- columns (lifelines) ----------
const SPACING = 178;
const LEFT = 30;
const HEADER_W = 166;

const COLS = [
  { id: "user", title: "User", files: ["types a prompt"], tone: "ext" },
  { id: "page", title: "Chat page (UI)", files: ["src/app/page.tsx"], tone: "client" },
  { id: "clib", title: "Client helpers", files: ["src/lib/client/", "chat-commands.ts", "chat-store.ts", "ndjson.ts"], tone: "client" },
  { id: "route", title: "API routes", files: ["src/app/api/", "chat/route.ts", "config/route.ts", "llm/models/route.ts"], tone: "server" },
  { id: "slib", title: "Server helpers", files: ["src/lib/server/", "request-guard.ts", "config-store.ts"], tone: "server" },
  { id: "llm", title: "LLM adapters", files: ["src/lib/server/llm/", "index.ts", "anthropic.ts", "openai.ts"], tone: "server" },
  { id: "mcp", title: "MCP client", files: ["src/lib/server/", "mcp.ts"], tone: "server" },
  { id: "mcpsrv", title: "MCP servers", files: ["stdio process,", "HTTP or SSE endpoint"], tone: "ext" },
  { id: "api", title: "LLM provider API", files: ["Anthropic, OpenAI,", "OpenRouter, Ollama, …"], tone: "ext" },
];
COLS.forEach((c, i) => (c.x = LEFT + HEADER_W / 2 + i * SPACING));
const X = Object.fromEntries(COLS.map((c) => [c.id, c.x]));
const WIDTH = Math.round(COLS.at(-1).x + HEADER_W / 2 + LEFT);

const TONES = {
  client: { head: "#dbeafe", headStroke: "#3b82f6", note: "#eff6ff", noteStroke: "#93c5fd" },
  server: { head: "#ede9fe", headStroke: "#7c3aed", note: "#f5f3ff", noteStroke: "#c4b5fd" },
  ext: { head: "#f1f5f9", headStroke: "#64748b", note: "#f8fafc", noteStroke: "#cbd5e1" },
  branch: { note: "#fffbeb", noteStroke: "#f59e0b" },
  store: { note: "#ecfdf5", noteStroke: "#34d399" },
};
const ARROW = {
  call: { color: "#1e293b", dash: "" },
  return: { color: "#64748b", dash: "6 4" },
  event: { color: "#0d9488", dash: "2 3" },
};

// ---------- the flow ----------
const rows = [];
const phase = (title) => rows.push({ type: "phase", title });
const msg = (from, to, label, opts = {}) => rows.push({ type: "msg", from, to, label, ...opts });
const note = (col, lines, opts = {}) => rows.push({ type: "note", col, lines, ...opts });
const frame = (label) => rows.push({ type: "frameStart", label });
const endFrame = () => rows.push({ type: "frameEnd" });

phase("0 · On page load (before you type)");
msg("page", "route", "GET /api/config → app/api/config/route.ts", { style: "call", sub: "readConfig() reads mcp-client.config.json: saved models + MCP servers" });
msg("page", "route", "GET /api/llm/models → app/api/llm/models/route.ts", { style: "call", sub: "listModels() per provider connection → the composer's model dropdown" });
note("page", ["Picked model = { configId, model }", "from localStorage 'mcp-client.selected-model',", "else the default saved config"]);

phase("1 · You type and press Enter");
msg("user", "page", "Enter in <Textarea> (or the Send button)", { style: "call", sub: "onKeyDown → sendMessage()" });
msg("page", "clib", "parseCommand(input)", { style: "call", sub: "chat-commands.ts" });
msg("clib", "page", "a single “/word” → command, else null", { style: "return" });
note("page", [
  "If it's a command (/mcp, /models, /help):",
  "runCommand() → <CommandResultCard>",
  "(command-result-card.tsx). Shown locally only;",
  "nothing is sent or saved. The flow ends here.",
], { tone: "branch" });

phase("2 · The browser saves your message and sends the request");
msg("page", "clib", "createConversation(msg)  or  appendMessage(chatId, msg)", { style: "call", sub: "chat-store.ts" });
note("clib", ["localStorage 'mcp-client.chats.v1'", "→ useConversations() re-renders the chat"], { tone: "store" });
note("page", ["setPendingIds(+chatId) → <PendingReply>", "(pending-reply.tsx) shows “Thinking…”"]);
msg("page", "route", "fetch POST /api/chat", { style: "call", sub: "{ messages (error notices removed), modelId: configId, model }" });

phase("3 · The server checks the request and prepares");
msg("route", "slib", "rejectCrossOrigin() · readJsonBody()", { style: "call", sub: "request-guard.ts: same-origin only, 256 KB body cap" });
note("route", ["coerceMessages() · MODEL_ID_PATTERN check", "bad request → JSON { error } with HTTP 4xx"]);
msg("route", "slib", "readConfig()", { style: "call", sub: "config-store.ts" });
msg("slib", "route", "models + servers (mcp-client.config.json)", { style: "return" });
note("route", ["saved = config with id = modelId (else default)", "model = { ...saved, model: picked ID }", "enabledServers = servers where enabled"]);
msg("route", "page", "HTTP 200 · application/x-ndjson stream opens", { style: "return", sub: "new ReadableStream → runChat() runs inside it" });
msg("page", "clib", "readNdjson(response.body, onEvent)", { style: "call", sub: "ndjson.ts: one JSON event per line, as it arrives" });
note("page", ["each event → setProgressById() →", "<PendingReply> re-renders status + tool list"]);
msg("route", "llm", "createAdapter(model)", { style: "call", sub: "llm/index.ts" });
note("llm", [
  "getProvider() · resolveBaseUrl()",
  "  (src/lib/llm/providers.ts)",
  "resolveApiKey(): process.env",
  "  (values from .env.local)",
  "protocol 'anthropic' →",
  "  createAnthropicAdapter()",
  "else → createOpenAiAdapter()",
]);
msg("route", "page", "event: connecting { serverCount }", { style: "event" });
msg("route", "mcp", "openMcpClients(enabledServers)", { style: "call" });
note("mcp", [
  "per server, by transport:",
  "stdio → StdioClientTransport",
  "  (spawns the command; env =",
  "  process.env + envJson)",
  "http → StreamableHTTPClientTransport",
  "sse  → SSEClientTransport",
  "Authorization = env[authHeaderEnvVar]",
]);
msg("mcp", "mcpsrv", "client.connect() · listTools()", { style: "call" });
msg("mcpsrv", "mcp", "tool names, descriptions, input schemas", { style: "return" });
msg("mcp", "route", "toolBindings (wireName = sanitizeToolName(…)) + closeAll()", { style: "return" });
msg("route", "llm", "adapter.start({ system, messages, tools, signal })", { style: "call" });
msg("llm", "route", "LlmSession (keeps the provider's native history)", { style: "return" });

phase("4 · The agent loop: the model thinks and calls MCP tools");
frame("loop · at most 6 turns (MAX_TOOL_CALL_LOOPS)");
msg("route", "page", "event: thinking { step }", { style: "event" });
msg("route", "llm", "session.next()", { style: "call" });
msg("llm", "api", "anthropic.ts: client.beta.messages.stream(…).finalMessage()", { style: "call", sub: "openai.ts: POST {baseUrl}/chat/completions (Azure: /openai/deployments/…)" });
msg("api", "llm", "assistant turn: text and/or tool calls", { style: "return" });
msg("llm", "route", "TurnResult { text, toolCalls, stop }", { style: "return" });
note("route", [
  "stop = done / refusal → leave loop with text",
  "stop = length → text + “hit token limit” note",
  "stop = tool_use → run each tool call ↓",
]);
frame("for each tool call");
msg("route", "page", "event: tool_start { id, server, tool }", { style: "event" });
msg("route", "mcpsrv", "binding.client.callTool({ name, arguments }, { timeout })", { style: "call", sub: "the MCP SDK Client created by openMcpClients()" });
msg("mcpsrv", "route", "tool result (content, isError)", { style: "return" });
note("route", [
  "robots.txt block? retry with ignore flag",
  "stringifyToolResult() · isToolError() (mcp.ts)",
  "a thrown error becomes an error result",
]);
msg("route", "page", "event: tool_end { id, ok, ms }", { style: "event" });
endFrame();
msg("route", "llm", "session.addToolResults(results) → next turn", { style: "call" });
endFrame();

phase("5 · The answer appears in the chat");
note("route", ["finally: closeAll() (mcp.ts)", "closes MCP clients, stops stdio servers"]);
msg("route", "page", "event: done { content }  (or error { error }); stream closes", { style: "event" });
msg("page", "clib", "reply() → appendMessage(chatId, assistant message)", { style: "call", sub: "chat-store.ts" });
note("clib", ["localStorage 'mcp-client.chats.v1'", "→ useConversations() re-renders"], { tone: "store" });
note("page", [
  "pending + progress cleared → <PendingReply> unmounts",
  "reply bubble rendered with <CopyButton>",
  "(copy-button.tsx)",
]);
msg("page", "user", "you read the answer", { style: "return" });

// ---------- layout ----------
const MONO = "ui-monospace, SFMono-Regular, Consolas, 'Liberation Mono', monospace";
const SANS = "'Segoe UI', -apple-system, Helvetica, Arial, sans-serif";
const SANS_CH = 6.3; // px per char for note text at 11.5px (generous, so boxes never clip)

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const HEADER_TOP = 56;
const headerH = Math.max(...COLS.map((c) => 30 + c.files.length * 13));
let y = HEADER_TOP + headerH + 26;

const out = [];
const frames = [];
const frameRects = [];

for (const row of rows) {
  if (row.type === "phase") {
    y += 10;
    out.push({ kind: "phase", y, title: row.title });
    y += 34;
  } else if (row.type === "msg") {
    const h = row.sub ? 46 : 32;
    out.push({ kind: "msg", y: y + 18, row });
    y += h;
  } else if (row.type === "note") {
    const w = Math.max(...row.lines.map((l) => l.length)) * SANS_CH + 22;
    const h = row.lines.length * 15 + 12;
    out.push({ kind: "note", y: y + 4, w, h, row });
    y += h + 12;
  } else if (row.type === "frameStart") {
    frames.push({ y, label: row.label, depth: frames.length });
    y += 26;
  } else if (row.type === "frameEnd") {
    const f = frames.pop();
    y += 6;
    frameRects.push({ ...f, y2: y });
    y += 8;
  }
}
const HEIGHT = Math.round(y + 40);

// ---------- render ----------
const svg = [];
svg.push(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" font-family="${SANS}">`,
  `<title>Chat request flow: from typing a prompt to the reply appearing</title>`,
  `<style>
    .halo { paint-order: stroke; stroke: #ffffff; stroke-width: 4px; stroke-linejoin: round; }
    .lbl { font-family: ${MONO}; font-size: 10.5px; fill: #0f172a; }
    .sub { font-size: 10.5px; fill: #64748b; }
    .note { font-size: 11.5px; fill: #1e293b; }
    .phase { font-size: 13px; font-weight: 600; fill: #0f172a; }
    .hTitle { font-size: 12.5px; font-weight: 600; fill: #0f172a; }
    .hFile { font-family: ${MONO}; font-size: 10px; fill: #334155; }
    .frame { font-size: 11px; font-weight: 600; fill: #475569; }
  </style>`,
  `<defs>${Object.entries(ARROW)
    .map(
      ([k, a]) =>
        `<marker id="ah-${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${a.color}"/></marker>`
    )
    .join("")}</defs>`,
  `<rect width="100%" height="100%" fill="#ffffff"/>`
);

// title + legend
svg.push(
  `<text x="${LEFT}" y="28" font-size="17" font-weight="700" fill="#0f172a">Chat request flow — from typing a prompt to the reply</text>`
);
const legend = [
  ["call", "call / request"],
  ["return", "return value / response"],
  ["event", "NDJSON progress event (streamed to the browser)"],
];
let lx = LEFT + 520;
for (const [k, text] of legend) {
  const a = ARROW[k];
  svg.push(
    `<line x1="${lx}" y1="24" x2="${lx + 34}" y2="24" stroke="${a.color}" stroke-width="1.6" ${a.dash ? `stroke-dasharray="${a.dash}"` : ""} marker-end="url(#ah-${k})"/>`,
    `<text x="${lx + 42}" y="28" font-size="11.5" fill="#334155">${esc(text)}</text>`
  );
  lx += 42 + text.length * 6.4 + 28;
}

// phase bands (behind everything)
const phases = out.filter((o) => o.kind === "phase");
phases.forEach((p, i) => {
  const next = phases[i + 1]?.y ?? HEIGHT - 20;
  const fill = i % 2 === 0 ? "#f8fafc" : "#ffffff";
  svg.push(`<rect x="8" y="${p.y}" width="${WIDTH - 16}" height="${next - p.y - 4}" rx="10" fill="${fill}" stroke="#e2e8f0"/>`);
});

// lifelines
const lifeTop = HEADER_TOP + headerH;
for (const c of COLS) {
  svg.push(`<line x1="${c.x}" y1="${lifeTop}" x2="${c.x}" y2="${HEIGHT - 24}" stroke="#cbd5e1" stroke-width="1.2" stroke-dasharray="4 4"/>`);
}

// headers
for (const c of COLS) {
  const t = TONES[c.tone];
  const x = c.x - HEADER_W / 2;
  svg.push(
    `<rect x="${x}" y="${HEADER_TOP}" width="${HEADER_W}" height="${headerH}" rx="8" fill="${t.head}" stroke="${t.headStroke}" stroke-width="1.4"/>`,
    `<text x="${c.x}" y="${HEADER_TOP + 19}" text-anchor="middle" class="hTitle">${esc(c.title)}</text>`,
    ...c.files.map((f, i) => `<text x="${c.x}" y="${HEADER_TOP + 36 + i * 13}" text-anchor="middle" class="hFile">${esc(f)}</text>`)
  );
}

// loop frames
for (const f of frameRects) {
  const inset = f.depth * 14;
  const x1 = X.page + 40 + inset;
  const x2 = X.api + 70 - inset;
  svg.push(
    `<rect x="${x1}" y="${f.y}" width="${x2 - x1}" height="${f.y2 - f.y}" rx="8" fill="none" stroke="#94a3b8" stroke-width="1.3" stroke-dasharray="7 4"/>`,
    `<rect x="${x1}" y="${f.y}" width="${f.label.length * 6.6 + 18}" height="20" rx="6" fill="#e2e8f0"/>`,
    `<text x="${x1 + 9}" y="${f.y + 14}" class="frame">${esc(f.label)}</text>`
  );
}

// content
for (const o of out) {
  if (o.kind === "phase") {
    svg.push(`<text x="20" y="${o.y + 22}" class="phase">${esc(o.title)}</text>`);
  } else if (o.kind === "msg") {
    const { from, to, label, sub, style } = o.row;
    const a = ARROW[style];
    const x1 = X[from];
    const x2 = X[to];
    const dir = Math.sign(x2 - x1);
    const yy = o.y;
    svg.push(
      `<line x1="${x1}" y1="${yy}" x2="${x2 - dir * 2}" y2="${yy}" stroke="${a.color}" stroke-width="1.6" ${a.dash ? `stroke-dasharray="${a.dash}"` : ""} marker-end="url(#ah-${style})"/>`,
      `<circle cx="${x1}" cy="${yy}" r="2.6" fill="${a.color}"/>`
    );
    const lx0 = Math.min(x1, x2) + 10;
    svg.push(
      `<text x="${lx0}" y="${yy - 6}" class="lbl halo">${esc(label)}</text>`
    );
    if (sub) svg.push(`<text x="${lx0}" y="${yy + 15}" class="sub halo">${esc(sub)}</text>`);
  } else if (o.kind === "note") {
    const t = TONES[o.row.tone ?? COLS.find((c) => c.id === o.row.col).tone];
    let x = X[o.row.col] - o.w / 2;
    x = Math.max(12, Math.min(x, WIDTH - 12 - o.w));
    svg.push(`<rect x="${x}" y="${o.y}" width="${o.w}" height="${o.h}" rx="7" fill="${t.note}" stroke="${t.noteStroke}" stroke-width="1.2"/>`);
    o.row.lines.forEach((line, i) =>
      svg.push(`<text x="${x + 11}" y="${o.y + 18 + i * 15}" class="note" xml:space="preserve">${esc(line)}</text>`)
    );
  }
}

svg.push(`</svg>`);

const outPath = join(dirname(fileURLToPath(import.meta.url)), "chat-flow.svg");
writeFileSync(outPath, svg.join("\n") + "\n");
console.log(`wrote ${outPath} (${WIDTH}×${HEIGHT})`);
