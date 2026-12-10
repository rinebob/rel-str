**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Historical Signal Date Histogram  
**Thread Slug:** signal-date-histogram  
**Issue:** #1904  
**Thread Parent:** #1901  
**Topic Parent:** #1900  
**Domain:** BACKTEST  
**Type:** TEST  
**Status:** Complete  
**Created:** 2026-12-09  
**Last Updated:** 2026-12-09  

# Test Plan — SHARED: Signal Date Histogram

## Scope

SHARED area — the artifact contract types and `aggregateSignalRows` pure function. Covers the single SHARED task; no backend, no Angular.

## E2E User Journeys

None — consumed only by BE writer and FE store; correctness is proven by their tests plus this module's unit specs.

## Integration Tests

None — `shared/` modules are pure; integration is proven by the BE spec (artifact `satisfies` the contract) and the FE store spec (calls `aggregateSignalRows`).

## Unit Tests

`shared/signal-histogram-aggregate.spec.ts`:

- **Basic bucketing** — rows across 3 dates, 2 directions → one bucket per date, correct `longs`/`shorts` counts, sorted `longSymbols`/`shortSymbols`.
- **Distinct-symbol semantics** — two rows same (symbol, date, dir) → counted once (defensive dedupe even if BE lets a dup through).
- **Same date, both directions** — one bucket with both counts populated, symbol lists separated by direction.
- **No filters** — empty `SignalHistogramFilter` passes all rows.
- **Sector filter** — only rows whose symbol attrs match a `sectors` member count; mixed-sector fixture proves exclusion.
- **Industry / capTier filters** — same shape per dimension.
- **Cross-filter AND** — sector ∧ capTier together narrow further than either alone.
- **List filter OR** — `lists: {'SECONDARY'}` matches symbols whose `lists[]` contains it; a symbol in both lists still counts once.
- **UNCLASSIFIED** — symbol missing `marketCapTier` buckets under `'unclassified'`; filtering on `'unclassified'` selects it.
- **Attr-table miss** — signal row for a symbol absent from `symbols` → still counted, treated as UNCLASSIFIED (never dropped).
- **Empty result** — filter excluding everything → `[]`.
- **Determinism** — same inputs → identical output (stable sort, no Date.now/Math.random).

## Test Seams

`aggregateSignalRows` is the seam — pure function, no mocks needed. Highest-confidence tests live directly on it.

## Test data / fixtures

Inline literal fixtures in the spec — a 4-symbol attr table spanning 2 sectors, 2 industries, 2 capTiers (plus one symbol missing `marketCapTier` and one missing `sector`), and ~10 signal rows across 3 dates exercising every combination. Keep it small enough to hand-verify every expected count.

## Existing Test Coverage

None for this module — new. Style to imitate: `shared/analysis-csv.spec.ts`, `shared/analysis-dataset-contracts.spec.ts`.

## Edge Cases

- Zero signals → `[]`; zero symbols → `[]`.
- All rows filtered out → `[]` (FE renders empty state).
- A symbol appearing in `signals` but with `lists: []` — passes list-filter only when filter absent.
- Filter sets containing values present in no symbol → treated as matching nothing (not an error).

## Verify relay

```powershell
npx jest shared/signal-histogram-aggregate.spec.ts
```
