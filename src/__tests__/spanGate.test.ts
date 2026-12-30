import { describe, it, expect } from "vitest";
import { applySpanGate } from "../lib/spanGate";
import type { RequirementItem } from "../lib/schema";

function item(partial: Partial<RequirementItem>): RequirementItem {
  return {
    id: "i1",
    category: "feature",
    originalStatus: "confirmed",
    verifiedStatus: "confirmed",
    statement: "test",
    quote: null,
    spanStart: null,
    spanEnd: null,
    ambiguityClass: "none",
    ears: { pattern: "UBIQUITOUS", text: "test", tbcFields: [] },
    ...partial,
  };
}

describe("Span Gate", () => {
  it("keeps a confirmed item whose quote matches verbatim", () => {
    const src = "We need a website. Patients should book appointments.";
    const quote = "Patients should book appointments";
    const { items, stats } = applySpanGate(
      [item({ quote, statement: "booking" })],
      src
    );
    expect(items[0].verifiedStatus).toBe("confirmed");
    expect(items[0].spanStart).toBe(src.indexOf(quote));
    expect(items[0].spanEnd).toBe(src.indexOf(quote) + quote.length);
    expect(items[0].gateNote).toBeUndefined();
    expect(stats.verifiedConfirmed).toBe(1);
  });

  it("matches across whitespace/newline differences via normalization", () => {
    const src = "Line one here.\n\n   Patients  should   book\nappointments online.";
    const quote = "Patients should book appointments online";
    const { items } = applySpanGate([item({ quote })], src);
    expect(items[0].verifiedStatus).toBe("confirmed");
    expect(items[0].spanStart).not.toBeNull();
    expect(items[0].gateNote).toMatch(/normalization/i);
  });

  it("demotes a hallucinated quote to Unclear (Unverified Span)", () => {
    const src = "We need a simple website.";
    const { items, stats } = applySpanGate(
      [item({ quote: "Users shall pay via crypto in USD" })],
      src
    );
    expect(items[0].verifiedStatus).toBe("unclear");
    expect(items[0].spanStart).toBeNull();
    expect(items[0].gateNote).toMatch(/verbatim|hallucinated/i);
    expect(stats.demotedCount).toBe(1);
  });

  it("demotes a confirmed claim with no quote at all", () => {
    const { items } = applySpanGate([item({ quote: null })], "anything");
    expect(items[0].verifiedStatus).toBe("unclear");
    expect(items[0].gateNote).toMatch(/no source quote/i);
  });

  it("never demotes unclear/missing/conflict items", () => {
    const src = "text";
    const items = [
      item({ id: "a", verifiedStatus: "unclear", originalStatus: "unclear", quote: "zzz" }),
      item({ id: "b", verifiedStatus: "missing", originalStatus: "missing", quote: null }),
      item({ id: "c", verifiedStatus: "conflict", originalStatus: "conflict", quote: "zzz" }),
    ];
    const { items: out, stats } = applySpanGate(items, src);
    expect(out.map((i) => i.verifiedStatus)).toEqual([
      "unclear",
      "missing",
      "conflict",
    ]);
    expect(stats.conflictCount).toBe(1);
    expect(stats.demotedCount).toBe(0);
  });
});
