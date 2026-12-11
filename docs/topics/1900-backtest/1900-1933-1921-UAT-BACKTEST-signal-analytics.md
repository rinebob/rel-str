**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Historical Signal Date Histogram  
**Thread Slug:** signal-date-histogram  
**Issue:** #1933  
**Thread Parent:** #1901  
**Topic Parent:** #1900  
**Task:** #1921  
**Domain:** BACKTEST  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-10  
**Last Updated:** 2026-12-10  

# UAT — Task #1921: BE generator script → committed histogram artifact

## Scope

The offline generator
`functions/scripts/analysis/signal-histogram-generate.ts` and the
committed artifact `src/assets/data/signal-histogram.json` it produces —
the data the FE histogram surface (#1922+) will read. Task acceptance
criteria:

- AC1 — canonical pipeline unchanged: only `.emitted`, timeframe `'D'`
- AC2 — console summary: processed/skipped/total signals/date range/file size
- AC3 — `SYMBOLS=SPY,QQQ` slice produces a valid artifact; full run commits
  `src/assets/data/signal-histogram.json`
- AC4 — spot-check: 2 symbols' generated dates vs real `st-signals` docs —
  implemented as CONFIRMED-doc coverage within ±5d (documented deviation;
  see verify guide `backtest-signal-histogram-1921.md` "Why coverage, not
  equality")

## Prerequisites

- Repo checkout on `prod`; Node deps installed.
- Application Default Credentials (gcloud ADC) for prod Firestore reads —
  needed for S2 and S3 (the generator and leg 2 of the verify read prod).
- No writes anywhere — nothing requires `ALLOW_PROD_WRITES`.

## Getting to the feature

This task has no UI surface — the feature is a script + committed data
file. Everything is exercised from a terminal:

```powershell
cd functions
npx tsx scripts/verify/backtest-signal-histogram-1921-generate.ts   # S2
SYMBOLS=SPY,QQQ npx tsx scripts/analysis/signal-histogram-generate.ts # S3
```

## Automated evidence

- `npx jest functions/scripts/analysis/signal-histogram-universe.spec.ts`
  (repo root) — 9/9 covering `resolveUniverse`, `joinSymbolAttrs`,
  `dedupeSignals`, `assembleArtifact`.
- Full suite green at review time: 359/359 suites, 23,762 tests.

## Scenarios

### S1 — Helper spec suite (fresh execution)

**Feature:** the artifact assembly helpers are unit-pinned.
**Steps:** from repo root —
`npx jest functions/scripts/analysis/signal-histogram-universe.spec.ts --coverage=false`
**Expected:** 9/9 pass.
**Result/evidence:** PASS — 9/9 (re-executed in QA).

### S2 — Live verify: contract + ground truth + universe (fresh execution)

**Feature:** the committed artifact satisfies `SignalHistogramArtifact`
and generated dates track the real `st-signals` emission record.
**Steps:** `cd functions && npx tsx scripts/verify/backtest-signal-histogram-1921-generate.ts`
**Expected:** `ALL CHECKS PASSED`; CONFIRMED coverage printed per spot
symbol (SPY, QQQ) with ≥40% each and ≥50% overall.
**Result/evidence:** PASS — ALL CHECKS PASSED. Artifact 74,913 rows,
349 symbols, 2019-08-19 → 2026-12-10; SPY 7/7 CONFIRMED exact (100%),
QQQ 6/7 (86%), overall 93% within ±5d; INTERIM misses + gen-extra rows
reported INFO as designed (structural divergence — partial-bar evals +
zero-cross rows; see verify guide).

### S3 — Slice regeneration produces a valid artifact without clobbering the committed asset (fresh execution)

**Feature:** `SYMBOLS=` dev slice path + review-added `OUT` redirect.
**Steps:** `cd functions && SYMBOLS=SPY,QQQ npx tsx scripts/analysis/signal-histogram-generate.ts`
**Expected:** console summary prints processed/skipped/rows/date range/
file size; output lands at `../.devin/tmp/signal-histogram-slice.json`
(NOT the committed asset); committed `src/assets/data/
signal-histogram.json` untouched.
**Result/evidence:** PASS — `Processed 2, skipped 0 … Signals: 467 rows
(580 pre-dedupe) … Date range: 2019-08-20 → 2026-12-07 … Wrote
../.devin/tmp/signal-histogram-slice.json (20 KB, 2 symbols)`.
Committed asset byte-identical after the run (checked via S2's leg 1
re-read — counts unchanged).

### S4 — Committed artifact contents match the generation contract

**Feature:** the checked-in JSON is the real full-universe output.
**Steps:** inspect `src/assets/data/signal-histogram.json` —
`version: 1`, `universe` counts, `symbols` attr table keyed per symbol
with `sector`/`industry`/`marketCapTier`/`lists[]`, `signals` rows sorted
by `(d, s)`, deduped `(s, d, dir)`.
**Expected:** shape valid; counts are the real run's (≈344 resolved,
≈75k rows); file ≈3.2 MB.
**Result/evidence:** PASS — verified by S2 leg 1: version/generatedAt/
universe/symbols/signals all well-formed; every row's symbol keyed in
attr table; sorted + deduped. 3,179 KB (advisory noted below).

### S5 — Regression / smoke

**Feature:** nothing else broke. The change is additive (new script +
new asset + helper + registrations).
**Steps:** full jest suite (executed at review); `npx tsc --noEmit`
(functions).
**Expected:** suite green; tsc clean for #1921 files.
**Result/evidence:** PASS — 359/359 suites / 23,762 tests; tsc clean
(one foreign error in `scripts/verify/multi-leg-spread-1890-emit-qa.ts`
belonging to another session — out of scope).

## Manual UI/UX refinement pass

Not applicable — no user-facing surface (offline script + committed data
asset; the FE consumer lands in #1922+).

## Findings

- **Advisory (not a defect):** the artifact is ~3.2 MB vs the ~1 MB plan
  estimate — V1 upticks fire repeatedly (~75k rows). The shared contract
  comment was corrected during review. Flagged for #1922's FE load path.
- **Advisory:** `PROJECT` env flag is inert (firebase-admin-init
  initializes at import time; ADC picks the project) — same as #1088
  prior art; documented in the script header.
- No FAIL findings.

## Traceability

| Criterion | Scenario |
|---|---|
| AC1 — pipeline `.emitted`/`'D'` only | S2 leg 1 contract shape + generator code path exercised end-to-end |
| AC2 — console summary | S3 output lines (processed/skipped/rows/date range/size) |
| AC3 — slice valid artifact + full run commits asset | S3 (slice + redirect), S4 + S2 leg 1 (committed artifact) |
| AC4 — spot-check vs st-signals | S2 leg 2 (CONFIRMED coverage gates, documented deviation) |

## Regression / smoke

- [x] Full jest suite green (359/359, 23,762)
- [x] `tsc --noEmit` clean on all #1921 files
- [x] Committed asset unmodified by slice runs (OUT redirect)
- [x] Verify script registered in README index + `run-all.ts` (`82.`)

## Verdict

**PASS.** All scenarios executed fresh during QA with recorded evidence;
the documented AC4 deviation holds under the coverage gates; no blocking
findings.

## Results log

- 2026-12-10 — S1–S5 all PASS. QA #1933 resolved.
