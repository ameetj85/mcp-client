"use client";

import { useState } from "react";
import { Loader2, MessageSquare, PanelLeftClose, SquarePen, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import type { Conversation } from "@/lib/types";

type Group = { label: string; items: Conversation[] };

function groupByDate(conversations: Conversation[]): Group[] {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const today = startOfToday.getTime();
  const day = 24 * 60 * 60 * 1000;

  const buckets: Group[] = [
    { label: "Today", items: [] },
    { label: "Yesterday", items: [] },
    { label: "Previous 7 days", items: [] },
    { label: "Previous 30 days", items: [] },
    { label: "Older", items: [] },
  ];

  for (const conversation of conversations) {
    const time = new Date(conversation.updatedAt).getTime();
    const index =
      time >= today ? 0 : time >= today - day ? 1 : time >= today - 7 * day ? 2 : time >= today - 30 * day ? 3 : 4;
    buckets[index].items.push(conversation);
  }
  return buckets.filter((group) => group.items.length > 0);
}

type ChatSidebarProps = {
  conversations: Conversation[];
  activeId: string | null;
  pendingIds: ReadonlySet<string>;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onDelete: (id: string) => void;
  onCollapse: () => void;
  className?: string;
};

export function ChatSidebar({
  conversations,
  activeId,
  pendingIds,
  onSelect,
  onNewChat,
  onDelete,
  onCollapse,
  className,
}: ChatSidebarProps) {
  const [pendingDelete, setPendingDelete] = useState<Conversation | null>(null);
  const groups = groupByDate(conversations);

  return (
    <aside className={cn("flex min-h-0 flex-col gap-2", className)} aria-label="Chats">
      <div className="flex items-center justify-between gap-2 px-1 pt-1">
        <span className="text-sm font-semibold text-foreground">Chats</span>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onCollapse} aria-label="Hide chat list">
          <PanelLeftClose className="h-4 w-4" />
        </Button>
      </div>

      <Button variant="outline" className="justify-start gap-2" onClick={onNewChat}>
        <SquarePen className="h-4 w-4" />
        New chat
      </Button>

      <ScrollArea className="min-h-0 flex-1">
        <nav className="flex flex-col gap-3 pr-2 pb-2">
          {conversations.length === 0 && (
            <p className="px-2 py-4 text-sm text-muted-foreground">
              Your chats will appear here. Every chat is saved in this browser.
            </p>
          )}
          {groups.map((group) => (
            <div key={group.label} className="flex flex-col gap-0.5">
              <p className="px-2 pb-1 text-xs font-medium text-muted-foreground">{group.label}</p>
              {group.items.map((conversation) => {
                const isActive = conversation.id === activeId;
                const isPending = pendingIds.has(conversation.id);
                return (
                  <div
                    key={conversation.id}
                    className={cn(
                      "group flex items-center rounded-lg text-sm transition-colors",
                      isActive ? "bg-muted text-foreground" : "text-foreground/80 hover:bg-muted/60"
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => onSelect(conversation.id)}
                      aria-current={isActive ? "page" : undefined}
                      title={conversation.title}
                      className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left"
                    >
                      {isPending ? (
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-500" aria-label="Waiting for reply" />
                      ) : (
                        <MessageSquare className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                      )}
                      <span className="truncate">{conversation.title}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete(conversation)}
                      aria-label={`Delete chat "${conversation.title}"`}
                      title="Delete chat"
                      className="mr-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 hover:bg-red-50 hover:text-red-600 focus-visible:opacity-100 dark:hover:bg-red-950/40 dark:hover:text-red-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          ))}
        </nav>
      </ScrollArea>

      <Dialog open={pendingDelete !== null} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete chat?</DialogTitle>
            <DialogDescription>
              “{pendingDelete?.title}” will be permanently removed from this browser. This can’t be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setPendingDelete(null)}>
              Cancel
            </Button>
            <Button
              className="bg-red-600 text-white hover:bg-red-700"
              onClick={() => {
                if (pendingDelete) onDelete(pendingDelete.id);
                setPendingDelete(null);
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </aside>
  );
}
