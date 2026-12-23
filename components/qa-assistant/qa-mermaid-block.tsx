"use client";

import { useEffect, useId, useState } from "react";
import { ArrowsOutSimple, Check, Code, Copy, DownloadSimple, FlowArrow, X } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { toast } from "@/components/ui/toast";

let mermaidInitDone = false;

async function renderMermaidSvg(id: string, source: string): Promise<string> {
  const mermaid = (await import("mermaid")).default;
  if (!mermaidInitDone) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "neutral",
      fontFamily: "inherit",
    });
    mermaidInitDone = true;
  }
  const { svg } = await mermaid.render(id, source);
  return svg;
}

export function QaMermaidBlock({ code }: { code: string }) {
  const cleanCode = code.replace(/\n$/, "");
  const reactId = useId().replace(/:/g, "");
  const [svg, setSvg] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<"diagram" | "code">("diagram");
  const [copied, setCopied] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    const renderId = `qa-mermaid-${reactId}-${Math.random().toString(36).slice(2, 7)}`;

    renderMermaidSvg(renderId, cleanCode)
      .then((rendered) => {
        if (!cancelled) setSvg(rendered);
      })
      .catch((err) => {
        if (!cancelled) {
          setSvg("");
          setError(err instanceof Error ? err.message : "Invalid Mermaid syntax.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [cleanCode, reactId]);

  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullscreen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fullscreen]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(cleanCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast("Failed to copy diagram code.", "error");
    }
  };

  const handleDownloadSvg = () => {
    if (!svg) return;
    const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "qa-workflow-diagram.svg";
    a.click();
    URL.revokeObjectURL(url);
  };

  const showDiagram = view === "diagram" && !error;

  return (
    <>
      <div className="my-2 overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1.5">
          <div className="flex items-center gap-1.5">
            <FlowArrow size={13} weight="bold" className="text-blue-600" />
            <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-600">
              Diagram
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setView(showDiagram ? "code" : "diagram")}
              disabled={Boolean(error)}
              className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 transition hover:bg-slate-200/70 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40"
              title={showDiagram ? "View Mermaid source" : "View rendered diagram"}
              aria-label={showDiagram ? "View Mermaid source" : "View rendered diagram"}
            >
              {showDiagram ? <Code size={12} weight="bold" /> : <FlowArrow size={12} weight="bold" />}
              <span>{showDiagram ? "Code" : "Diagram"}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopy()}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold transition",
                copied
                  ? "text-emerald-600"
                  : "text-slate-600 hover:bg-slate-200/70 hover:text-slate-900",
              )}
              title={copied ? "Copied" : "Copy Mermaid code"}
              aria-label={copied ? "Copied" : "Copy Mermaid code"}
            >
              {copied ? <Check size={12} weight="bold" /> : <Copy size={12} weight="bold" />}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>

            {svg && !error && (
              <>
                <button
                  type="button"
                  onClick={handleDownloadSvg}
                  className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 transition hover:bg-slate-200/70 hover:text-slate-900"
                  title="Download SVG"
                  aria-label="Download SVG"
                >
                  <DownloadSimple size={12} weight="bold" />
                  <span>SVG</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreen(true)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 transition hover:bg-slate-200/70 hover:text-slate-900"
                  title="Expand diagram"
                  aria-label="Expand diagram"
                >
                  <ArrowsOutSimple size={12} weight="bold" />
                </button>
              </>
            )}
          </div>
        </div>

        {showDiagram ? (
          svg ? (
            <button
              type="button"
              onClick={() => setFullscreen(true)}
              className="block w-full cursor-zoom-in overflow-x-auto bg-white p-4 text-left transition hover:bg-slate-50/60 [&>svg]:mx-auto [&>svg]:h-auto [&>svg]:max-w-full"
              title="Click to expand diagram"
              aria-label="Expand diagram fullscreen"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          ) : (
            <div className="px-4 py-6 text-center text-xs text-slate-400 animate-pulse">
              Rendering diagram...
            </div>
          )
        ) : (
          <div>
            {error && (
              <div className="border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-[11px] text-amber-800">
                Could not render diagram syntax. Showing source code instead.
              </div>
            )}
            <pre className="overflow-x-auto bg-slate-950 p-3 font-mono text-[12px] leading-relaxed text-slate-100">
              <code>{cleanCode}</code>
            </pre>
          </div>
        )}
      </div>

      {fullscreen && svg && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Expanded workflow diagram"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-[2px]"
          onClick={() => setFullscreen(false)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <FlowArrow size={15} weight="bold" className="text-blue-600" />
                <span>Workflow Diagram</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleDownloadSvg}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
                >
                  <DownloadSimple size={13} weight="bold" />
                  <span>Download SVG</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreen(false)}
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-slate-500 transition hover:bg-slate-200 hover:text-slate-900"
                  title="Close (Esc)"
                  aria-label="Close diagram preview"
                >
                  <X size={15} weight="bold" />
                </button>
              </div>
            </div>
            <div
              className="flex-1 overflow-auto bg-white p-6 [&>svg]:mx-auto [&>svg]:h-auto [&>svg]:min-w-[320px] [&>svg]:max-w-full"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          </div>
        </div>
      )}
    </>
  );
}
