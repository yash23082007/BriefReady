"use client";

import { useEffect, useMemo, useRef } from "react";
import type { Preset } from "@/lib/presets";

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
  pulseKey: number;
  onSpanHover: (span: { start: number; end: number } | null) => void;
  onAnalyze: () => void;
  busy: boolean;
  hasAnalysis: boolean;
  presets: Preset[];
  onQuickPreset: (id: string) => void;
  inlineError: string | null;
}

const PRESET_CTA: Record<string, string> = {
  dental: "Try Dental Clinic",
  hinglish: "Try Hinglish App",
  event: "Try Clean Event",
};

export default function SourcePane({
  text,
  onTextChange,
  viewMode,
  onViewModeChange,
  spans,
  activeSpan,
  pulseKey,
  onSpanHover,
  onAnalyze,
  busy,
  hasAnalysis,
  presets,
  onQuickPreset,
  inlineError,
}: Props) {
  const firstActiveRef = useRef<HTMLElement | null>(null);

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

  useEffect(() => {
    if (!pulseKey || !firstActiveRef.current) return;
    firstActiveRef.current.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  }, [pulseKey]);

  const showQuickPresets = !hasAnalysis && !text.trim();
  const firstActiveIndex = segments.findIndex((s) => s.active);

  return (
    <section className="flex h-full min-h-0 flex-col border-r border-[#D1D5DB] bg-[#F8FAFC]">
      <div className="flex items-center justify-between border-b border-[#D1D5DB] px-3 py-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
          Source Request
        </span>
        <div
          className="flex rounded-md border border-[#D1D5DB] bg-white p-0.5"
          role="tablist"
          aria-label="Source view mode"
        >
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

      <div className="pane-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-3">
        {showQuickPresets && (
          <div className="rounded-md border border-[#D1D5DB] bg-white p-3">
            <p className="text-[11px] font-medium text-[#475569]">
              Quick start — load a sample request in one click:
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {presets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onQuickPreset(p.id)}
                  className="rounded-md border border-[#D1D5DB] bg-[#F8FAFC] px-3 py-1.5 text-xs font-medium text-[#111827] transition-colors hover:border-[#0F766E] hover:bg-[#F0FDFA] hover:text-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                >
                  {PRESET_CTA[p.id] ?? p.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {viewMode === "edit" || !hasAnalysis ? (
          <textarea
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
            placeholder="Paste the client's vague project request here — one blob of chat/email text. Then hit Analyze request."
            spellCheck={false}
            className="h-full min-h-[260px] w-full flex-1 resize-none rounded-md border border-[#D1D5DB] bg-white p-3 font-mono text-[13px] leading-relaxed text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0F766E] focus:outline-none"
          />
        ) : (
          <div
            className="whitespace-pre-wrap rounded-md border border-[#D1D5DB] bg-white p-3 font-mono text-[13px] leading-relaxed text-[#111827]"
            aria-label="Source text with verified span highlights"
          >
            {segments.map((seg, i) => {
              const content = text.slice(seg.start, seg.end);
              if (!seg.span) return <span key={i}>{content}</span>;
              const isFirstActive = i === firstActiveIndex;
              return (
                <mark
                  key={isFirstActive && pulseKey ? `${i}-${pulseKey}` : i}
                  ref={isFirstActive ? firstActiveRef : undefined}
                  className={`span-hl ${
                    seg.active
                      ? pulseKey
                        ? "span-hl-pulse"
                        : "span-hl-active"
                      : ""
                  }`}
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

        {inlineError && (
          <p
            role="alert"
            className="rounded-md border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]"
          >
            {inlineError}
          </p>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-[#D1D5DB] px-3 py-2">
        <span className="font-mono text-[11px] text-[#475569]">
          {text.trim().length} chars
          {text.trim().length > 0 && text.trim().length < 10 && (
            <span className="ml-2 text-[#92400E]">(min 10 chars)</span>
          )}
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
