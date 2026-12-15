**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Two-Day Bars  
**Thread Slug:** two-day-bars  
**Issue:** #1818  
**Thread Parent:** #1086  
**Topic Parent:** #261  
**Task:** #1823  
**Domain:** BE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-14  

## Verdict: PASS

## Summary

#1823 — BE: nightly `2D_*` st-signals emission. `st-trend-rider.strategy`
`execute()` — the exact entry point the Cloud Task worker calls per
symbol — gains a third timeframe arm: the FULL loaded daily series is
field-mapped (count-preserving → identical pairing to the FE/#1824 raw
fold) through shared `aggregateDailyToTwoDay`, normalized, and run through
the same V1/V2 last-bar detection with timeframe `'2D'`, emitting
`2D_ST_TREND_RIDER_{V1,V2}_{LONG,SHORT}` records via the existing worker →
`persistSymbolSignals` path (`deriveTimeframe`, `barStatusByTimeframe['2D']`,
`IbsTimeframe='2D'` were all pre-staged in #1820 — untouched). The three
pasted V1/V2 emit blocks (D/W) collapsed into one
`emitTimeframeSignals(ohlcv, timeframe, ibs)` helper. Gate: ≥45 folded
bars (≈90 daily — the #1088 honest-zones precondition), independent of
the daily arm's gate. The review surfaced a pre-staged-but-undecided
seam — `updateGateDates` stamped pair-bars onto the daily gate fields —
which this task resolved: `2D` occurrences now write their own
`lastTwoDaySignalDate`/`lastTwoDaySignalDirection` pair.

| Axis | Result |
|---|---|
| Standards | 0 critical / 0 major standing / 2 minors fixed in-gate / nits fixed or accepted |
| Spec | all 5 ACs MET — 1 substantive minor + nits fixed in-gate |
| Thermo-nuclear | initial FAIL — 2 majors + 3 minors, ALL fixed in-gate (see Findings) |

| Passes | |
|---|---|
| First | three axes returned; Spec PASS / Standards PASS / Thermo FAIL — the gate-clobber + vacuous-verify majors plus the normalized-vs-raw fold divergence surfaced |
| Second | both majors fixed and pinned at the real persistence seam (fake-db `SignalDateWriter` spec legs) + FAIL-loud verify self-test; fold moved to raw-field-mapped for cross-surface pairing conformance; all minors fixed or documented |
| Convergence | PASS — no remaining critical/major; deferred items are nits/notes |

## In-gate fixes (all re-verified green)

1. **2D occurrences clobbered the daily gate fields (thermo MAJOR → fixed):**
   `updateGateDates` treated non-`'W'` as daily, so a `2D_*` record could
   overwrite `lastDailySignalDate/Direction` — including on nights the
   daily arm stayed silent (the in-code comment had deferred the decision
   to this task). `2D` now writes `lastTwoDaySignalDate` +
   `lastTwoDaySignalDirection` — declared on `StSymbol` — so the family is
   tracked without conflating D. Pinned by two new fake-db legs:
   2D-only batch leaves `lastDaily*` untouched; a mixed D+2D same-barDate
   batch stamps each family's fields correctly.
2. **Verify script passed vacuously (thermo MAJOR → fixed):** every
   real-data check was trivially true on zero-signal nights (the normal
   case). Added a FAIL-loud self-test leg driving `execute()` on the
   spec's proven firing fixture — a dead 2D arm can no longer print
   all-PASS.
3. **Fold input diverged from chart/BE fold path (spec + thermo MINOR →
   fixed):** the nightly arm folded `normalizeBars(bars)` output while
   #1824/FE fold raw — a mid-series degenerate bar would drop pre-fold
   and shift every later pairing vs the dot set. The arm now field-maps
   the raw input into the fold (count-preserving → identical pairing) and
   normalizes the folded OUTPUT, so a bad bar can kill its own pair but
   never re-anchor subsequent pairs. Pinned by a new pairing-conformance
   leg (mid-series invalid-close bar does not shift pairing).
4. **Gate semantics drift on D/W (spec + standards MINOR → acknowledged,
   documented):** the refactor moved the gate from raw count to
   normalized count (`ohlcv.length < 45` post-normalize) and `barDate`
   from last raw `d` to last normalized `date`. Both are latent-bug fixes
   (a placeholder tail could previously satisfy the gate / misdate the
   signal); called out on `emitTimeframeSignals`' docstring and recorded
   here rather than smuggled.
5. **`supportedTimeframes` stale (standards MINOR → fixed):**
   `['1d','1w']` → `['1d','1w','2d']`.
6. **Numeric-`t` barDate propagation (thermo nit → fixed):** the fold
   field-map string-guards `d/date/t` — a numeric `t` on a malformed row
   collapses to `''` (falls back to `marketDate`) instead of throwing in
   `stSignalOccurrenceId`. Legit string `t` is still honored.
7. **Verify-script polish (nits → fixed):** duplicate `9999-12-31`
   constant collapsed; pair-date sets cached per symbol for the
   post-deploy leg instead of re-fetching `symbol-data`.
8. **Spec/test polish (nits → fixed):** `DatedOHLCV` typing for the
   normalize-stamped `date` field; stale "Zone V2 context" JSDoc corrected
   (each arm gates on its own V's zone); section banner numbering;
   `as StrategyConfig` cast removed; missing V2_SHORT/pairing legs added.

## Findings — deferred / accepted

- **nit — backtest simulator sees `2D_*` outputs:** `backtest-simulator`
  shares `execute`; 2D outputs hit `tryEnterPosition` without position
  metadata and die as "no optionLegs" notes. Harmless — the path is
  `@deprecated` and no positions form; noted for awareness only.
- **nit — developing-pair IBS pass-through:** a trailing odd bar is a
  1-bar developing pair that may emit; its IBS rides the D-grain
  availability rule keyed on the pair end-date — mirrors how developing
  daily bars behave; consistent, not a defect.
- **nit — zero-signal nights dominate:** last-bar-only emission means
  most nightly runs write no `2D_*` docs — the self-test leg is the
  arm's always-on tripwire; the post-deploy `st-signals` audit stays
  informational until the first real nightly.
- **accepted — full-suite noise:** `tests/functions` shows 6 failures in
  foreign WIP files (`options-file-index` writeDataset ×4,
  `paper-trading/replay-pass` ×2 — other sessions' in-flight edits); all
  #1823-adjacent suites are green.

## Test results

- `tests/functions/st-cloud-function/st-trend-rider-two-day-1823.test.ts` —
  **9 tests green** (V1 LONG/SHORT, V2 LONG, pair end-dating, 45-folded
  boundary 90d-fires/88d-blocked, developing 1-bar pair, IBS suppression,
  mid-series degenerate pairing conformance).
- `tests/functions/signal-date-writer.test.ts` — **10 tests green**
  (+2 gate-family legs for the thermo fix).
- `st-cloud-function` suite — **59/59** · signal-detection — **86/86** ·
  st-signals — **49/49**.
- `tsc --noEmit` clean on all touched files (foreign `multi-leg-spread-*`/
  `paper-trading-1950` errors are another session's WIP); functions build
  clean.
- Verify script `indicator-lib-1823-twoday-emission.ts` on live prod data —
  **22/22 PASS** (self-test + 7 legs × SPY/QQQ/MSFT; SPY 1870 daily →
  935 folded, 0 signals tonight — normal for last-bar-only).

## AC mapping

- ✅ Nightly `2D_ST_TREND_RIDER_{V1,V2}_{LONG,SHORT}` emission — third
  timeframe arm in `execute()` over the shared fold; `deriveTimeframe`
  resolves `'2D'` (pre-staged #1820).
- ✅ ≥45 folded-bar gate — `emitTimeframeSignals` returns early below 45
  normalized folded bars; boundary pinned at 90d-fires/88d-blocked.
- ✅ Same fold contract as the response path — raw field-mapped
  `aggregateDailyToTwoDay`, start-anchored, end-dated; pairing
  conformance pinned against degenerate mid-series bars.
- ✅ IBS partition on the folded series — last-pair `partitionByIbs` with
  the pair's own bar as the developing-bar source (D-path activation).
- ✅ Persisted records carry `timeframe: '2D'` — post-deploy audit leg
  scripted in the verify script; gate fields `lastTwoDaySignalDate/
  Direction` keep the family tracked without conflating D.
