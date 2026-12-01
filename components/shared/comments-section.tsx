"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowBendUpLeft, ChatCircleDots, PaperPlaneTilt, Trash } from "@phosphor-icons/react";
import { toast } from "@/components/ui/toast";
import { formatDate } from "@/lib/utils";

type CommentRow = {
  id: number;
  entityType: string;
  entityId: string;
  parentId: number | null;
  authorId: number;
  authorName: string;
  authorEmail: string;
  body: string;
  createdAt: string;
};

type MemberOption = {
  id: number;
  name: string;
  email: string;
};

export interface CommentsSectionProps {
  entityType: "Task" | "Bug" | "TestCase";
  entityId: string | number;
  className?: string;
}

export function CommentsSection({ entityType, entityId, className }: CommentsSectionProps) {
  const [comments, setComments] = useState<CommentRow[]>([]);
  const [members, setMembers] = useState<MemberOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [body, setBody] = useState("");
  const [replyTo, setReplyTo] = useState<CommentRow | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadComments = useCallback(async () => {
    if (!entityId) return;
    try {
      const res = await fetch(
        `/api/comments?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(String(entityId))}`,
      );
      if (!res.ok) return;
      const json = await res.json();
      setComments(json.data?.comments || []);
      setMembers(json.data?.members || []);
    } catch {
      // Ignore transient load error
    } finally {
      setLoading(false);
    }
  }, [entityType, entityId]);

  useEffect(() => {
    setLoading(true);
    void loadComments();
  }, [loadComments]);

  const mentionMatch = useMemo(() => {
    const match = body.match(/(?:^|\s)@([^\s@]{0,30})$/);
    if (!match) return null;
    const query = match[1].toLowerCase();
    return members.filter(
      (m) => m.name.toLowerCase().includes(query) || m.email.toLowerCase().includes(query),
    ).slice(0, 5);
  }, [body, members]);

  const insertMention = (member: MemberOption) => {
    setBody((prev) => prev.replace(/(?:^|\s)@([^\s@]{0,30})$/, (full) => {
      const prefix = full.startsWith(" ") ? " " : "";
      return `${prefix}@${member.name} `;
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim() || submitting) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entityType,
          entityId: String(entityId),
          parentId: replyTo?.id ?? null,
          body: body.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Failed to post comment");
      setComments((prev) => [...prev, json.data]);
      setBody("");
      setReplyTo(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to post comment", "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await fetch(`/api/comments?id=${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to delete comment");
      setComments((prev) => prev.filter((c) => c.id !== id && c.parentId !== id));
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to delete comment", "error");
    }
  };

  const topLevel = comments.filter((c) => !c.parentId);
  const repliesByParent = new Map<number, CommentRow[]>();
  for (const c of comments) {
    if (c.parentId) {
      const list = repliesByParent.get(c.parentId) || [];
      list.push(c);
      repliesByParent.set(c.parentId, list);
    }
  }

  const renderComment = (c: CommentRow, isReply = false) => (
    <div
      key={c.id}
      className={
        isReply
          ? "ml-6 mt-2 rounded-lg border border-slate-200/80 bg-slate-50/70 p-2.5"
          : "rounded-lg border border-slate-200 bg-white p-3"
      }
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-bold text-slate-900 truncate">{c.authorName}</span>
          <span className="text-[11px] text-slate-400">{formatDate(c.createdAt)}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {!isReply && (
            <button
              type="button"
              onClick={() => setReplyTo(c)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-blue-600 transition cursor-pointer"
            >
              <ArrowBendUpLeft size={12} weight="bold" />
              Reply
            </button>
          )}
          <button
            type="button"
            onClick={() => handleDelete(c.id)}
            className="p-1 text-slate-400 hover:text-rose-600 transition cursor-pointer"
            title="Delete comment"
          >
            <Trash size={12} weight="bold" />
          </button>
        </div>
      </div>
      <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-slate-700">{c.body}</p>
      {!isReply && (repliesByParent.get(c.id) || []).map((r) => renderComment(r, true))}
    </div>
  );

  return (
    <div className={className}>
      <div className="mb-3 flex items-center gap-2">
        <ChatCircleDots size={15} weight="bold" className="text-blue-600" />
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
          Discussion ({comments.length})
        </h4>
      </div>

      {loading ? (
        <div className="h-14 animate-pulse rounded-lg bg-slate-100" />
      ) : topLevel.length === 0 ? (
        <p className="mb-3 text-xs text-slate-400">
          No comments yet. Type <span className="font-mono text-slate-500">@</span> to mention a teammate.
        </p>
      ) : (
        <div className="mb-3 space-y-2.5">{topLevel.map((c) => renderComment(c))}</div>
      )}

      <form onSubmit={handleSubmit} className="relative space-y-2">
        {replyTo && (
          <div className="flex items-center justify-between rounded-md bg-blue-50 px-2.5 py-1 text-[11px] text-blue-700">
            <span>Replying to <strong>{replyTo.authorName}</strong></span>
            <button type="button" onClick={() => setReplyTo(null)} className="font-bold hover:underline">
              Cancel
            </button>
          </div>
        )}

        {mentionMatch && mentionMatch.length > 0 && (
          <div className="rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
            {mentionMatch.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => insertMention(m)}
                className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-xs hover:bg-blue-50 hover:text-blue-700 transition cursor-pointer"
              >
                <span className="font-semibold text-slate-800">{m.name}</span>
                <span className="text-[11px] text-slate-400">{m.email}</span>
              </button>
            ))}
          </div>
        )}

        <div className="flex gap-2">
          <input
            type="text"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write a comment... Use @name to mention"
            className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15"
          />
          <button
            type="submit"
            disabled={submitting || !body.trim()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50 transition"
          >
            <PaperPlaneTilt size={13} weight="bold" />
            <span>{submitting ? "Sending..." : "Post"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
