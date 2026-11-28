"use client";

import { useSyncExternalStore } from "react";

import type { ChatMessage, Conversation } from "@/lib/types";

/**
 * Saved chats, kept in this browser's localStorage.
 * Reads go through an in-memory cache so React gets a stable snapshot;
 * every write updates the cache, persists, and notifies subscribers.
 */

const STORAGE_KEY = "mcp-client.chats.v1";
const TITLE_MAX_LENGTH = 60;

type StoredChats = { version: 1; conversations: Conversation[] };

const EMPTY: Conversation[] = [];
let cache: Conversation[] | null = null;
const listeners = new Set<() => void>();
let lastSaveError: string | null = null;

function isMessage(value: unknown): value is ChatMessage {
  const m = value as ChatMessage;
  return (
    !!m &&
    typeof m.id === "string" &&
    (m.role === "user" || m.role === "assistant") &&
    typeof m.content === "string"
  );
}

function load(): Conversation[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<StoredChats>;
    if (!Array.isArray(parsed.conversations)) return [];
    return parsed.conversations
      .filter((c) => c && typeof c.id === "string" && Array.isArray(c.messages))
      .map((c) => ({
        id: c.id,
        title: typeof c.title === "string" && c.title ? c.title : "Untitled chat",
        createdAt: c.createdAt ?? new Date().toISOString(),
        updatedAt: c.updatedAt ?? c.createdAt ?? new Date().toISOString(),
        messages: c.messages.filter(isMessage),
      }));
  } catch {
    return [];
  }
}

function sortByRecent(conversations: Conversation[]): Conversation[] {
  return [...conversations].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function emit() {
  for (const listener of listeners) listener();
}

function commit(next: Conversation[]) {
  cache = sortByRecent(next);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, conversations: cache } satisfies StoredChats));
    lastSaveError = null;
  } catch (error) {
    // Most likely the ~5 MB localStorage quota. Keep the in-memory copy so the
    // current session keeps working, and surface the problem in the UI.
    lastSaveError =
      error instanceof DOMException && error.name === "QuotaExceededError"
        ? "Browser storage is full, so recent messages weren't saved. Delete some old chats to free space."
        : "Couldn't save chats to browser storage.";
  }
  emit();
}

function getSnapshot(): Conversation[] {
  if (cache === null) cache = sortByRecent(load());
  return cache;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    // Another tab changed the chats: reload them.
    if (event.key === STORAGE_KEY || event.key === null) {
      cache = sortByRecent(load());
      emit();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function titleFromMessage(text: string): string {
  const oneLine = text.replace(/\s+/g, " ").trim();
  return oneLine.length > TITLE_MAX_LENGTH ? `${oneLine.slice(0, TITLE_MAX_LENGTH - 1).trimEnd()}…` : oneLine || "New chat";
}

/** Creates a chat whose first message is `firstMessage`. Returns its id. */
export function createConversation(firstMessage: ChatMessage): string {
  const now = new Date().toISOString();
  const conversation: Conversation = {
    id: crypto.randomUUID(),
    title: titleFromMessage(firstMessage.content),
    createdAt: now,
    updatedAt: now,
    messages: [firstMessage],
  };
  commit([conversation, ...getSnapshot()]);
  return conversation.id;
}

/** Appends a message. No-op if the chat was deleted meanwhile. */
export function appendMessage(conversationId: string, message: ChatMessage): void {
  const current = getSnapshot();
  if (!current.some((c) => c.id === conversationId)) return;
  commit(
    current.map((c) =>
      c.id === conversationId
        ? { ...c, messages: [...c.messages, message], updatedAt: new Date().toISOString() }
        : c
    )
  );
}

export function deleteConversation(conversationId: string): void {
  commit(getSnapshot().filter((c) => c.id !== conversationId));
}

export function getSaveError(): string | null {
  return lastSaveError;
}

/** All saved chats, most recently updated first. Empty during server render. */
export function useConversations(): Conversation[] {
  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
}

/** The last storage error (e.g. quota exceeded), or null. */
export function useChatSaveError(): string | null {
  return useSyncExternalStore(subscribe, getSaveError, () => null);
}
