"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Image as ImageIcon,
  PaperPlaneRight,
  Plus,
  Robot,
  SidebarSimple,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { getActiveAiCredentials, isAiConfigured } from "@/lib/ai-keys";
import { AiEngineControls } from "@/components/shared/ai-engine-controls";
import { MediaLightbox } from "@/components/shared/media-lightbox";
import { compressImageToWebp, uploadCompressedDataUrl } from "@/lib/image-compress";
import { toast } from "@/components/ui/toast";
import { QaChatSidebar } from "./qa-chat-sidebar";
import { QaChatMessageBubble } from "./qa-chat-message";
import { QaChatNav } from "./qa-chat-nav";
import {
  QA_QUICK_PROMPTS,
  type QaChatMessage,
  type QaChatThread,
} from "./qa-chat-types";

interface QaAssistantClientProps {
  initialThreads?: QaChatThread[];
}

const MAX_CHAT_IMAGES = 6;

type PendingMode = "text" | "image" | "regenerate";

function getStatusLabel(mode: PendingMode, elapsedSec: number): string {
  if (elapsedSec >= 25) return "Taking longer than usual...";
  if (mode === "image") {
    return elapsedSec < 5 ? "Analyzing screenshot..." : "Drafting QA feedback...";
  }
  if (mode === "regenerate") {
    return elapsedSec < 5 ? "Regenerating response..." : "Refining answer...";
  }
  return elapsedSec < 5 ? "Thinking..." : "Drafting response...";
}

export function QaAssistantClient({ initialThreads = [] }: QaAssistantClientProps) {
  const [threads, setThreads] = useState<QaChatThread[]>(initialThreads);
  const [activeThreadId, setActiveThreadId] = useState<number | null>(null);
  const [messages, setMessages] = useState<QaChatMessage[]>([]);
  const [loadingThreads] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [regeneratingMessageId, setRegeneratingMessageId] = useState<number | null>(null);
  const [pendingMode, setPendingMode] = useState<PendingMode>("text");
  const [elapsedSec, setElapsedSec] = useState(0);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [activeTurnId, setActiveTurnId] = useState<number | null>(null);
  const [input, setInput] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [aiReady, setAiReady] = useState(true);

  const endRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const messageNodeRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const tempIdRef = useRef(0);
  const loadSeqRef = useRef(0);
  const activeThreadIdRef = useRef<number | null>(null);

  useEffect(() => {
    activeThreadIdRef.current = activeThreadId;
  }, [activeThreadId]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const maxComposerHeight = 120;
    const nextHeight = Math.min(el.scrollHeight, maxComposerHeight);
    el.style.height = `${Math.max(36, nextHeight)}px`;
    el.style.overflowY = el.scrollHeight > maxComposerHeight ? "auto" : "hidden";
  }, [input]);

  useEffect(() => {
    setAiReady(isAiConfigured());
  }, []);

  useEffect(() => {
    if (!sending) {
      setElapsedSec(0);
      return;
    }
    setElapsedSec(0);
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [sending]);

  const scrollToBottom = () => {
    requestAnimationFrame(() => {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    });
  };

  const userTurnItems = messages
    .filter((m) => m.role === "user")
    .map((m) => ({
      id: m.id,
      label: m.content.replace(/\s+/g, " ").trim() || "Attached image",
    }));

  const handleMessagesScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setShowScrollTop(el.scrollTop > 160);

    const containerTop = el.getBoundingClientRect().top + 80;
    let currentId: number | null = userTurnItems[0]?.id ?? null;
    for (const item of userTurnItems) {
      const node = messageNodeRefs.current.get(item.id);
      if (node && node.getBoundingClientRect().top <= containerTop) {
        currentId = item.id;
      }
    }
    setActiveTurnId(currentId);
  };

  const handleJumpToTurn = (id: number) => {
    const node = messageNodeRefs.current.get(id);
    if (!node) return;
    setActiveTurnId(id);
    node.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleScrollTop = () => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSelectThread = async (threadId: number) => {
    const seq = ++loadSeqRef.current;
    activeThreadIdRef.current = threadId;
    setActiveThreadId(threadId);
    setLoadingMessages(true);
    try {
      const res = await fetch(`/api/ai/chat/${threadId}`);
      if (!res.ok) throw new Error("Failed to load messages.");
      const json = (await res.json()) as { data?: { messages?: QaChatMessage[] } };
      if (loadSeqRef.current !== seq) return;
      setMessages(json.data?.messages || []);
    } catch {
      if (loadSeqRef.current !== seq) return;
      toast("Failed to load chat messages.", "error");
    } finally {
      if (loadSeqRef.current === seq) setLoadingMessages(false);
    }
  };

  const handleNewChat = () => {
    loadSeqRef.current += 1;
    activeThreadIdRef.current = null;
    setActiveThreadId(null);
    setMessages([]);
    setInput("");
    setImages([]);
  };

  const handleAttachImages = async (files: File[]) => {
    const imageFiles = files.filter((f) => f.type.startsWith("image/"));
    if (imageFiles.length === 0) return;
    const remaining = MAX_CHAT_IMAGES - images.length;
    if (remaining <= 0) {
      toast(`Maximum ${MAX_CHAT_IMAGES} images per message.`, "warning");
      return;
    }
    const accepted = imageFiles.slice(0, remaining);
    if (imageFiles.length > remaining) {
      toast(`Maximum ${MAX_CHAT_IMAGES} images per message. Extra images were skipped.`, "warning");
    }
    try {
      const results = await Promise.all(
        accepted.map((file) => compressImageToWebp(file, { maxDimension: 1600, quality: 0.82 })),
      );
      const previewUrls = results.map((r) => r.dataUrl);
      setImages((prev) => [...prev, ...previewUrls].slice(0, MAX_CHAT_IMAGES));
      results.forEach((r, i) => {
        void uploadCompressedDataUrl(r.dataUrl, accepted[i]?.name || "screenshot.webp").then((uploadedUrl) => {
          if (!uploadedUrl || uploadedUrl === r.dataUrl) return;
          setImages((prev) => prev.map((img) => (img === r.dataUrl ? uploadedUrl : img)));
        });
      });
    } catch {
      toast("Failed to process image.", "error");
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith("image/")) {
        const file = items[i].getAsFile();
        if (file) pastedFiles.push(file);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      void handleAttachImages(pastedFiles);
    }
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
      toast("Chat renamed.", "success");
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
    const attachedImages = overrideText ? [] : images;
    const text = (overrideText ?? input).trim();
    if ((!text && attachedImages.length === 0) || sending) return;

    if (!isAiConfigured()) {
      setAiReady(false);
      toast("Configure your AI API key in Settings -> AI first.", "warning");
      return;
    }

    const requestThreadId = activeThreadId;
    const startedAt = Date.now();
    setPendingMode(attachedImages.length > 0 ? "image" : "text");
    setSending(true);
    if (!overrideText) {
      setInput("");
      setImages([]);
    }

    tempIdRef.current -= 1;
    const displayText = text || "Analyze the attached image(s) from a QA engineering perspective.";
    const tempUserMsg: QaChatMessage = {
      id: tempIdRef.current,
      role: "user",
      content: displayText,
      images: attachedImages.length > 0 ? attachedImages : undefined,
    };
    setMessages((prev) => [...prev, tempUserMsg]);
    scrollToBottom();

    try {
      const creds = getActiveAiCredentials();
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          threadId: requestThreadId,
          message: text,
          images: attachedImages.length > 0 ? attachedImages : undefined,
          ai: creds,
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
      const timedAssistant: QaChatMessage = {
        ...assistantMessage,
        durationMs: Date.now() - startedAt,
      };
      setThreads((prev) => [thread, ...prev.filter((t) => t.id !== thread.id)]);
      if (activeThreadIdRef.current === requestThreadId) {
        activeThreadIdRef.current = thread.id;
        setActiveThreadId(thread.id);
        setMessages((prev) => [
          ...prev.filter((m) => m.id !== tempUserMsg.id),
          userMessage,
          timedAssistant,
        ]);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to send message.", "error");
      if (activeThreadIdRef.current === requestThreadId) {
        setMessages((prev) => prev.filter((m) => m.id !== tempUserMsg.id));
        if (!overrideText) {
          setInput((prev) => (prev.trim() ? prev : text));
          setImages((prev) => (prev.length > 0 ? prev : attachedImages));
        }
      }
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

    const startedAt = Date.now();
    setPendingMode("regenerate");
    setSending(true);
    setRegeneratingMessageId(assistantMessageId);
    try {
      const creds = getActiveAiCredentials();
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          threadId: activeThreadId,
          regenerateMessageId: assistantMessageId,
          ai: creds,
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
      const timedAssistant: QaChatMessage = {
        ...assistantMessage,
        durationMs: Date.now() - startedAt,
      };
      setMessages((prev) =>
        prev.map((m) => (m.id === assistantMessageId ? timedAssistant : m)),
      );
      setThreads((prev) => [thread, ...prev.filter((t) => t.id !== thread.id)]);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to regenerate response.", "error");
    } finally {
      setRegeneratingMessageId(null);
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

    const startedAt = Date.now();
    setPendingMode("regenerate");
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
          ai: creds,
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
      const timedAssistant: QaChatMessage = {
        ...assistantMessage,
        durationMs: Date.now() - startedAt,
      };
      setMessages((prev) => {
        const idx = prev.findIndex((m) => m.id === userMessageId);
        const before = idx >= 0 ? prev.slice(0, idx) : prev;
        return [...before, userMessage, timedAssistant];
      });
      setThreads((prev) => [thread, ...prev.filter((t) => t.id !== thread.id)]);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to update message.", "error");
    } finally {
      setSending(false);
    }
  };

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
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold text-slate-900">
                {activeThreadId
                  ? threads.find((t) => t.id === activeThreadId)?.title || "QA Assistant"
                  : "QA Assistant"}
              </h2>
              <p className="truncate text-[11px] text-slate-500">
                Candid QA discussion: facts &amp; evidence first
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <AiEngineControls />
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
        <div className="relative flex min-h-0 flex-1">
          <div
            ref={scrollContainerRef}
            onScroll={handleMessagesScroll}
            className="flex-1 overflow-y-auto px-4 py-5 sm:px-8"
          >
            {loadingMessages ? (
              <div className="py-16 text-center text-xs text-slate-400">Loading conversation...</div>
            ) : messages.length === 0 ? (
              <div className="mx-auto flex max-w-xl flex-col items-center py-10 text-center">
                <h3 className="text-base font-bold text-slate-900">Your QA Engineering Discussion Partner</h3>
                <p className="mt-1 text-xs text-slate-500">
                  Discuss test scenarios, edge cases, bug reports, regression strategy, or automation, grounded in facts and evidence.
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
                  <div
                    key={msg.id}
                    ref={(el) => {
                      if (msg.role === "user") {
                        if (el) messageNodeRefs.current.set(msg.id, el);
                        else messageNodeRefs.current.delete(msg.id);
                      }
                    }}
                    className="scroll-mt-4"
                  >
                    <QaChatMessageBubble
                      message={msg}
                      canRegenerate={msg.role === "assistant" && Boolean(activeThreadId)}
                      disabled={sending}
                      regenerating={regeneratingMessageId === msg.id}
                      statusLabel={getStatusLabel(pendingMode, elapsedSec)}
                      elapsedSec={elapsedSec}
                      onRegenerate={
                        msg.role === "assistant" ? () => void regenerateMessage(msg.id) : undefined
                      }
                      onEditSubmit={
                        msg.role === "user" && activeThreadId && msg.id > 0
                          ? (nextText) => void editUserMessage(msg.id, nextText)
                          : undefined
                      }
                    />
                  </div>
                ))}
                {sending && regeneratingMessageId === null && (
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 border border-blue-100">
                      <Robot size={16} weight="bold" className="animate-pulse" />
                    </div>
                    <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-medium text-slate-500">
                      <span className="animate-pulse">{getStatusLabel(pendingMode, elapsedSec)}</span>
                      <span className="font-mono text-[11px] tabular-nums text-slate-400">{elapsedSec}s</span>
                    </div>
                  </div>
                )}
                <div ref={endRef} />
              </div>
            )}
          </div>

          {messages.length > 0 && (
            <QaChatNav
              items={userTurnItems}
              activeId={activeTurnId ?? userTurnItems[userTurnItems.length - 1]?.id ?? null}
              showScrollTop={showScrollTop}
              onSelectTurn={handleJumpToTurn}
              onScrollTop={handleScrollTop}
            />
          )}
        </div>

        {/* Composer */}
        <div className="shrink-0 border-t border-slate-100 bg-white px-4 pb-4 pt-3 sm:px-6">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const files = Array.from(e.dataTransfer.files || []);
              if (files.length > 0) void handleAttachImages(files);
            }}
            className={`mx-auto max-w-3xl rounded-2xl border p-2 shadow-2xs transition focus-within:border-blue-400 focus-within:bg-white ${
              isDragging ? "border-blue-400 bg-blue-50/40" : "border-slate-200 bg-slate-50/60"
            }`}
          >
            {images.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-2 px-1">
                {images.map((src, idx) => (
                  <div key={`${idx}-${src.slice(0, 32)}`} className="group relative h-14 w-14 overflow-hidden rounded-lg border border-slate-200 bg-white">
                    <button
                      type="button"
                      onClick={() => setPreviewImage(src)}
                      className="h-full w-full cursor-pointer"
                      title="Preview image"
                    >
                      <img src={src} alt={`Attachment ${idx + 1}`} className="h-full w-full object-cover" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute right-0.5 top-0.5 inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded-full bg-slate-900/75 text-white transition hover:bg-rose-600"
                      title="Remove image"
                      aria-label="Remove image"
                    >
                      <X size={10} weight="bold" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex items-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  if (files.length > 0) void handleAttachImages(files);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={sending || images.length >= MAX_CHAT_IMAGES}
                className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                title="Attach image (or paste / drop)"
                aria-label="Attach image"
              >
                <ImageIcon size={18} weight="bold" />
              </button>
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onPaste={handlePaste}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
                placeholder="Ask a QA question or paste/drop screenshot..."
                className="min-h-[36px] max-h-[120px] flex-1 resize-none overflow-hidden bg-transparent px-2 py-1.5 text-[13px] leading-relaxed text-slate-900 outline-none placeholder:text-slate-400"
                disabled={sending}
              />
              <button
                type="submit"
                disabled={sending || (!input.trim() && images.length === 0)}
                className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-blue-600 text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
                title="Send message"
                aria-label="Send message"
              >
                <PaperPlaneRight size={16} weight="bold" />
              </button>
            </div>
          </form>
        </div>
        {previewImage && (
          <MediaLightbox
            url={previewImage}
            name="Attachment"
            onClose={() => setPreviewImage(null)}
          />
        )}
      </div>
    </section>
  );
}
