"use client";

import { useState } from "react";
import { ArrowsClockwise, Check, Copy, PencilSimple, Robot, User } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { AutoResizeTextarea } from "@/components/ui/auto-resize-textarea";
import { MediaLightbox } from "@/components/shared/media-lightbox";
import { toast } from "@/components/ui/toast";
import { QaMermaidBlock } from "./qa-mermaid-block";
import type { QaChatMessage } from "./qa-chat-types";

function QaCodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(code.replace(/\n$/, ""));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast("Failed to copy code.", "error");
    }
  };

  return (
    <div className="group/code my-2 overflow-hidden rounded-lg border border-slate-200 bg-slate-950 text-slate-100">
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5">
        <span className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
          {lang || "code"}
        </span>
        <button
          type="button"
          onClick={() => void handleCopyCode()}
          className={cn(
            "inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold transition",
            copied
              ? "text-emerald-400 opacity-100"
              : "text-slate-300 hover:bg-slate-800 hover:text-white sm:opacity-0 sm:group-hover/code:opacity-100 sm:focus-visible:opacity-100",
          )}
          title={copied ? "Copied" : "Copy code"}
          aria-label={copied ? "Copied" : "Copy code"}
        >
          {copied ? <Check size={12} weight="bold" /> : <Copy size={12} weight="bold" />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-[12px] leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInline(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith("**") && tok.endsWith("**") && tok.length > 4) {
      return (
        <strong key={i} className="font-bold text-slate-900">
          {tok.slice(2, -2)}
        </strong>
      );
    }
    if (tok.startsWith("`") && tok.endsWith("`") && tok.length > 2) {
      return (
        <code
          key={i}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11.5px] text-slate-800 border border-slate-200/80"
        >
          {tok.slice(1, -1)}
        </code>
      );
    }
    return <span key={i}>{tok}</span>;
  });
}

function renderMarkdownBlocks(content: string): React.ReactNode[] {
  const parts = content.split(/(```[\s\S]*?```)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("```") && part.endsWith("```")) {
      const inner = part.slice(3, -3);
      const nl = inner.indexOf("\n");
      const lang = nl > -1 ? inner.slice(0, nl).trim() : "";
      const code = nl > -1 ? inner.slice(nl + 1) : inner;
      if (lang.toLowerCase() === "mermaid") {
        return <QaMermaidBlock key={idx} code={code} />;
      }
      return <QaCodeBlock key={idx} lang={lang} code={code} />;
    }

    const lines = part.split(/\r?\n/);
    const elements: React.ReactNode[] = [];
    let listItems: React.ReactNode[] = [];
    let isOrdered = false;

    const flushList = (key: string) => {
      if (listItems.length === 0) return;
      elements.push(
        isOrdered ? (
          <ol key={key} className="my-1.5 list-decimal space-y-1 pl-5 text-[13px] leading-relaxed text-slate-700">
            {listItems}
          </ol>
        ) : (
          <ul key={key} className="my-1.5 list-disc space-y-1 pl-5 text-[13px] leading-relaxed text-slate-700">
            {listItems}
          </ul>
        ),
      );
      listItems = [];
    };

    lines.forEach((rawLine, lineIdx) => {
      const line = rawLine.trimEnd();
      const bulletMatch = line.match(/^\s*[-*]\s+(.*)$/);
      const orderedMatch = line.match(/^\s*\d+[.)]\s+(.*)$/);
      const headingMatch = line.match(/^(#{1,3})\s+(.*)$/);

      if (bulletMatch) {
        if (listItems.length > 0 && isOrdered) flushList(`${idx}-ol-${lineIdx}`);
        isOrdered = false;
        listItems.push(<li key={lineIdx}>{renderInline(bulletMatch[1])}</li>);
      } else if (orderedMatch) {
        if (listItems.length > 0 && !isOrdered) flushList(`${idx}-ul-${lineIdx}`);
        isOrdered = true;
        listItems.push(<li key={lineIdx}>{renderInline(orderedMatch[1])}</li>);
      } else {
        flushList(`${idx}-l-${lineIdx}`);
        if (headingMatch) {
          elements.push(
            <h4 key={lineIdx} className="mt-3 mb-1 text-[13px] font-bold text-slate-900">
              {renderInline(headingMatch[2])}
            </h4>,
          );
        } else if (line.trim() === "") {
          elements.push(<div key={lineIdx} className="h-1.5" />);
        } else {
          elements.push(
            <p key={lineIdx} className="text-[13px] leading-relaxed text-slate-700">
              {renderInline(line)}
            </p>,
          );
        }
      }
    });
    flushList(`${idx}-end`);

    return <div key={idx}>{elements}</div>;
  });
}

function formatDuration(ms: number): string {
  if (ms < 1000) return "<1s";
  const sec = Math.round(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem > 0 ? `${min}m ${rem}s` : `${min}m`;
}

export function QaChatMessageBubble({
  message,
  onRegenerate,
  onEditSubmit,
  canRegenerate = false,
  disabled = false,
  regenerating = false,
  statusLabel = "Regenerating response...",
  elapsedSec = 0,
}: {
  message: QaChatMessage;
  onRegenerate?: () => void;
  onEditSubmit?: (newContent: string) => void;
  canRegenerate?: boolean;
  disabled?: boolean;
  regenerating?: boolean;
  statusLabel?: string;
  elapsedSec?: number;
}) {
  const isUser = message.role === "user";
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [previewImage, setPreviewImage] = useState<string | null>(null);

  const handleCopy = () => {
    void navigator.clipboard.writeText(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleSaveEdit = () => {
    const clean = draft.trim();
    if (!clean || !onEditSubmit) return;
    setEditing(false);
    if (clean !== message.content.trim()) {
      onEditSubmit(clean);
    }
  };

  return (
    <div className={cn("group flex gap-3", isUser ? "justify-end" : "justify-start")}>
      {!isUser && (
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 border border-blue-100">
          <Robot size={16} weight="bold" className={cn(regenerating && "animate-pulse")} />
        </div>
      )}

      <div className={cn("flex max-w-[85%] flex-col", isUser ? "items-end" : "items-start", (editing || regenerating) && "w-full")}>
        {regenerating ? (
          <div
            role="status"
            aria-live="polite"
            className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-2xs"
          >
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <ArrowsClockwise size={13} weight="bold" className="animate-spin text-blue-600" />
              <span className="animate-pulse">{statusLabel}</span>
              <span className="font-mono text-[11px] tabular-nums text-slate-400">{elapsedSec}s</span>
            </div>
            <div className="mt-3 space-y-2" aria-hidden="true">
              <div className="h-2.5 w-11/12 rounded-full bg-slate-100 animate-pulse" />
              <div className="h-2.5 w-4/5 rounded-full bg-slate-100 animate-pulse [animation-delay:150ms]" />
              <div className="h-2.5 w-3/5 rounded-full bg-slate-100 animate-pulse [animation-delay:300ms]" />
            </div>
          </div>
        ) : editing ? (
          <div className="w-full rounded-xl border border-blue-300 bg-white p-2.5 shadow-xs">
            <AutoResizeTextarea
              autoFocus
              rows={2}
              maxHeight={320}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSaveEdit();
                } else if (e.key === "Escape") {
                  setEditing(false);
                  setDraft(message.content);
                }
              }}
              className="border-0 bg-transparent p-0 text-[13px] leading-relaxed text-slate-900 focus:ring-0"
            />
            <div className="mt-2 flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setDraft(message.content);
                }}
                className="cursor-pointer rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={disabled || !draft.trim()}
                onClick={handleSaveEdit}
                className="cursor-pointer rounded-md bg-blue-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-40"
              >
                Save &amp; Regenerate
              </button>
            </div>
          </div>
        ) : (
          <>
            <div
              className={cn(
                "w-full rounded-xl px-4 py-3 text-[13px] shadow-2xs",
                isUser
                  ? "bg-blue-600 text-white whitespace-pre-wrap leading-relaxed"
                  : "border border-slate-200 bg-white text-slate-800",
              )}
            >
              {message.images && message.images.length > 0 && (
                <div className={cn("mb-2 flex flex-wrap gap-2", isUser ? "justify-end" : "justify-start")}>
                  {message.images.map((src, idx) => (
                    <button
                      key={`${idx}-${src.slice(0, 32)}`}
                      type="button"
                      onClick={() => setPreviewImage(src)}
                      className="cursor-pointer overflow-hidden rounded-lg border border-white/25 bg-black/10 transition hover:opacity-90"
                      title="Preview image"
                    >
                      <img src={src} alt={`Attachment ${idx + 1}`} className="h-20 w-20 object-cover" />
                    </button>
                  ))}
                </div>
              )}
              {isUser ? message.content : renderMarkdownBlocks(message.content)}
            </div>
            {previewImage && (
              <MediaLightbox
                url={previewImage}
                name="Attachment"
                onClose={() => setPreviewImage(null)}
              />
            )}

            <div
              className={cn(
                "mt-1 flex items-center gap-1.5 px-1 text-[10px] text-slate-400 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-within:opacity-100",
                isUser ? "flex-row-reverse" : "flex-row",
              )}
            >
              {!isUser && message.model && (
                <span className="truncate font-mono text-slate-400">
                  {message.model}
                  {typeof message.durationMs === "number" && (
                    <span className="ml-1.5 text-slate-400/90 tabular-nums">
                      · {formatDuration(message.durationMs)}
                    </span>
                  )}
                </span>
              )}
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                title={isUser ? "Copy prompt" : "Copy response"}
                aria-label={isUser ? "Copy prompt" : "Copy response"}
              >
                {copied ? (
                  <Check size={12} weight="bold" className="text-emerald-600" />
                ) : (
                  <Copy size={12} weight="bold" />
                )}
                <span>{copied ? "Copied" : "Copy"}</span>
              </button>

              {isUser && onEditSubmit && (
                <button
                  type="button"
                  onClick={() => {
                    setDraft(message.content);
                    setEditing(true);
                  }}
                  disabled={disabled}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40"
                  title="Edit prompt"
                  aria-label="Edit prompt"
                >
                  <PencilSimple size={12} weight="bold" />
                  <span>Edit</span>
                </button>
              )}

              {!isUser && canRegenerate && onRegenerate && (
                <button
                  type="button"
                  onClick={onRegenerate}
                  disabled={disabled}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold text-slate-500 transition hover:bg-slate-100 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40"
                  title="Regenerate response"
                  aria-label="Regenerate response"
                >
                  <ArrowsClockwise size={12} weight="bold" />
                  <span>Regenerate</span>
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {isUser && (
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 border border-slate-200">
          <User size={15} weight="bold" />
        </div>
      )}
    </div>
  );
}
