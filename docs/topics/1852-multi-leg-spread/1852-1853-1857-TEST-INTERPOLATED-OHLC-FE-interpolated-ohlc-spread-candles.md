**Topic:** Interpolated OHLC Options  
**Topic Slug:** interpolated-ohlc  
**Thread:** Spread Candles  
**Thread Slug:** spread-candles  
**Issue:** #1857  
**Thread Parent:** #1853  
**Topic Parent:** #1852  
**Domain:** MULTI-LEG-SPREAD  
**Type:** TEST  
**Status:** Draft  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# Test Plan — FE: Spread items through the plotted-contract pipeline

## Scope

Emit util (rows→mixed entries), `loadPlotted` spread branch + batch chunking, `PlottedContract`/meta widening, `focusPlotted` spread path, pane presence-gating + marker suppression, labels, picker send path, and the decommission (deletions + route redirect).

## E2E User Journeys

- Contract lists picker → select a list with multi-leg position rows → Send → each distinct leg-set plots as a candle series, chips show `{openDate} {templateId}`.
- Single-leg list → Send → contracts plot exactly as today (regression).
- Chip click on a spread → drill-down: single-view candles + delta/gamma panes only; no IV/volume/OI panes.
- `/options/spread-chart` URL → redirects to `/options/chart`; nav has no spread-chart entry.
- >200-spread selection → loads completely via chunked batches with progress.
- Wrong-symbol list → spread rows land in `rejectedEntries` as `wrong-underlying`, same surface as contracts.

## Integration Tests

- `loadPlotted` + mocked `spread.service`/`optionsContractService` — mixed entries: contracts take the contract fetch, spreads take batched calls; per-item results merge into `plottedContracts` (loaded/error); `plottedLoadProgress` counts both kinds in one total.
- `emitEntriesToChart` + `retargetUnderlying` — spread entries read `e.spread.symbol`; foreign symbol → rejected, domestic → retained; textarea rewrite emits contract lines only.
- `focusPlotted` spread key → focused view populated from stored data without a refetch (assert no callable invocation).
- `removePlotted`/`clearPlotted` mid-flight during a spread chunk — late results don't resurrect removed records (same guard as contracts).

## Unit Tests

- `contract-list-emit.util` — position rows → entries: ≥2 option legs → one spread entry (markerDates union across repeated leg-set picks), 1 leg → contract entry, stock legs → rejected, non-classifiable → rejected; ordering deterministic.
- `plotted-contracts-feature` — spread record creation, prior-record preservation, errored re-queue, ≤200 chunking math (0/1/200/201/400 defs → 0/1/1/2/2 calls), per-item failure → error status, progress accounting.
- `options-contract-chart-series.builder` — spread item: candle spec when OHLC present, line fallback, wick-clamp, negative values, **no** SpanMarker for NaN-strike items, presence-gated panes (greeks only; IV/volume/OI absent) + compacted row indexes.
- `option-chart.component` — `plottedLabel` on spread meta → `{openDate} {templateId}`; `plottedChartSeries` maps spread records; `chartOhlcDisclaimer` dedupes contract+spread envelopes.
- `rejectionReasonLabel` — `unsupported-spread` + `stock-legs` labels.
- Deletion regression — no imports of deleted modules; routes spec: `SPREAD_CHART` redirects; nav spec: entry absent.

## Test Seams

Highest seam: `loadPlotted` with mocked services — covers store+transport+record without SA. Emit util and builder are pure. Page specs mock the store like existing `option-chart-*.spec.ts` patterns.

## Test data / fixtures

Position-row fixtures: v2 `ContractListPositionRow` rows — vertical `{legs:[long C710, short C720], entryDate:'2026-06-01'}`, repeatsPrevious follow-up row (same legs → markerDates union), rolled row (different strikes → second entry), 1-leg row, stock-leg row, 3-leg non-classifiable row. Batch fixture: `results` with one success (negative-price OHLC series) + one `{ok:false}` item. Use real QQQ contract ids `QQQ261016C00710000`/`QQQ261016C00720000` for legs.

## Existing Test Coverage

`plotted-contracts-feature.spec.ts` (keep/merge/re-queue/progress patterns), `contract-list-emit.util.spec.ts` (row mapping), `options-contract-chart*.spec.ts` + Stream A candle specs (render assertions), `option-chart-list.spec.ts`/`option-chart-services.spec.ts` (send paths). `spread-viewer.store.spec.ts` is DELETED with the store — no rework needed. Regression: every existing contract-path spec must stay green untouched.

## Edge Cases

- Spread removed while its batch chunk is in flight.
- All items in a batch chunk fail — progress still completes, all chips error.
- Leg-set picked on disjoint dates (rolled-back) — one entry, unioned markerDates.
- Spread `data` with zero OHLC — line fallback, no candle spec.
- Focused spread → clip-to-entry via openDate — same window clip as contracts.
- Mixed contract+spread set — chips ordered by entry order, colors indexed by display position.
- `chartFocusContractId` cleared by a subsequent `loadPlotted` — same as contracts.

## Verify relay

`npx jest src/app/features/savant-trader` + `npx tsc --noEmit`. Manual: dev server → contract lists picker on a multi-leg list → send → candles plot; drill a spread chip; confirm `options/spread-chart` redirects.
