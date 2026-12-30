import type { RequirementItem } from "./schema";
import { findSpan } from "./offsetIndexer";

export interface GateStats {
  verifiedConfirmed: number;
  demotedCount: number;
  conflictCount: number;
}

/**
 * Deterministic Span Gate.
 *
 * For every requirement that claims `confirmed` status:
 *  - locate its `quote` in the source text (whitespace/emoji-normalized)
 *  - require a verbatim canonical match — a hallucinated or paraphrased quote
 *    can never produce a span, so it is demoted to `unclear`
 *  - a confirmed claim with NO quote at all is also demoted
 *
 * `conflict`, `missing`, and `unclear` items are left untouched (they make no
 * verified claim). Demotions always append a `gateNote` audit trail.
 */
export function applySpanGate(
  items: RequirementItem[],
  sourceText: string
): { items: RequirementItem[]; stats: GateStats } {
  let verifiedConfirmed = 0;
  let demotedCount = 0;
  let conflictCount = 0;

  const gated = items.map((item) => {
    if (item.verifiedStatus === "conflict") conflictCount++;

    if (item.verifiedStatus !== "confirmed") return item;

    // A confirmed claim MUST carry a quote that resolves to a real span.
    if (!item.quote) {
      demotedCount++;
      return {
        ...item,
        verifiedStatus: "unclear" as const,
        gateNote:
          "Auto-demoted: status was 'confirmed' but no source quote was provided. Nothing can be verified without a quoted span.",
      };
    }

    const match = findSpan(sourceText, item.quote);
    if (!match) {
      demotedCount++;
      return {
        ...item,
        verifiedStatus: "unclear" as const,
        spanStart: null,
        spanEnd: null,
        gateNote:
          "Auto-demoted: quoted span does not appear verbatim in the source text (hallucinated or paraphrased quote).",
      };
    }

    // matched — but is it truly verbatim or only whitespace-normalized?
    const note = match.verbatim
      ? undefined
      : "Span located via whitespace/emoji normalization; raw text differs slightly from the quote.";

    verifiedConfirmed++;
    return {
      ...item,
      spanStart: match.start,
      spanEnd: match.end,
      ...(note ? { gateNote: note } : {}),
    };
  });

  return {
    items: gated,
    stats: { verifiedConfirmed, demotedCount, conflictCount },
  };
}
