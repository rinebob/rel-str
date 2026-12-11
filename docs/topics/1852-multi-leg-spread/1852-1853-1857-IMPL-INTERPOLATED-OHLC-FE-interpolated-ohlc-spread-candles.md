**Topic:** Interpolated OHLC Options  
**Topic Slug:** interpolated-ohlc  
**Thread:** Spread Candles  
**Thread Slug:** spread-candles  
**Issue:** #1857  
**Thread Parent:** #1853  
**Topic Parent:** #1852  
**Domain:** MULTI-LEG-SPREAD  
**Type:** IMPL  
**Status:** Draft  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-09  

# Implementation Plan — FE: Spread items through the plotted-contract pipeline

## Architecture overview

One pipeline, one store. `PlottedEntry` widens to contract|spread (SHARED); `loadPlotted` gains a second fetch branch that batches spread entries through the new `getSpreadTimeSeriesBatch` callable in ≤200 chunks and merges normalized results into `plottedContracts`. The contract-list picker's send becomes spread-aware: position rows with ≥2 option legs emit spread entries, 1-leg rows emit contract entries. Everything downstream — `renderedSeries`, `plottedChartSeries`, chips, focus, disclaimer dedupe, clip-to-entry, context window — works unchanged because spread items normalize to the same record/series shapes at insert. The entire legacy spread surface (page, component, dialogs, store, services, nav) is deleted; `SPREAD_CHART` redirects to `OPTION_CHART`.

## Boundary

**In scope:** `contract-list-emit.util.ts`, `contract-list-session.store.ts` (send path only), `option-chart-list.service.ts`, `option-chart-load.service.ts`, `plotted-contracts-feature.ts`, `options-contract-chart-series.builder.ts`, `option-chart.component.ts`, `spread.service.ts`, routing/nav files, and all spread-* deletions.

**NOT in scope:** shared types/utils (SHARED), the callable/proxy/rules (BE), normalized chart mode (Thread #1871), span markers on spreads (#1875), pick-doc/parametric resolution (rows carry concrete legs), PaperTrade→spread plotting (positions come from contract-list rows, not paper trades — same leg data, different seam).

## Files

```
src/app/features/savant-trader/utils/contract-list-emit.util.ts        — modified: spread-aware row→entry mapping
src/app/features/savant-trader/utils/contract-list-emit.util.spec.ts   — modified
src/app/features/savant-trader/utils/spread-observation.utils.ts       — NEW (or fold into emit util): batch item → PlottedSeriesResponse normalization calls shared helpers
src/app/features/savant-trader/stores/plotted-contracts-feature.ts     — modified: parsed/data widen, loadPlotted spread branch, focusPlotted spread path
src/app/features/savant-trader/stores/plotted-contracts-feature.spec.ts — modified
src/app/features/savant-trader/stores/contract-list-session.store.ts   — modified: entries-based send alongside lines
src/app/features/savant-trader/stores/spread-viewer.store.ts(.spec)    — DELETED
src/app/features/savant-trader/pages/option-chart/option-chart-load.service.ts   — modified: retarget/rejected widened, textarea rewrite drops spreads
src/app/features/savant-trader/pages/option-chart/option-chart-list.service.ts   — modified: send path routes entries
src/app/features/savant-trader/pages/option-chart/option-chart.component.ts      — modified: spread label, chip/label plumbing
src/app/features/savant-trader/components/contract-list-picker/...     — modified: send emits entries (preview stays line-shaped)
src/app/features/savant-trader/components/options-contract-chart/options-contract-chart-series.builder.ts — modified: pane presence-gating + span-marker suppression
src/app/features/savant-trader/services/spread.service.ts              — modified: shrink to getSpreadTimeSeriesBatch$ transport
src/app/features/savant-trader/services/spread-list.service.ts         — DELETED
src/app/features/savant-trader/pages/spread-chart/                     — DELETED (page)
src/app/features/savant-trader/components/spread-chart/                — DELETED
src/app/features/savant-trader/components/spread-builder-dialog/       — DELETED
src/app/features/savant-trader/components/save-list-dialog/            — DELETED
src/app/core/core-routes.ts                                            — modified: SPREAD_CHART → redirect to OPTION_CHART
src/app/core/common/constants.ts                                       — modified: nav entry + PAGE_INFO removed
src/app/core/common/interfaces.ts                                      — modified: AppRoutes.SPREAD_CHART (keep enum member for redirect target or remove per redirect approach)
src/app/core/core-routes.spec.ts, nav-sections.spec.ts                 — modified
```

## Modules

### 1. `contract-list-emit.util.ts` — spread-aware emit (modified)

`rowsToPlottedEntries` currently maps pick rows → contract entries. Widen (or sibling `rowsToMixedEntries`) so position rows map by leg count:

- ≥2 option legs → `positionLegsToSpread` (shared): success → one `PlottedSpreadEntry` keyed by leg-set signature, `openDate`/`markerDates` = unioned pick days of that leg set, `label = spreadLabel(earliestDate, templateId)`; classify-null or stock-leg rows → `{rejected}` with reason `'unsupported-spread'` / `'stock-legs'`.
- 1 option leg → existing contract entry path (leg's `contractId` — identical to today).
- Rows are grouped by contract/leg-set for `markerDates` union — same dedupe semantics as now.

Return shape becomes `{entries: PlottedEntry[], rejected: RejectedEntry[]}` — mirroring `parsePlottedEntries`'s contract so `emitEntriesToChart`'s rejection channel carries them unchanged.

### 2. `plotted-contracts-feature.ts` — the core seam (modified)

- `PlottedContract`: `parsed: ParsedOccContractId | PlottedSpreadMeta`; `data: PlottedSeriesResponse | null`. `PlottedSpreadMeta` carries `{kind:'spread', contractID: recordKey, symbol, expiration, label}` — the `contractID` field holds the leg-set signature so every `parsed.contractID`/`c.parsed.symbol`/`c.parsed.expiration` read site compiles unchanged.
- `loadPlotted(entries)`: the entry loop narrows with `isSpreadEntry`. Contract entries → existing `parseOccId` path verbatim. Spread entries → record keyed by `spreadRecordKey(legs)` (prior-record preservation + errored re-queue identical to contracts) → pushed onto a `toFetchSpreads` list instead of `toFetch`.
- After the contract worker block, a **spread fetch block**: chunk `toFetchSpreads` ≤200 → `firstValueFrom(spreadService.getSpreadTimeSeriesBatch$(defs))` → per-item `results` → success items `spreadResultToPlottedData` → status `loaded`/`error` into the same record, same progress counter (`done`/`total` covers contracts + spreads — one total), same remove-during-flight guard. Chunking sequential (≤200 per callable call); no per-item concurrency needed within a chunk.
- `focusPlotted(id)`: spread key → bypass `loadContract` — set the focused-view signals from the stored record (`contractData` = normalized `data`, no refetch, `chartFocusContractId` = key). The focused view's `parsedOccId` stays null for spreads — the page label path reads the meta label instead (see §5). Requires the viewer slice's `contractData` type to accept `PlottedSeriesResponse` — widen alongside.
- `removePlotted`/`clearPlotted`/hover/pin guards — already key-string based; work unchanged.

### 3. `option-chart-load.service.ts` — emit widens (modified)

- `retargetUnderlying`: contract entries keep `parseOccContractId(e.contractId).symbol`; spread entries read `e.spread.symbol`. Wrong-underlying spreads → `rejectedEntries` `'wrong-underlying'` same as contracts.
- `RejectedReason` += `'unsupported-spread'` + `'stock-legs'` (+ labels in `rejectionReasonLabel`).
- Textarea rewrite after a successful send: spread entries drop out (they can't serialize to `date,id` lines — accepted v1 gap; rewrite only contract lines).

### 4. `contract-list-session.store.ts` + picker + `option-chart-list.service.ts` — send path

- `sendSelected` stays line-shaped for the preview; add `sendSelectedEntries(): PlottedEntry[]` (via the widened emit util) used by the real send. The picker's `emittedLines` preview computed keeps showing `date,id` lines for contract rows — spread rows can preview as their label or leg count (minor UI detail; simplest: preview shows `{entryDate},{templateId} spread` or is left out — decide during impl, not a contract).
- `emitSessionLines`/`onListSend` routes: picker send → `emitEntriesToChart(entries)` — which also bypasses the textarea-parse path (same precedent as results sends). `?results=` flow is contract-only and unchanged.
- List doc name for labels: `OptionsContractListUi.templateId` is the template name baked into `spreadLabel` — pass it through the emit call.

### 5. `option-chart.component.ts` — label + chips

- `plottedLabel`: spread meta → return `meta.label` (`{openDate} {templateId}`); contracts unchanged.
- `plottedChartSeries` mapping: `strike: meta ? NaN : c.parsed.strike`, `label`, `expiration`, `openDate`, `markerDates`, `points` — all keyed off `entry`/record so spreads flow through identically.
- `chipContracts`/`chipColor`/`chartHighlight`/`boundHiddenIds` — key-string based, unchanged.
- `chartOhlcDisclaimer` — spread `data.ohlcDisclaimer` dedupes into the same `Set` — works unchanged.

### 6. `options-contract-chart-series.builder.ts` — two render rules (modified)

- **Span-marker suppression:** `computeMarkerSpans` skips items whose `strike` is non-finite (spread items pass `strike: NaN` — cleaner than a `kind` tag; NaN-strike items can never meaningfully draw a strike-level span).
- **Pane presence-gating:** the single-view lower panes become data-driven — IV pane iff any `iv` non-null, greeks iff delta||gamma non-null, volume/OI iff either non-null. `LOWER_PANE_AXES` rowIndexes must become dynamic (compact the row indexes of the panes actually emitted — verify against the component's `rows` array wiring; the pane axes' rowIndex values correspond to row slots and currently assume all three rows exist).
- Candle spec, wick-clamp, negative values, color/dim logic — already correct from Stream A; spread items add no new branches.

### 7. `spread.service.ts` — transport only (modified)

Shrink to `getSpreadTimeSeriesBatch$(req): Observable<SpreadTimeSeriesBatchResponse>` via `httpsCallable` (same pattern as `OptionsContractService`'s callable wrappers). All run/list/status code deletes with it.

### 8. Deletions + routing

- Delete: `pages/spread-chart/`, `components/spread-chart/`, `components/spread-builder-dialog/`, `components/save-list-dialog/`, `stores/spread-viewer.store.*`, `services/spread-list.service.ts` — grep for residual imports across `src/` and specs before done.
- `core-routes.ts`: `SPREAD_CHART` → `redirectTo: 'options/chart'` (keep a redirect so saved links/bookmarks land on the unified page — path segment can stay the enum value or a literal).
- `constants.ts`: remove the `spread-chart` nav item + `PAGE_INFO[SPREAD_CHART]`; `interfaces.ts`: `AppRoutes.SPREAD_CHART` — remove if the redirect uses a literal path (specs updated accordingly).

## Contracts

Only consumer of SHARED contracts: `PlottedEntry` union, `SpreadTimeSeriesBatch*`, `SpreadDefinition`/`SpreadLeg`, the shared utils. The callable contract is BE's — FE issues `getSpreadTimeSeriesBatch` via `httpsCallable`.

## Decisions

- **One fetch loop per kind inside `loadPlotted`, one progress total** — over a separate `loadSpreads` method: authoritative-set semantics, dedupe, and remove-during-flight already solved in one place.
- **Normalize at insert, `PlottedSeriesResponse` as `data` type** — over a `kind` tag on records: every projection/`parsed` read site stays single-path.
- **`strike: NaN` suppresses the span marker** — over a `kind`/`hasSpan` flag: a non-finite strike is already meaningless to the marker; no new field.
- **Spread entries go through `emitEntriesToChart`, never the textarea** — over a signed-leg text serialization: lines can't carry leg sets; the entries path exists precisely for structured sends (#1431 precedent).
- **`focusPlotted` bypasses `loadContract` for spreads** — over refetching: the batch already holds the data; the focused view is a projection, not a fetch.
- **`spread-viewer.store` fully deleted** — nothing in it survives (underlying bars live in `underlying-bars-feature`; chartMode belongs to #1871).

## Sequence / phases

- **FE-1 (foundation):** emit util widening + session/picker send path + load-service widening — spread entries reach `loadPlotted` (can land while the fetch branch is WIP; entries sit `loading`/`error` visibly).
- **FE-2 (pipeline):** `PlottedContract`/`parsed`/`data` widening + `loadPlotted` spread branch + `spread.service.ts` transport + `focusPlotted` path.
- **FE-3 (rendering):** series-builder pane gating + marker suppression + page label/chips.
- **FE-4 (decommission):** page/component/store/service deletions + route redirect + nav removal — last, after spread loading is verified working on the unified page.
- Cross-area blocker: FE-2 needs the BE callable deployed (or emulated) and SHARED types built.

## Prior art / regression

- `plotted-contracts-feature.ts` — keep/merge/re-queue semantics, remove-during-flight guard, progress-null-on-clear must stay identical for contracts.
- `emitEntriesToChart` (#1431 results sends) — programmatic send precedent.
- `options-contract-chart-series.builder.spec.ts` + Stream A candle specs — render-rule assertion style.
- `contract-list-emit.util.spec.ts` — entry-mapping spec patterns.
- Regression guard: single-contract load, paste `date,id` lines, `?list=`/`?results=` sends, chip hover/pin/focus/remove — all unchanged.

## Verify relay

- `npx jest src/app/features/savant-trader` — updated + new specs green.
- `npx tsc --noEmit` — union narrowing resolves everywhere `parsed`/`entry` is read.
- Manual: `/options/chart` → contract lists picker → select a multi-leg list → spreads plot as candles; single-leg list → contracts plot (unchanged); `options/spread-chart` URL redirects.

## Risks / open seams

- **`chartFocusContractId`/focused-view signal types** — the focused path reads `contractData`/`parsedOccId` typed contract-shaped; widening those signals is the fiddliest seam (single view must render a spread without a `parsedOccId`).
- **Pane row compaction** — `LOWER_PANE_AXES` rowIndexes are static constants; dynamic gating must compact rows or blank rows appear.
- **Picker send shape change** — `sendSelected` consumers (specs, the results-narrow override) expect `string[]`; introducing an entries channel touches the picker's `onSend` contract — keep the lines channel for contract-only sends or migrate cleanly (impl decides, keep one path).
- **Mixed-set `allDates`/`contextAnchor`** — spread `parsed.expiration`/`symbol` must behave for axis endpoints and underlying anchoring; a spread on a different symbol than the page is rejected at retarget (same as contracts).

## Implementation notes (#1890 — recorded at impl)

- **Send shape: one entries channel** — per the "migrate cleanly" option in Risks: `sendSelected` became `sendSelectedEntries(): {entries, rejected}`; the picker's `onSend` contract is `(result: RowsToEntriesResult) => void`. The `string[]` channel stays only as the textarea/paste path (`emitLinesToChart` — generator + manual sends); nothing list-scoped produces lines anymore. `emittedLines`/`lastEmitted` remain line-shaped previews (observability only — spreads preview as `date,{label}`).
- **`RowsToEntriesResult.rejected` rides `carryRejections`** — `emitEntriesToChart(entries, {carryRejections})` merges emitter-classified rejections (`unsupported-spread`, `stock-legs`) into the same `rejectedEntries` notice as parse/underlying rejects; a rejection-only send surfaces the notice without loading.
- **`OptionsContractListUi` widened to v2 rows** — `rows: ContractListRow[]` (position rows), plus `legMetas: PickDocMeta[]`; `pickDocMeta` kept as a derived aggregate (Σ picks/misses, unioned window, first leg's coordinate/grid) so every coverage/provenance readout works unchanged. The Firestore converter normalizes legacy v1 docs through `v1RowsToPositionRows` — readers see one row shape.
- **Ripple migrations the boundary list didn't name:** `option-chart-replay.service` (Wednesday slice now filters to 1-option-leg rows — multi-leg can't serialize to `date,id`); backtest `options-replay-contract-list-table`/`dialog` (per-leg row render; inspect emits `{contractId, entryDate}`); picker rows tab renders one `<tr>` per leg with a `{N} legs` badge; readout "unique contracts" → "unique entries".
- **Results-narrow Send stays result-scoped** — emitted entries whose contractId names a result trade map back to the result entry (markers survive); unmatched entries (extra checked rows, spread rows) drop, same as the lines contract's semantics.
