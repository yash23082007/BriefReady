"use client";

import { useEffect, useRef, useState } from "react";
import type { AnalysisResult, ClientQuestion } from "@/lib/schema";

interface Props {
  analysis: AnalysisResult | null;
  markdown: string;
  onReset: () => void;
}

function download(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function questionsToWhatsApp(questions: ClientQuestion[]): string {
  if (questions.length === 0) return "No open questions — brief is fully specified.";
  return questions
    .map((q, i) => `${i + 1}. ${q.text}\n   (${q.reason})`)
    .join("\n");
}

function questionsToEmail(questions: ClientQuestion[]): string {
  const lines = questions.map(
    (q) => `- ${q.text} — ${q.reason}`
  );
  return (
    "Hi,\n\nBefore we proceed with the build, please confirm the following:\n\n" +
    lines.join("\n") +
    "\n\nThanks."
  );
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export default function ExportBar({ analysis, markdown, onReset }: Props) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const flash = (key: string) => {
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  };

  const items = [
    {
      key: "wa",
      label: "Copy client questions for WhatsApp",
      run: async () => {
        if (analysis) flash((await copy(questionsToWhatsApp(analysis.questions))) ? "wa" : "wa-err");
      },
    },
    {
      key: "email",
      label: "Copy client questions for Email",
      run: async () => {
        if (analysis) await copy(questionsToEmail(analysis.questions));
        flash("email");
      },
    },
    {
      key: "md-copy",
      label: "Copy Markdown brief",
      run: async () => {
        await copy(markdown);
        flash("md-copy");
      },
    },
    {
      key: "md-dl",
      label: "Download .md brief",
      run: () => download("briefready-brief.md", markdown, "text/markdown"),
    },
    {
      key: "json",
      label: "Download JSON audit log",
      run: () =>
        download(
          "briefready-audit.json",
          JSON.stringify(analysis ?? {}, null, 2),
          "application/json"
        ),
    },
    {
      key: "reset",
      label: "Reset / clear draft",
      danger: true,
      run: onReset,
    },
  ];

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="rounded-md border border-[#D1D5DB] bg-white px-3 py-1.5 text-xs font-medium text-[#111827] hover:border-[#0F766E]/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]"
      >
        Export ▾
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-30 mt-1 w-64 rounded-md border border-[#D1D5DB] bg-white py-1 shadow-lg"
        >
          {items.map((it) => (
            <button
              key={it.key}
              role="menuitem"
              onClick={() => {
                setOpen(false);
                void it.run();
              }}
              className={`block w-full px-3 py-1.5 text-left text-xs hover:bg-[#F8FAFC] focus:bg-[#F8FAFC] focus:outline-none ${
                "danger" in it && it.danger ? "text-[#B91C1C]" : "text-[#111827]"
              }`}
            >
              {it.label}
              {copied === it.key && <span className="ml-2 text-[#0F766E]">copied</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
