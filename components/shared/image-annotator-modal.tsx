"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  ArrowCounterClockwise,
  Eraser,
  PencilSimple,
  Square,
  TextT,
  EyeSlash,
} from "@phosphor-icons/react";
import { ModalShell } from "@/components/ui/modal-shell";
import { uploadCompressedDataUrl } from "@/lib/image-compress";
import { toast } from "@/components/ui/toast";
import { cn, buildEvidenceFilename } from "@/lib/utils";

type Tool = "rect" | "arrow" | "pen" | "blur" | "text";

type Annotation =
  | { tool: "rect" | "arrow" | "blur"; color: string; x1: number; y1: number; x2: number; y2: number }
  | { tool: "pen"; color: string; points: Array<{ x: number; y: number }> }
  | { tool: "text"; color: string; x: number; y: number; text: string };

const COLORS = ["#EF4444", "#2563EB", "#D97706", "#0F172A"];

export interface ImageAnnotatorModalProps {
  src: string | null;
  onClose: () => void;
  onSave: (newUrlOrDataUrl: string) => void;
}

export function ImageAnnotatorModal({ src, onClose, onSave }: ImageAnnotatorModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [tool, setTool] = useState<Tool>("rect");
  const [color, setColor] = useState<string>(COLORS[0]);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [draft, setDraft] = useState<Annotation | null>(null);
  const [saving, setSaving] = useState(false);
  const [imgSize, setImgSize] = useState<{ w: number; h: number } | null>(null);
  const [textInput, setTextInput] = useState<{ x: number; y: number; value: string } | null>(null);

  useEffect(() => {
    if (!src) {
      setAnnotations([]);
      setDraft(null);
      setImgSize(null);
      setTextInput(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      imgRef.current = img;
      setImgSize({ w: img.naturalWidth || 800, h: img.naturalHeight || 600 });
      setAnnotations([]);
      setDraft(null);
    };
    img.src = src;
  }, [src]);

  const drawAnnotation = useCallback((ctx: CanvasRenderingContext2D, item: Annotation) => {
    ctx.save();
    ctx.strokeStyle = item.color;
    ctx.fillStyle = item.color;
    ctx.lineWidth = Math.max(3, Math.round((imgRef.current?.naturalWidth || 800) / 260));
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    if (item.tool === "rect") {
      ctx.strokeRect(item.x1, item.y1, item.x2 - item.x1, item.y2 - item.y1);
    } else if (item.tool === "blur") {
      const rx = Math.min(item.x1, item.x2);
      const ry = Math.min(item.y1, item.y2);
      const rw = Math.abs(item.x2 - item.x1);
      const rh = Math.abs(item.y2 - item.y1);
      ctx.fillStyle = "#0F172A";
      ctx.fillRect(rx, ry, rw, rh);
    } else if (item.tool === "arrow") {
      const headLen = Math.max(14, ctx.lineWidth * 4.5);
      const angle = Math.atan2(item.y2 - item.y1, item.x2 - item.x1);
      ctx.beginPath();
      ctx.moveTo(item.x1, item.y1);
      ctx.lineTo(item.x2, item.y2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(item.x2, item.y2);
      ctx.lineTo(item.x2 - headLen * Math.cos(angle - Math.PI / 6), item.y2 - headLen * Math.sin(angle - Math.PI / 6));
      ctx.lineTo(item.x2 - headLen * Math.cos(angle + Math.PI / 6), item.y2 - headLen * Math.sin(angle + Math.PI / 6));
      ctx.closePath();
      ctx.fill();
    } else if (item.tool === "pen" && item.points.length > 0) {
      ctx.beginPath();
      ctx.moveTo(item.points[0].x, item.points[0].y);
      for (let i = 1; i < item.points.length; i++) {
        ctx.lineTo(item.points[i].x, item.points[i].y);
      }
      ctx.stroke();
    } else if (item.tool === "text" && item.text.trim()) {
      const fontSize = Math.max(18, Math.round((imgRef.current?.naturalWidth || 800) / 36));
      ctx.font = `bold ${fontSize}px sans-serif`;
      const metrics = ctx.measureText(item.text);
      const pad = 6;
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.fillRect(item.x - pad, item.y - fontSize, metrics.width + pad * 2, fontSize + pad * 1.5);
      ctx.fillStyle = item.color;
      ctx.fillText(item.text, item.x, item.y);
    }
    ctx.restore();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || !imgSize) return;
    canvas.width = imgSize.w;
    canvas.height = imgSize.h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const item of annotations) drawAnnotation(ctx, item);
    if (draft) drawAnnotation(ctx, draft);
  }, [annotations, draft, drawAnnotation, imgSize]);

  const toCanvasCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y } = toCanvasCoords(e.clientX, e.clientY);
    if (tool === "text") {
      setTextInput({ x, y, value: "" });
      return;
    }
    if (tool === "pen") {
      setDraft({ tool: "pen", color, points: [{ x, y }] });
    } else {
      setDraft({ tool, color, x1: x, y1: y, x2: x, y2: y });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!draft) return;
    const { x, y } = toCanvasCoords(e.clientX, e.clientY);
    if (draft.tool === "pen") {
      setDraft({ ...draft, points: [...draft.points, { x, y }] });
    } else if (draft.tool !== "text") {
      setDraft({ ...draft, x2: x, y2: y });
    }
  };

  const handlePointerUp = () => {
    if (!draft) return;
    setAnnotations((prev) => [...prev, draft]);
    setDraft(null);
  };

  const commitText = () => {
    if (textInput && textInput.value.trim()) {
      setAnnotations((prev) => [
        ...prev,
        { tool: "text", color, x: textInput.x, y: textInput.y, text: textInput.value.trim() },
      ]);
    }
    setTextInput(null);
  };

  const handleSave = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setSaving(true);
    try {
      const dataUrl = canvas.toDataURL("image/webp", 0.9);
      const uploaded = await uploadCompressedDataUrl(dataUrl, buildEvidenceFilename("webp"));
      onSave(uploaded);
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to save annotated image", "error");
    } finally {
      setSaving(false);
    }
  };

  const tools: Array<{ id: Tool; label: string; icon: React.ReactNode }> = [
    { id: "rect", label: "Box", icon: <Square size={14} weight="bold" /> },
    { id: "arrow", label: "Arrow", icon: <ArrowUpRight size={14} weight="bold" /> },
    { id: "pen", label: "Draw", icon: <PencilSimple size={14} weight="bold" /> },
    { id: "blur", label: "Redact", icon: <EyeSlash size={14} weight="bold" /> },
    { id: "text", label: "Text", icon: <TextT size={14} weight="bold" /> },
  ];

  return (
    <ModalShell
      isOpen={Boolean(src)}
      onClose={onClose}
      title="Annotate Screenshot"
      description="Highlight defects, draw arrows, or redact sensitive text before attaching."
      maxWidth="2xl"
      isBusy={saving}
      footer={
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500">
            {annotations.length} annotation{annotations.length === 1 ? "" : "s"}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="h-9 rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || !imgSize}
              className="h-9 rounded-lg bg-blue-600 px-4 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Annotation"}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
          <div className="flex flex-wrap items-center gap-1">
            {tools.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTool(t.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer",
                  tool === t.id
                    ? "bg-blue-600 text-white shadow-2xs"
                    : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-100",
                )}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Color ${c}`}
                  onClick={() => setColor(c)}
                  style={{ backgroundColor: c }}
                  className={cn(
                    "h-5 w-5 rounded-full border-2 transition cursor-pointer",
                    color === c ? "border-slate-900 scale-110" : "border-white shadow-2xs",
                  )}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => setAnnotations((prev) => prev.slice(0, -1))}
              disabled={annotations.length === 0}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40"
              title="Undo"
            >
              <ArrowCounterClockwise size={13} weight="bold" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              onClick={() => setAnnotations([])}
              disabled={annotations.length === 0}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40"
              title="Clear all"
            >
              <Eraser size={13} weight="bold" />
              <span>Clear</span>
            </button>
          </div>
        </div>

        {textInput && (
          <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50/70 p-2">
            <input
              type="text"
              autoFocus
              value={textInput.value}
              onChange={(e) => setTextInput({ ...textInput, value: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter") { e.preventDefault(); commitText(); }
                if (e.key === "Escape") setTextInput(null);
              }}
              placeholder="Type label and press Enter..."
              className="h-8 flex-1 rounded-md border border-slate-200 bg-white px-2.5 text-xs outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={commitText}
              className="h-8 rounded-md bg-blue-600 px-3 text-xs font-bold text-white hover:bg-blue-700"
            >
              Add
            </button>
          </div>
        )}

        <div className="flex max-h-[55vh] items-center justify-center overflow-auto rounded-lg border border-slate-200 bg-slate-900 p-2">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            style={imgSize ? { aspectRatio: `${imgSize.w} / ${imgSize.h}` } : undefined}
            className="h-auto w-auto max-h-[50vh] max-w-full cursor-crosshair object-contain touch-none"
          />
        </div>
      </div>
    </ModalShell>
  );
}
