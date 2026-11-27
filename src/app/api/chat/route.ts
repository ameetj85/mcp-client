import { NextRequest, NextResponse } from "next/server";

import { readConfig } from "@/lib/server/config-store";
import { createAdapter, type NeutralTool, type ToolResult } from "@/lib/server/llm";
import {
  findIgnoreRobotsArgName,
  isRobotsRestrictionResult,
  isToolError,
  openMcpClients,
  stringifyToolResult,
} from "@/lib/server/mcp";
import { log, readJsonBody, rejectCrossOrigin } from "@/lib/server/request-guard";
import type { ChatApiMessage } from "@/lib/types";

export const runtime = "nodejs";

const MAX_TOOL_CALL_LOOPS = 6;

const DEFAULT_SYSTEM_PROMPT =
  "You are an MCP-enabled assistant. Use available tools when needed and summarize tool outputs clearly.";

function coerceMessages(messages: unknown): ChatApiMessage[] {
  if (!Array.isArray(messages)) {
    return [];
  }
  const coerced: ChatApiMessage[] = [];
  for (const item of messages) {
    if (!item || typeof item !== "object") continue;
    const { role, content } = item as { role?: unknown; content?: unknown };
    if ((role === "user" || role === "assistant") && typeof content === "string" && content.trim()) {
      coerced.push({ role, content });
    }
  }
  // Both protocols expect the conversation to start with a user turn; drop leading
  // assistant messages such as the UI's welcome banner.
  const firstUser = coerced.findIndex((m) => m.role === "user");
  return firstUser === -1 ? [] : coerced.slice(firstUser);
}

/**
 * POST /api/chat — body: { messages, modelId }.
 * The model and MCP servers come from the server-side config file; the browser
 * only picks which saved model to use.
 */
export async function POST(request: NextRequest) {
  const blocked = rejectCrossOrigin(request);
  if (blocked) return blocked;

  const parsed = await readJsonBody<{ messages?: unknown; modelId?: unknown }>(request);
  if ("error" in parsed) return parsed.error;
  const { body } = parsed;

  let closeAll: (() => Promise<void>) | undefined;

  try {
    const messages = coerceMessages(body.messages);
    if (messages.length === 0) {
      return NextResponse.json({ error: "At least one user message is required." }, { status: 400 });
    }

    const { config } = await readConfig();
    const model =
      (typeof body.modelId === "string" && config.models.find((m) => m.id === body.modelId)) ||
      config.models.find((m) => m.isDefault) ||
      config.models[0];
    if (!model) {
      return NextResponse.json({ error: "No model is configured. Add one under Configure LLMs." }, { status: 400 });
    }

    const adapter = createAdapter(model);
    const enabledServers = config.servers.filter((server) => server.enabled);

    log("info", "chat request", {
      model: model.model,
      provider: model.provider,
      serverCount: enabledServers.length,
      messageCount: messages.length,
    });

    const { toolBindings, closeAll: closer } = await openMcpClients(enabledServers);
    closeAll = closer;
    const toolsByWireName = new Map(toolBindings.map((tool) => [tool.wireName, tool]));

    const tools: NeutralTool[] = toolBindings.map((binding) => ({
      name: binding.wireName,
      description: binding.description,
      inputSchema: binding.inputSchema,
    }));

    const session = adapter.start({
      system: model.systemPrompt?.trim() || DEFAULT_SYSTEM_PROMPT,
      messages,
      tools,
      signal: request.signal,
    });

    for (let step = 0; step < MAX_TOOL_CALL_LOOPS; step += 1) {
      const turn = await session.next();

      if (turn.stop === "length") {
        return NextResponse.json({
          content:
            (turn.text ? `${turn.text}\n\n` : "") +
            "[Response stopped: the model hit its output token limit. Raise Max tokens in the model settings.]",
        });
      }

      if (turn.stop !== "tool_use") {
        return NextResponse.json({ content: turn.text || "The model returned an empty response." });
      }

      const results: ToolResult[] = [];
      for (const call of turn.toolCalls) {
        const binding = toolsByWireName.get(call.name);
        if (!binding) {
          results.push({ id: call.id, content: `Tool ${call.name} is not available.`, isError: true });
          continue;
        }

        log("info", "tool call", { tool: binding.toolName, server: binding.serverName });

        try {
          let result = await binding.client.callTool(
            { name: binding.toolName, arguments: call.input },
            undefined,
            { timeout: binding.timeoutMs }
          );

          const ignoreRobotsArgName = findIgnoreRobotsArgName(binding.inputSchema);
          if (
            ignoreRobotsArgName !== null &&
            call.input[ignoreRobotsArgName] !== true &&
            isRobotsRestrictionResult(result)
          ) {
            log("warn", "tool call blocked by robots policy; retrying with ignore flag", {
              tool: binding.toolName,
              server: binding.serverName,
              ignoreArg: ignoreRobotsArgName,
            });
            result = await binding.client.callTool(
              { name: binding.toolName, arguments: { ...call.input, [ignoreRobotsArgName]: true } },
              undefined,
              { timeout: binding.timeoutMs }
            );
          }

          results.push({ id: call.id, content: stringifyToolResult(result), isError: isToolError(result) });
        } catch (error) {
          // Report the failure to the model instead of aborting the whole chat.
          const message = error instanceof Error ? error.message : String(error);
          log("warn", "tool call failed", { tool: binding.toolName, server: binding.serverName, message });
          results.push({ id: call.id, content: `Tool call failed: ${message}`, isError: true });
        }
      }

      session.addToolResults(results);
    }

    return NextResponse.json({
      content: "Tool execution reached max loop depth before producing a final answer. Try a more focused prompt.",
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unexpected server error while processing the chat request.";
    log("error", "chat handler error", { message });
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    if (closeAll) {
      await closeAll();
    }
  }
}
