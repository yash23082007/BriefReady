/**
 * Local PII masking. Runs entirely client-side before text is sent to
 * /api/analyze. The token->value map stays in memory only; results are
 * restored after analysis so the UI always shows the original text.
 */

export interface MaskResult {
  masked: string;
  /** token (e.g. "[EMAIL_1]") -> original value */
  restore: Map<string, string>;
}

const PATTERNS: { re: RegExp; prefix: string }[] = [
  { re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, prefix: "EMAIL" },
  { re: /(?:\+?\d[\d\s().-]{7,}\d)/g, prefix: "PHONE" },
  { re: /https?:\/\/[^\s)"']+/g, prefix: "URL" },
  { re: /www\.[^\s)"']+/g, prefix: "URL" },
];

/** Conservative phone check: must contain at least 8 digits. */
function looksLikePhone(s: string): boolean {
  return (s.match(/\d/g) ?? []).length >= 8;
}

export function maskPii(text: string): MaskResult {
  const restore = new Map<string, string>();
  const counters: Record<string, number> = {};
  let masked = text;

  for (const { re, prefix } of PATTERNS) {
    masked = masked.replace(re, (m) => {
      if (prefix === "PHONE" && !looksLikePhone(m)) return m;
      counters[prefix] = (counters[prefix] ?? 0) + 1;
      const token = `[${prefix}_${counters[prefix]}]`;
      if (!restore.has(token)) restore.set(token, m);
      return token;
    });
  }

  return { masked, restore };
}

/** Replace tokens back with their original values (for display). */
export function unmaskPii(text: string, restore: Map<string, string>): string {
  let out = text;
  for (const [token, value] of restore) {
    out = out.split(token).join(value);
  }
  return out;
}
