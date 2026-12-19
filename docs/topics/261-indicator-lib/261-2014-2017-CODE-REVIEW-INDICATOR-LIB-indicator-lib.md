**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Persist All Signal Candidates  
**Thread Slug:** emit-all-signal-candidates  
**Issue:** #2014  
**Thread Parent:** #1996  
**Topic Parent:** #261  
**Task:** #2017  
**Domain:** BE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-19  
**Last Updated:** 2026-12-19  

# Code Review — Task #2017: BE post-deploy emit-all-candidates census verify script

**Verdict: PASS** — converged on pass 2. One **critical** (direction-case
mismatch, F-1 — found independently by all three axes) plus four majors
fixed in-gate; residual items are documented assumptions/notes.

## Scope reviewed

- `functions/scripts/verify/indicator-lib-2017-emit-all-candidates.ts` —
  NEW (~400 lines): offline self-test fixtures + live recompute census +
  persisted-doc audit of `st-signals`.
- `functions/scripts/verify/indicator-lib-2017-emit-all-candidates.md` —
  task guide.
- `functions/scripts/verify/run-all.ts` — registration line.
- `functions/scripts/verify/README.md` — index table row + ordered-list item.

## Passes

- **Pass 1 — three parallel axes:** 1 critical + 3 major + several
  minor/nit. All in-gate findings fixed and re-verified (15/15 green).
- **Pass 2 — union re-check over the post-fix diff:** no new findings;
  residuals are documented assumptions/process notes.

## Findings & dispositions

### F-1 (critical, fixed) — direction-case mismatch deadened the suppressible census
`wouldBeSuppressed` compared `direction === 'long'/'short'`, but the
recompute call sites pass `ZoneSignal.action` — the uppercase
`StSignalDirection` enum (`functions/src/st-cloud-function/signals.ts`).
Result: `expectedSuppressed`, `expectedSuppressibleAtPersistedBars`, and
`lastSuppressed` were permanently 0, making the EXPECT_LIVE suppressible
leg vacuously true and the headline census count permanently 0.
(Persisted-doc side was fine — `signal-date-writer.ts:133` normalizes
`direction` to lowercase `TradeSide`; the two sub-agents that assumed
uppercase docs were rebutted by thermo.) Fixed: the predicate normalizes
`direction` internally; a new self-test leg feeds the real
`StSignalDirection` enum values through it so the boundary can't regress.

### F-2 (major, fixed) — parity groups unfiltered by signal family
All `st-signals` docs for a symbol entered the parity groups; a
non-Trend-Rider doc (e.g. a zero-cross family) sharing a barDate would
false-FAIL parity. Docs are now filtered to the `_ST_TREND_RIDER_`
family before grouping; non-TR docs are counted in the report line.

### F-3 (major, fixed) — `SINCE`/`TODAY` used UTC; `marketDate` is PT
`new Date().toISOString()` ran one day ahead of the PT-stamped
`marketDate` during US evenings — exactly when post-nightly verification
runs. Now `getMarketDatePT()` (same helper as sibling verify scripts).

### F-4 (medium, fixed) — parity could false-FAIL on intraday docs
Non-nightly triggers persist on the developing bar; the recompute's view
of that bar diverges. Parity now skips groups whose barDate is the
series' current last bar, with an informational line.

### F-5 (medium, fixed) — parity groups unfiltered by signal family
All `st-signals` docs for a symbol entered parity groups; a non-TR doc
(e.g. a future zero-cross family) sharing a barDate would false-FAIL.
Docs filtered to the `_ST_TREND_RIDER_` family; non-TR docs counted in
the report line.

### Minor findings fixed in-gate

- **Weak EXPECT_LIVE leg** — was `> 0` aggregate smoke floor; now
  `suppressibleDocs >= expectedSuppressibleAtPersistedBars`.
- **Hard-coded `{threshold: 0.5}`** — now derived via
  `ibsFilterFromConfig(metadata.defaultConfig)` like the nightly; the
  doc re-derivation threshold tracks the same value.
- **`s.index ?? -1` silent drop** — now a per-symbol FAIL leg.
- **Self-test wall-clock flake** — fixture bar date could collide with
  the IBS developing-bar window on the fixture's calendar date; self-test
  ctx now pins `now` after the fixture dates (recompute keeps wall clock).
- **`PROJECT` env var missing from header usage block** — added.
- **`SINCE` default documented** as PT market date.

### Accepted / deferred

- **Fully-missing-group hole (low):** a regression that drops an entire
  `(tf,barDate)` group leaves nothing to parity-check; the last-bar
  candidate diagnostic prints what should exist but does not assert
  persistence (an intraday EXPECT_LIVE run could false-FAIL on a nightly
  that hasn't run yet). Mitigated by self-test + per-group parity.
- **EXPECT_LIVE is opt-in:** `run-all.ts` runs the script without env —
  mirrors #1823's informational-until-deploy convention; the post-deploy
  `EXPECT_LIVE=1` re-run is a QA/UAT step (tracked on the QA issue).
- **File size ~410 lines** vs the ~300 guideline target — single-purpose
  verify script under the smell threshold; prior art varies.

## Test results

- `npx tsx scripts/verify/indicator-lib-2017-emit-all-candidates.ts` —
  **15/15 PASS** (default mode + widened `SINCE=2026-12-01` run; 5 real
  corpus docs classified unstamped, parity correctly deferred).
- `npx tsc --noEmit -p tsconfig.json` — zero errors on the new file
  (`scripts/verify/*.ts` is in `include`).
- Full jest suite: 366/366 suites, 24,791 tests — green.
- One transient ADC/OAuth token-fetch failure during re-runs (known IPv6
  routing issue, AGENTS.md) — environmental, not a script defect; the
  loader surfaces it as a failed check rather than a vacuous pass.

## Verdict

**PASS** — converged on pass 2. The critical direction-case mismatch is
fixed with a dedicated enum-boundary self-test leg; all majors fixed and
re-verified green (15/15).
