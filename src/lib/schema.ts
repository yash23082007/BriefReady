import { z } from "zod";

export const RequirementCategory = z.enum([
  "deliverable",
  "feature",
  "constraint",
  "date",
  "responsibility",
]);
export type RequirementCategory = z.infer<typeof RequirementCategory>;

export const RequirementStatus = z.enum([
  "confirmed",
  "unclear",
  "missing",
  "conflict",
]);
export type RequirementStatus = z.infer<typeof RequirementStatus>;

export const AmbiguityClass = z.enum([
  "none",
  "lexical_vague",
  "scope_ambiguity",
  "anaphoric",
  "missing_threshold",
  "budget_conflict",
  "timeline_conflict",
  "ownership_gap",
]);
export type AmbiguityClass = z.infer<typeof AmbiguityClass>;

export const EarsPattern = z.enum([
  "WHEN",
  "WHILE",
  "WHERE",
  "IF_THEN",
  "UBIQUITOUS",
]);
export type EarsPattern = z.infer<typeof EarsPattern>;

export const EarsClause = z.object({
  pattern: EarsPattern,
  text: z.string(),
  tbcFields: z.array(z.string()).default([]),
});
export type EarsClause = z.infer<typeof EarsClause>;

export const RequirementItem = z.object({
  id: z.string(),
  category: RequirementCategory,
  originalStatus: RequirementStatus,
  verifiedStatus: RequirementStatus,
  statement: z.string(),
  quote: z.string().nullable(),
  spanStart: z.number().nullable(),
  spanEnd: z.number().nullable(),
  ambiguityClass: AmbiguityClass,
  ears: EarsClause,
  gateNote: z.string().optional(),
  userEdited: z.boolean().optional(),
});
export type RequirementItem = z.infer<typeof RequirementItem>;

export const ForkOption = z.object({
  label: z.string(),
  description: z.string(),
  effort: z.string(),
  deliverables: z.array(z.string()),
  excludedIfNotChosen: z.array(z.string()),
  earsClause: z.string(),
});
export type ForkOption = z.infer<typeof ForkOption>;

export const ForkSelection = z.enum(["unselected", "A", "B", "custom"]);
export type ForkSelection = z.infer<typeof ForkSelection>;

export const ScopeFork = z.object({
  id: z.string(),
  title: z.string(),
  linkedQuote: z.string(),
  impactScore: z.number().min(1).max(10),
  optionA: ForkOption,
  optionB: ForkOption,
  selected: ForkSelection,
  customAnswer: z.string().optional(),
});
export type ScopeFork = z.infer<typeof ScopeFork>;

export const ClientQuestion = z.object({
  id: z.string(),
  priority: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
  ]),
  text: z.string(),
  linkedForkId: z.string().optional(),
  reason: z.string(),
});
export type ClientQuestion = z.infer<typeof ClientQuestion>;

export const AnalysisResult = z.object({
  meta: z.object({
    mode: z.enum(["llm", "fallback"]),
    analyzedAt: z.string(),
    totalItems: z.number(),
    verifiedConfirmed: z.number(),
    demotedCount: z.number(),
    conflictCount: z.number(),
  }),
  items: z.array(RequirementItem),
  forks: z.array(ScopeFork),
  questions: z.array(ClientQuestion),
  baselineExclusions: z.array(z.string()),
});
export type AnalysisResult = z.infer<typeof AnalysisResult>;

/* ---------- Wire format returned by /api/analyze (pre-gate) ---------- */

export const RawRequirement = z.object({
  id: z.string(),
  category: RequirementCategory,
  status: RequirementStatus,
  statement: z.string(),
  quote: z.string().nullable(),
  ambiguityClass: AmbiguityClass,
});
export type RawRequirement = z.infer<typeof RawRequirement>;

export const RawFork = z.object({
  id: z.string(),
  title: z.string(),
  linkedQuote: z.string(),
  impactScore: z.number().min(1).max(10),
  optionA: ForkOption,
  optionB: ForkOption,
});
export type RawFork = z.infer<typeof RawFork>;

export const RawQuestion = z.object({
  id: z.string(),
  priority: ClientQuestion.shape.priority,
  text: z.string(),
  linkedForkId: z.string().optional(),
  reason: z.string(),
});
export type RawQuestion = z.infer<typeof RawQuestion>;

export const RawAnalysis = z.object({
  items: z.array(RawRequirement),
  forks: z.array(RawFork),
  questions: z.array(RawQuestion),
  baselineExclusions: z.array(z.string()),
});
export type RawAnalysis = z.infer<typeof RawAnalysis>;
