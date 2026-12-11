**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Historical Signal Date Histogram  
**Thread Slug:** signal-date-histogram  
**Issue:** #1917  
**Thread Parent:** #1901  
**Topic Parent:** #1900  
**Task:** #1921  
**Domain:** BACKTEST  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-10  
**Last Updated:** 2026-12-10  

# Code Review — Task #1921: BE generator script → committed histogram artifact

## Scope

- `functions/scripts/analysis/signal-histogram-generate.ts` (new) — offline
  generator: `resolveUniverse` → per-symbol `getCachedBarsFromSymbolData`
  → ≥90-bar gate → `computeIndicatorInterval` →
  `generateZoneSignals(dData, bars, 'V1'|'V2', 'D').emitted` →
  `dedupeSignals` → `joinSymbolAttrs` → `assembleArtifact` →
  `src/assets/data/signal-histogram.json`.
- `functions/scripts/analysis/signal-histogram-universe.ts` — `assembleArtifact`
  added (+21 lines, TDD'd).
- `functions/scripts/analysis/signal-histogram-universe.spec.ts` — +3 tests
  (9/9 total).
- `functions/scripts/verify/backtest-signal-histogram-1921-generate.ts` (new)
  — artifact contract + sort/dedupe + CONFIRMED-coverage ground truth vs
  `st-signals` + universe sanity.
- `functions/scripts/verify/backtest-signal-histogram-1921.md` (new) —
  per-task guide incl. "Why coverage, not equality".
- `functions/scripts/verify/README.md` (#1921 row + `82.` entry),
  `functions/scripts/verify/run-all.ts` (registration).
- `shared/signal-histogram-artifact.ts` — scale-comment correction.
- `src/assets/data/signal-histogram.json` (new) — the committed artifact:
  74,913 rows (94,787 pre-dedupe), 349-symbol attr table,
  2019-08-19 → 2026-12-10, ~3.2 MB.
- IMPL-BE §Verify relay + TEST-BE — spot-check deviation documented.

Foreign-session edits in the working tree excluded from scope.

## Standards axis

- Read-only vs prod throughout — no writes, no `ALLOW_PROD_WRITES`; honors
  the AGENTS.md prod-write-safety conventions.
- Mirrors `two-day-signal-count-1088.ts` prior art (env flags, dotenv,
  progress logging, summary output) — AC-required parity.
- File sizes: generate.ts 133 lines, verify ~200 lines — well under the
  300-line target.
- Spec additions use real fixtures through the narrow `HistogramDb`
  structural seam — no `as any`, no type-erased fixtures.
- **Fixed during review:** unused `UNCLASSIFIED` import in the verify
  script; triple `k.split('|') as [string,string]` cast → `nearForKey`
  helper; stale "~25–30k rows near ~1 MB" comment in the shared contract
  (actual corpus is ~75k rows ≈ 3.2 MB).
- **Documented (not fixed):** `PROJECT` env flag is dead code —
  `firebase-admin-init` initializes the app at import time, so the
  script-body `initializeApp({ projectId })` never executes; effective
  project is always ADC's. Same dead flag exists in the #1088 prior art
  the AC mandates parity with; the header comment now states this
  honestly.

## Spec axis

- AC1 `.emitted` only, timeframe `'D'` — met (generator lines 90–95).
- AC2 console summary — met (processed/skipped/total/date range/size).
- AC3 slice run produces a valid artifact + full run commits the asset —
  met (SPY,QQQ slice → 467 rows, valid contract; full run → committed
  asset verified by leg 1).
- AC4 spot-check — **deviation (documented).** Literal date-equality
  against `st-signals` cannot hold: prod emits via
  `detectLastBarSignals` on the run-day *partial* bar (uptick detector
  only), while the artifact is a completed-bar recompute that also emits
  zero-cross rows; partial-bar evals and later bar revisions (dividend/
  split adjustments, repairs) shift dates. Implemented as CONFIRMED-doc
  coverage within ±5 calendar days — ≥40% per symbol / ≥50% overall.
  Observed: SPY 7/7 exact, QQQ 6/7, overall 93%. Deviation documented in
  IMPL-BE §Verify relay, TEST-BE, and the verify `.md`. Verdict:
  reasonable interpretation — the gates catch a broken pipeline (~0%
  overlap) while tolerating structural drift; the literal AC as written
  was unmeetable.
- No scope creep. `tmp-probes/` dev files left untracked per convention.

## Thermo-nuclear axis

- **Fixed during review:** non-atomic `writeFileSync` on the committed
  asset → tmp+rename (a mid-write crash can no longer leave truncated
  JSON); `SYMBOLS=` slice default `OUT` redirected to
  `.devin/tmp/signal-histogram-slice.json` — a dev slice can no longer
  clobber the committed artifact.
- `resolved: processed` is the honest contract reading ("symbols actually
  scanned") — skipped symbols are excluded.
- Sequential per-symbol orchestration: 349 sequential `symbol-data`
  reads. Slower than a worker pool but simpler and read-polite; the IMPL
  documents `CONCURRENCY` as the escape hatch. Nit.
- **Advisory (for #1922 FE + QA):** the artifact is ~3.2 MB vs the ~1 MB
  plan estimate — V1 upticks fire repeatedly (~75k rows). The FE consumer
  should confirm load cost on the sandbox surface; dedupe/grouping or a
  slimmer row shape is future leverage if it hurts.

## Test results

- Full suite: 359/359 suites, 23,762 tests — green.
- `signal-histogram-universe.spec.ts`: 9/9.
- `npx tsc --noEmit` (functions): clean for all #1921 files (one foreign
  error in `scripts/verify/multi-leg-spread-1890-emit-qa.ts` — not in
  scope).
- Verify script: ALL CHECKS PASSED (SPY 100% / QQQ 86% / overall 93%
  CONFIRMED coverage; artifact contract + sort/dedupe + universe sanity).

## Pass sequence

- First pass complete — 6 findings (all minor/nit): slice OUT footgun,
  non-atomic artifact write, unused import, repeated cast, stale contract
  comment, dead `PROJECT` flag; 5 fixed in-place, 1 documented.
- Second pass complete — no new findings; every changed file covered by
  ≥1 axis, error paths examined, `git diff --check` clean, all 4 ACs
  accounted for.
- Convergence: PASS — two converging passes, no critical/major findings.

## Verdict

**PASS.** Findings were minor and remediated in-place. AC4's deviation
is documented and the replacement gate has teeth. The 3.2 MB artifact
size is flagged as an advisory for QA and the FE consumer task.
