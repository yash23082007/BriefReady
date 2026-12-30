import { describe, it, expect } from "vitest";
import { fallbackAnalyze } from "../lib/fallbackAnalyzer";
import { RawAnalysis } from "../lib/schema";
import { findSpan } from "../lib/offsetIndexer";
import { PRESETS } from "../lib/presets";

describe("Fallback analyzer", () => {
  for (const preset of PRESETS) {
    it(`preset "${preset.id}" produces schema-valid output offline`, () => {
      const raw = fallbackAnalyze(preset.text);
      const parsed = RawAnalysis.safeParse(raw);
      expect(parsed.success).toBe(true);
      expect(raw.items.length).toBeGreaterThan(0);
      expect(raw.baselineExclusions.length).toBeGreaterThan(0);
    });

    it(`preset "${preset.id}" emits only verbatim quotes`, () => {
      const raw = fallbackAnalyze(preset.text);
      for (const item of raw.items) {
        if (item.quote === null) continue;
        expect(findSpan(preset.text, item.quote), `quote not found: ${item.quote}`).not.toBeNull();
      }
      for (const fork of raw.forks) {
        expect(findSpan(preset.text, fork.linkedQuote), `fork quote not found`).not.toBeNull();
      }
    });
  }

  it("detects the budget conflict in the dental preset", () => {
    const raw = fallbackAnalyze(PRESETS[0].text);
    expect(raw.items.some((i) => i.status === "conflict")).toBe(true);
    expect(raw.items.some((i) => i.ambiguityClass === "anaphoric")).toBe(true);
  });

  it("handles arbitrary pasted text without crashing", () => {
    const raw = fallbackAnalyze("???. !!! random text 12345");
    expect(RawAnalysis.safeParse(raw).success).toBe(true);
  });

  it("emits missing items when deadline/budget/SLA are absent", () => {
    const raw = fallbackAnalyze("Make me a website.");
    expect(raw.items.some((i) => i.status === "missing")).toBe(true);
  });
});
