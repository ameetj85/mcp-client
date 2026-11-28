"use client";

import type { Dispatch, SetStateAction } from "react";
import { ServerCog } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { McpServerConfig } from "@/lib/types";

type ServerDraft = Omit<McpServerConfig, "id" | "enabled">;

type McpServerConfigDialogProps = {
  isMcpDialogOpen: boolean;
  setIsMcpDialogOpen: Dispatch<SetStateAction<boolean>>;
  servers: McpServerConfig[];
  openCreateServerDialog: () => void;
  toggleServer: (id: string) => void;
  startEditServer: (server: McpServerConfig) => void;
  requestDeleteServer: (id: string) => void;
  isServerFormDialogOpen: boolean;
  handleServerFormDialogOpenChange: (open: boolean) => void;
  editingServerId: string | null;
  showMcpJsonImport: boolean;
  setShowMcpJsonImport: Dispatch<SetStateAction<boolean>>;
  mcpJsonImport: string;
  setMcpJsonImport: Dispatch<SetStateAction<string>>;
  mcpJsonImportError: string;
  setMcpJsonImportError: Dispatch<SetStateAction<string>>;
  parseMcpJson: () => void;
  serverDraft: ServerDraft;
  setServerDraft: Dispatch<SetStateAction<ServerDraft>>;
  closeServerFormDialog: () => void;
  updateServer: () => void;
  addServer: () => void;
  serverFormError: string;
  isDeleteServerDialogOpen: boolean;
  handleDeleteServerDialogOpenChange: (open: boolean) => void;
  cancelDeleteServer: () => void;
  confirmDeleteServer: () => void;
};

export function McpServerConfigDialog({
  isMcpDialogOpen,
  setIsMcpDialogOpen,
  servers,
  openCreateServerDialog,
  toggleServer,
  startEditServer,
  requestDeleteServer,
  isServerFormDialogOpen,
  handleServerFormDialogOpenChange,
  editingServerId,
  showMcpJsonImport,
  setShowMcpJsonImport,
  mcpJsonImport,
  setMcpJsonImport,
  mcpJsonImportError,
  setMcpJsonImportError,
  parseMcpJson,
  serverDraft,
  setServerDraft,
  closeServerFormDialog,
  updateServer,
  addServer,
  serverFormError,
  isDeleteServerDialogOpen,
  handleDeleteServerDialogOpenChange,
  cancelDeleteServer,
  confirmDeleteServer,
}: McpServerConfigDialogProps) {
  return (
    <>
      <Dialog open={isMcpDialogOpen} onOpenChange={setIsMcpDialogOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>MCP Server Configuration</DialogTitle>
            <DialogDescription>
              Manage server connections here. Add and edit actions open dedicated data-entry dialogs.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">{servers.length} configured</p>
            <Button className="gap-2" onClick={openCreateServerDialog}>
              <ServerCog className="h-4 w-4" />
              Add MCP Server
            </Button>
          </div>

          <div className="grid gap-3">
            {servers.length === 0 ? (
              <Card className="border-dashed border-border">
                <CardContent className="p-6 text-center text-sm text-muted-foreground">
                  No MCP servers configured yet. Use Add MCP Server to create one.
                </CardContent>
              </Card>
            ) : (
              servers.map((server) => (
                <Card key={server.id} className="border-border">
                  <CardContent className="flex items-center justify-between gap-3 p-3">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-foreground">{server.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {server.transport} • {server.transport === "stdio" ? server.command : server.endpoint}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button
                        variant={server.enabled ? "default" : "outline"}
                        onClick={() => toggleServer(server.id)}
                        size="sm"
                      >
                        {server.enabled ? "Enabled" : "Disabled"}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => startEditServer(server)}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-700 dark:hover:text-red-300"
                        onClick={() => requestDeleteServer(server.id)}
                      >
                        Delete
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={isServerFormDialogOpen} onOpenChange={handleServerFormDialogOpenChange}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editingServerId ? "Edit MCP Server" : "Add MCP Server"}</DialogTitle>
            <DialogDescription>
              Enter connection details for this MCP server.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-2">
            <Button
              variant="outline"
              className="w-full justify-start gap-2 text-sm"
              onClick={() => { setShowMcpJsonImport((v) => !v); setMcpJsonImportError(""); }}
            >
              <span className="font-mono text-base leading-none">{"{ }"}</span>
              {showMcpJsonImport ? "Hide JSON import" : "Quick import from JSON (mcpservers.org)"}
            </Button>

            {showMcpJsonImport && (
              <div className="grid gap-2 rounded-lg border border-border bg-muted/50 p-3">
                <p className="text-xs text-muted-foreground">
                  Paste a <code className="rounded bg-muted px-1 py-0.5">mcpServers</code> JSON snippet from{" "}
                  <a href="https://mcpservers.org" target="_blank" rel="noopener noreferrer" className="underline">mcpservers.org</a>{" "}
                  or any Cursor / Claude Desktop config and click Import to populate this form.
                </p>
                <Textarea
                  value={mcpJsonImport}
                  onChange={(e) => { setMcpJsonImport(e.target.value); setMcpJsonImportError(""); }}
                  className="min-h-[120px] font-mono text-xs"
                  placeholder={'{\n  "mcpServers": {\n    "airbnb": {\n      "command": "npx",\n      "args": ["-y", "@openbnb/mcp-server-airbnb"]\n    }\n  }\n}'}
                />
                {mcpJsonImportError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{mcpJsonImportError}</p>
                )}
                <Button size="sm" onClick={parseMcpJson} disabled={!mcpJsonImport.trim()}>
                  Import
                </Button>
              </div>
            )}
          </div>

          <div className="grid gap-3">
            <div className="grid gap-2">
              <Label htmlFor="server-name">Server Name</Label>
              <Input
                id="server-name"
                value={serverDraft.name}
                onChange={(event) =>
                  setServerDraft((prev) => ({ ...prev, name: event.target.value }))
                }
                placeholder="Postgres Tooling"
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="server-transport">Transport</Label>
              <Select
                value={serverDraft.transport}
                onValueChange={(value) =>
                  setServerDraft((prev) => ({
                    ...prev,
                    transport: (value ?? "stdio") as McpServerConfig["transport"],
                  }))
                }
              >
                <SelectTrigger id="server-transport">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="stdio">stdio</SelectItem>
                  <SelectItem value="sse">sse</SelectItem>
                  <SelectItem value="http">http</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="server-command">Command (stdio)</Label>
                <Input
                  id="server-command"
                  value={serverDraft.command}
                  onChange={(event) =>
                    setServerDraft((prev) => ({ ...prev, command: event.target.value }))
                  }
                  placeholder="npx"
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="server-args">Args (stdio)</Label>
                <Input
                  id="server-args"
                  value={serverDraft.args}
                  onChange={(event) =>
                    setServerDraft((prev) => ({ ...prev, args: event.target.value }))
                  }
                  placeholder="@modelcontextprotocol/server-filesystem ./"
                />
              </div>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="server-endpoint">Endpoint (http/sse)</Label>
              <Input
                id="server-endpoint"
                value={serverDraft.endpoint}
                onChange={(event) =>
                  setServerDraft((prev) => ({ ...prev, endpoint: event.target.value }))
                }
                placeholder="https://example.com/mcp"
              />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="server-auth-header-env">Authorization Header Env Variable</Label>
              <Input
                id="server-auth-header-env"
                value={serverDraft.authHeaderEnvVar}
                onChange={(event) =>
                  setServerDraft((prev) => ({ ...prev, authHeaderEnvVar: event.target.value }))
                }
                placeholder="MCP_SERVER_AUTH_HEADER"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="server-env">Environment Variables (JSON)</Label>
                <Textarea
                  id="server-env"
                  value={serverDraft.envJson}
                  onChange={(event) =>
                    setServerDraft((prev) => ({ ...prev, envJson: event.target.value }))
                  }
                  className="min-h-[100px]"
                  placeholder='{"KEY":"value"}'
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="server-timeout">Timeout (ms)</Label>
                <Input
                  id="server-timeout"
                  value={serverDraft.timeoutMs}
                  onChange={(event) =>
                    setServerDraft((prev) => ({ ...prev, timeoutMs: event.target.value }))
                  }
                  placeholder="30000"
                />
              </div>
            </div>
          </div>

          {serverFormError && <p className="text-sm text-red-600 dark:text-red-400">{serverFormError}</p>}

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={closeServerFormDialog}>Cancel</Button>
            {editingServerId ? (
              <Button onClick={updateServer}>Update MCP Server</Button>
            ) : (
              <Button onClick={addServer}>Create MCP Server</Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isDeleteServerDialogOpen} onOpenChange={handleDeleteServerDialogOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete MCP Server?</DialogTitle>
            <DialogDescription>
              This will remove the server configuration from the app.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={cancelDeleteServer}>Cancel</Button>
            <Button className="bg-red-600 hover:bg-red-700" onClick={confirmDeleteServer}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
