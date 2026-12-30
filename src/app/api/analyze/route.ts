import { NextRequest, NextResponse } from "next/server";
import { RawAnalysis } from "@/lib/schema";
import { fallbackAnalyze } from "@/lib/fallbackAnalyzer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GEMINI_URL = (model: string) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

const SYSTEM_PROMPT = `You are a requirements analyst. The user pastes ONE vague project request (possibly Hinglish / code-mixed). Extract structured requirements.

RULES:
- For EVERY item, "quote" MUST be a VERBATIM substring copied character-for-character from the source text. Never paraphrase inside quote. Use null only when the item is inferred/missing (status "missing").
- status "confirmed" ONLY when the quote literally supports the statement. Use "unclear" for vague words (modern, simple, quickly, jaisa, jaldi, reasonable, great), undefined references ("existing stuff", "it"), missing numbers/dates/owners. Use "conflict" when the text gives contradictory values (e.g. "25k, maybe 40k"). Use "missing" for dimensions absent entirely (deadline, budget, SLA, analytics) — invent up to 4 missing items.
- ambiguityClass: none | lexical_vague | scope_ambiguity | anaphoric | missing_threshold | budget_conflict | timeline_conflict | ownership_gap.
- category: deliverable | feature | constraint | date | responsibility.
- forks: for each major ambiguity emit a scope fork {id,title,linkedQuote,impactScore 1-10,optionA,optionB}. optionA = "Lean MVP", optionB = "Full System". Each option: label, description, effort (e.g. "1x" / "3.5x"), deliverables[], excludedIfNotChosen[], earsClause (a full EARS sentence).
- questions: max 5 client questions, priority 1-5 (1 = highest rework risk), each with reason; link linkedForkId when applicable.
- baselineExclusions: things typically NOT included (maintenance, content, stock media, app-store compliance, paid subscriptions).
- statement: one clear English sentence describing the requirement.

Return ONLY JSON matching the schema.`;

const FORK_OPTION_SCHEMA = {
  type: "OBJECT",
  properties: {
    label: { type: "STRING" },
    description: { type: "STRING" },
    effort: { type: "STRING" },
    deliverables: { type: "ARRAY", items: { type: "STRING" } },
    excludedIfNotChosen: { type: "ARRAY", items: { type: "STRING" } },
    earsClause: { type: "STRING" },
  },
  required: [
    "label",
    "description",
    "effort",
    "deliverables",
    "excludedIfNotChosen",
    "earsClause",
  ],
};

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          id: { type: "STRING" },
          category: {
            type: "STRING",
            enum: ["deliverable", "feature", "constraint", "date", "responsibility"],
          },
          status: {
            type: "STRING",
            enum: ["confirmed", "unclear", "missing", "conflict"],
          },
          statement: { type: "STRING" },
          quote: { type: "STRING", nullable: true },
          ambiguityClass: {
            type: "STRING",
            enum: [
              "none",
              "lexical_vague",
              "scope_ambiguity",
              "anaphoric",
              "missing_threshold",
              "budget_conflict",
              "timeline_conflict",
              "ownership_gap",
            ],
          },
        },
        required: ["id", "category", "status", "statement", "quote", "ambiguityClass"],
      },
    },
    forks: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          id: { type: "STRING" },
          title: { type: "STRING" },
          linkedQuote: { type: "STRING" },
          impactScore: { type: "NUMBER" },
          optionA: FORK_OPTION_SCHEMA,
          optionB: FORK_OPTION_SCHEMA,
        },
        required: ["id", "title", "linkedQuote", "impactScore", "optionA", "optionB"],
      },
    },
    questions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          id: { type: "STRING" },
          priority: { type: "NUMBER" },
          text: { type: "STRING" },
          linkedForkId: { type: "STRING" },
          reason: { type: "STRING" },
        },
        required: ["id", "priority", "text", "reason"],
      },
    },
    baselineExclusions: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["items", "forks", "questions", "baselineExclusions"],
};

async function callGemini(text: string): Promise<unknown | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetch(GEMINI_URL(model), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      signal: ctrl.signal,
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: "user", parts: [{ text }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA,
          temperature: 0.2,
        },
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const content = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof content !== "string") return null;
    return JSON.parse(content);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: NextRequest) {
  let text = "";
  let forceFallback = false;
  try {
    const body = await req.json();
    text = typeof body?.text === "string" ? body.text : "";
    forceFallback = body?.forceFallback === true;
  } catch {
    /* fallthrough */
  }
  const trimmed = text.trim();
  if (!trimmed) {
    return NextResponse.json({ error: "Empty request text" }, { status: 400 });
  }
  if (trimmed.length < 10) {
    return NextResponse.json(
      { error: "Please paste at least 10 characters so there is enough context to analyze." },
      { status: 400 }
    );
  }

  if (!forceFallback) {
    const llmJson = await callGemini(trimmed);
    const parsed = RawAnalysis.safeParse(llmJson);

    if (parsed.success) {
      return NextResponse.json({ analysis: parsed.data, mode: "llm" as const });
    }
  }

  // Deterministic fallback: forced, no key, timeout, HTTP error, or invalid JSON.
  const fallback = fallbackAnalyze(trimmed);
  // Validate our own fallback too — it must always be schema-clean.
  const checked = RawAnalysis.safeParse(fallback);
  if (!checked.success) {
    return NextResponse.json(
      { error: "Analysis failed", detail: checked.error.message },
      { status: 500 }
    );
  }
  return NextResponse.json({ analysis: checked.data, mode: "fallback" as const });
}
