"use client";

import type { Preset } from "@/lib/presets";
import ExportBar from "./ExportBar";
import type { AnalysisResult } from "@/lib/schema";

interface Props {
  presets: Preset[];
  onPreset: (id: string) => void;
  piiEnabled: boolean;
  onTogglePii: () => void;
  analysis: AnalysisResult | null;
  markdown: string;
  onReset: () => void;
  mode: "llm" | "fallback" | null;
}

export default function Header({
  presets,
  onPreset,
  piiEnabled,
  onTogglePii,
  analysis,
  markdown,
  onReset,
  mode,
}: Props) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-[#D1D5DB] bg-white px-4">
      <div className="flex items-baseline gap-2">
        <span className="text-sm font-bold tracking-tight text-[#111827]">
          BriefReady
        </span>
        <span className="hidden text-[11px] text-[#475569] sm:inline">
          EARS-Grounded Brief Review &amp; Scope Forking
        </span>
      </div>

      <div className="mx-2 h-5 w-px bg-[#D1D5DB]" />

      <label className="flex items-center gap-1.5 text-xs text-[#475569]">
        <span className="hidden md:inline">Sample:</span>
        <select
          onChange={(e) => {
            if (e.target.value) onPreset(e.target.value);
            e.target.value = "";
          }}
          defaultValue=""
          className="rounded-md border border-[#D1D5DB] bg-white px-2 py-1 text-xs text-[#111827] focus:border-[#0F766E] focus:outline-none"
          aria-label="Load sample request"
        >
          <option value="" disabled>
            Load sample…
          </option>
          {presets.map((p) => (
            <option key={p.id} value={p.id} title={p.description}>
              {p.label}
            </option>
          ))}
        </select>
      </label>

      <button
        type="button"
        onClick={onTogglePii}
        aria-pressed={piiEnabled}
        title="Mask emails, phone numbers and URLs locally before analysis"
        className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
          piiEnabled
            ? "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]"
            : "border-[#D1D5DB] text-[#475569] hover:border-[#0F766E]/60"
        }`}
      >
        Mask PII {piiEnabled ? "on" : "off"}
      </button>

      <div className="ml-auto flex items-center gap-2">
        {mode === "fallback" && (
          <span
            className="rounded border border-[#D1D5DB] bg-[#F8FAFC] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-[#475569]"
            title="Gemini API unavailable — deterministic rule engine used"
          >
            Deterministic Mode — API unavailable
          </span>
        )}
        {mode === "llm" && (
          <span className="rounded border border-[#D1D5DB] bg-[#F8FAFC] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-[#475569]">
            Engine: LLM
          </span>
        )}
        <ExportBar analysis={analysis} markdown={markdown} onReset={onReset} />
      </div>
    </header>
  );
}
