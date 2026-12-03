**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Two-Day Bars  
**Thread Slug:** two-day-bars  
**Issue:** #1086  
**Thread Parent:** #1086  
**Topic Parent:** #261  
**Task:** #1088  
**Domain:** INDICATOR-LIB  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-02  
**Last Updated:** 2026-12-03  

# Code Review — #1088 BE: D-vs-2D signal-count analysis

**Verdict: PASS** — after in-gate remediation of 3 majors (alias
registration, forward-window bias, barStatus field leak).

## Scope

- `shared/st-two-day-bars.ts` + `.spec.ts` (new — BE `OhlcBar` fold,
  the #1089 convergence seam)
- `functions/scripts/two-day-signal-count-1088.ts` (new — analysis)
- `functions/src/st-cloud-function/indicator-computation.ts` — the
  `export` hunk on `computeIndicatorInterval` only; other dirty hunks
  in the file are foreign #1760 session work, excluded from review.
- Diff artifact: `.devin/tmp/1088-review-diff.txt`

## Axis results

| Axis | Critical | Major | Minor | Nit | Verdict |
|---|---|---|---|---|---|
| Standards | 0 | 1 | 6 | 6 | — |
| Spec (7 ACs) | 0 | 0 | 3 | 4 | 7 MET / 0 UNMET |
| Thermo-nuclear | 0 | 2 | 5 | 5 | PASS w/ conditions |

## Majors — all remediated in-gate

1. **`@st/two-day-bars` alias unregistered** (Standards M1): the module
   advertises itself as the shared fold both sides converge on, but no
   `@st/*` path existed. Fixed: alias added to root `tsconfig.json`,
   `functions/tsconfig.json`, and `jest.config.js` moduleNameMapper;
   script + spec imports switched to it.
2. **Forward-only match window biases drop/new upward** (Thermo M1):
   a 2D fire can legitimately *precede* its daily counterpart on
   path-dependent zones; `diff >= 0` booked those as 1 drop + 1 new.
   Fixed: `BACK_DAYS` env widens the window symmetrically; sensitivity
   run `BACK_DAYS=4` → matched 1,450 / dropped 2,980 / new 615 — the
   truer artifact rate is ~30% of 2D fires, not 35%. The −53% headline
   count is window-independent. Recorded in the IMPL doc.
3. **`{...a}` spread leaked first-bar fields into merged bars** (Thermo
   M2): a 2D bar end-dated to day 2 carried day 1's `barStatus` — a real
   BE/FE divergence (FE builds explicit fields and cannot leak). Fixed:
   spread `{...b}` so non-OHLCV fields come from the bar the pair is
   dated to; JSDoc + spec pin added. Inert for this analysis (nothing
   downstream reads `barStatus`) but material for the #1089 seam.

## Minors remediated in-gate

- `st-two-day-bars`: `@topic`/`@task` header tags; empty-input guard.
- Spec: real Monday-holiday fixture (Fri+Tue pair + trailing odd —
  mirrors the FE spec; prior test was mislabeled, an ordinary 6-day
  week); empty-input pin; barStatus-provenance pin → **11 pins**.
- Script: true median (was upper-middle element); dead `MatchRow.
  version` + `version` param removed; redundant `as OhlcBar[]` cast +
  `OhlcBar` import + computed-key casts removed; `Sig` → `Pick<
  IndicatorSignalMarker, …>`; static `getFirestore` import (sibling
  convention); `PROJECT`/`BACK_DAYS` documented in usage.
- Skip paths now print reasons (`no symbol-data cache` / `only N daily
  bars`) — verified live on TLT.
- DETAIL output now prints the counted pairs + added dates instead of a
  divergent re-`find` that could contradict the accounting.
- Header comment no longer claims "mirrors nightly exactly" — prod's
  ≥45-daily/≥30-weekly gate vs the script's stricter ≥90-daily gate,
  wall-clock IBS run-dependence, and UTC `marketDate` over-inclusivity
  are all documented in-header and in the IMPL doc.
- Shift columns print `n/a` when a symbol has zero matches (was `0.0/0`).

## Deferred to #1089 (binding notes, not defects)

- Pair-phase anchoring: BE anchors at `symbol-data` series start, FE at
  chart-store series start — phase can invert across surfaces.
- IBS threshold 0.5 for 2-day bars is untested as a regime question.
- FE/BE fold parity is a hand-mirror (like the Pine convention);
  #1089 should consider an automated conformance check.
- `'symbol-data'` literal vs `SYMBOL_DATA_COLLECTION` constant —
  `replay.ts` shares the literal; mixed precedent, left as-is.

## Second pass

- Re-verified ACs vs post-remediation diff: 7/7 MET (deviation from
  task text — `generateZoneSignals` merged-family instead of
  `detectAllStTrendRiderSignals` — confirmed correct: it counts what
  prod emits; recorded as-built in the IMPL doc).
- `npx jest st-two-day-bars` — **11/11 green** (was 9/9 + 3 new pins
  … 11 total after consolidation).
- `tsc --noEmit` (functions project) — clean.
- Live sensitivity run `BACK_DAYS=4` executed post-remediation:
  counts identical (4,430→2,065), accounting corrected as above.
- Full suite (pre-remediation run): 354/355 suites green; the one
  failure (`option-chart-dom.spec.ts`) is foreign territory and went
  green on isolated rerun — flaky, not this change.

## Numbers a reviewer should quote

| | Value |
|---|---|
| Signal count | 4,430 D → 2,065 2D (**−53%**) |
| Match accounting (forward +7d) | 1,340 matched / 3,090 dropped / 725 new |
| Match accounting (symmetric −4/+7d) | 1,450 / 2,980 / 615 (~30% artifacts) |
| Timing | median +1 cal-day; mean +1.9d (symmetric) |
