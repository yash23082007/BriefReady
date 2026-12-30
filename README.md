# BriefReady — EARS-Grounded Brief Review & Scope Forking

**By Team ForkGuard** · **Live Demo:** https://briefready-ten-khaki.vercel.app/

Paste ONE vague project request (chat/email blob, English or Hinglish) and get a
quote-verified, editable draft brief in EARS syntax — with interactive
A-vs-B scope forks that recompile everything live, client-side, with zero extra
LLM calls.

Zero login. Zero database. Zero server-side storage of client text. Drafts live
only in `localStorage`.

---

## Architecture

```
┌────────────────────────────── Browser (pure client-side) ──────────────────────────────┐
│                                                                                       │
│  SourcePane (left)                      ReviewPane (right)                            │
│  ┌───────────────────────┐             ┌───────────────────────────────────────────┐  │
│  │ raw request text      │             │ Tabs: Review | Forks | Brief | Checklist | │  │
│  │ highlight overlay     │  spans/     │        Questions                            │  │
│  │ (char offsets)        │◄───────────►│                                             │  │
│  └───────────┬───────────┘             │  spanGate ──► verifiedStatus per item       │  │
│              │                         │  earsCompiler ──► markdown + checklist     │  │
│              │ POST {text} (masked     │     + Not-Included shield  (<10ms, local)   │  │
│              │  if PII toggle on)      │                                             │  │
│              ▼                         └───────────────────────────────────────────┘  │
│  ┌─────────────────────────────────────────────────────────────────────────────┐     │
│  │ localStorage: { sourceText, analysis, checkedState, briefOverride }          │     │
│  └─────────────────────────────────────────────────────────────────────────────┘     │
└──────────────────────────────────┬────────────────────────────────────────────────────┘
                                   │ one stateless call
                                   ▼
                    ┌──────────────────────────────┐
                    │ POST /api/analyze            │
                    │  Gemini REST (fetch)         │
                    │  10s timeout → Zod parse     │
                    │  invalid/missing → fallback  │
                    └──────────────┬───────────────┘
                                   │ RawAnalysis JSON
                                   ▼
                    ┌──────────────────────────────┐
                    │ src/lib/fallbackAnalyzer.ts  │
                    │ rule-based TS engine         │
                    │ (EN + Hinglish, conflicts,   │
                    │  forks, missing items)       │
                    └──────────────────────────────┘
```

### The three determinism guarantees

1. **Span Gate** (`src/lib/spanGate.ts` + `src/lib/offsetIndexer.ts`) — a
   requirement can only be `Confirmed` if its `quote` resolves to a real span in
   the source via whitespace/emoji-normalized verbatim matching. Hallucinated or
   paraphrased quotes are auto-demoted to `Unclear (Unverified Span)` with a
   `gateNote` audit trail.
2. **EARS Compiler** (`src/lib/earsCompiler.ts`) — pure TypeScript. Confirmed +
   fork-selected requirements compile to `WHEN / WHILE / WHERE / IF…THEN /
   UBIQUITOUS` clauses. Every missing trigger/threshold/owner/SLA stays an
   explicit `[TBC]` token — nothing is invented.
3. **Scope Forks** — clicking A, B, or Custom rewrites the brief, checklist and
   Not-Included shield deterministically. Manual inline edits (item statements,
   checklist checks, brief text) are preserved because compilation is a pure
   function of `(items, forks, checkedState)`.

---

## Local setup

```bash
npm install
cp .env.example .env.local   # optional — only needed for LLM mode
npm run dev                  # http://localhost:3000
```

### Environment variables

| Var | Required | Purpose |
|-----|----------|---------|
| `GEMINI_API_KEY` | No | Server-side only. Enables Gemini extraction. **Never** exposed to the client. |
| `GEMINI_MODEL` | No | Defaults to `gemini-2.5-flash`. |

Without `GEMINI_API_KEY` the app runs in **Deterministic Mode** — the
rule-based fallback analyzer handles English + Hinglish, detects conflicts,
generates forks, and still runs end-to-end. A small badge in the header shows
`Deterministic Mode — API unavailable`.

## Scripts

```bash
npm run dev     # dev server
npm run build   # production build (type-checked)
npm run start   # serve production build
npm test        # Vitest unit tests (20 tests, all offline)
```

## Deployed demo

Any Node host works (Vercel, Railway, a VPS):

```bash
npm run build && npm run start
# or on Vercel: import repo, set GEMINI_API_KEY in project env vars
```

The app is a single static page + one dynamic API route; no database,
migrations, or auth configuration needed.

---

## Round 2 completed features

### What changed from Round 1
- Inlined `FORK_OPTION_SCHEMA` in `POST /api/analyze` `responseSchema` (removed unsupported JSON Schema `$ref` / `definitions`), added `x-goog-api-key` header auth, and updated default model to `gemini-2.5-flash`.
- Set `outputFileTracingRoot: process.cwd()` in `next.config.ts` to silence multi-lockfile warnings.
- Added the 3rd built-in preset (`Clean Event Microsite`) and one-click preset buttons directly inside `SourcePane`.
- Moved local reversible PII masking (`src/lib/piiMask.ts`) into Round 2.

- Explicit engine mode selector in the header (`Auto (Gemini + Fallback)` | `Deterministic Only`) with visible `Live Gemini` / `Deterministic Fallback` badges.
- Split-screen workspace: editable source pane with toggleable exact-span
  highlight overlay (`[spanStart..spanEnd]` character offsets), smooth scroll +
  1.2s teal pulse when clicking any requirement or fork card.
- Live audit strip + collapsible **Span Gate Audit** row showing candidate
  claims, exact verbatim matches, and auto-demoted items with their `gateNote`.
- Interactive ForkCards (A / B / Custom) with engineering delta, effort ratio
  (e.g. `1x` vs `3.5x`), live recompile.
- Bulletproof inline editing everywhere: requirement statements, status
  overrides, add / delete items, checklist checkboxes + inline deliverable text
  editing + manual deliverable add/delete, direct brief editing with
  `Manual edit preserved` badge and `Reset to compiled` button.
- Client Questions tab (top 5 by rework risk) + Copy-for-WhatsApp / Email.
- Export menu: Copy Markdown, Download `.md`, Download JSON audit, Reset.
- Inline validation for empty/`<10 char` requests and clear timeout/error
  fallback notices.
- localStorage draft persistence (debounced, corruption-safe).
- 3 one-click sample presets covering vague+conflict, Hinglish, and clean input.

## Known limitations

- The fallback analyzer is rule-based: it catches common vague terms, budget /
  timeline conflicts, anaphora and ownership gaps, but cannot understand
  arbitrary domain nuance the way the LLM path can.
- Span offsets are computed against the analyzed text; heavy manual edits to the
  source after analysis can leave highlight offsets stale (re-analyze to fix).
- PII masking is regex-based and best-effort (unusual formats may pass through).
- Fork "Custom" answers compile verbatim into an EARS clause without further
  semantic checking.

---

## Round 3 — planned improvements

1. **Client-Reply Reconciliation v1 → v2** — ingest the client's WhatsApp/email
   reply to the generated questions, diff it against open forks/items, and
   auto-resolve `unselected` forks into A/B/custom with an audit note showing
   which reply line triggered each resolution.
2. **30-Case Adversarial `/eval` Harness** — a scripted suite of 30 hostile
   inputs (prompt injection inside the request, zero-width chars, emoji floods,
   contradictory budgets, RTL text, 10k-char pastes) run against both engines,
   asserting schema validity, span-gate integrity, and <10s latency; wired into
   CI as `npm run eval`.
3. **Cross-Sentence Contradiction Detector + Print-PDF Sign-Off Export** —
   detect contradictions spanning sentence boundaries (e.g. "deadline Friday"
   vs "launch next month") via pairwise clause comparison, and add a print-
   stylesheet "Sign-Off Export" producing a PDF-ready brief with signature
   blocks for client + vendor.

## AI / tool disclosure

BriefReady was built with AI-assisted development (Devin, Cognition). The
runtime product itself is deterministic-first: the LLM path is an optional
extractor whose every claim is re-verified by the deterministic Span Gate, and
the fallback engine contains no model calls. No client text is stored
server-side at any point.
