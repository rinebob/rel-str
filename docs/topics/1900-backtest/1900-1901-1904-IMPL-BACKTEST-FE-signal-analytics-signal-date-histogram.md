**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Historical Signal Date Histogram  
**Thread Slug:** signal-date-histogram  
**Issue:** #1904  
**Thread Parent:** #1901  
**Topic Parent:** #1900  
**Domain:** BACKTEST  
**Type:** IMPL  
**Status:** Draft  
**Created:** 2026-12-09  
**Last Updated:** 2026-12-09  

# Implementation Plan — FE: Signal Date Histogram Surface

## Architecture overview

A display mode on the existing `flex-chart-sandbox` page — a dedicated `ejs-chart` surface (the `AnalysisHistogramComponent` precedent), NOT a flex-chart indicator. The histogram is the main chart; a picked ETF's price overlays it.

```
sandbox header: view-mode button group [Chart | Signals]  (data-testid='view-*')
        │
        ▼  (Signals mode)
signal-histogram.store (signal store — owns the lifecycle)
  ├─ load asset: fetch('assets/data/signal-histogram.json') → validate version
  ├─ filter signals: sectors/industries/capTiers/lists (multi-select sets)
  ├─ buckets = aggregateSignalRows(rows, attrs, filters)        [SHARED]
  ├─ overlay symbol pick (default 'SPY') → LocalBarReadService daily bars
  └─ selectedDate (click) → contributing symbol lists
        │
        ▼
signal-histogram.component (dumb view)
  ├─ filter bar (sector/industry/capTier/list selects + overlay picker)
  ├─ ejs-chart: Category x-axis (dates), signed y
  │    ├─ Column 'longs'  (+N, green)
  │    ├─ Column 'shorts' (−N, red)
  │    └─ Line 'overlay'  (ETF close, secondary opposed axis)
  └─ drill-down panel: date → long symbols / short symbols
```

The sandbox's symbol chart machinery (indicator stack, TWO_DAY folding, synthetic presets) is untouched — Signals mode swaps the chart region only.

## Boundary

Covers: the view-mode toggle on the sandbox page, the histogram component + store, the filter controls, the ETF overlay fetch, the drill-down panel. NOT-scope: no changes to flex-chart internals, no new route, no backend work (asset is committed JSON; overlay bars via existing `LocalBarReadService`), no suppressed/W_/2D_ data (asset doesn't carry it).

Cross-area handoffs: consumes `SignalHistogramArtifact`/`aggregateSignalRows`/`UNCLASSIFIED` from SHARED; reads the JSON asset BE generates.

## Files

```
src/app/features/savant-trader/stores/signal-histogram.store.ts                 — NEW: signal store
src/app/features/savant-trader/components/signal-histogram/
  signal-histogram.component.ts                                               — NEW: dumb ejs-chart view
  signal-histogram.component.html                                             — NEW
  signal-histogram.component.scss                                             — NEW
src/app/features/savant-trader/stores/signal-histogram.store.spec.ts            — NEW: store spec
src/app/features/savant-trader/components/signal-histogram/
  signal-histogram.component.spec.ts                                          — NEW: view spec
src/app/features/savant-trader/pages/flex-chart-sandbox/
  flex-chart-sandbox.component.ts                                             — modified: viewMode signal + toggle handler
  flex-chart-sandbox.component.html                                           — modified: header button group + @if region swap
  flex-chart-sandbox.component.spec.ts                                        — modified: mode-swap coverage
src/assets/data/signal-histogram.json                                         — GENERATED (BE output, committed)
```

## Modules

### 1. `stores/signal-histogram.store.ts` — feature store (new)

Per the feature-state convention: all lifecycle state lives here; the component is a dumb view.

- `artifact` — loaded once via `fetch`/`HttpClient` on first entry into Signals mode; `version` mismatch → `loadError` state with visible message (stale-asset guard from the SHARED contract).
- `filters` — `sectors`/`industries`/`marketCapTiers`/`lists` as `Set<string>`s in a `SignalHistogramFilter` (SHARED type); empty set = unconstrained. Filter options derived from the attr table itself (distinct values), so the UI always reflects the generated universe.
- `buckets` — `computed(() => aggregateSignalRows(...))`.
- `overlaySymbol` — default `'SPY'`; `overlayBars` fetched via `LocalBarReadService.getDailyBars(symbol)` (year-doc reads `symbol-data/{SYM}/daily/{year}`); per-date close joined to category labels.
- `categories` — sorted union of bucket dates (the x-axis domain; independent of the overlay — overlay points that miss a category simply gap).
- `selectedDate` + `selectedDateDetail` — click selection → `{longSymbols, shortSymbols}` for the drill-down panel.

### 2. `components/signal-histogram/` — dumb view (new)

`ejs-chart`, providers `ColumnSeriesService, LineSeriesService, TooltipService, LegendService, ScrollBarService` (pattern from `AnalysisHistogramComponent`):

- `primaryXAxis`: `valueType: 'Category'` (date strings), `labelIntersectAction: 'Rotate45'`, `enableScrolling`/`scrollbar` for ~2000 categories.
- `primaryYAxis`: signed counts, zero line via axis line style.
- Column series `longs` (green `#2e7d32` family) and `shorts` (negative, red) — grouped columns show both when a date fires both directions.
- Line series on `axes` secondary Y-axis `opposedPosition` — ETF close; `connectType` default joins category-matched points.
- Tooltip: `{date}: {longs} long / {shorts} short` per column hit.
- `(pointClick)` → store `selectDate`.
- Filter bar: multi-selects following the signal-review/group-panel pattern (sector, industry, cap tier, list); overlay symbol input + 'none' option.
- Drill-down panel below chart: `longSymbols`/`shortSymbols` chips/lists for `selectedDate`.
- Empty/loading/error states: asset-missing → "run the generator" message; version mismatch → regenerate message.
- literal-sweep exceptions on e-series fills — canvas-rendered literals, same convention as analysis-histogram.

### 3. `flex-chart-sandbox.component` — mode host (modified)

- `viewMode = signal<'chart' | 'signals'>('chart')`; header button group `[Chart | Signals]` matching the existing `mode-real`/`mode-synthetic` button pattern (`data-testid='view-chart'`/`'view-signals'`).
- Chart region wraps in `@if (viewMode() === 'chart')`; histogram in the else branch. Existing symbol controls stay functional in Chart mode; in Signals mode they're irrelevant (histogram owns its controls).
- No coupling into the sandbox's data loaders — the histogram store is self-sufficient.

## Contracts

Reads `src/assets/data/signal-histogram.json` → `SignalHistogramArtifact` (SHARED). Calls `aggregateSignalRows` (SHARED). Reads `symbol-data` via `LocalBarReadService` (existing). No writes, no new endpoints.

## Decisions

- **`ejs-chart` on the sandbox page, not a flex-chart indicator** — the histogram aggregates across symbols; a per-symbol chart's data lifecycle is the wrong host (rejected: `IndicatorConfig.data` custom indicator — couples to the symbol's bar domain and the indicator stack).
- **Display mode inside the sandbox page, not a new route** — user call; keeps one dev entry point (rejected: dedicated route — user declined).
- **Two column series vs one signed column** — dates can fire both directions; grouped columns keep both (rejected: net longs−shorts — loses directional detail).
- **Category axis over DateTime axis** — every category is a real signal date; no weekend/holiday gap treatment needed, and the "functions like a date axis" ask is met (rejected: DateTime — sparse data wastes axis space and complicates the overlay join).
- **Drill-down = click → panel, not tooltip** — peak days carry ~245 contributing symbols; tooltips can't hold that (rejected: tooltip listing — unusable at that cardinality).
- **Attr values drive filter options** — options derive from the generated universe, so stale filters can't reference phantom buckets.

## Sequence / phases

- Phase 1: store + spec (asset load, filter→buckets, overlay join, selection) — mocked fetch/`LocalBarReadService`.
- Phase 2: component + spec (chart config, series mapping, filter UI, drill-down, states).
- Phase 3: sandbox integration (view toggle, region swap, spec).
- **Blocked by:** SHARED Phase 1; full-run asset (BE Phase 2) only needed for real-data eyeballing — all specs run on fixture artifacts.

## Prior art / regression

- `components/analysis-views/analysis-histogram.component.{ts,html}` — THE render precedent: standalone `ejs-chart`, Column series, providers list, `pointColorMapping`, literal-sweep comment convention, empty-state pattern.
- `pages/signal-review` + `components/group-panel` + `stores/group.store` — sector/industry/capTier grouping and list-filter dropdown conventions (`SymbolListFilter`, `NO_MEMBERSHIP`, `OPTIONS_ENABLED` sentinels in `common/constants.ts`).
- `core/services/local-bar-read.service.ts` — `symbol-data` read path for overlay bars.
- `flex-chart-sandbox.component` header — `dataMode` button group is the exact toggle pattern to imitate.
- Feature-state convention (AGENTS.md) — dedicated signal store; component stays a dumb view.
- Regression fence: Chart mode must behave identically — the only change is the header toggle + region `@if`.

## Verify relay

```powershell
npx jest src/app/features/savant-trader/stores/signal-histogram.store.spec.ts
npx jest src/app/features/savant-trader/components/signal-histogram
npx jest src/app/features/savant-trader/pages/flex-chart-sandbox
```

Manual: `ng serve` → `/flex-chart-sandbox` → Signals mode → filters re-aggregate live; SPY overlay aligns to clustered dates; click a peak date → symbol list.

## Risks / open seams

- **~2000 categories** — Syncfusion category-axis scrolling must be on from day one; eyeball performance on the full asset, not a slice.
- **Asset staleness** — header shows `generatedAt` so a stale file is visible, not silently old.
- **Overlay domain mismatch** — SPY trades every session; signal dates are a subset, so the line just doesn't mark non-signal days (acceptable — confirmed with user via design intent). If alignment feels off later, switch categories to the overlay's full trading calendar.
- **List-tag semantics** — `lists[]` reflects universe membership at generation, not live membership; the filter label should say e.g. "universe: PRIMARY" to avoid implying it tracks live lists.
