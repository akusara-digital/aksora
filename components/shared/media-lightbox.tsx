"use client";

import { useState, useEffect, useRef } from "react";
import { X, MagnifyingGlassPlus, MagnifyingGlassMinus, Copy, Check, ArrowSquareOut, DownloadSimple, FileText, VideoCamera, Image as ImageIcon } from "@phosphor-icons/react";
import { toast } from "@/components/ui/toast";
import { buildEvidenceFilename } from "@/lib/utils";

const GRAB_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><path fill='#ffffff' stroke='#0f172a' stroke-width='1.4' stroke-linejoin='round' d='M9 21c-1.4 0-2.6-.7-3.4-1.8L3.2 15.6a1.5 1.5 0 0 1 2.2-2L7 15V7.5a1.5 1.5 0 0 1 3 0V11V5.5a1.5 1.5 0 0 1 3 0V11V6.2a1.5 1.5 0 0 1 3 0V11.2V8.2a1.5 1.5 0 0 1 3 0V15c0 3.3-2.7 6-6 6H9Z'/><path fill='none' stroke='#0f172a' stroke-width='1.2' stroke-linecap='round' d='M10 11V7.5M13 11V6.2M16 11.2V8.2'/></svg>`,
)}") 12 12, grab`;

const GRABBING_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><path fill='#ffffff' stroke='#0f172a' stroke-width='1.4' stroke-linejoin='round' d='M9 20.5c-1.4 0-2.6-.7-3.4-1.8l-2-2.8a1.5 1.5 0 0 1 2.3-1.9L7 15v-4.5a1.5 1.5 0 0 1 3 0V11V9.5a1.5 1.5 0 0 1 3 0V11V10a1.5 1.5 0 0 1 3 0V11.5V11a1.5 1.5 0 0 1 3 0v4.5c0 2.8-2.2 5-5 5H9Z'/><path fill='none' stroke='#0f172a' stroke-width='1.2' stroke-linecap='round' d='M10 12v-1.5M13 12v-1.5M16 12.5V11'/></svg>`,
)}") 12 12, grabbing`;

export interface MediaLightboxProps {
  url: string;
  name?: string;
  title?: string;
  onClose: () => void;
}

export function isImageMedia(url: string): boolean {
  return url.startsWith("data:image/") || /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(url.split("?")[0]);
}

export function isVideoMedia(url: string): boolean {
  return /\.(mp4|webm|mov|mkv|ogg)$/i.test(url.split("?")[0]);
}

export function isTextOrLogMedia(url: string): boolean {
  return /\.(log|txt|json|yml|yaml|csv|tsv|md|xml)$/i.test(url.split("?")[0]);
}

export function MediaLightbox({ url, name, title, onClose }: MediaLightboxProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [textLoading, setTextLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const isImg = isImageMedia(url);
  const isVid = isVideoMedia(url);
  const isTxt = isTextOrLogMedia(url);

  useEffect(() => {
    if (isTxt && !url.startsWith("data:")) {
      setTextLoading(true);
      fetch(url)
        .then((res) => {
          if (!res.ok) throw new Error("Failed to load text content");
          return res.text();
        })
        .then((txt) => setTextContent(txt))
        .catch(() => setTextContent("Unable to preview text content directly. Use the Open Original link."))
        .finally(() => setTextLoading(false));
    }
  }, [url, isTxt]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [onClose]);

  const handleCopy = () => {
    if (textContent) {
      navigator.clipboard.writeText(textContent);
      setCopied(true);
      toast("Log content copied to clipboard", "success");
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const isDataUrl = url.startsWith("data:");
  const dataExt = url.match(/^data:image\/([a-zA-Z0-9+.-]+)/)?.[1]?.replace(/[^a-z0-9]/gi, "") || "webp";
  const [generatedName] = useState(() => buildEvidenceFilename(dataExt, { title }));
  const displayName = name || (isDataUrl ? generatedName : url.split("/").pop() || "Media Preview");

  return (
    <div
      className="fixed inset-0 z-[999] flex items-center justify-center bg-slate-900/60 p-3 sm:p-6 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="relative flex flex-col max-h-[92vh] w-[94vw] max-w-6xl overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Toolbar Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 bg-white">
          <div className="flex items-center gap-2.5 min-w-0 pr-4">
            {isImg && <ImageIcon size={18} weight="bold" className="text-emerald-600 shrink-0" />}
            {isVid && <VideoCamera size={18} weight="bold" className="text-blue-600 shrink-0" />}
            {isTxt && <FileText size={18} weight="bold" className="text-amber-600 shrink-0" />}
            <span className="truncate text-xs font-semibold text-slate-800">{displayName}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isImg && (
              <>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition cursor-pointer"
                  title="Zoom Out"
                >
                  <MagnifyingGlassMinus size={16} weight="bold" />
                </button>
                <span className="text-[11px] font-mono text-slate-500 w-12 text-center">{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
                  className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition cursor-pointer"
                  title="Zoom In"
                >
                  <MagnifyingGlassPlus size={16} weight="bold" />
                </button>
              </>
            )}

            {isTxt && textContent && (
              <button
                type="button"
                onClick={handleCopy}
                className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              >
                {copied ? <Check size={14} weight="bold" className="text-emerald-600" /> : <Copy size={14} weight="bold" />}
                {copied ? "Copied" : "Copy Log"}
              </button>
            )}

            <a
              href={url}
              {...(isDataUrl ? { download: displayName } : { target: "_blank", rel: "noopener noreferrer" })}
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 transition"
              title={isDataUrl ? "Download image" : "Open Original in New Tab"}
            >
              {isDataUrl ? <DownloadSimple size={16} weight="bold" /> : <ArrowSquareOut size={16} weight="bold" />}
            </a>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 hover:text-rose-600 rounded-lg hover:bg-slate-100 transition cursor-pointer"
              title="Close"
            >
              <X size={16} weight="bold" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div
          className="flex-1 overflow-hidden p-4 sm:p-6 flex items-center justify-center min-h-[360px] max-h-[82vh] bg-slate-50 select-none"
          onWheel={
            isImg
              ? (e) => {
                  e.preventDefault();
                  const delta = e.deltaY < 0 ? 0.15 : -0.15;
                  setZoom((z) => {
                    const next = Math.min(4, Math.max(0.5, Number((z + delta).toFixed(2))));
                    if (next <= 1) setPan({ x: 0, y: 0 });
                    return next;
                  });
                }
              : undefined
          }
        >
          {isImg ? (
            <div
              className="flex h-full w-full items-center justify-center"
              style={{ cursor: isDragging ? GRABBING_CURSOR : GRAB_CURSOR }}
              onMouseDown={(e) => {
                if (e.button !== 0) return;
                setIsDragging(true);
                dragStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
              }}
              onMouseMove={(e) => {
                if (!isDragging || !dragStartRef.current) return;
                setPan({
                  x: dragStartRef.current.panX + (e.clientX - dragStartRef.current.x),
                  y: dragStartRef.current.panY + (e.clientY - dragStartRef.current.y),
                });
              }}
              onMouseUp={() => {
                setIsDragging(false);
                dragStartRef.current = null;
              }}
              onMouseLeave={() => {
                setIsDragging(false);
                dragStartRef.current = null;
              }}
            >
              { }
              <img
                src={url}
                alt={displayName}
                draggable={false}
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: "center center",
                }}
                className="max-h-[76vh] max-w-full object-contain rounded border border-slate-200 bg-white shadow-xs select-none"
              />
            </div>
          ) : isVid ? (
            <video controls src={url} className="max-h-[76vh] max-w-full rounded shadow-lg">
              Your browser does not support HTML5 video.
            </video>
          ) : isTxt ? (
            textLoading ? (
              <p className="text-xs text-slate-400">Loading text content...</p>
            ) : (
              <div className="w-full h-full max-h-[65vh] overflow-auto rounded-lg bg-slate-900 p-4 border border-slate-800">
                <pre className="font-mono text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
                  {textContent}
                </pre>
              </div>
            )
          ) : (
            <div className="text-center p-8">
              <FileText size={48} className="mx-auto text-slate-600 mb-3" weight="bold" />
              <p className="text-sm font-semibold text-slate-300">File preview not available directly</p>
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-400 hover:text-blue-300"
              >
                Download or view file <ArrowSquareOut size={14} weight="bold" />
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

type PreviewPayload = { url: string; name?: string } | null;
let previewHandler: ((payload: PreviewPayload) => void) | undefined;

export function openMediaPreview(url: string, name?: string) {
  if (!url) return;
  previewHandler?.({ url, name });
}

export function closeMediaPreview() {
  previewHandler?.(null);
}

export function GlobalMediaLightbox() {
  const [payload, setPayload] = useState<PreviewPayload>(null);

  useEffect(() => {
    previewHandler = setPayload;
    return () => {
      if (previewHandler === setPayload) previewHandler = undefined;
    };
  }, []);

  if (!payload) return null;
  return <MediaLightbox url={payload.url} name={payload.name} onClose={() => setPayload(null)} />;
}
