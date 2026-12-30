import type {
  AmbiguityClass,
  RawAnalysis,
  RawFork,
  RawQuestion,
  RawRequirement,
  RequirementCategory,
  RequirementStatus,
} from "./schema";

/**
 * Deterministic, rule-based analyzer.
 *
 * Used when GEMINI_API_KEY is absent, the API errors, times out, or returns
 * invalid JSON. Understands English + common Hinglish vague phrasing.
 *
 * Every `quote` emitted here is a VERBATIM substring of the input sentence,
 * so the Span Gate can always locate it.
 */

const VAGUE_TERMS = [
  "modern", "simple", "quickly", "quick", "great", "nice", "good", "fast",
  "soon", "asap", "urgent", "reasonable", "reasonable rakhna", "jaldi",
  "jaisa", "best", "seamless", "robust", "user-friendly", "beautiful",
  "sleek", "intuitive", "cutting-edge", "smooth", "premium", "world-class",
  "latest", "state-of-the-art", "awesome", "amazing", "professional",
  "efficient", "elegant", "clean", "minimal", "easy", "better", "smart",
];

const SCOPE_TERMS = [
  "everything", "etc", "and more", "all the", "full system", "works great",
  "existing stuff", "integrates", "connects with", "handles everything",
  "sab handle", "sab kuch", "complete solution",
];

const ANAPHORA_TERMS = [
  "existing stuff", "the same", "that thing", "it should", "waisa hi",
  "jaisa pehle", "connects with our", "integrates with our",
];

const DATE_RE =
  /(\b\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{4}\b)|\b\d{4}-\d{2}-\d{2}\b|\bnext (week|month|quarter)\b|\btomorrow\b|\bby (eod|end of|next)/i;
const CONCRETE_DATE_RE =
  /(\b\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{4}\b)|\b\d{4}-\d{2}-\d{2}\b/i;

const BUDGET_RE = /budget|cost|price|pricing|₹|\$\s?\d|\d+\s?(k|lakh|lac|thousand)\b/i;
const MONEY_NUM_RE = /\d+(\.\d+)?\s?(k|lakh|lac|thousand|crore)?/gi;

const PAYMENT_RE = /payment|pay\b|checkout|upi|card|gateway|billing|invoice/i;
const RESPONSIBILITY_RE =
  /(our team|we will|i will|admin|manager|client|vendor|supplier|owner)[\w\s]{0,30}(suppl\w+|provid\w+|handl\w+|manag\w+|upload\w+|share\w+|deliver\w+|send\w+|giv\w+)/i;
const OWNERSHIP_GAP_RE = /\b(someone|anyone|people|they|staff)\s+(should|will|can|needs? to)\b/i;
const PERFORMANCE_RE = /sla|uptime|performance|speed|load time|seo|security|backup/i;
const ANALYTICS_RE = /analytic|metric|track|conversion|goal|kpi/i;
const TECH_RE =
  /website|web app|app\b|site|page|portal|dashboard|form|booking|schedule|register|login|signup|payment|mobile|desktop|responsive|domain|host|vercel|database|api|admin|cms|e-?commerce|marketplace|landing/i;

interface DraftItem {
  category: RequirementCategory;
  status: RequirementStatus;
  statement: string;
  quote: string | null;
  ambiguityClass: AmbiguityClass;
}

const HAS_LETTER_RE = /[A-Za-z\u0900-\u097F]/;

/**
 * Split raw text into analyzable clauses.
 *  - sentences split on . ! ? newline
 *  - parenthesized groups stay atomic (", " inside "(...)" is not a boundary)
 *  - remaining text splits on commas and Hinglish/English conjunctions
 * Every returned clause is a VERBATIM substring of the input (trimmed edges).
 */
function splitSentences(text: string): string[] {
  const sentences = text
    .split(/(?<=[.!?।])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);

  const clauses: string[] = [];
  for (const sentence of sentences) {
    // Budget sentences with multiple figures ("25k, maybe 40k") must stay
    // whole — splitting on the comma would hide the conflict.
    const moneyCount = (sentence.match(MONEY_NUM_RE) ?? []).filter((m) =>
      /\d/.test(m)
    ).length;
    if (BUDGET_RE.test(sentence) && moneyCount >= 2) {
      clauses.push(sentence);
      continue;
    }
    // isolate parenthesized groups
    const segments: { text: string; isParen: boolean }[] = [];
    const re = /\([^)]*\)/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(sentence)) !== null) {
      if (m.index > last) segments.push({ text: sentence.slice(last, m.index), isParen: false });
      segments.push({ text: m[0], isParen: true });
      last = m.index + m[0].length;
    }
    if (last < sentence.length) segments.push({ text: sentence.slice(last), isParen: false });

    // Responsibility sentences contain comma-separated asset/owner lists
    // ("all copy, logo SVG, and speaker photos") — don't split those on
    // commas, only on explicit conjunctions.
    const isResponsibility = RESPONSIBILITY_RE.test(sentence);
    const clauseRe = isResponsibility
      ? /\s+aur\s+|\s+but\s+|\s+lekin\s+/i
      : /[,،]|\s+aur\s+|\s+but\s+|\s+lekin\s+/i;

    for (const seg of segments) {
      if (seg.isParen) {
        const t = seg.text.trim();
        if (t.length > 3) clauses.push(t);
        continue;
      }
      for (const part of seg.text.split(clauseRe)) {
        const t = part.trim();
        if (t.length > 3 && HAS_LETTER_RE.test(t)) clauses.push(t);
      }
    }
  }
  return clauses;
}

function cleanStatement(sentence: string): string {
  return sentence
    .replace(/[.!?।]+$/, "")
    .replace(/^(we need|we want|please|can you|could you|i need|i want|and|aur|but)\s+/i, "")
    .trim();
}

function countMoneyNumbers(sentence: string): number {
  const matches = sentence.match(MONEY_NUM_RE) ?? [];
  return matches.filter((m) => /\d/.test(m)).length;
}

function analyzeSentence(sentence: string): DraftItem[] {
  const lower = sentence.toLowerCase();
  const hasVague = VAGUE_TERMS.some((t) => lower.includes(t));
  const hasScopeVague = SCOPE_TERMS.some((t) => lower.includes(t));
  const hasAnaphora = ANAPHORA_TERMS.some((t) => lower.includes(t));
  const stmt = cleanStatement(sentence);
  const quote = sentence;
  const items: DraftItem[] = [];

  // --- Budget / cost ---
  if (BUDGET_RE.test(sentence)) {
    const moneyCount = countMoneyNumbers(sentence);
    const hasConflictCue = /maybe|around|or so|if needed|till|upto|up to|depending/i.test(
      sentence
    );
    if (moneyCount >= 2 || (hasVague && hasConflictCue && moneyCount >= 1)) {
      items.push({
        category: "constraint",
        status: "conflict",
        statement: `Budget is ambiguous: ${stmt}. Two or more figures/ranges were implied — a single ceiling must be fixed.`,
        quote,
        ambiguityClass: "budget_conflict",
      });
    } else if (hasVague || !/\d/.test(sentence)) {
      items.push({
        category: "constraint",
        status: "unclear",
        statement: `Budget ceiling not specified precisely: ${stmt}.`,
        quote,
        ambiguityClass: "missing_threshold",
      });
    } else {
      items.push({
        category: "constraint",
        status: "confirmed",
        statement: `Budget constraint: ${stmt}.`,
        quote,
        ambiguityClass: "none",
      });
    }
  }

  // --- Timeline / dates ---
  if (
    DATE_RE.test(sentence) ||
    /\b(deadline|timeline|by next|jaldi|quickly|hurry|hasty|rush|asap|urgent)\b/i.test(sentence)
  ) {
    if (CONCRETE_DATE_RE.test(sentence)) {
      items.push({
        category: "date",
        status: "confirmed",
        statement: `Schedule: ${stmt}.`,
        quote,
        ambiguityClass: "none",
      });
    } else {
      items.push({
        category: "date",
        status: "unclear",
        statement: `Timeline is vague: "${stmt}". A concrete deadline is needed.`,
        quote,
        ambiguityClass: "missing_threshold",
      });
    }
  }

  // --- Responsibility / ownership ---
  if (RESPONSIBILITY_RE.test(sentence)) {
    items.push({
      category: "responsibility",
      status: "confirmed",
      statement: `Responsibility: ${stmt}.`,
      quote,
      ambiguityClass: "none",
    });
  } else if (OWNERSHIP_GAP_RE.test(sentence)) {
    items.push({
      category: "responsibility",
      status: "unclear",
      statement: `Ownership unclear: ${stmt}. An accountable owner must be named.`,
      quote,
      ambiguityClass: "ownership_gap",
    });
  }

  // --- Anaphora / references to unspecified things ---
  if (hasAnaphora) {
    items.push({
      category: "feature",
      status: "unclear",
      statement: `Unspecified reference: ${stmt}. The antecedent is never defined in the request.`,
      quote,
      ambiguityClass: "anaphoric",
    });
  }

  // --- Scope ambiguity ---
  if (hasScopeVague) {
    items.push({
      category: "feature",
      status: "unclear",
      statement: `Scope ambiguity: ${stmt}. Boundary of "everything/all" is undefined.`,
      quote,
      ambiguityClass: "scope_ambiguity",
    });
  }

  // --- A sentence can carry a concrete technical requirement alongside
  //     budget/date/responsibility clauses (e.g. "...app... jaldi chahiye"). ---
  const isNegation = /\b(no |not |without|exclude|never|must|only|required)\b/i.test(sentence);
  const hasConfirmedContent = items.some(
    (i) =>
      i.status === "confirmed" &&
      (i.category === "feature" ||
        i.category === "deliverable" ||
        i.category === "constraint" ||
        i.category === "responsibility")
  );
  if (
    !hasVague &&
    !hasConfirmedContent &&
    (TECH_RE.test(sentence) || /\b(can|should|must|need to|able to|bana do|kar sakein|chahiye)\b/i.test(sentence))
  ) {
    const cat: RequirementCategory = isNegation
      ? "constraint"
      : /\b(book|order|register|sign ?up|login|logout|upload|submit|track)\b|pay/i.test(lower)
        ? "feature"
        : "deliverable";
    items.push({
      category: cat,
      status: "confirmed",
      statement: `${stmt}.`,
      quote,
      ambiguityClass: "none",
    });
  }

  // --- Vague quality terms (only when nothing concrete was found) ---
  if (items.length === 0 && hasVague) {
    items.push({
      category: TECH_RE.test(sentence) ? "feature" : "deliverable",
      status: "unclear",
      statement: `Vague requirement: ${stmt}. "Modern/simple/great" has no measurable criterion.`,
      quote,
      ambiguityClass: "lexical_vague",
    });
  }

  // --- Unmatched fragment ---
  if (items.length === 0) {
    items.push({
      category: "deliverable",
      status: "unclear",
      statement: `Unclear request fragment: ${stmt}.`,
      quote,
      ambiguityClass: "lexical_vague",
    });
  }

  return items;
}

function buildMissingItems(drafts: DraftItem[]): DraftItem[] {
  const missing: DraftItem[] = [];
  const has = (re: RegExp) => drafts.some((d) => re.test(d.statement));
  const sawDate = drafts.some((d) => d.category === "date");
  const sawBudget = drafts.some((d) => /budget/i.test(d.statement));

  if (!sawDate) {
    missing.push({
      category: "date",
      status: "missing",
      statement: "Project deadline / go-live date is not specified anywhere in the request.",
      quote: null,
      ambiguityClass: "missing_threshold",
    });
  }
  if (!sawBudget) {
    missing.push({
      category: "constraint",
      status: "missing",
      statement: "Budget ceiling is not specified anywhere in the request.",
      quote: null,
      ambiguityClass: "missing_threshold",
    });
  }
  if (!has(PERFORMANCE_RE)) {
    missing.push({
      category: "constraint",
      status: "missing",
      statement: "Performance, uptime or SLA target is not specified.",
      quote: null,
      ambiguityClass: "missing_threshold",
    });
  }
  if (!has(ANALYTICS_RE)) {
    missing.push({
      category: "feature",
      status: "missing",
      statement: "Analytics / success metrics are not specified.",
      quote: null,
      ambiguityClass: "missing_threshold",
    });
  }
  return missing;
}

function makeForks(drafts: DraftItem[]): RawFork[] {
  const forks: RawFork[] = [];
  const vagueScope = drafts.find(
    (d) => d.quote && (d.ambiguityClass === "scope_ambiguity" || d.ambiguityClass === "lexical_vague") && /site|app|web|page|platform/i.test(d.statement)
  );
  const vagueTimeline = drafts.find(
    (d) => d.category === "date" && d.status === "unclear"
  );
  const hasPayment = drafts.some((d) => PAYMENT_RE.test(d.statement));

  if (vagueScope) {
    forks.push({
      id: "fork-scope",
      title: "Project Scope: Lean MVP vs Full System",
      linkedQuote: vagueScope.quote!,
      impactScore: 9,
      optionA: {
        label: "Lean MVP",
        description: "Core pages + essential features only; single device focus; static-first architecture.",
        effort: "1x",
        deliverables: ["Core pages/screens", "Essential user flow only", "Basic responsive layout"],
        excludedIfNotChosen: ["Full design system", "Advanced animations", "Multi-role dashboards"],
        earsClause: "WHERE the Lean MVP scope is selected, the system SHALL deliver only the core user flow with static-first pages.",
      },
      optionB: {
        label: "Full System",
        description: "Complete feature set, polished design system, multi-role support, integrations.",
        effort: "3.5x",
        deliverables: ["Full feature set", "Design system + animations", "Multi-role dashboards", "Third-party integrations"],
        excludedIfNotChosen: [],
        earsClause: "WHERE the Full System scope is selected, the system SHALL include the complete feature set with a full design system and integrations.",
      },
    });
  }

  if (vagueTimeline) {
    forks.push({
      id: "fork-timeline",
      title: "Delivery Timeline: Phased vs Fixed Date",
      linkedQuote: vagueTimeline.quote!,
      impactScore: 7,
      optionA: {
        label: "Phased Delivery",
        description: "Ship MVP first, iterate in phases; deadline set after scope is frozen.",
        effort: "1x",
        deliverables: ["Phase 1 MVP release", "Phase 2 enhancement release"],
        excludedIfNotChosen: ["Single big-bang launch"],
        earsClause: "WHEN phased delivery is selected, the system SHALL be released in at least two milestones.",
      },
      optionB: {
        label: "Fixed Date Launch",
        description: "Hard launch date; scope is cut to fit the date.",
        effort: "1.4x",
        deliverables: ["Fixed-date launch plan", "Scope-cut contingency list"],
        excludedIfNotChosen: ["Phased rollout"],
        earsClause: "WHEN a fixed launch date is selected, the system SHALL launch on the agreed date with a reduced scope.",
      },
    });
  }

  if (hasPayment) {
    forks.push({
      id: "fork-payment",
      title: "Payments: Gateway vs Manual",
      linkedQuote: drafts.find((d) => d.quote && PAYMENT_RE.test(d.quote))?.quote ?? "",
      impactScore: 6,
      optionA: {
        label: "Manual / UPI",
        description: "Customer pays via UPI/bank transfer; admin confirms manually. No gateway fees.",
        effort: "1x",
        deliverables: ["UPI/bank details display", "Manual payment confirmation by admin"],
        excludedIfNotChosen: ["Payment gateway integration", "Automated refunds"],
        earsClause: "WHERE manual payments are selected, the system SHALL display UPI/bank details and let admin mark orders paid.",
      },
      optionB: {
        label: "Payment Gateway",
        description: "Razorpay/Stripe integration with cards, UPI, refunds, webhooks.",
        effort: "2.2x",
        deliverables: ["Gateway checkout", "Webhook order reconciliation", "Refund handling"],
        excludedIfNotChosen: [],
        earsClause: "WHERE a payment gateway is selected, the system SHALL process payments via a PCI-compliant gateway with webhook reconciliation.",
      },
    });
  }

  return forks.slice(0, 3);
}

function makeQuestions(drafts: DraftItem[], forks: RawFork[]): RawQuestion[] {
  const questions: RawQuestion[] = [];
  let n = 0;

  for (const fork of [...forks].sort((a, b) => b.impactScore - a.impactScore)) {
    if (questions.length >= 5) break;
    n++;
    questions.push({
      id: `q-${n}`,
      priority: Math.min(5, Math.max(1, Math.round(fork.impactScore / 2))) as 1 | 2 | 3 | 4 | 5,
      text: `${fork.title}: should we proceed with "${fork.optionA.label}" or "${fork.optionB.label}"?`,
      linkedForkId: fork.id,
      reason: `High rework risk (impact ${fork.impactScore}/10) — the source text is ambiguous here.`,
    });
  }

  const unclearHigh = drafts
    .filter((d) => d.status === "unclear" && d.ambiguityClass !== "lexical_vague")
    .slice(0, 5 - questions.length);
  for (const d of unclearHigh) {
    n++;
    questions.push({
      id: `q-${n}`,
      priority: 3,
      text: `Please clarify: ${d.statement}`,
      reason: `Unverified span — the request does not define this concretely.`,
    });
  }

  return questions.slice(0, 5);
}

const BASELINE_EXCLUSIONS = [
  "Post-launch maintenance, hosting renewals & SLA support",
  "Content writing, copywriting & translation services",
  "Stock imagery, video production & photography",
  "App store deployment, compliance & certification",
  "Paid third-party subscriptions (APIs, SMS, email services beyond free tiers)",
];

export function fallbackAnalyze(text: string): RawAnalysis {
  const sentences = splitSentences(text);
  const drafts: DraftItem[] = [];
  for (const s of sentences) {
    drafts.push(...analyzeSentence(s));
  }
  drafts.push(...buildMissingItems(drafts));

  const forks = makeForks(drafts);
  const questions = makeQuestions(drafts, forks);

  const items: RawRequirement[] = drafts.map((d, i) => ({
    id: `item-${i + 1}`,
    category: d.category,
    status: d.status,
    statement: d.statement,
    quote: d.quote,
    ambiguityClass: d.ambiguityClass,
  }));

  return {
    items,
    forks,
    questions,
    baselineExclusions: BASELINE_EXCLUSIONS,
  };
}
