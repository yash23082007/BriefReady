"use client";

import { useState } from "react";
import type {
  AnalysisResult,
  ClientQuestion,
  ForkSelection,
  RequirementItem,
  RequirementStatus,
} from "@/lib/schema";
import type { CompiledOutput } from "@/lib/earsCompiler";
import ForkCard from "./ForkCard";

export type Tab = "review" | "forks" | "brief" | "checklist" | "questions";

interface Props {
  analysis: AnalysisResult | null;
  compiled: CompiledOutput | null;
  checkedState: Record<string, boolean>;
  briefText: string;
  briefDirty: boolean;
  onBriefChange: (md: string) => void;
  onRecompileBrief: () => void;
  activeTab: Tab;
  onTabChange: (t: Tab) => void;
  onSpanForItem: (item: RequirementItem | null) => void;
  onSpanFocusForItem: (item: RequirementItem) => void;
  onItemStatement: (id: string, text: string) => void;
  onItemStatus: (id: string, status: RequirementStatus) => void;
  onAddItem: (statement: string, category: RequirementItem["category"]) => void;
  onDeleteItem: (id: string) => void;
  onForkSelect: (id: string, sel: ForkSelection, custom?: string) => void;
  onQuoteHover: (quote: string | null) => void;
  onQuoteFocus: (quote: string) => void;
  onChecklistToggle: (id: string) => void;
  onChecklistEdit: (id: string, text: string) => void;
  onChecklistAdd: (text: string) => void;
  onChecklistDelete: (id: string) => void;
}

const STATUS_STYLE: Record<RequirementStatus, { label: string; cls: string }> = {
  confirmed: { label: "Confirmed", cls: "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]" },
  unclear: { label: "Unclear", cls: "border-[#D97706] bg-[#FFFBEB] text-[#92400E]" },
  missing: { label: "Missing", cls: "border-[#64748B] bg-[#F1F5F9] text-[#475569]" },
  conflict: { label: "Conflict", cls: "border-[#B91C1C] bg-[#FEF2F2] text-[#B91C1C]" },
};

const CATEGORY_LABEL: Record<string, string> = {
  deliverable: "Deliverable",
  feature: "Feature",
  constraint: "Constraint",
  date: "Date",
  responsibility: "Responsibility",
};

const TABS: { id: Tab; label: string }[] = [
  { id: "review", label: "Review" },
  { id: "forks", label: "Forks" },
  { id: "brief", label: "Brief & EARS" },
  { id: "checklist", label: "Checklist" },
  { id: "questions", label: "Questions" },
];

async function copyText(t: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch {
    return false;
  }
}

function AuditStrip({ analysis }: { analysis: AnalysisResult }) {
  const m = analysis.meta;
  const cells: { label: string; value: number; cls: string }[] = [
    { label: "Verified Confirmed", value: m.verifiedConfirmed, cls: "text-[#0F766E]" },
    {
      label: "Unclear / Demoted",
      value: analysis.items.filter((i) => i.verifiedStatus === "unclear").length,
      cls: "text-[#92400E]",
    },
    {
      label: "Missing",
      value: analysis.items.filter((i) => i.verifiedStatus === "missing").length,
      cls: "text-[#475569]",
    },
    { label: "Conflicts", value: m.conflictCount, cls: "text-[#B91C1C]" },
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[#D1D5DB] bg-[#F8FAFC] px-4 py-2 text-[11px]">
      {cells.slice(0, 4).map((c) => (
        <span key={c.label} className="flex items-baseline gap-1">
          <span className={`font-mono font-semibold ${c.cls}`}>{c.value}</span>
          <span className="text-[#475569]">{c.label}</span>
        </span>
      ))}
      <span className="flex items-baseline gap-1">
        <span className="font-mono font-semibold text-[#111827]">
          {m.mode === "llm" ? "Live Gemini" : "Deterministic Fallback"}
        </span>
      </span>
      <span className="ml-auto font-mono text-[10px] text-[#9CA3AF]">
        {m.totalItems} items · {m.demotedCount} auto-demoted
      </span>
    </div>
  );
}

function SpanGateAuditRow({ analysis }: { analysis: AnalysisResult }) {
  const [open, setOpen] = useState(false);
  const candidateClaims = analysis.items.filter(
    (i) => i.originalStatus === "confirmed"
  );
  const exactMatches = analysis.items.filter(
    (i) => i.verifiedStatus === "confirmed" && !i.gateNote
  );
  const normalizedMatches = analysis.items.filter(
    (i) => i.verifiedStatus === "confirmed" && !!i.gateNote
  );
  const demoted = analysis.items.filter(
    (i) => i.originalStatus === "confirmed" && i.verifiedStatus === "unclear" && !!i.gateNote
  );

  return (
    <div className="border-b border-[#D1D5DB] bg-white">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between px-4 py-1.5 text-left text-[11px] hover:bg-[#F8FAFC] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0F766E]"
      >
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[#475569]">
          <span className="font-semibold text-[#111827]">Span Gate Audit</span>
          <span className="font-mono">
            {candidateClaims.length} candidate ·{" "}
            <span className="text-[#0F766E]">{exactMatches.length} exact</span>
            {normalizedMatches.length > 0 && (
              <span> · {normalizedMatches.length} normalized</span>
            )}
            {" · "}
            <span className={demoted.length > 0 ? "text-[#92400E]" : ""}>
              {demoted.length} demoted
            </span>
          </span>
        </span>
        <span className="font-mono text-[10px] text-[#475569]">
          {open ? "Hide ▴" : "Details ▾"}
        </span>
      </button>

      {open && (
        <div className="border-t border-[#E5E7EB] bg-[#F8FAFC] px-4 py-2.5 text-[11px] text-[#475569]">
          <div className="grid grid-cols-3 gap-2 font-mono">
            <div>
              <div className="text-[10px] uppercase text-[#9CA3AF]">Candidate claims</div>
              <div className="text-sm font-semibold text-[#111827]">{candidateClaims.length}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-[#9CA3AF]">Exact verbatim</div>
              <div className="text-sm font-semibold text-[#0F766E]">{exactMatches.length}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-[#9CA3AF]">Auto-demoted</div>
              <div className={`text-sm font-semibold ${demoted.length > 0 ? "text-[#92400E]" : "text-[#111827]"}`}>
                {demoted.length}
              </div>
            </div>
          </div>

          {demoted.length > 0 ? (
            <ul className="mt-2 space-y-1.5 border-t border-[#E5E7EB] pt-2">
              {demoted.map((d) => (
                <li key={d.id} className="rounded border border-[#FDE68A] bg-[#FFFBEB] px-2.5 py-1.5 text-[#92400E]">
                  <span className="font-medium text-[#111827]">{d.statement}</span>
                  <div className="mt-0.5 font-mono text-[10px]">⚠ {d.gateNote}</div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 border-t border-[#E5E7EB] pt-2 text-[#475569]">
              No claims were auto-demoted — every confirmed requirement matched a verbatim source span.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function ReviewTab({
  analysis,
  onSpanForItem,
  onSpanFocusForItem,
  onItemStatement,
  onItemStatus,
  onAddItem,
  onDeleteItem,
}: Pick<
  Props,
  | "analysis"
  | "onSpanForItem"
  | "onSpanFocusForItem"
  | "onItemStatement"
  | "onItemStatus"
  | "onAddItem"
  | "onDeleteItem"
>) {
  const [newStmt, setNewStmt] = useState("");
  const [newCat, setNewCat] = useState<RequirementItem["category"]>("feature");
  if (!analysis) return null;

  return (
    <div className="pane-scroll h-full overflow-auto">
      <AuditStrip analysis={analysis} />
      <SpanGateAuditRow analysis={analysis} />
      <ul className="divide-y divide-[#E5E7EB]">
        {analysis.items.map((item) => {
          const st = STATUS_STYLE[item.verifiedStatus];
          const hasSpan = item.spanStart != null && item.spanEnd != null;
          return (
            <li
              key={item.id}
              className={`px-4 py-3 ${hasSpan ? "cursor-pointer hover:bg-[#F8FAFC]/70" : ""}`}
              onMouseEnter={() => onSpanForItem(item)}
              onMouseLeave={() => onSpanForItem(null)}
              onClick={() => {
                if (hasSpan) onSpanFocusForItem(item);
              }}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded border border-[#D1D5DB] bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-[#475569]">
                  {CATEGORY_LABEL[item.category]}
                </span>
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wide ${st.cls}`}
                >
                  {item.verifiedStatus === "unclear" && item.gateNote
                    ? "Unclear (Unverified Span)"
                    : st.label}
                </span>
                {item.ambiguityClass !== "none" && (
                  <span className="font-mono text-[10px] text-[#9CA3AF]">
                    {item.ambiguityClass.replace(/_/g, " ")}
                  </span>
                )}
                {item.userEdited && (
                  <span className="font-mono text-[10px] text-[#0F766E]">edited</span>
                )}
                <select
                  value={item.verifiedStatus}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) =>
                    onItemStatus(item.id, e.target.value as RequirementStatus)
                  }
                  aria-label={`Status for ${item.statement.slice(0, 40)}`}
                  className="ml-auto rounded border border-[#D1D5DB] bg-white px-1 py-0.5 font-mono text-[10px] text-[#475569] focus:border-[#0F766E] focus:outline-none"
                >
                  {Object.keys(STATUS_STYLE).map((s) => (
                    <option key={s} value={s}>
                      {STATUS_STYLE[s as RequirementStatus].label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteItem(item.id);
                  }}
                  aria-label="Delete item"
                  className="text-[#9CA3AF] hover:text-[#B91C1C] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                >
                  ×
                </button>
              </div>

              <textarea
                value={item.statement}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => onItemStatement(item.id, e.target.value)}
                rows={Math.min(3, Math.max(1, Math.ceil(item.statement.length / 90)))}
                className="mt-1.5 w-full resize-y rounded border border-transparent bg-transparent px-1 py-0.5 text-[13px] leading-snug text-[#111827] hover:border-[#D1D5DB] focus:border-[#0F766E] focus:bg-white focus:outline-none"
              />

              {item.quote && (
                <p className="mt-1 pl-1 font-mono text-[11px] text-[#475569]">
                  <span className="text-[#0F766E]">span[{item.spanStart}..{item.spanEnd}]</span>{" "}
                  “{item.quote.length > 140 ? item.quote.slice(0, 140) + "…" : item.quote}”
                </p>
              )}
              {item.gateNote && (
                <p className="mt-1 pl-1 text-[11px] text-[#92400E]">⚠ {item.gateNote}</p>
              )}
            </li>
          );
        })}
      </ul>

      <form
        className="flex items-center gap-2 border-t border-[#D1D5DB] px-4 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!newStmt.trim()) return;
          onAddItem(newStmt.trim(), newCat);
          setNewStmt("");
        }}
      >
        <input
          value={newStmt}
          onChange={(e) => setNewStmt(e.target.value)}
          placeholder="Add a requirement manually…"
          className="flex-1 rounded-md border border-[#D1D5DB] px-2 py-1.5 text-xs focus:border-[#0F766E] focus:outline-none"
        />
        <select
          value={newCat}
          onChange={(e) => setNewCat(e.target.value as RequirementItem["category"])}
          className="rounded-md border border-[#D1D5DB] bg-white px-1 py-1.5 text-xs text-[#475569] focus:border-[#0F766E] focus:outline-none"
          aria-label="Category for new item"
        >
          {Object.entries(CATEGORY_LABEL).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="rounded-md border border-[#0F766E] px-3 py-1.5 text-xs font-medium text-[#0F766E] hover:bg-[#F0FDFA] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
        >
          Add
        </button>
      </form>
    </div>
  );
}

function ForksTab({
  analysis,
  onForkSelect,
  onQuoteHover,
  onQuoteFocus,
}: Pick<Props, "analysis" | "onForkSelect" | "onQuoteHover" | "onQuoteFocus">) {
  if (!analysis) return null;
  if (analysis.forks.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-8 text-center text-sm text-[#475569]">
        No major scope ambiguities detected — the request is specific enough to
        compile directly.
      </div>
    );
  }
  return (
    <div className="pane-scroll h-full space-y-3 overflow-auto p-4">
      <p className="text-xs text-[#475569]">
        Each fork is a deterministic A/B scope decision. Choosing A, B or Custom
        recompiles the brief, checklist and Not-Included shield instantly.
      </p>
      {analysis.forks.map((f) => (
        <ForkCard
          key={f.id}
          fork={f}
          onSelect={onForkSelect}
          onQuoteHover={onQuoteHover}
          onQuoteFocus={onQuoteFocus}
        />
      ))}
    </div>
  );
}

function BriefTab({
  compiled,
  briefText,
  briefDirty,
  onBriefChange,
  onRecompileBrief,
  analysis,
}: Pick<
  Props,
  "compiled" | "briefText" | "briefDirty" | "onBriefChange" | "onRecompileBrief" | "analysis"
>) {
  if (!compiled || !analysis) return null;
  return (
    <div className="pane-scroll flex h-full flex-col gap-3 overflow-auto p-4">
      <div>
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
          Not Included (Scope Shield)
        </h3>
        <ul className="mt-1 space-y-0.5">
          {compiled.notIncluded.map((ex) => (
            <li key={ex} className="text-xs text-[#B91C1C]">
              − {ex}
            </li>
          ))}
          {compiled.notIncluded.length === 0 && (
            <li className="text-xs text-[#475569]">— none declared</li>
          )}
        </ul>
      </div>

      {compiled.tbcFields.length > 0 && (
        <div>
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
            Open [TBC] Fields
          </h3>
          <div className="mt-1 flex flex-wrap gap-1">
            {compiled.tbcFields.map((f) => (
              <span
                key={f}
                className="rounded border border-[#D1D5DB] bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-[10px] text-[#92400E]"
              >
                [TBC] {f}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
            Compiled EARS Brief
          </h3>
          {briefDirty && (
            <span className="rounded border border-[#0F766E] bg-[#F0FDFA] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#0F766E]">
              Manual edit preserved
            </span>
          )}
        </div>
        {briefDirty && (
          <button
            type="button"
            onClick={onRecompileBrief}
            className="rounded border border-[#D1D5DB] px-2 py-0.5 text-[11px] text-[#475569] hover:border-[#0F766E] hover:text-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
          >
            Reset to compiled
          </button>
        )}
      </div>
      <textarea
        value={briefText}
        onChange={(e) => onBriefChange(e.target.value)}
        spellCheck={false}
        className="min-h-[320px] w-full flex-1 resize-y rounded-md border border-[#D1D5DB] bg-white p-3 font-mono text-[12px] leading-relaxed text-[#111827] focus:border-[#0F766E] focus:outline-none"
        aria-label="Compiled EARS brief (editable)"
      />
    </div>
  );
}

function ChecklistTab({
  compiled,
  onChecklistToggle,
  onChecklistEdit,
  onChecklistAdd,
  onChecklistDelete,
}: Pick<
  Props,
  "compiled" | "checkedState" | "onChecklistToggle" | "onChecklistEdit" | "onChecklistAdd" | "onChecklistDelete"
>) {
  const [newDeliverable, setNewDeliverable] = useState("");
  if (!compiled) return null;
  const done = compiled.checklist.filter((c) => c.checked).length;
  return (
    <div className="pane-scroll h-full overflow-auto p-4">
      <p className="mb-2 text-[11px] text-[#475569]">
        {done}/{compiled.checklist.length} deliverables checked — inline edits and
        added deliverables are preserved across fork toggles.
      </p>
      <ul className="space-y-1.5">
        {compiled.checklist.map((c) => (
          <li key={c.id}>
            <div className="flex items-center gap-2 rounded-md border border-[#E5E7EB] bg-white px-3 py-2 text-sm hover:border-[#0F766E]/50">
              <input
                type="checkbox"
                checked={c.checked}
                onChange={() => onChecklistToggle(c.id)}
                aria-label={`Toggle deliverable: ${c.text}`}
                className="shrink-0 accent-[#0F766E]"
              />
              <input
                type="text"
                value={c.text}
                onChange={(e) => onChecklistEdit(c.id, e.target.value)}
                aria-label="Edit deliverable text"
                className={`min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-sm focus:border-[#0F766E] focus:bg-white focus:outline-none ${
                  c.checked ? "text-[#9CA3AF] line-through" : "text-[#111827]"
                }`}
              />
              {c.edited && (
                <span className="shrink-0 font-mono text-[10px] text-[#0F766E]">
                  edited
                </span>
              )}
              <span className="shrink-0 font-mono text-[10px] uppercase text-[#9CA3AF]">
                {c.origin}
              </span>
              {c.origin === "manual" && (
                <button
                  type="button"
                  onClick={() => onChecklistDelete(c.id)}
                  aria-label={`Delete deliverable: ${c.text}`}
                  className="shrink-0 text-[#9CA3AF] hover:text-[#B91C1C] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
                >
                  ×
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>

      <form
        className="mt-3 flex items-center gap-2 border-t border-[#E5E7EB] pt-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!newDeliverable.trim()) return;
          onChecklistAdd(newDeliverable.trim());
          setNewDeliverable("");
        }}
      >
        <input
          value={newDeliverable}
          onChange={(e) => setNewDeliverable(e.target.value)}
          placeholder="Add a deliverable manually…"
          className="flex-1 rounded-md border border-[#D1D5DB] px-2 py-1.5 text-xs focus:border-[#0F766E] focus:outline-none"
        />
        <button
          type="submit"
          className="rounded-md border border-[#0F766E] px-3 py-1.5 text-xs font-medium text-[#0F766E] hover:bg-[#F0FDFA] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
        >
          Add
        </button>
      </form>
    </div>
  );
}

function QuestionsTab({ analysis }: { analysis: AnalysisResult | null }) {
  const [copied, setCopied] = useState<string | null>(null);
  if (!analysis) return null;
  const qs = [...analysis.questions]
    .sort((a, b) => a.priority - b.priority)
    .slice(0, 5);

  const wa = qs.map((q, i) => `${i + 1}. ${q.text}\n   (${q.reason})`).join("\n");
  const email =
    "Hi,\n\nBefore we proceed, please confirm:\n\n" +
    qs.map((q) => `- ${q.text} — ${q.reason}`).join("\n") +
    "\n\nThanks.";

  return (
    <div className="pane-scroll h-full overflow-auto p-4">
      <div className="mb-3 flex gap-2">
        <button
          type="button"
          onClick={async () => {
            await copyText(wa);
            setCopied("wa");
            setTimeout(() => setCopied(null), 1500);
          }}
          className="rounded-md bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
        >
          {copied === "wa" ? "Copied!" : "Copy for WhatsApp"}
        </button>
        <button
          type="button"
          onClick={async () => {
            await copyText(email);
            setCopied("email");
            setTimeout(() => setCopied(null), 1500);
          }}
          className="rounded-md border border-[#D1D5DB] px-3 py-1.5 text-xs font-medium text-[#111827] hover:border-[#0F766E]/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
        >
          {copied === "email" ? "Copied!" : "Copy for Email"}
        </button>
      </div>
      {qs.length === 0 ? (
        <p className="text-sm text-[#475569]">No open questions.</p>
      ) : (
        <ol className="space-y-2">
          {qs.map((q: ClientQuestion, i: number) => (
            <li
              key={q.id}
              className="rounded-md border border-[#E5E7EB] bg-white px-3 py-2"
            >
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] font-semibold text-[#0F766E]">
                  P{q.priority}
                </span>
                <span className="text-sm font-medium text-[#111827]">{q.text}</span>
              </div>
              <p className="mt-1 text-xs text-[#475569]">
                #{i + 1} · {q.reason}
                {q.linkedForkId && (
                  <span className="ml-1 font-mono text-[10px] text-[#9CA3AF]">
                    fork:{q.linkedForkId}
                  </span>
                )}
              </p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

export default function ReviewPane(props: Props) {
  const { analysis, compiled, activeTab, onTabChange } = props;

  return (
    <section className="flex h-full min-h-0 flex-col bg-white">
      <div
        className="flex shrink-0 items-center gap-1 border-b border-[#D1D5DB] px-3 pt-2"
        role="tablist"
        aria-label="Review sections"
      >
        {TABS.map((t) => {
          const badge =
            t.id === "forks" && analysis
              ? analysis.forks.filter((f) => f.selected === "unselected").length
              : 0;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={activeTab === t.id}
              onClick={() => onTabChange(t.id)}
              className={`relative px-3 pb-2 pt-1 text-xs font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
                activeTab === t.id
                  ? "text-[#0F766E]"
                  : "text-[#475569] hover:text-[#111827]"
              }`}
            >
              {t.label}
              {badge > 0 && (
                <span className="ml-1 rounded-full bg-[#0F766E] px-1.5 py-px font-mono text-[9px] font-bold text-white">
                  {badge}
                </span>
              )}
              {activeTab === t.id && (
                <span className="absolute inset-x-2 bottom-0 h-0.5 bg-[#0F766E]" />
              )}
            </button>
          );
        })}
      </div>

      <div className="min-h-0 flex-1">
        {!analysis ? (
          <div className="flex h-full items-center justify-center p-8 text-center">
            <div className="max-w-sm">
              <p className="text-sm font-medium text-[#111827]">No analysis yet</p>
              <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                Paste a request on the left and press{" "}
                <span className="font-mono">Analyze request</span>. Verified
                quotes, scope forks and an EARS brief will appear here.
              </p>
            </div>
          </div>
        ) : activeTab === "review" ? (
          <ReviewTab {...props} />
        ) : activeTab === "forks" ? (
          <ForksTab {...props} />
        ) : activeTab === "brief" ? (
          <BriefTab {...props} />
        ) : activeTab === "checklist" ? (
          <ChecklistTab {...props} />
        ) : (
          <QuestionsTab analysis={analysis} />
        )}
      </div>
    </section>
  );
}
