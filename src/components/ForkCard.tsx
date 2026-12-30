"use client";

import { useState } from "react";
import type { ForkSelection, ScopeFork } from "@/lib/schema";

interface Props {
  fork: ScopeFork;
  onSelect: (id: string, sel: ForkSelection, customAnswer?: string) => void;
  onQuoteHover: (quote: string | null) => void;
  onQuoteFocus: (quote: string) => void;
}

function OptionButton({
  letter,
  label,
  effort,
  selected,
  onClick,
}: {
  letter: "A" | "B";
  label: string;
  effort: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`flex-1 rounded-md border px-3 py-2 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
        selected
          ? "border-[#0F766E] bg-[#F0FDFA]"
          : "border-[#D1D5DB] bg-white hover:border-[#0F766E]/60"
      }`}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-[#0F766E]">
          Option {letter}
        </span>
        <span className="font-mono text-[11px] text-[#475569]">{effort} effort</span>
      </span>
      <span className="mt-0.5 block text-sm font-medium text-[#111827]">{label}</span>
    </button>
  );
}

export default function ForkCard({ fork, onSelect, onQuoteHover, onQuoteFocus }: Props) {
  const [customText, setCustomText] = useState(fork.customAnswer ?? "");

  const optA = fork.optionA;
  const optB = fork.optionB;

  return (
    <div
      className="rounded-lg border border-[#D1D5DB] bg-white"
      onMouseLeave={() => onQuoteHover(null)}
    >
      <div
        className="flex cursor-pointer items-start justify-between gap-3 border-b border-[#D1D5DB] px-4 py-3 hover:bg-[#F8FAFC]/60"
        onClick={() => {
          if (fork.linkedQuote) onQuoteFocus(fork.linkedQuote);
        }}
      >
        <div>
          <h3 className="text-sm font-semibold text-[#111827]">{fork.title}</h3>
          <button
            type="button"
            onMouseEnter={() => onQuoteHover(fork.linkedQuote)}
            onFocus={() => onQuoteHover(fork.linkedQuote)}
            onClick={(e) => {
              e.stopPropagation();
              if (fork.linkedQuote) onQuoteFocus(fork.linkedQuote);
            }}
            className="mt-1 font-mono text-[11px] text-[#475569] underline decoration-dotted underline-offset-2 hover:text-[#0F766E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
            title="Scroll & highlight source span"
          >
            “{fork.linkedQuote.length > 90 ? fork.linkedQuote.slice(0, 90) + "…" : fork.linkedQuote}”
          </button>
        </div>
        <span
          className="shrink-0 rounded border border-[#D1D5DB] bg-[#F8FAFC] px-2 py-0.5 font-mono text-[11px] text-[#475569]"
          title="Rework risk score"
        >
          risk {fork.impactScore}/10
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 px-4 pt-3">
        <OptionButton
          letter="A"
          label={optA.label}
          effort={optA.effort}
          selected={fork.selected === "A"}
          onClick={() => onSelect(fork.id, "A")}
        />
        <OptionButton
          letter="B"
          label={optB.label}
          effort={optB.effort}
          selected={fork.selected === "B"}
          onClick={() => onSelect(fork.id, "B")}
        />
      </div>

      <div className="px-4 pt-2">
        <button
          type="button"
          onClick={() => onSelect(fork.id, "custom", customText)}
          aria-pressed={fork.selected === "custom"}
          className={`w-full rounded-md border px-3 py-1.5 text-left text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] ${
            fork.selected === "custom"
              ? "border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]"
              : "border-dashed border-[#D1D5DB] text-[#475569] hover:border-[#0F766E]/60"
          }`}
        >
          Custom answer…
        </button>
        {fork.selected === "custom" && (
          <textarea
            value={customText}
            onChange={(e) => {
              setCustomText(e.target.value);
              onSelect(fork.id, "custom", e.target.value);
            }}
            rows={2}
            placeholder="Describe the scope decision in one sentence — it compiles to an EARS clause."
            className="mt-2 w-full rounded-md border border-[#D1D5DB] px-2 py-1.5 font-mono text-xs text-[#111827] focus:border-[#0F766E] focus:outline-none"
          />
        )}
      </div>

      {(fork.selected === "A" || fork.selected === "B" || fork.selected === "custom") && (
        <div className="grid grid-cols-2 gap-3 px-4 py-3 text-xs">
          {(["A", "B"] as const).map((side) => {
            const opt = side === "A" ? optA : optB;
            const isChosen = fork.selected === side;
            return (
              <div
                key={side}
                className={isChosen ? "" : "opacity-50"}
                aria-label={`Option ${side} details`}
              >
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wide text-[#475569]">
                  {side} · {opt.label} {isChosen ? "(chosen)" : "(not chosen)"}
                </p>
                <p className="mt-1 text-[#475569]">{opt.description}</p>
                <ul className="mt-1 space-y-0.5">
                  {opt.deliverables.map((d) => (
                    <li key={d} className="text-[#111827]">
                      + {d}
                    </li>
                  ))}
                  {opt.excludedIfNotChosen.map((d) => (
                    <li key={d} className="text-[#B91C1C]">
                      − {d}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
