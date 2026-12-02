"use client";

import { useEffect, useState } from "react";
import { Image as ImageIcon, LinkSimple, SquaresFour, ArrowSquareOut, Eye } from "@phosphor-icons/react";
import { buildEvidenceFilename, formatDate } from "@/lib/utils";

interface AttachmentsPanelProps {
  value: string;
  title?: string;
  dateAdded?: string | number | null;
  addedBy?: string | null;
  onPreview: (src: string) => void;
}

function parseAttachments(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map((v) => String(v ?? "").trim()).filter(Boolean);
      }
    } catch {
      // fall through to single value
    }
  }
  return [trimmed];
}

function getAttachmentLabel(src: string, index: number, title?: string, dateAdded?: string | number | null): string {
  if (src.startsWith("data:image/")) {
    const ext = src.match(/^data:image\/([a-zA-Z0-9+.-]+)/)?.[1]?.replace(/[^a-z0-9]/gi, "") || "webp";
    const parsedDate = dateAdded ? new Date(String(dateAdded)) : undefined;
    const validDate = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : undefined;
    return buildEvidenceFilename(ext, { title, index, now: validDate });
  }
  try {
    const url = new URL(src);
    return `${url.hostname}${url.pathname === "/" ? "" : url.pathname}`;
  } catch {
    return src;
  }
}

function isImageSource(src: string): boolean {
  return src.startsWith("data:image/") || /\.(png|jpe?g|gif|webp|svg|bmp)(\?.*)?$/i.test(src);
}

export function AttachmentsPanel({ value, title, dateAdded, addedBy, onPreview }: AttachmentsPanelProps) {
  const [view, setView] = useState<"list" | "grid">("list");
  const [filterType, setFilterType] = useState<"all" | "images" | "links">("all");
  const [query, setQuery] = useState("");
  const [sessionUserName, setSessionUserName] = useState("");
  const items = parseAttachments(value);

  useEffect(() => {
    if (addedBy?.trim()) return;
    let active = true;
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active) return;
        const name = String(json?.user?.name || json?.data?.name || json?.name || "").trim();
        if (name) setSessionUserName(name);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [addedBy]);

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-gray-200 bg-gray-50 py-8 text-center">
        <p className="text-xs font-semibold text-gray-500">No attachments yet</p>
        <p className="text-[11px] text-gray-400">Screenshots or recordings can be added here</p>
      </div>
    );
  }

  const filteredItems = items
    .map((src, idx) => ({ src, idx, isImg: isImageSource(src), label: getAttachmentLabel(src, idx, title, dateAdded) }))
    .filter((item) => {
      if (filterType === "images" && !item.isImg) return false;
      if (filterType === "links" && item.isImg) return false;
      if (query.trim() && !item.label.toLowerCase().includes(query.trim().toLowerCase())) return false;
      return true;
    });

  const formattedDate = dateAdded ? formatDate(String(dateAdded)) : "-";
  const authorName = addedBy?.trim() || sessionUserName || "-";

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {items.length > 1 ? (
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter attachments..."
              className="h-7 w-40 border border-slate-200 bg-white px-2 text-[11px] text-slate-700 outline-none focus:border-blue-500"
            />
            <div className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5">
              {(["all", "images", "links"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setFilterType(t)}
                  className={`rounded px-2 py-0.5 text-[11px] font-semibold capitalize transition cursor-pointer ${
                    filterType === t ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div />
        )}
        <div className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5">
          <button
            type="button"
            onClick={() => setView("list")}
            className={`rounded px-2 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
              view === "list" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500 hover:text-slate-700"
            }`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setView("grid")}
            aria-label="Grid view"
            className={`rounded p-1 transition cursor-pointer ${
              view === "grid" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500 hover:text-slate-700"
            }`}
          >
            <SquaresFour size={13} weight="bold" />
          </button>
        </div>
      </div>

      {view === "list" ? (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <table className="w-full table-fixed text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-500">
              <tr>
                <th className="px-3 py-2">Name</th>
                <th className="w-28 px-3 py-2">Date added</th>
                <th className="w-36 px-3 py-2">Added by</th>
                <th className="w-10 px-2 py-2 text-right" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredItems.map(({ src, idx, isImg, label }) => {
                return (
                  <tr
                    key={`${idx}-${src.slice(0, 24)}`}
                    onClick={() => (isImg ? onPreview(src) : window.open(src, "_blank", "noopener,noreferrer"))}
                    className="group cursor-pointer hover:bg-slate-50/80 transition"
                  >
                    <td className="px-3 py-2.5" title={label}>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-slate-100 text-slate-500">
                          {isImg ? <ImageIcon size={14} weight="bold" /> : <LinkSimple size={14} weight="bold" />}
                        </span>
                        <span className="truncate font-medium text-slate-800 group-hover:text-blue-600">{label}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-slate-500 whitespace-nowrap">{formattedDate}</td>
                    <td className="px-3 py-2.5 text-slate-700 font-medium truncate" title={authorName}>
                      {authorName}
                    </td>
                    <td className="px-2 py-2.5 text-right text-slate-400 group-hover:text-blue-600">
                      {isImg ? <Eye size={14} weight="bold" className="inline" /> : <ArrowSquareOut size={14} weight="bold" className="inline" />}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {filteredItems.map(({ src, idx, isImg, label }) => {
            return (
              <button
                key={`${idx}-${src.slice(0, 24)}`}
                type="button"
                onClick={() => (isImg ? onPreview(src) : window.open(src, "_blank", "noopener,noreferrer"))}
                className="group overflow-hidden rounded-lg border border-slate-200 bg-white text-left hover:border-blue-300 transition cursor-pointer"
              >
                <div className="flex h-24 items-center justify-center bg-slate-50 overflow-hidden">
                  {isImg ? (
                    <img src={src} alt={label} className="h-full w-full object-cover group-hover:scale-[1.02] transition" />
                  ) : (
                    <LinkSimple size={22} weight="bold" className="text-slate-400" />
                  )}
                </div>
                <div className="truncate border-t border-slate-100 px-2.5 py-1.5 text-[11px] font-medium text-slate-700">
                  {label}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
