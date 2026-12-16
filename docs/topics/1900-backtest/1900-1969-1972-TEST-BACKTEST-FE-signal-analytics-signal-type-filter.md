**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Signal-Type Filtering  
**Thread Slug:** signal-type-filter  
**Issue:** #1972  
**Thread Parent:** #1969  
**Topic Parent:** #1900  
**Domain:** BACKTEST  
**Type:** TEST  
**Status:** Approved  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-16  

# Test Plan — FE: Signal-Type Filtering

## Scope

Store `filterOptions.signalTypes` + filter flow-through, component fifth
mat-select wiring, v2-fixture conformance across the histogram spec suite.

## E2E User Journeys

- `/flex-chart-sandbox` → Signals (default): open the Signal type select →
  pick `Trend Rider V1` → bar totals drop vs merged view → click a bar →
  drill-down lists only symbols V1 fired. Deselect → merged view restored.

## Integration Tests

- Component `mat-select` selection → `store.setFilter('signalTypes', …)`
  → `buckets()`/`segments()` re-aggregate → chart `addSeries` receives
  reduced totals (through `EjsChartStub` capture, per the existing 23-spec
  pattern).

## Unit Tests

### Store
- `filterOptions().signalTypes` returns the artifact table ids.
- `filters().signalTypes` set → `buckets()` excludes rows whose `t` misses
  the selection; empty array ⇒ merged totals.
- `stacking` unchanged — type never appears as the active stack dim.
- `selectedDateDetail` (drill-down) respects the type filter.

### Component
- Fifth select renders with `Trend Rider V1`/`Trend Rider V2` labels
  (artifact-sourced, not hardcoded).
- Selection change writes store filter; clearing restores merged view.

## Test Seams

- `EjsChartStub` `addSeries` capture — same seam as the existing component
  suite; `flushAxisWrite` for deferred writes.
- Store suite: direct `store.setFilter` + computed assertions (18-spec
  pattern).

## Test data / fixtures

- v2 fixture artifact in the spec files: `signalTypes` table + rows with
  `t` — include a co-fired symbol (`t:['D_ST_TREND_RIDER_V1','D_ST_TREND_RIDER_V2']`)
  to prove it counts under either selection and never double-counts under both.

## Existing Test Coverage

- 23 component + 18 store specs — extend the existing describes; the four
  dim-select specs are the template for the new select's specs.

## Edge Cases

- Empty selection = merged view (regression-identical totals).
- Row `t` id absent from `signalTypes` table — dropdown still shows the
  raw id (label fallback), filtering still works.
- Stale v1 fixture — version guard path should already exist; confirm a
  v1-shaped artifact is rejected, not silently mis-filtered.

## Verify relay

```
npx jest src/app/features/savant-trader
npx tsc --noEmit
npm start → manual journey above against the regenerated v2 asset
```
