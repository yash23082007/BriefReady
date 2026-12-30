import type {
  AnalysisResult,
  ForkSelection,
  RequirementItem,
  ScopeFork,
} from "./schema";

export interface ChecklistEntry {
  id: string;
  text: string;
  checked: boolean;
  origin: "requirement" | "fork" | "baseline" | "manual";
  edited?: boolean;
}

export interface CustomChecklistItem {
  id: string;
  text: string;
}

export interface ChecklistOverrides {
  edits?: Record<string, string>;
  customItems?: CustomChecklistItem[];
}

export interface CompiledOutput {
  markdown: string;
  checklist: ChecklistEntry[];
  notIncluded: string[];
  tbcFields: string[];
}

const STATUS_LABEL: Record<string, string> = {
  confirmed: "Confirmed",
  unclear: "Unclear",
  missing: "Missing",
  conflict: "Conflict",
};

function formatEars(item: RequirementItem): string {
  const { pattern, text } = item.ears;
  switch (pattern) {
    case "WHEN":
      return `WHEN ${text}`;
    case "WHILE":
      return `WHILE ${text}`;
    case "WHERE":
      return `WHERE ${text}`;
    case "IF_THEN":
      return `IF ${text}`;
    case "UBIQUITOUS":
    default:
      return `The system SHALL ${text}`;
  }
}

/**
 * Deterministic recompiler.
 * Inputs: gated items (with user edits already applied), forks with their
 * selected option, baseline exclusions, and the user's checklist check-state.
 * Output: EARS markdown brief + deliverables checklist + Not-Included shield.
 * Runs in <10ms, pure client-side, zero network.
 */
export function compileBrief(
  result: Pick<AnalysisResult, "items" | "forks" | "baselineExclusions">,
  checkedState: Record<string, boolean>,
  checklistOverrides: ChecklistOverrides = {}
): CompiledOutput {
  const { items, forks, baselineExclusions } = result;
  const edits = checklistOverrides.edits ?? {};
  const customItems = checklistOverrides.customItems ?? [];

  const confirmed = items.filter((i) => i.verifiedStatus === "confirmed");
  const unclear = items.filter((i) => i.verifiedStatus === "unclear");
  const missing = items.filter((i) => i.verifiedStatus === "missing");
  const conflicts = items.filter((i) => i.verifiedStatus === "conflict");

  const notIncluded: string[] = [...baselineExclusions];
  const checklist: ChecklistEntry[] = [];
  const tbcFields = new Set<string>();

  // --- Fork resolution: chosen option deliverables in, unchosen out ---
  const forkSections: { title: string; clause: string }[] = [];
  for (const fork of forks) {
    const sel = fork.selected;
    if (sel === "A" || sel === "B") {
      const opt = sel === "A" ? fork.optionA : fork.optionB;
      const other = sel === "A" ? fork.optionB : fork.optionA;
      for (const d of opt.deliverables) {
        const entryId = `fork:${fork.id}:${sel}:${d}`;
        const editedText = edits[entryId];
        checklist.push({
          id: entryId,
          text: editedText !== undefined ? editedText : d,
          checked: checkedState[entryId] ?? false,
          origin: "fork",
          edited: editedText !== undefined,
        });
      }
      notIncluded.push(...other.excludedIfNotChosen);
      forkSections.push({
        title: `${fork.title} — Option ${sel}: ${opt.label}`,
        clause: opt.earsClause,
      });
    } else if (sel === "custom" && fork.customAnswer?.trim()) {
      forkSections.push({
        title: `${fork.title} — Custom`,
        clause: `The system SHALL ${fork.customAnswer.trim()}`,
      });
      notIncluded.push(
        ...fork.optionA.excludedIfNotChosen,
        ...fork.optionB.excludedIfNotChosen
      );
    } else {
      // unselected: nothing compiled, both options flagged as open
      notIncluded.push(
        ...fork.optionA.excludedIfNotChosen,
        ...fork.optionB.excludedIfNotChosen
      );
    }
  }

  // --- Checklist from confirmed items ---
  for (const item of confirmed) {
    const entryId = `item:${item.id}`;
    const editedText = edits[entryId];
    checklist.unshift({
      id: entryId,
      text: editedText !== undefined ? editedText : item.statement,
      checked: checkedState[entryId] ?? true,
      origin: "requirement",
      edited: editedText !== undefined || item.userEdited,
    });
  }

  // --- User-added manual checklist deliverables (survive all fork toggles) ---
  for (const custom of customItems) {
    const editedText = edits[custom.id];
    checklist.push({
      id: custom.id,
      text: editedText !== undefined ? editedText : custom.text,
      checked: checkedState[custom.id] ?? false,
      origin: "manual",
      edited: true,
    });
  }

  // --- EARS clauses ---
  const lines: string[] = [];
  lines.push("# Project Brief (EARS-compiled)");
  lines.push("");
  lines.push(
    `_Compiled deterministically from ${items.length} extracted items. ` +
      `Verified quotes are matched verbatim against the source request._`
  );
  lines.push("");

  if (confirmed.length > 0 || forkSections.length > 0) {
    lines.push("## Functional Requirements (EARS)");
    lines.push("");
    for (const item of confirmed) {
      const clause = formatEars(item);
      for (const f of item.ears.tbcFields) tbcFields.add(f);
      lines.push(`- ${clause}`);
      if (item.quote) lines.push(`  - _Source: “${item.quote}”_`);
    }
    for (const fs of forkSections) {
      lines.push(`- ${fs.clause}`);
      lines.push(`  - _Scope decision: ${fs.title}_`);
    }
    lines.push("");
  }

  if (missing.length > 0) {
    lines.push("## Missing / To Be Confirmed [TBC]");
    lines.push("");
    for (const item of missing) {
      lines.push(`- [TBC] ${item.statement}`);
      for (const f of item.ears.tbcFields) tbcFields.add(f);
    }
    lines.push("");
  }

  if (unclear.length > 0) {
    lines.push("## Unclear (Unverified Span)");
    lines.push("");
    for (const item of unclear) {
      const tag = item.gateNote ? ` — ${item.gateNote}` : "";
      lines.push(`- ${item.statement} _(${STATUS_LABEL[item.verifiedStatus]})${tag}_`);
    }
    lines.push("");
  }

  if (conflicts.length > 0) {
    lines.push("## Conflicts Requiring Client Decision");
    lines.push("");
    for (const item of conflicts) {
      lines.push(`- ${item.statement}`);
      if (item.quote) lines.push(`  - _Source: “${item.quote}”_`);
    }
    lines.push("");
  }

  // --- Not Included shield ---
  const dedup = [...new Set(notIncluded.filter(Boolean))];
  lines.push("## Not Included (Scope Shield)");
  lines.push("");
  if (dedup.length === 0) {
    lines.push("- _None declared._");
  } else {
    for (const ex of dedup) lines.push(`- ${ex}`);
  }
  lines.push("");

  if (tbcFields.size > 0) {
    lines.push("## Open [TBC] Fields");
    lines.push("");
    for (const f of tbcFields) lines.push(`- ${f}`);
    lines.push("");
  }

  return {
    markdown: lines.join("\n"),
    checklist,
    notIncluded: dedup,
    tbcFields: [...tbcFields],
  };
}

/** One-line audit stats used by the live audit strip. */
export function auditStats(result: AnalysisResult | null) {
  if (!result) return null;
  return result.meta;
}
