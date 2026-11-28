/**
 * Slash commands typed in the composer. They run in the browser only: nothing is sent to the
 * model or saved in the chat.
 */

export type CommandId = "mcp" | "models" | "help";

export type CommandDefinition = {
  id: CommandId;
  /** Primary name, without the slash. */
  name: string;
  aliases: string[];
  description: string;
};

export const CHAT_COMMANDS: CommandDefinition[] = [
  { id: "mcp", name: "mcp", aliases: ["servers"], description: "Show all configured MCP servers" },
  { id: "models", name: "models", aliases: ["llms"], description: "Show all configured LLMs" },
  { id: "help", name: "help", aliases: [], description: "List the available commands" },
];

export type ParsedCommand = { kind: "command"; id: CommandId } | { kind: "unknown"; name: string } | null;

/**
 * Input that is a single `/word` is a command (known or unknown). Anything else, such as
 * "/etc/hosts — what is this?", is a normal message for the model.
 */
export function parseCommand(input: string): ParsedCommand {
  const match = /^\/([a-z]+)$/i.exec(input.trim());
  if (!match) return null;
  const name = match[1].toLowerCase();
  const command = CHAT_COMMANDS.find((c) => c.name === name || c.aliases.includes(name));
  return command ? { kind: "command", id: command.id } : { kind: "unknown", name };
}

/** Commands to suggest while the user is typing `/…` (no space yet). */
export function suggestCommands(input: string): CommandDefinition[] {
  const match = /^\/([a-z]*)$/i.exec(input);
  if (!match) return [];
  const prefix = match[1].toLowerCase();
  return CHAT_COMMANDS.filter((c) => c.name.startsWith(prefix) || c.aliases.some((a) => a.startsWith(prefix)));
}
