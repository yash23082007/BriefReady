"use client";

import { useMemo } from "react";

export interface SourceSpan {
  id: string;
  start: number;
  end: number;
  kind: "item" | "fork";
}

interface Props {
  text: string;
  onTextChange: (t: string) => void;
  viewMode: "highlight" | "edit";
  onViewModeChange: (m: "highlight" | "edit") => void;
  spans: SourceSpan[];
  activeSpan: { start: number; end: number } | null;
  onSpanHover: (span: { start: number; end: number } | null) => void;
  onAnalyze: () => void;
  busy: boolean;
  hasAnalysis: boolean;
}

export default function SourcePane({
  text,
  onTextChange,
  viewMode,
  onViewModeChange,
  spans,
  activeSpan,
  onSpanHover,
  onAnalyze,
  busy,
  hasAnalysis,
}: Props) {
  const segments = useMemo(() => {
    const len = text.length;
    const bounds = new Set<number>([0, len]);
    for (const s of spans) {
      if (s.start >= 0 && s.end <= len && s.start < s.end) {
        bounds.add(s.start);
        bounds.add(s.end);
      }
    }
    const pts = [...bounds].sort((a, b) => a - b);
    const out: { start: number; end: number; span?: SourceSpan; active: boolean }[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const covering = spans.filter((s) => s.start <= a && s.end >= b);
      const primary = covering[0];
      const active =
        !!activeSpan &&
        covering.some((s) => s.start === activeSpan.start && s.end === activeSpan.end);
      out.push({ start: a, end: b, span: primary, active });
    }
    return out;
  }, [text, spans, activeSpan]);

  return (
    <section className="flex h-full min-h-0 flex-col border-r border-[#D1D5DB] bg-[#F8FAFC]">
      <div className="flex items-center justify-between border-b border-[#D1D5DB] px-3 py-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
          Source Request
        </span>
        <div className="flex rounded-md border border-[#D1D5DB] bg-white p-0.5" role="tablist" aria-label="Source view mode">
          {(["highlight", "edit"] as const).map((m) => (
            <button
              key={m}
              role="tab"
              aria-selected={viewMode === m}
              onClick={() => onViewModeChange(m)}
              className={`rounded px-2 py-0.5 text-[11px] font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                viewMode === m ? "bg-[#F0FDFA] text-[#0F766E]" : "text-[#475569]"
              }`}
            >
              {m === "highlight" ? "Highlight" : "Edit"}
            </button>
          ))}
        </div>
      </div>

      <div className="pane-scroll min-h-0 flex-1 overflow-auto p-3">
        {viewMode === "edit" || !hasAnalysis ? (
          <textarea
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
            placeholder="Paste the client's vague project request here — one blob of chat/email text. Then hit Analyze."
            spellCheck={false}
            className="h-full min-h-[280px] w-full resize-none rounded-md border border-[#D1D5DB] bg-white p-3 font-mono text-[13px] leading-relaxed text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0F766E] focus:outline-none"
          />
        ) : (
          <div
            className="whitespace-pre-wrap rounded-md border border-[#D1D5DB] bg-white p-3 font-mono text-[13px] leading-relaxed text-[#111827]"
            aria-label="Source text with verified span highlights"
          >
            {segments.map((seg, i) => {
              const content = text.slice(seg.start, seg.end);
              if (!seg.span) return <span key={i}>{content}</span>;
              return (
                <mark
                  key={i}
                  className={`span-hl ${seg.active ? "span-hl-active" : ""}`}
                  onMouseEnter={() =>
                    onSpanHover({ start: seg.span!.start, end: seg.span!.end })
                  }
                  onMouseLeave={() => onSpanHover(null)}
                  onFocus={() =>
                    onSpanHover({ start: seg.span!.start, end: seg.span!.end })
                  }
                  tabIndex={0}
                >
                  {content}
                </mark>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-[#D1D5DB] px-3 py-2">
        <span className="font-mono text-[11px] text-[#475569]">
          {text.length} chars
        </span>
        <button
          type="button"
          onClick={onAnalyze}
          disabled={busy || !text.trim()}
          className="rounded-md bg-[#0F766E] px-4 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#115E59] disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2"
        >
          {busy ? "Analyzing…" : hasAnalysis ? "Re-analyze" : "Analyze request"}
        </button>
      </div>
    </section>
  );
}
