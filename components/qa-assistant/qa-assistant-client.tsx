"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowsOutSimple,
  Minus,
  PaperPlaneRight,
  Plus,
  SidebarSimple,
  Sparkle,
  WarningCircle,
} from "@phosphor-icons/react";
import { getActiveAiCredentials, isAiConfigured } from "@/lib/ai-keys";
import { DEFAULT_AI_MODELS, type SupportedProvider } from "@/lib/ai-types";
import { CustomSelect } from "@/components/ui/custom-select";
import { toast } from "@/components/ui/toast";
import { QaChatSidebar } from "./qa-chat-sidebar";
import { QaChatMessageBubble } from "./qa-chat-message";
import {
  QA_QUICK_PROMPTS,
  type QaChatMessage,
  type QaChatThread,
} from "./qa-chat-types";

interface QaAssistantClientProps {
  initialThreads?: QaChatThread[];
}

export function QaAssistantClient({ initialThreads = [] }: QaAssistantClientProps) {
  const [threads, setThreads] = useState<QaChatThread[]>(initialThreads);
  const [activeThreadId, setActiveThreadId] = useState<number | null>(null);
  const [messages, setMessages] = useState<QaChatMessage[]>([]);
  const [loadingThreads] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [input, setInput] = useState("");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [aiReady, setAiReady] = useState(true);
  const [activeProvider, setActiveProvider] = useState<string>("google");
  const [selectedModel, setSelectedModel] = useState<string>("");

  const endRef = useRef<HTMLDivElement>(null);
  const tempIdRef = useRef(0);

  useEffect(() => {
    const ready = isAiConfigured();
    setAiReady(ready);
    if (ready) {
      const creds = getActiveAiCredentials();
      const prov = (creds.provider || "google").toLowerCase().trim();
      setActiveProvider(prov);
      setSelectedModel(creds.model || DEFAULT_AI_MODELS[prov as SupportedProvider]?.[0] || "");
    }
  }, []);

  const modelOptions = useMemo(() => {
    const preset = DEFAULT_AI_MODELS[activeProvider as SupportedProvider] ?? [];
    const unique = Array.from(new Set([...(selectedModel ? [selectedModel] : []), ...preset]));
    return unique.map((m) => ({ value: m, label: m }));
  }, [activeProvider, selectedModel]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const handleSelectThread = async (threadId: number) => {
    setActiveThreadId(threadId);
    setLoadingMessages(true);
    try {
      const res = await fetch(`/api/ai/chat/${threadId}`);
      if (!res.ok) throw new Error("Failed to load messages.");
      const json = (await res.json()) as { data?: { messages?: QaChatMessage[] } };
      setMessages(json.data?.messages || []);
    } catch {
      toast("Failed to load chat messages.", "error");
    } finally {
      setLoadingMessages(false);
    }
  };

  const handleNewChat = () => {
    setActiveThreadId(null);
    setMessages([]);
    setInput("");
  };

  const handleRenameThread = async (id: number, title: string) => {
    try {
      const res = await fetch(`/api/ai/chat/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      if (!res.ok) throw new Error("Rename failed");
      setThreads((prev) => prev.map((t) => (t.id === id ? { ...t, title } : t)));
    } catch {
      toast("Failed to rename chat.", "error");
    }
  };

  const handleDeleteThread = async (id: number) => {
    try {
      const res = await fetch(`/api/ai/chat/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed");
      setThreads((prev) => prev.filter((t) => t.id !== id));
      if (activeThreadId === id) {
        setActiveThreadId(null);
        setMessages([]);
      }
      toast("Chat deleted.", "success");
    } catch {
      toast("Failed to delete chat.", "error");
    }
  };

  const sendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || sending) return;

    if (!isAiConfigured()) {
      setAiReady(false);
      toast("Configure your AI API key in Settings -> AI first.", "warning");
      return;
    }

    setSending(true);
    if (!overrideText) setInput("");

    tempIdRef.current -= 1;
    const tempUserMsg: QaChatMessage = {
      id: tempIdRef.current,
      role: "user",
      content: text,
    };
    setMessages((prev) => [...prev, tempUserMsg]);

    try {
      const creds = getActiveAiCredentials();
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          threadId: activeThreadId,
          message: text,
          ai: {
            ...creds,
            model: selectedModel || creds.model,
          },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        data?: {
          thread: QaChatThread;
          userMessage: QaChatMessage;
          assistantMessage: QaChatMessage;
        };
      };

      if (!res.ok || !json.data) {
        throw new Error(json.error || "Failed to get AI response.");
      }

      const { thread, userMessage, assistantMessage } = json.data;
      setActiveThreadId(thread.id);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempUserMsg.id),
        userMessage,
        assistantMessage,
      ]);
      setThreads((prev) => [thread, ...prev.filter((t) => t.id !== thread.id)]);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to send message.", "error");
      setMessages((prev) => prev.filter((m) => m.id !== tempUserMsg.id));
    } finally {
      setSending(false);
    }
  };

  const regenerateMessage = async (assistantMessageId: number) => {
    if (!activeThreadId || sending) return;
    if (!isAiConfigured()) {
      setAiReady(false);
      toast("Configure your AI API key in Settings -> AI first.", "warning");
      return;
    }

    setSending(true);
    try {
      const creds = getActiveAiCredentials();
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          threadId: activeThreadId,
          regenerateMessageId: assistantMessageId,
          ai: { ...creds, model: selectedModel || creds.model },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        data?: { thread: QaChatThread; assistantMessage: QaChatMessage };
      };
      if (!res.ok || !json.data) {
        throw new Error(json.error || "Failed to regenerate response.");
      }
      const { thread, assistantMessage } = json.data;
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantMessageId ? assistantMessage : m)),
      );
      setThreads((prev) => [thread, ...prev.filter((t) => t.id !== thread.id)]);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to regenerate response.", "error");
    } finally {
      setSending(false);
    }
  };

  const editUserMessage = async (userMessageId: number, newContent: string) => {
    if (!activeThreadId || sending) return;
    if (!isAiConfigured()) {
      setAiReady(false);
      toast("Configure your AI API key in Settings -> AI first.", "warning");
      return;
    }

    setSending(true);
    try {
      const creds = getActiveAiCredentials();
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          threadId: activeThreadId,
          editMessageId: userMessageId,
          message: newContent,
          ai: { ...creds, model: selectedModel || creds.model },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        data?: {
          thread: QaChatThread;
          userMessage: QaChatMessage;
          assistantMessage: QaChatMessage;
        };
      };
      if (!res.ok || !json.data) {
        throw new Error(json.error || "Failed to edit and regenerate message.");
      }
      const { thread, userMessage, assistantMessage } = json.data;
      setMessages((prev) => {
        const idx = prev.findIndex((m) => m.id === userMessageId);
        const before = idx >= 0 ? prev.slice(0, idx) : prev;
        return [...before, userMessage, assistantMessage];
      });
      setThreads((prev) => [thread, ...prev.filter((t) => t.id !== thread.id)]);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to update message.", "error");
    } finally {
      setSending(false);
    }
  };

  if (minimized) {
    return (
      <div className="flex flex-col items-start gap-3">
        <div className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Sparkle size={16} weight="bold" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">QA Assistant (Minimized)</p>
              <p className="text-xs text-slate-500">
                {messages.length > 0 ? `${messages.length} message(s) in current chat` : "Ready to discuss QA strategy & testing"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMinimized(false)}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-bold text-white transition hover:bg-blue-700"
          >
            <ArrowsOutSimple size={13} weight="bold" />
            <span>Expand Chat</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <section className="flex h-[calc(100vh-11rem)] min-h-[520px] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <QaChatSidebar
        threads={threads}
        activeThreadId={activeThreadId}
        loading={loadingThreads}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(true)}
        onNewChat={handleNewChat}
        onSelectThread={(id) => void handleSelectThread(id)}
        onRenameThread={handleRenameThread}
        onDeleteThread={handleDeleteThread}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            {sidebarCollapsed && (
              <>
                <button
                  type="button"
                  onClick={() => setSidebarCollapsed(false)}
                  title="Show chat history"
                  aria-label="Show chat history"
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                >
                  <SidebarSimple size={15} weight="bold" />
                </button>
                <button
                  type="button"
                  onClick={handleNewChat}
                  title="New chat"
                  aria-label="New chat"
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-100 hover:text-blue-600"
                >
                  <Plus size={14} weight="bold" />
                </button>
              </>
            )}
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Sparkle size={15} weight="bold" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold text-slate-900">
                {activeThreadId
                  ? threads.find((t) => t.id === activeThreadId)?.title || "QA Assistant"
                  : "QA Assistant"}
              </h2>
              <p className="truncate text-[11px] text-slate-500">
                Candid QA discussion — facts &amp; evidence first
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {aiReady && modelOptions.length > 0 && (
              <div className="hidden w-44 sm:block">
                <CustomSelect
                  size="sm"
                  value={selectedModel}
                  onChange={setSelectedModel}
                  options={modelOptions}
                  placeholder="Select model"
                  aria-label="AI model"
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => setMinimized(true)}
              title="Minimize chat"
              aria-label="Minimize chat"
              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <Minus size={13} weight="bold" />
              <span className="hidden sm:inline">Minimize</span>
            </button>
          </div>
        </div>

        {!aiReady && (
          <div className="flex items-center justify-between gap-3 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-800">
            <span className="flex items-center gap-1.5 font-medium">
              <WarningCircle size={15} weight="bold" className="shrink-0" />
              AI provider is not configured yet. Add your API key to start chatting.
            </span>
            <Link
              href="/settings/ai"
              className="shrink-0 rounded-md bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-amber-700"
            >
              Configure AI
            </Link>
          </div>
        )}

        {/* Messages area */}
        <div className="flex-1 overflow-y-auto px-4 py-5 sm:px-6">
          {loadingMessages ? (
            <div className="py-16 text-center text-xs text-slate-400">Loading conversation...</div>
          ) : messages.length === 0 ? (
            <div className="mx-auto flex max-w-xl flex-col items-center py-10 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 border border-blue-100">
                <Sparkle size={24} weight="bold" />
              </div>
              <h3 className="mt-4 text-base font-bold text-slate-900">Your QA Engineering Discussion Partner</h3>
              <p className="mt-1 text-xs text-slate-500">
                Discuss test scenarios, edge cases, bug reports, regression strategy, or automation — no fluff, facts and evidence first.
              </p>

              <div className="mt-6 grid w-full gap-2.5 sm:grid-cols-2">
                {QA_QUICK_PROMPTS.map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() => void sendMessage(item.prompt)}
                    className="cursor-pointer rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-blue-300 hover:bg-blue-50/40"
                  >
                    <div className="text-xs font-bold text-slate-900">{item.title}</div>
                    <div className="mt-1 line-clamp-2 text-[11px] text-slate-500">{item.prompt}</div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-4">
              {messages.map((msg) => (
                <QaChatMessageBubble
                  key={msg.id}
                  message={msg}
                  canRegenerate={msg.role === "assistant" && Boolean(activeThreadId)}
                  disabled={sending}
                  onRegenerate={
                    msg.role === "assistant" ? () => void regenerateMessage(msg.id) : undefined
                  }
                  onEditSubmit={
                    msg.role === "user" && activeThreadId
                      ? (nextText) => void editUserMessage(msg.id, nextText)
                      : undefined
                  }
                />
              ))}
              {sending && (
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 border border-blue-100">
                    <Sparkle size={16} weight="bold" className="animate-pulse" />
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-slate-500">
                    Thinking...
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>
          )}
        </div>

        {/* Composer */}
        <div className="border-t border-slate-200 bg-slate-50/60 p-3 sm:px-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="mx-auto flex max-w-3xl items-end gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-2xs focus-within:border-blue-400"
          >
            <textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder="Ask a QA question... (Enter to send, Shift+Enter for new line)"
              className="max-h-36 min-h-[36px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[13px] text-slate-900 outline-none placeholder:text-slate-400"
              disabled={sending}
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-blue-600 text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
              title="Send message"
              aria-label="Send message"
            >
              <PaperPlaneRight size={16} weight="bold" />
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}
