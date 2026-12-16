**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Signal-Type Filtering  
**Thread Slug:** signal-type-filter  
**Issue:** #1972  
**Thread Parent:** #1969  
**Topic Parent:** #1900  
**Domain:** BACKTEST  
**Type:** TEST  
**Status:** Complete  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-16  

# Test Plan — SHARED: Signal-Type Filtering

## Scope

Artifact v2 contract (`row.t`, `signalTypes`, version 2, `signalTypeId`)
and the `signalTypes` predicate in both aggregates
(`aggregateSignalRows`, `aggregateSignalRowsByMember`).

## E2E User Journeys

- None — pure shared modules; covered by unit specs and consumed by BE/FE.

## Integration Tests

- None — no I/O in shared.

## Unit Tests

### `signalTypeId(signalType)`
- `'D_ST_TREND_RIDER_V1_LONG'` → `'D_ST_TREND_RIDER_V1'`;
  `'..._SHORT'` strips identically; `2D_ST_TREND_RIDER_V2_LONG` →
  `'2D_ST_TREND_RIDER_V2'`.
- A string without a direction suffix returns unchanged (non-TR families
  register explicit ids — helper must not over-trim).

### Registry / artifact shape
- `SIGNAL_HISTOGRAM_TYPES` contains exactly the V1+V2 entries with labels
  `Trend Rider V1` / `Trend Rider V2`; ids unique.
- `SIGNAL_HISTOGRAM_ARTIFACT_VERSION === 2`.

### `aggregateSignalRows` — `filter.signalTypes`
- `{V1}` keeps V1-only and co-fired rows, drops V2-only rows.
- `{V1,V2}` and `undefined` return identical totals (no-op).
- A row with `t` intersecting no selection is excluded.
- Combines AND-wise with sector/etc filters on the same rows.
- Distinct-symbol counting: a co-fired symbol counts once even when both
  types selected.

### `aggregateSignalRowsByMember` — `filter.signalTypes`
- Same predicate applied before member mapping; `lists` multi-membership
  semantics unchanged.

## Test Seams

- Table-driven row fixtures through `aggregateSignalRows` — same style as
  the existing spec's filter cases.

## Test data / fixtures

- Rows: `AAA` `t:['D_ST_TREND_RIDER_V1']`; `BBB` `t:['D_ST_TREND_RIDER_V2']`;
  `CCC` `t:['D_ST_TREND_RIDER_V1','D_ST_TREND_RIDER_V2']` — one of each
  direction where the split matters.

## Existing Test Coverage

- `signal-histogram-aggregate.spec.ts` (16 specs) covers the four dims —
  extend with a `describe('signalTypes')` block, don't restructure.

## Edge Cases

- `filter.signalTypes = new Set()` — must behave as no-filter (empty
  selection = merged view), not exclude-all.
- Unknown type id in `row.t` not present in registry — still filterable
  by id (registry is display metadata, not a gate).

## Verify relay

```
npx jest shared/signal-histogram-artifact.spec.ts shared/signal-histogram-aggregate.spec.ts
```
