"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Header, { type EnginePreference } from "@/components/Header";
import SourcePane, { type SourceSpan } from "@/components/SourcePane";
import ReviewPane, { type Tab } from "@/components/ReviewPane";
import {
  AnalysisResult,
  type ForkSelection,
  type RequirementItem,
  type RequirementStatus,
  RawAnalysis,
} from "@/lib/schema";
import { applySpanGate } from "@/lib/spanGate";
import { findSpan } from "@/lib/offsetIndexer";
import {
  compileBrief,
  type CompiledOutput,
  type CustomChecklistItem,
} from "@/lib/earsCompiler";
import { fallbackAnalyze } from "@/lib/fallbackAnalyzer";
import { PRESETS } from "@/lib/presets";
import { maskPii, unmaskPii } from "@/lib/piiMask";
import { loadDraft, saveDraft, clearDraft } from "@/lib/storage";

function defaultEars(statement: string, status: string) {
  const tbc: string[] = [];
  if (status === "missing" || status === "unclear") {
    const s = statement.toLowerCase();
    if (/date|deadline|timeline|launch/.test(s)) tbc.push("deadline");
    if (/budget|cost|price/.test(s)) tbc.push("budget ceiling");
    if (/owner|responsib|who/.test(s)) tbc.push("owner");
    if (/sla|performance|uptime/.test(s)) tbc.push("SLA target");
    if (tbc.length === 0) tbc.push("scope detail");
  }
  return {
    pattern: "UBIQUITOUS" as const,
    text: statement.replace(/[.。]+$/, ""),
    tbcFields: tbc,
  };
}

function unmaskDeep<T>(value: T, restore: Map<string, string>): T {
  if (typeof value === "string") return unmaskPii(value, restore) as T;
  if (Array.isArray(value)) return value.map((v) => unmaskDeep(v, restore)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = unmaskDeep(v, restore);
    return out as T;
  }
  return value;
}

function buildAnalysis(
  raw: RawAnalysis,
  mode: "llm" | "fallback",
  sourceText: string
): AnalysisResult {
  const baseItems: RequirementItem[] = raw.items.map((r) => ({
    id: r.id,
    category: r.category,
    originalStatus: r.status,
    verifiedStatus: r.status,
    statement: r.statement,
    quote: r.quote,
    spanStart: null,
    spanEnd: null,
    ambiguityClass: r.ambiguityClass,
    ears: defaultEars(r.statement, r.status),
  }));

  const { items, stats } = applySpanGate(baseItems, sourceText);

  return {
    meta: {
      mode,
      analyzedAt: new Date().toISOString(),
      totalItems: items.length,
      verifiedConfirmed: stats.verifiedConfirmed,
      demotedCount: stats.demotedCount,
      conflictCount: stats.conflictCount,
    },
    items,
    forks: raw.forks.map((f) => ({ ...f, selected: "unselected" as const })),
    questions: raw.questions,
    baselineExclusions: raw.baselineExclusions,
  };
}

export default function Page() {
  const [sourceText, setSourceText] = useState("");
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [mode, setMode] = useState<"llm" | "fallback" | null>(null);
  const [enginePref, setEnginePref] = useState<EnginePreference>("auto");
  const [piiEnabled, setPiiEnabled] = useState(false);
  const [checkedState, setCheckedState] = useState<Record<string, boolean>>({});
  const [checklistEdits, setChecklistEdits] = useState<Record<string, string>>({});
  const [customChecklistItems, setCustomChecklistItems] = useState<CustomChecklistItem[]>([]);
  const [briefOverride, setBriefOverride] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("review");
  const [viewMode, setViewMode] = useState<"highlight" | "edit">("highlight");
  const [activeSpan, setActiveSpan] = useState<{ start: number; end: number } | null>(null);
  const [pulseKey, setPulseKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hydrated = useRef(false);

  // ---- hydrate from localStorage once ----
  useEffect(() => {
    const draft = loadDraft();
    if (draft) {
      setSourceText(draft.sourceText);
      if (draft.analysis) {
        try {
          const parsed = AnalysisResult.safeParse(draft.analysis);
          if (parsed.success) {
            setAnalysis(parsed.data);
            setMode(parsed.data.meta.mode);
          }
        } catch {
          /* ignore corrupt draft */
        }
      }
      setCheckedState(draft.checkedState ?? {});
      setChecklistEdits(draft.checklistEdits ?? {});
      setCustomChecklistItems(draft.customChecklistItems ?? []);
      setBriefOverride(draft.briefOverride ?? null);
    }
    hydrated.current = true;
  }, []);

  // ---- persist (debounced) ----
  useEffect(() => {
    if (!hydrated.current) return;
    const t = setTimeout(() => {
      saveDraft({
        sourceText,
        savedAt: new Date().toISOString(),
        analysis,
        checkedState,
        checklistEdits,
        customChecklistItems,
        briefOverride,
      });
    }, 400);
    return () => clearTimeout(t);
  }, [sourceText, analysis, checkedState, checklistEdits, customChecklistItems, briefOverride]);

  const compiled: CompiledOutput | null = useMemo(
    () =>
      analysis
        ? compileBrief(analysis, checkedState, {
            edits: checklistEdits,
            customItems: customChecklistItems,
          })
        : null,
    [analysis, checkedState, checklistEdits, customChecklistItems]
  );

  const briefText = briefOverride ?? compiled?.markdown ?? "";
  const briefDirty = briefOverride !== null;

  const analyze = useCallback(
    async (overrideText?: string) => {
      const text = (overrideText ?? sourceText).trim();
      if (busy) return;
      if (!text) {
        setError("Paste a project request first, or pick one of the sample presets.");
        return;
      }
      if (text.length < 10) {
        setError("Please paste at least 10 characters so there is enough context to analyze.");
        return;
      }
      setBusy(true);
      setError(null);
      try {
        const { masked, restore } = piiEnabled
          ? maskPii(text)
          : { masked: text, restore: new Map<string, string>() };

        let raw: RawAnalysis | null = null;
        let engine: "llm" | "fallback" = "fallback";
        let fallbackNotice: string | null = null;

        if (enginePref === "deterministic") {
          const fb = fallbackAnalyze(masked);
          const parsed = RawAnalysis.safeParse(fb);
          if (!parsed.success) throw new Error("Fallback analysis failed validation");
          raw = parsed.data;
          engine = "fallback";
        } else {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 16_000);
          try {
            const res = await fetch("/api/analyze", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              signal: ctrl.signal,
              body: JSON.stringify({ text: masked, forceFallback: false }),
            });
            if (res.ok) {
              const data = await res.json();
              const parsed = RawAnalysis.safeParse(data?.analysis);
              if (parsed.success) {
                raw = parsed.data;
                engine = data.mode === "llm" ? "llm" : "fallback";
              }
            } else {
              const errBody = await res.json().catch(() => null);
              if (typeof errBody?.error === "string" && res.status === 400) {
                setError(errBody.error);
                return;
              }
              fallbackNotice = "API returned an error — switched to Deterministic Fallback.";
            }
          } catch (e) {
            fallbackNotice =
              e instanceof DOMException && e.name === "AbortError"
                ? "Gemini timed out (>15s) — switched to Deterministic Fallback."
                : "API unreachable — switched to Deterministic Fallback.";
          } finally {
            clearTimeout(timer);
          }
        }

        if (!raw) {
          const fb = fallbackAnalyze(text);
          const parsed = RawAnalysis.safeParse(fb);
          if (!parsed.success) throw new Error("Fallback analysis failed validation");
          raw = parsed.data;
          engine = "fallback";
        }

        const restored = unmaskDeep(raw, restore);
        const result = buildAnalysis(restored, engine, text);
        setAnalysis(result);
        setMode(engine);
        setCheckedState({});
        setChecklistEdits({});
        setCustomChecklistItems([]);
        setBriefOverride(null);
        setActiveTab("review");
        setViewMode("highlight");
        setActiveSpan(null);
        if (fallbackNotice) setError(fallbackNotice);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Analysis failed");
      } finally {
        setBusy(false);
      }
    },
    [sourceText, busy, piiEnabled, enginePref]
  );

  // ---- item / fork / checklist mutations (all local, instant recompile) ----
  const updateItems = useCallback(
    (fn: (items: RequirementItem[]) => RequirementItem[]) => {
      setAnalysis((a) => (a ? { ...a, items: fn(a.items) } : a));
    },
    []
  );

  const onItemStatement = useCallback(
    (id: string, text: string) =>
      updateItems((items) =>
        items.map((i) =>
          i.id === id
            ? {
                ...i,
                statement: text,
                userEdited: true,
                ears: { ...i.ears, text: text.replace(/[.。]+$/, "") },
              }
            : i
        )
      ),
    [updateItems]
  );

  const onItemStatus = useCallback(
    (id: string, status: RequirementStatus) =>
      updateItems((items) =>
        items.map((i) =>
          i.id === id
            ? { ...i, verifiedStatus: status, originalStatus: status, userEdited: true }
            : i
        )
      ),
    [updateItems]
  );

  const onAddItem = useCallback(
    (statement: string, category: RequirementItem["category"]) => {
      const item: RequirementItem = {
        id: `user-${Date.now().toString(36)}`,
        category,
        originalStatus: "unclear",
        verifiedStatus: "unclear",
        statement,
        quote: null,
        spanStart: null,
        spanEnd: null,
        ambiguityClass: "none",
        ears: { pattern: "UBIQUITOUS", text: statement, tbcFields: [] },
        userEdited: true,
      };
      updateItems((items) => [...items, item]);
    },
    [updateItems]
  );

  const onDeleteItem = useCallback(
    (id: string) => updateItems((items) => items.filter((i) => i.id !== id)),
    [updateItems]
  );

  const onForkSelect = useCallback(
    (id: string, sel: ForkSelection, custom?: string) => {
      setAnalysis((a) =>
        a
          ? {
              ...a,
              forks: a.forks.map((f) =>
                f.id === id
                  ? { ...f, selected: sel, customAnswer: custom ?? f.customAnswer }
                  : f
              ),
            }
          : a
      );
    },
    []
  );

  const onChecklistToggle = useCallback(
    (id: string) => {
      const entry = compiled?.checklist.find((c) => c.id === id);
      const current = checkedState[id] ?? entry?.checked ?? false;
      setCheckedState((s) => ({ ...s, [id]: !current }));
    },
    [compiled, checkedState]
  );

  const onChecklistEdit = useCallback((id: string, text: string) => {
    setChecklistEdits((prev) => ({ ...prev, [id]: text }));
  }, []);

  const onChecklistAdd = useCallback((text: string) => {
    const id = `manual:${Date.now().toString(36)}`;
    setCustomChecklistItems((prev) => [...prev, { id, text }]);
  }, []);

  const onChecklistDelete = useCallback((id: string) => {
    setCustomChecklistItems((prev) => prev.filter((item) => item.id !== id));
    setChecklistEdits((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setCheckedState((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const onSpanForItem = useCallback((item: RequirementItem | null) => {
    setActiveSpan(
      item && item.spanStart != null && item.spanEnd != null
        ? { start: item.spanStart, end: item.spanEnd }
        : null
    );
  }, []);

  const onSpanFocusForItem = useCallback((item: RequirementItem) => {
    if (item.spanStart == null || item.spanEnd == null) return;
    setViewMode("highlight");
    setActiveSpan({ start: item.spanStart, end: item.spanEnd });
    setPulseKey((k) => k + 1);
  }, []);

  const onQuoteHover = useCallback(
    (quote: string | null) => {
      if (!quote) {
        setActiveSpan(null);
        return;
      }
      const m = findSpan(sourceText, quote);
      setActiveSpan(m ? { start: m.start, end: m.end } : null);
    },
    [sourceText]
  );

  const onQuoteFocus = useCallback(
    (quote: string) => {
      const m = findSpan(sourceText, quote);
      if (!m) return;
      setViewMode("highlight");
      setActiveSpan({ start: m.start, end: m.end });
      setPulseKey((k) => k + 1);
    },
    [sourceText]
  );

  const sourceSpans: SourceSpan[] = useMemo(() => {
    if (!analysis) return [];
    const out: SourceSpan[] = [];
    for (const i of analysis.items) {
      if (i.spanStart != null && i.spanEnd != null) {
        out.push({ id: `item-${i.id}`, start: i.spanStart, end: i.spanEnd, kind: "item" });
      }
    }
    for (const f of analysis.forks) {
      if (!f.linkedQuote) continue;
      const m = findSpan(sourceText, f.linkedQuote);
      if (m) out.push({ id: `fork-${f.id}`, start: m.start, end: m.end, kind: "fork" });
    }
    return out;
  }, [analysis, sourceText]);

  const onReset = useCallback(() => {
    setSourceText("");
    setAnalysis(null);
    setMode(null);
    setCheckedState({});
    setChecklistEdits({});
    setCustomChecklistItems([]);
    setBriefOverride(null);
    setActiveTab("review");
    setActiveSpan(null);
    setPulseKey(0);
    setError(null);
    clearDraft();
  }, []);

  const onPreset = useCallback((id: string) => {
    const p = PRESETS.find((x) => x.id === id);
    if (p) {
      setSourceText(p.text);
      setError(null);
    }
  }, []);

  const onQuickPreset = useCallback(
    (id: string) => {
      const p = PRESETS.find((x) => x.id === id);
      if (!p) return;
      setSourceText(p.text);
      setError(null);
      void analyze(p.text);
    },
    [analyze]
  );

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <Header
        presets={PRESETS}
        onPreset={onPreset}
        piiEnabled={piiEnabled}
        onTogglePii={() => setPiiEnabled((v) => !v)}
        enginePref={enginePref}
        onEnginePrefChange={setEnginePref}
        analysis={analysis}
        markdown={briefText}
        onReset={onReset}
        mode={mode}
      />

      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-2">
        <SourcePane
          text={sourceText}
          onTextChange={(t) => {
            setSourceText(t);
            if (error) setError(null);
          }}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
          spans={sourceSpans}
          activeSpan={activeSpan}
          pulseKey={pulseKey}
          onSpanHover={(s) => setActiveSpan(s)}
          onAnalyze={() => void analyze()}
          busy={busy}
          hasAnalysis={!!analysis}
          presets={PRESETS}
          onQuickPreset={onQuickPreset}
          inlineError={error}
        />
        <ReviewPane
          analysis={analysis}
          compiled={compiled}
          checkedState={checkedState}
          briefText={briefText}
          briefDirty={briefDirty}
          onBriefChange={setBriefOverride}
          onRecompileBrief={() => setBriefOverride(null)}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onSpanForItem={onSpanForItem}
          onSpanFocusForItem={onSpanFocusForItem}
          onItemStatement={onItemStatement}
          onItemStatus={onItemStatus}
          onAddItem={onAddItem}
          onDeleteItem={onDeleteItem}
          onForkSelect={onForkSelect}
          onQuoteHover={onQuoteHover}
          onQuoteFocus={onQuoteFocus}
          onChecklistToggle={onChecklistToggle}
          onChecklistEdit={onChecklistEdit}
          onChecklistAdd={onChecklistAdd}
          onChecklistDelete={onChecklistDelete}
        />
      </main>
    </div>
  );
}
