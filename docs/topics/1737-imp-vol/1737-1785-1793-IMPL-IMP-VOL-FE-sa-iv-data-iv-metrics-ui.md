**Topic:** SA IV Data  
**Topic Slug:** sa-iv-data  
**Thread:** Implement FE support for all IV Metrics  
**Thread Slug:** iv-metrics-ui  
**Issue:** #1793  
**Thread Parent:** #1785  
**Topic Parent:** #1737  
**Domain:** IMP-VOL  
**Type:** IMPL  
**Status:** Draft  
**Created:** 2026-11-29  
**Last Updated:** 2026-11-29  

# Implementation Plan — FE: IV Metrics UI

## Architecture overview

Two FE surfaces over three live data seams, plus a thin domain service:

- **`IvMetricsService`** (new, `savant-trader/services/`) — `httpsCallable` wrappers over the live `getIvMetrics`/`getIvRank` onCall callables, typed against `@iv-metrics/contracts`. Dedicated service — NOT added to the 766-line `RelStrDbV2Service` god-service; follows the `PaperTradingService`/`OptionsStrategyService` domain-service pattern.
- **`/options/iv-rank` page** — dedicated route under the Options lazy-load group in `core-routes.ts` + nav entry in the Options section of `constants.ts`. A dedicated `IvRankStore` (withSignals — the feature-state convention: fetch → filter → sort lives in the store, the component is a dumb view) calls `getIvRank`, intersects the snapshot with `st-symbol-lists` PRIMARY ∪ SECONDARY membership (list members missing from the snapshot render as `—` rows, not hidden), and renders the full column set. Row click → `chart-view?symbol={sym}&iv=1`.
- **Chart-view IV overlay** — a new chart indicator option that adds an `iv30` line bound to an opposed y-axis on the price pane (flex-chart `chartAxes` — the same multi-axis mechanism lower panes use, applied to a main-pane overlay). One `getIvMetrics` call per symbol for the full available range; client-side windowing to the visible range — no refetch on pan/zoom/range change. The `?iv=1` deep-link param toggles the indicator on arrival.
- **Earnings markers** — `RobinhoodMcpClientService` gains a typed `getEarningsResults` method over `RobinhoodMcpObservationService.executeTool('get_earnings_results')` (no new BE surface). Chart-view renders small bottom-edge markers: `am` report → its own bar, `pm` report → the next trading bar.

## Boundary

FE only. The BE callables and `@iv-metrics/contracts` shipped in #1745/#1749 and are unchanged. Explicit NOT-scope:

- No BE functions changes, no new callables, no SA endpoint work.
- No Firestore persistence — no caching layer; fetch-per-view is sufficient (SA's population is the options-enabled subset, bounded).
- No earnings module — markers are informational only.
- No scanner `ivRank`/`iv52weeks*` field changes — different source, separate decision.
- No changes to existing chart indicators or the bar pipeline — the overlay is additive.
- `st-symbol-lists` is read-only here — membership intersect, never writes.

## Files

```
src/app/core/common/constants.ts                                    — modified: +CallableName.GET_IV_METRICS/GET_IV_RANK, +AppRoutes.IV_RANK, +nav entry (Options section)
src/app/core/core-routes.ts                                         — modified: +options/iv-rank lazy route
src/app/features/savant-trader/services/iv-metrics.service.ts       — NEW: getIvMetrics$/getIvRank$ typed wrappers
src/app/features/savant-trader/services/iv-metrics.service.spec.ts  — NEW: spec
src/app/core/robinhood-mcp/robinhood-mcp-client.service.ts          — modified: +getEarningsResults typed method
src/app/core/robinhood-mcp/types/robinhood-mcp.types.ts             — modified: +EarningsResult type(s)
src/app/features/savant-trader/pages/iv-rank/iv-rank.component.ts   — NEW: page (dumb view)
src/app/features/savant-trader/pages/iv-rank/iv-rank.component.html — NEW: table + filter/sort chrome
src/app/features/savant-trader/pages/iv-rank/iv-rank.component.scss — NEW: bounded page + scroll-contained table
src/app/features/savant-trader/pages/iv-rank/iv-rank.component.spec.ts — NEW: spec
src/app/features/savant-trader/stores/iv-rank.store.ts              — NEW: fetch/intersect/filter/sort state
src/app/features/savant-trader/stores/iv-rank.store.spec.ts         — NEW: spec
src/app/features/savant-trader/stores/iv-series.store.ts            — NEW: per-symbol full-series cache + earnings
src/app/features/savant-trader/stores/iv-series.store.spec.ts       — NEW: spec
src/app/features/savant-trader/pages/chart-view/chart-view.component.ts — modified: ?iv=1 consumer
src/app/features/savant-trader/utils/chart-indicators/iv-overlay.ts — NEW: iv30 series + opposed-axis config + earnings markers
src/app/features/savant-trader/utils/chart-indicators/iv-overlay.spec.ts — NEW: spec
src/app/features/savant-trader/common/indicator.types.ts            — modified: IV indicator option registration (if the registry lives here)
scripts/verify/iv-metrics-ui.ts                                     — NEW: dry + --live legs
scripts/verify/run-all.ts + README.md                               — modified: registration
```

## Modules

### 1. `services/iv-metrics.service.ts` — `IvMetricsService` (new)

```ts
getIvMetrics$(symbol: string, from: string, to: string, metrics?: string[]): Observable<IvMetricsResponse>
getIvRank$(params?: GetIvRankRequest): Observable<IvRankResponse>
```

Thin `httpsCallable` wrappers typed against `@iv-metrics/contracts` — same shape as the `DIAGNOSE_PAIR_DAYS`/`PROMOTE_TO_TRACKED` wrappers on `RelStrDbV2Service`. No retry/caching — pass-through like the callable itself.

### 2. `robinhood-mcp-client.service.ts` — `getEarningsResults` (modified)

Typed method over `this.mcp.executeTool('get_earnings_results', { args: { symbol } })` returning `EarningsResult[]` (`{year, quarter, eps:{estimate,actual}, report:{date, timing:'am'|'pm', verified}}` — capture `docs/topics/657-rh-mcp/captures/ro-earn-res-01.json`). Follows the existing `get_pnl_trade_history` typed-method precedent.

### 3. `stores/iv-rank.store.ts` — `IvRankStore` (new)

withSignals store: `rows` (fetched `IvRankRow[]`), `listMembers` (PRIMARY ∪ SECONDARY symbols from `SymbolListStore`), `displayRows` (intersect only — no-data members dropped; coverage rides a header stat), `filter`/`sortField`/`sortDir` + derived `visibleRows`. `load()` calls `getIvRank$` once; all sorting/filtering is client-side on the snapshot.

### 4. `pages/iv-rank/iv-rank.component.*` — page (new)

Dumb view over the store: symbol text input, clickable numeric column headers (rank/pct/N), row-click `router.navigate` to `chart-view` with `{symbol, iv: 1}` query params. Bounded-page + `.table-wrap` scroll containment — the `vl.bounded-tab-group`/`dense-table` conventions from options-strategy-dashboard.

### 5. `stores/iv-series.store.ts` — `IvSeriesStore` (new)

Per-symbol one-shot fetch of the full `iv30` series + earnings results: `seriesFor(symbol)`, `earningsFor(symbol)`, in-flight dedupe, cache lifetime = session (no eviction needed for a handful of symbols per session).

### 6. `utils/chart-indicators/iv-overlay.ts` (new)

The chart-side converter: takes `{bars, iv30 series, earnings}` → the extra `chartAxes` entry (opposed side, IV scale) + the line series config bound to that axis + bottom-edge earnings markers (bar-resolved: `am` → same bar, `pm` → next bar via the bars array). Gaps where `iv30` is absent render as series gaps, never zeros.

### 7. `chart-view.component.ts` + indicator registration (modified)

The IV indicator option lands wherever `chart-view` registers its available indicator options (toolbar `indicatorOptions`/menu); toggling it adds the overlay to the main-pane config via `IvSeriesStore`. `?iv=1` query-param consumer applies the toggle on arrival — beside the existing `?symbol=` handler.

## Contracts

No new wire contracts — the callables and `@iv-metrics/contracts` are shipped and live-verified (#1750). FE-internal additions:

- `CallableName.GET_IV_METRICS = 'getIvMetrics'`, `GET_IV_RANK = 'getIvRank'` — must match the deployed function names exactly.
- Deep-link: `chart-view?symbol={sym}&iv=1` — `iv=1` is the contract between the table and the overlay; the table emits it unconditionally (a no-op until the overlay lands).
- `EarningsResult` FE type — mirrors the RH MCP tool response; lives in `robinhood-mcp.types.ts`.

## Decisions

- **Dedicated `IvMetricsService`** over adding to `RelStrDbV2Service` — the god-service is already 766 lines; IV is a self-contained domain (Dr. Reed challenge: don't compound it).
- **Dedicated `IvRankStore`/`IvSeriesStore`** over component-local signals — the feature-state convention (fetch→refine→render never lives in the component).
- **`ivN` columns rendered as data, not hidden** — the count is the trust signal; thin rows keep their `ivN` visible while gated rank/pct cells render `—`. (A `minN` row-hide was spec'd but removed in QA #1806 F1 — a fixed floor is unsatisfiable on short windows.)
- **Missing list members render `—` rows** — an empty rank cell is more truthful than absence; the user knows the symbol exists in their list.
- **Overlay task takes the `iv` deep-link consumer** — the table emits the contract from day one; the consumer lands with the surface that honors it.
- **Earnings rides the existing `rhApi` catalog** — zero BE surface; a typed method only.

## Sequence / phases

No cross-area blockers — single area. Order (table first — shallower surface, proves the plumbing):

1. **Task A — FE plumbing**: `CallableName` + `IvMetricsService` + `getEarningsResults` typed method + `EarningsResult` types.
2. **Task B — IV-rank table**: `IvRankStore` + `/options/iv-rank` page + route + nav + row→chart-view nav.
3. **Task C — IV overlay**: `IvSeriesStore` (series leg) + `iv-overlay` converter + indicator registration + `?iv=1` consumer.
4. **Task D — Earnings markers**: `IvSeriesStore` earnings leg + marker resolution in `iv-overlay` + chart render.
5. **Task E — verify script**: `scripts/verify/iv-metrics-ui` dry + `--live`.

Task B ships standalone value (the table works end-to-end; `iv=1` is inert). Task C unblocks the overlay; Task D is additive on C's store/converter.

## Prior art / regression

- Callable wrappers: `RelStrDbV2Service` `DIAGNOSE_PAIR_DAYS`/`PROMOTE_TO_TRACKED` pattern (specs in `rel-str-db-v2.service.spec.ts`).
- Table chrome + bounded scroll: `options-strategy-dashboard` post-#1716 layout (`vl.bounded-tab-group`, `.table-wrap`, `dense-table`).
- Nav/row-click→chart-view: scanner chart-popup `?symbol=` precedent (`chart-view.component.ts` line ~248).
- Overlay axis: `chart-data-adapter` `chartAxes` lower-pane mechanism — the impl adapts it for a main-pane overlay axis; the adapter's structural-axes reinit cost (3–5s full-chart reinit per the service comment) means the IV toggle should mount/unmount the axis declaratively, not per-frame.
- Regression pins: existing `chart-view` indicator toggles, `symbol-review`/scanner nav flows, flex-chart specs — IV is additive config; nothing existing reroutes.

## Verify relay

- `npx jest iv-metrics iv-rank iv-series iv-overlay robinhood-mcp-client chart-view` — touched suites.
- `npx tsc --noEmit` on touched files.
- `npx tsx scripts/verify/iv-metrics-ui.ts` (dry: contract-shape asserts through mocked seams) and `--live` (real callable + RH tool calls — rank row count, metrics series presence, earnings shape for a real symbol).
- Manual: `/options/iv-rank` on `ng serve` — filter/sort/row→chart; chart-view with IV on a real symbol.

## Risks / open seams

- **Opposed-axis on the main pane** — `chartAxes` is proven for lower panes; a main-pane overlay axis is new. If Syncfusion resists a second axis on pane 0, fallback is a normalized-index overlay (IV scaled to price axis) — worse, note it if hit.
- **`iv=1` emitted before the consumer exists** — documented no-op window; harmless but visible in the URL.
- **SA snapshot vs list membership drift** — a tracked-but-unranked symbol shows `—`; if SA's population diverges meaningfully from optionsEnabled the table gets sparse. Accept for v1 (PRD decision).
- **Earnings coverage** — RH returns history + upcoming; a symbol with zero earnings entries renders no markers (not an error).
- **10y callable cap** — series fetches request the full span; SA's materialization start bounds the actual data.
