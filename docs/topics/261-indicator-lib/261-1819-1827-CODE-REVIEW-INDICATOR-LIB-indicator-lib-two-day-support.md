**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Two-Day Bars  
**Thread Slug:** two-day-bars  
**Issue:** #1819  
**Thread Parent:** #1086  
**Topic Parent:** #261  
**Task:** #1827  
**Domain:** FE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-15  
**Last Updated:** 2026-12-15  

## Verdict: PASS

## Summary

#1827 — FE: signal-detail + quick-charts + gallery 2D data path (full-series
fold + dot join). Three-axis review (Standards / Spec / Thermo) ran on the
task-scoped diff; one spec-contract major, two code-shape majors, four
minors — all fixed in-gate and re-verified.

## Findings & resolutions

### Majors — fixed in-gate

1. **Spec — gallery folded a windowed fetch, violating the full-series fold
   contract (CONFIRMED).** The 2D lane folded `chartStore.barsFor()` — a
   deliberately windowed `getRecentDailyBars$` (~220d, single year shard)
   fetch. `shared/st-two-day-bars.ts` pins the fold as start-anchored from
   the series' first bar; a slice whose start parity drifts folds one day
   out of phase with BE's full-history pairs. Fixed: `GalleryCardChartStore`
   gained a lazy `twoDayBars` slot (`ensureTwoDayBars` → new
   `LocalBarReadService.getAllDailyBars$` collection-listing read across all
   year shards → `aggregateDailyPriceBarsToTwoDay` once in the store,
   epoch-guarded, error-isolated slot mirroring `ensureWeeklyBars`). The
   component reads `twoDayBarsFor`/`twoDayErrorFor` and kicks the ensure on
   mount. New pins: store spec (fetch/dedupe/error-isolation/clearCache ×4),
   service spec (shard concat + sort + error legs ×3), component spec (slot
   read, error → unavailable, `ensureTwoDayBars` fired).

2. **Thermo — 3-way lane = 7 near-identical `weekly ? X : twoDay ? Y : Z`
   ternaries.** Fixed two ways: a module-level `LANE` descriptor keyed by
   the response interval key (`daily|weekly|twoDay` → chart interval,
   `FlexChartInterval` stamp, `SignalTimeframe`) plus `ExtrasSignals.byLane`
   — a per-lane `ChartExtras`-shaped bundle so `extras` is one keyed pick
   instead of six ternaries. Every `weekly()`/`twoDay()` site collapsed to
   `laneKey()`.

3. **Standards + Thermo (both axes) — `twoDayIntervalData` passed into
   `baseIndicatorsFor`'s `triggerBandsIntervalData` slot.** Wrong semantic
   lane (D/W pass the lean TB response; inert today — no `ST_TRIGGER_BANDS`
   on the 2D menu — but latent cross-wiring). Now `undefined` with a comment
   explaining the slot.

### Minors — fixed in-gate

- **Interval-spelling bridge duplicated 3×.** `RESPONSE_INTERVAL_KEY`
  hoisted to `chart-indicators/base-indicators.ts` (single
  `ChartIntervalKey` → `intervals` key map, exported via the barrel);
  signal-detail's local copy deleted, quick-charts' `'twoDay'` literal
  replaced with `RESPONSE_INTERVAL_KEY[ChartIntervalKey.TWO_DAY]`, gallery's
  `laneDataKey` subsumed by `laneKey`.
- **`dotDispositions` input doc drift** — said "daily-grain only" but 2D
  dots' `d` is the pair END-date (a real trading day), so 2D joins DO land.
  Doc corrected.
- **Missing emitted-default pin** — added the quick-charts 2D suppressed
  family hidden-under-`'emitted'` leg (was transitive coverage only).
- **Garbled comment math** (`quick-charts.component.ts`) — corrected to
  "30 bars ≈ 6 weeks daily, ~12 weeks of pairs on 2D".

### Nits — noted, low value

- `'TWO_DAY'` raw literals remain where the type requires the literal
  (`FlexChartInterval` stamp — `BarsInterval` has no TWO_DAY member by
  design; the literal IS the contract).
- `position-card-chart.component.ts` calls `createExtrasSignals` with 2
  args — the optional 3rd arg lets the no-2D-lane drift pass type-check.
  Its 2D port is a separate task (the file's own SYNC-WITH header), not
  in #1827 scope.
- `signal-detail.component.ts` 4-deep `chartConfig` ternary flattened to a
  keyed lookup while in the file.

## Verification

- Full suite: **24,504/24,504 tests, 365 suites** (`npx jest
  --coverage=false`), incl. +14 new pins from this review pass.
- `tsc --noEmit`: clean on all touched files (only pre-existing foreign
  errors: `portfolio-dashboard.store.spec.ts`, `bulk-swing-sweep.ts`).
