"use client";

import { useState } from "react";
import {
  ChatCircleText,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  SidebarSimple,
  Trash,
  Check,
  X,
} from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import type { QaChatThread } from "./qa-chat-types";

interface QaChatSidebarProps {
  threads: QaChatThread[];
  activeThreadId: number | null;
  loading: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onNewChat: () => void;
  onSelectThread: (id: number) => void;
  onRenameThread: (id: number, title: string) => Promise<void>;
  onDeleteThread: (id: number) => Promise<void>;
}

export function QaChatSidebar({
  threads,
  activeThreadId,
  loading,
  collapsed,
  onToggleCollapse,
  onNewChat,
  onSelectThread,
  onRenameThread,
  onDeleteThread,
}: QaChatSidebarProps) {
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draftTitle, setDraftTitle] = useState("");

  if (collapsed) {
    return null;
  }

  const query = search.trim().toLowerCase();
  const filtered = query
    ? threads.filter((t) => t.title.toLowerCase().includes(query))
    : threads;

  const commitRename = async (id: number) => {
    const clean = draftTitle.trim();
    setEditingId(null);
    if (!clean) return;
    await onRenameThread(id, clean);
  };

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-slate-200 bg-slate-50/70">
      <div className="flex items-center gap-1.5 border-b border-slate-200 p-2.5">
        <button
          type="button"
          onClick={onNewChat}
          className="inline-flex h-8 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-bold text-white shadow-2xs transition hover:bg-blue-700"
        >
          <Plus size={13} weight="bold" />
          <span>New Chat</span>
        </button>
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Collapse history"
          aria-label="Collapse history"
          className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
        >
          <SidebarSimple size={15} weight="bold" />
        </button>
      </div>

      <div className="border-b border-slate-200/80 p-2">
        <div className="relative">
          <MagnifyingGlass
            size={13}
            weight="bold"
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search chats..."
            className="h-8 w-full rounded-md border border-slate-200 bg-white pl-8 pr-2.5 text-xs text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-blue-400"
          />
        </div>
      </div>

      <div className="flex-1 space-y-0.5 overflow-y-auto p-2">
        {loading ? (
          <div className="px-2 py-6 text-center text-xs text-slate-400">Loading history...</div>
        ) : filtered.length === 0 ? (
          <div className="px-2 py-6 text-center text-xs text-slate-400">
            {query ? "No matching chats" : "No chat history yet"}
          </div>
        ) : (
          filtered.map((thread) => {
            const isActive = thread.id === activeThreadId;
            const isEditing = editingId === thread.id;

            if (isEditing) {
              return (
                <div key={thread.id} className="flex items-center gap-1 rounded-lg bg-white p-1 border border-blue-300">
                  <input
                    type="text"
                    autoFocus
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void commitRename(thread.id);
                      if (e.key === "Escape") setEditingId(null);
                    }}
                    className="h-6 min-w-0 flex-1 px-1.5 text-xs text-slate-900 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void commitRename(thread.id)}
                    className="cursor-pointer rounded p-1 text-emerald-600 hover:bg-emerald-50"
                    title="Save title"
                  >
                    <Check size={12} weight="bold" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="cursor-pointer rounded p-1 text-slate-400 hover:bg-slate-100"
                    title="Cancel"
                  >
                    <X size={12} weight="bold" />
                  </button>
                </div>
              );
            }

            return (
              <div
                key={thread.id}
                className={cn(
                  "group flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 text-xs transition",
                  isActive
                    ? "bg-blue-50 font-semibold text-blue-700"
                    : "text-slate-700 hover:bg-slate-100",
                )}
              >
                <button
                  type="button"
                  onClick={() => onSelectThread(thread.id)}
                  title={thread.title}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                >
                  <ChatCircleText
                    size={14}
                    weight="bold"
                    className={cn("shrink-0", isActive ? "text-blue-600" : "text-slate-400")}
                  />
                  <span className="truncate">{thread.title}</span>
                </button>
                <div className="flex shrink-0 items-center gap-0.5 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(thread.id);
                      setDraftTitle(thread.title);
                    }}
                    title="Rename chat"
                    className="cursor-pointer rounded p-1 text-slate-400 hover:bg-white hover:text-blue-600"
                  >
                    <PencilSimple size={12} weight="bold" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteThread(thread.id)}
                    title="Delete chat"
                    className="cursor-pointer rounded p-1 text-slate-400 hover:bg-white hover:text-rose-600"
                  >
                    <Trash size={12} weight="bold" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
