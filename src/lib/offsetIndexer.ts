/**
 * Canonicalizes whitespace/newlines/emoji while keeping a map back to raw
 * character offsets in the original pasted text.
 */

const EMOJI_RE =
  /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}\u{20E3}\u{E0020}-\u{E007F}]/gu;
const WS_RE = /\s+/;

export interface CanonicalIndex {
  /** canonical (normalized) text */
  text: string;
  /** rawStart[i] = raw index in source where canonical char i begins */
  rawStart: number[];
  /** rawEnd[i] = raw index in source just past canonical char i */
  rawEnd: number[];
}

/**
 * Build a canonical view of `raw`:
 *  - collapses every whitespace run (spaces, tabs, newlines) to one space
 *  - drops emoji / ZWJ / variation-selector code points entirely
 * Every surviving canonical char records its raw offset range.
 */
export function buildCanonicalIndex(raw: string): CanonicalIndex {
  const chars: string[] = [];
  const rawStart: number[] = [];
  const rawEnd: number[] = [];

  let i = 0;
  let pendingSpaceFrom = -1;

  const flushSpace = () => {
    if (pendingSpaceFrom >= 0) {
      chars.push(" ");
      rawStart.push(pendingSpaceFrom);
      rawEnd.push(i);
      pendingSpaceFrom = -1;
    }
  };

  while (i < raw.length) {
    const ch = raw[i];

    // emoji / invisible joiners -> dropped from canonical view
    if (EMOJI_RE.test(ch)) {
      i += ch.length;
      continue;
    }

    if (WS_RE.test(ch)) {
      if (pendingSpaceFrom < 0) pendingSpaceFrom = i;
      i += ch.length;
      continue;
    }

    flushSpace();
    chars.push(ch);
    rawStart.push(i);
    rawEnd.push(i + ch.length);
    i += ch.length;
  }
  // trailing whitespace produces no canonical char

  return { text: chars.join(""), rawStart, rawEnd };
}

export function canonicalize(s: string): string {
  return buildCanonicalIndex(s).text;
}

export interface SpanMatch {
  /** raw offset where the matched quote begins */
  start: number;
  /** raw offset just past the end of the matched quote */
  end: number;
  /** true if the raw substring equals the quote verbatim (no normalization needed) */
  verbatim: boolean;
}

/**
 * Locate `quote` inside `source`.
 * Strategy: canonicalize both; find the canonical quote as a substring of the
 * canonical source; map back to raw offsets.
 * Returns null when the quote cannot be found even after normalization.
 */
export function findSpan(source: string, quote: string): SpanMatch | null {
  if (!quote) return null;
  const src = buildCanonicalIndex(source);
  const q = canonicalize(quote).trim();
  if (!q) return null;

  const idx = src.text.indexOf(q);
  if (idx === -1) return null;

  const start = src.rawStart[idx];
  const end = src.rawEnd[idx + q.length - 1];
  const verbatim = source.slice(start, end) === quote;
  return { start, end, verbatim };
}
