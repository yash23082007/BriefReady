import { describe, it, expect } from "vitest";
import { compileBrief } from "../lib/earsCompiler";
import { applySpanGate } from "../lib/spanGate";
import type { AnalysisResult, RequirementItem, ScopeFork } from "../lib/schema";

function mkItem(partial: Partial<RequirementItem>): RequirementItem {
  const statement = partial.statement ?? "A requirement";
  return {
    id: partial.id ?? `i-${Math.random().toString(36).slice(2, 8)}`,
    category: "feature",
    originalStatus: "confirmed",
    verifiedStatus: "confirmed",
    statement,
    quote: null,
    spanStart: null,
    spanEnd: null,
    ambiguityClass: "none",
    ears: {
      pattern: "UBIQUITOUS",
      text: statement.replace(/[.。]+$/, ""),
      tbcFields: [],
    },
    ...partial,
  };
}

function mkFork(selected: ScopeFork["selected"] = "unselected"): ScopeFork {
  return {
    id: "f1",
    title: "Scope: MVP vs Full",
    linkedQuote: "modern website",
    impactScore: 9,
    optionA: {
      label: "Lean MVP",
      description: "core only",
      effort: "1x",
      deliverables: ["Core page"],
      excludedIfNotChosen: ["Full design system"],
      earsClause: "WHERE Lean MVP is selected, the system SHALL ship core pages only.",
    },
    optionB: {
      label: "Full System",
      description: "everything",
      effort: "3.5x",
      deliverables: ["Full feature set", "Design system"],
      excludedIfNotChosen: ["Native mobile app"],
      earsClause: "WHERE Full System is selected, the system SHALL include everything.",
    },
    selected,
  };
}

function mkResult(items: RequirementItem[], forks: ScopeFork[]): AnalysisResult {
  return {
    meta: {
      mode: "fallback",
      analyzedAt: new Date().toISOString(),
      totalItems: items.length,
      verifiedConfirmed: items.filter((i) => i.verifiedStatus === "confirmed").length,
      demotedCount: 0,
      conflictCount: items.filter((i) => i.verifiedStatus === "conflict").length,
    },
    items,
    forks,
    questions: [],
    baselineExclusions: ["Maintenance & SLA"],
  };
}

describe("EARS Compiler", () => {
  it("compiles confirmed items into EARS clauses with source quotes", () => {
    const src = "Patients should be able to book appointments.";
    const quote = "Patients should be able to book appointments";
    const { items } = applySpanGate(
      [mkItem({ statement: "Patients can book appointments.", quote })],
      src
    );
    const out = compileBrief(mkResult(items, []), {});
    expect(out.markdown).toContain("The system SHALL Patients can book appointments");
    expect(out.markdown).toContain(`Source: “${quote}”`);
  });

  it("preserves [TBC] markers for missing items and never invents values", () => {
    const item = mkItem({
      verifiedStatus: "missing",
      originalStatus: "missing",
      statement: "Project deadline is not specified.",
      ears: { pattern: "UBIQUITOUS", text: "meet deadline [TBC]", tbcFields: ["deadline"] },
    });
    const out = compileBrief(mkResult([item], []), {});
    expect(out.markdown).toContain("[TBC]");
    expect(out.markdown).toContain("To Be Confirmed");
    expect(out.tbcFields).toContain("deadline");
  });

  it("switches brief/checklist/shield deterministically on fork A vs B", () => {
    const forkA = mkFork("A");
    const forkB = mkFork("B");
    const base = mkResult([mkItem({})], []);

    const outA = compileBrief({ ...base, forks: [forkA] }, {});
    const outB = compileBrief({ ...base, forks: [forkB] }, {});

    expect(outA.markdown).toContain("Lean MVP");
    expect(outA.markdown).not.toContain("Full System is selected");
    expect(outB.markdown).toContain("Full System");
    expect(outA.checklist.map((c) => c.text)).toContain("Core page");
    expect(outB.checklist.map((c) => c.text)).toContain("Design system");
    // unchosen option's exclusions land in the shield
    expect(outA.notIncluded).toContain("Native mobile app");
    expect(outA.notIncluded).not.toContain("Full design system");
    expect(outB.notIncluded).toContain("Full design system");
    expect(outB.notIncluded).toContain("Maintenance & SLA");
  });

  it("unselected forks contribute exclusions for BOTH options", () => {
    const out = compileBrief(mkResult([], [mkFork("unselected")]), {});
    expect(out.notIncluded).toContain("Full design system");
    expect(out.markdown).not.toContain("WHERE Lean MVP is selected");
  });

  it("survives manual edits: edited statement flows into checklist + brief", () => {
    const edited = mkItem({
      id: "e1",
      statement: "User-edited requirement text",
      userEdited: true,
    });
    const out = compileBrief(mkResult([edited], []), { "item:e1": true });
    expect(out.checklist[0].text).toBe("User-edited requirement text");
    expect(out.markdown).toContain("User-edited requirement text");
  });

  it("custom fork answer compiles to an EARS clause", () => {
    const fork = { ...mkFork("custom"), customAnswer: "support both web and mobile" };
    const out = compileBrief(mkResult([], [fork]), {});
    expect(out.markdown).toContain("The system SHALL support both web and mobile");
  });

  it("preserves manual checklist text edits and custom deliverables across A/B fork switches", () => {
    const req = mkItem({ id: "r1", statement: "Booking flow" });
    const overrides = {
      edits: { "item:r1": "Booking flow with SMS reminder" },
      customItems: [{ id: "manual:1", text: "Client training PDF" }],
    };

    const outA = compileBrief(mkResult([req], [mkFork("A")]), { "manual:1": true }, overrides);
    const outB = compileBrief(mkResult([req], [mkFork("B")]), { "manual:1": true }, overrides);

    for (const out of [outA, outB]) {
      const editedEntry = out.checklist.find((c) => c.id === "item:r1");
      const customEntry = out.checklist.find((c) => c.id === "manual:1");
      expect(editedEntry?.text).toBe("Booking flow with SMS reminder");
      expect(editedEntry?.edited).toBe(true);
      expect(customEntry?.text).toBe("Client training PDF");
      expect(customEntry?.origin).toBe("manual");
      expect(customEntry?.checked).toBe(true);
    }
  });
});
