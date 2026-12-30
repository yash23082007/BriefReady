const KEY = "briefready:draft:v1";

export interface StoredDraft {
  sourceText: string;
  savedAt: string;
  /** serialized AnalysisResult or null */
  analysis: unknown;
  checkedState: Record<string, boolean>;
  checklistEdits?: Record<string, string>;
  customChecklistItems?: { id: string; text: string }[];
  briefOverride: string | null;
}

export function loadDraft(): StoredDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraft;
    if (typeof parsed.sourceText !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveDraft(draft: StoredDraft): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(draft));
  } catch {
    // storage full / private mode — fail silently, draft lives in memory
  }
}

export function clearDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* noop */
  }
}
