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

# Test Plan — BE: Signal-Type Filtering

## Scope

`dedupeSignals` t-merge, `assembleArtifact` v2 envelope, generator
emit-tagging, and the regenerated committed asset's shape.

## E2E User Journeys

- Generator live rerun produces the v2 asset: run the script → log shows
  row counts ≈ prior run → inspect a co-fired row (`t.length === 2`) and
  the `signalTypes` table.

## Integration Tests

- `assembleArtifact` output passes the shared v2 type (compile-time) and
  carries `version: 2` + the `SIGNAL_HISTOGRAM_TYPES` snapshot — assert
  deep-equality of the table, not a reference.

## Unit Tests

### `dedupeSignals`
- Two rows same (s,d,dir) different `t` → one row, `t` = sorted union.
- Single-fire row → `t` length 1, unchanged value.
- Same (s,d,dir) same `t` → still one row, `t` unchanged.
- Different dir or date — no merge (regression).
- Output `t` always sorted; never empty.

### `assembleArtifact`
- `version` equals `SIGNAL_HISTOGRAM_ARTIFACT_VERSION` (2).
- `signalTypes` deep-equals `SIGNAL_HISTOGRAM_TYPES`.

### emit-tagging (generator path)
- A `sig.signalType` of `'D_ST_TREND_RIDER_V1_LONG'` produces
  `t: ['D_ST_TREND_RIDER_V1']` — via `signalTypeId` or an emit-pipeline
  seam if the generator's loop is testable; at minimum the id derivation
  is covered by the SHARED spec and the dedupe merge by the tests above.

## Test Seams

- `dedupeSignals`/`assembleArtifact` are pure — direct unit seam, no db.
- Generator emit path: keep as thin glue over tested parts (existing
  convention — the loop itself is script-level, verified by the live run).

## Test data / fixtures

- Rows literal: `{s:'AAA', d:'2026-01-05', dir:'long', t:['D_ST_TREND_RIDER_V1']}`
  + V2 twin for merge cases; `{s:'BBB', ...}` non-colliding for pass-through.

## Existing Test Coverage

- `signal-histogram-universe` dedupe/assemble specs from #1920/#1921 —
  extend the same file/describes.

## Edge Cases

- SYMBOLS= dev slice emits `t` correctly with `lists:[]` attrs.
- Rerun determinism: two runs of `dedupeSignals` over the same input →
  identical `t` ordering (sorted).

## Verify relay

```
cd functions && npx jest tests/functions/**/signal-histogram*
cd functions && SYMBOLS=SPY,QQQ npx tsx scripts/analysis/signal-histogram-generate.ts
# inspect ../.devin/tmp/signal-histogram-slice.json — version 2, signalTypes, t fields
cd functions && npx tsx scripts/analysis/signal-histogram-generate.ts   # full regen
```
