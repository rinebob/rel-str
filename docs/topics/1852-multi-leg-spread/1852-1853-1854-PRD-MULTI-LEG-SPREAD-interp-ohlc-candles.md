**Topic:** Interpolated OHLC Options  
**Topic Slug:** interpolated-ohlc  
**Thread:** Spread Candles  
**Thread Slug:** spread-candles  
**Issue:** #1854  
**Thread Parent:** #1853  
**Topic Parent:** #1852  
**Domain:** MULTI-LEG-SPREAD  
**Type:** PRD  
**Status:** Approved  
**Created:** 2026-12-06  
**Last Updated:** 2026-12-07  

# PRD: Interpolated OHLC Candles — Unified Options Chart

## Problem Statement

The options chart renders every plotted series as a mark-price line. Savant (SA) now emits interpolated `open`/`high`/`low` per observation — BSM model re-prices at the underlier's daily OHL — on both `partnerHistoricalOptionsContractV2` and `partnerSpreadTimeSeries`/`partnerSpreadTimeSeriesBatch` (live 2026-12-05), so candlesticks are renderable for single-leg contracts *and* multi-leg spreads.

Two structural problems block consuming this cleanly:

1. **Two chart surfaces.** `app-options-contract-chart` (contract page) and `app-spread-chart` (spread page) duplicate chart functionality. The spread page is a strict subset of the contract chart plus a `chartMode` normalized toggle (the toggle's port to the unified page is owned by sibling Thread #1871 — sandbox prototype first).
2. **The spread acquisition pipeline is obsolete.** It was built as a Firestore run (orchestrator → Cloud Task worker per spread → job docs → FE polling) solely to fan out one SA call per spread definition. SA's batch endpoint accepts up to 200 definitions per request, which collapses the entire run to a single synchronous call — the same shape as the contract pipeline. SA composes the spread series server-side; there is no leg reconciliation on our side to preserve.

## Solution

One page — `/options/chart` — plots a homogeneous list of items. The chart cannot distinguish a contract from a spread; rendering is purely data-driven: observations carrying OHLC render as candles, observations without render as mark lines. All spread-specific machinery that differs from the contract pipeline "only because it's already there" is removed.

### Stream A — Contract candles (complete)

`partnerHistoricalOptionsContractV2` observations carry `open`/`high`/`low`; the chart renders `Candle` series when any aligned point has OHLC, `Line` otherwise. Tooltips, pinned window, axis ranges, and the `ohlcDisclaimer` footnote are wired. Implemented and tested — 208 specs green, uncommitted at PRD write time.

### Stream B — Unified chart page

The option-chart page absorbs spread *loading* only — through the existing **contract lists** picker in the left panel, whose position rows already carry resolved leg contracts — plus the underlying toggle. (The normalized chart mode toggle arrives via sibling Thread #1871.) Spread/strategy authoring and list management already live at `options/strategy/manage` and in the pick-doc list pipeline; the legacy `spread-builder-dialog`, `save-list-dialog`, `spread-lists` collection, and `spread-list.service` are the retired paths and are deleted with the page. `SPREAD_CHART` nav entry is removed and its route redirects to `OPTION_CHART`. `app-spread-chart`, the spread-chart page, and `spread-viewer.store` are deleted.

`PlottedEntry` widens with a spread variant; `loadPlotted` gains a batch fetch branch that merges spread results into the same `plottedContracts` record. The page still projects one homogeneous `PlottedChartContract[]` — no `kind` discrimination; spread items get no span markers in v1 (deferred to #1875).

### Stream C — Spread batch acquisition

A new sync callable posts `SpreadDefinition[]` (plus optional shared `startDate`/`endDate`) to `partnerSpreadTimeSeriesBatch`. The FE chunks spread entries into ≤200-per-call batches and merges per-item results: success → plotted item with series + envelope (normalized to the contract response shape); failure → the existing rejected-entries mechanism. `SpreadObservation` gains `open`/`high`/`low`; `SpreadTimeSeriesResponse` gains `ohlcMethod`/`ohlcDisclaimer`/`contractLength`.

The run infrastructure (orchestrator, Cloud Task worker, run/job Firestore docs, run service, progress UI) is deleted.

## System Context

```mermaid
flowchart LR
    subgraph FE["/options/chart (unified page)"]
        CID["Contract id entry / textarea"]
        CLP["Contract lists picker<br/>(position rows carry legs)"]
        subgraph STORE["options-contract-viewer.store"]
            LP["loadPlotted(entries)<br/>PlottedEntry widened: contract | spread"]
            PC["plottedContracts: Record&lt;key, item&gt;<br/>(one record for both kinds)"]
        end
        CHART["app-options-contract-chart<br/>candle if OHLC else line"]
        CID --> LP
        CLP --> LP
        LP --> PC --> CHART
    end
    subgraph BE["Firebase Functions"]
        C1["getHistoricalOptionsContract<br/>(existing passthrough)"]
        C2["getSpreadTimeSeriesBatch<br/>(new passthrough)"]
    end
    subgraph SA["Savant API"]
        E1["partnerHistoricalOptionsContractV2"]
        E2["partnerSpreadTimeSeriesBatch<br/>(≤200 defs/request, per-item results)"]
    end
    LP --> C1 --> E1
    LP --> C2 --> E2
```

## User Stories

### US-1 — Contract candlesticks

As a trader viewing a single option contract, I want to see candlesticks instead of a mark line, so that I can read the day's modeled price range at a glance.

*Acceptance criteria:*
- Loading a contract whose observations carry `open`/`high`/`low` renders a candlestick series in the contract's color (up candle = contract color, down = darker shade).
- Hover and the pinned data window show O/H/L/C per date.
- The interpolated-data disclaimer footnote appears when `ohlcMethod` is `"interpolated"`.

### US-2 — Spread candlesticks

As a trader viewing a multi-leg spread, I want to see its composed value as a candlestick, so that I get the same range information I get for single contracts.

*Acceptance criteria:*
- A loaded spread whose series carries OHLC renders candles under the same rule as contracts — no special casing.
- Negative spread values render correctly (axis is not clamped at zero).
- A spread `open` outside the `[low, high]` wick range still renders inside the visible candle (wick visually extended to cover open/close).
- The disclaimer footnote appears for interpolated spread series, deduplicated with any contract disclaimers.

### US-3 — One chart page for everything

As a trader, I want a single Options Chart page where contracts and spreads plot together, so that I don't switch pages to compare instruments.

*Acceptance criteria:*
- `/options/chart` renders any mix of plotted contracts and spreads in one chart.
- Every plotted item appears in the roster/chips UI uniformly.
- The spread-chart route redirects to `/options/chart`; no nav entry points to a spread-only chart.
- `app-spread-chart` and `spread-chart-page` no longer exist in the codebase.

### US-4 — Load multi-leg positions from a contract list

As a trader, I want the existing contract-list picker to send a list's multi-leg position rows to the chart as spreads, so that viewing strategy trades is as direct as loading a contract list today.

*Acceptance criteria:*
- The existing **contract lists** picker (left panel of `/options/chart`) is the entry point — no new picker UI.
- A position row with ≥2 option legs loads as ONE plotted spread (legs → `SpreadDefinition` → batch fetch); a row with exactly 1 option leg loads through the existing contract path.
- Rows containing stock/share legs are rejected with a reason (share legs deferred — no covered-call spreads).
- Each successfully fetched spread appears in the plotted roster; each failure appears as a rejected entry with its error message.
- Selections larger than 200 spreads still load completely (chunked requests).

### US-5 — Line fallback for non-interpolable data

As a trader, I want series without OHLC to still render as mark lines, so that missing interpolation never blanks my chart.

*Acceptance criteria:*
- An item whose aligned observations carry no OHLC renders the mark line, unchanged from today.
- Per-observation gaps within an OHLC series render as candle gaps, not zeroed candles.

### US-6 — Focused spread lower panes

As a trader focused on a single spread, I want its greeks in lower panes like a contract's, so that single-item analysis is consistent.

*Acceptance criteria:*
- A single focused spread shows delta/gamma lower panes.
- IV, volume, and open-interest panes do not render for spreads (fields absent).
- Contracts retain their existing pane set.

## Implementation Decisions

### Shared types

- `SpreadObservation` += `open?: string; high?: string; low?: string` (formatted strings, all-or-nothing per observation — same convention as contract V2).
- `SpreadTimeSeriesResponse` += `ohlcMethod?: "interpolated"; ohlcDisclaimer?: string; contractLength?: string`.
- New batch contract types: `SpreadTimeSeriesBatchRequest` (`spreads: SpreadDefinition[]`, optional `startDate`/`endDate` applied to all) and `SpreadTimeSeriesBatchResponse` (`ok`, `total`, `succeeded`, `failed`, `results[]` ordered by request index — success items mirror `SpreadTimeSeriesResponse` + `index`; failure items carry `index`, `error`, `code`).
- `PartnerEndpointPath` += `partnerSpreadTimeSeriesBatch`.
- `PlottedEntry` gains a spread variant — a position row's option legs (`{optionType, strike, expiration, direction}` from `PositionOptionLeg.contractId` + `side`), `openDate` = row `entryDate`, `markerDates` = days the same leg-set was picked, and a `label` = `{openDate} {templateId}` (interim naming — revisiting later).
- `PlottedContract` widens for spread items: record key = internal leg-set signature (never displayed); `parsed` supplies `{symbol, expiration}` from the legs; `data` stores the batch result normalized to the contract response shape (`price`→`mark`, OHLC/greeks passthrough, envelope fields incl. `ohlcDisclaimer`).
- `PlottedChartContract` stays a single homogeneous type — no `kind` tag (decided: the viewer must not distinguish).
- Spread points parse into the existing `ParsedObservation` shape: `mark = price`, `open/high/low` parsed via the same numeric parser, greeks passthrough, `iv`/`volume`/`openInterest` = null.

### Backend

- New callable `getSpreadTimeSeriesBatch`: passthrough POST to `partnerSpreadTimeSeriesBatch`; per-item results returned ordered by request index. Stateless, mirrors the contract callable pattern.
- Chunking lives **frontend-side**: `loadPlotted` iterates ≤200-definition batches for spread entries and merges results into the same `plottedContracts` record/progress machinery contracts use.
- Deleted: `spread-run-orchestrator`, `spread-run-worker`, `spread-run-model`, `spread-run.service`, the `spreadRunWorker` task queue, run/job Firestore collections and their rules/index entries, run-progress UI.

### State

- **One pipeline, one store.** `loadPlotted`/`plottedContracts` is the sole plotted-set machinery — `PlottedEntry` widens to carry spreads; the fetch dispatch branches on entry kind inside `loadPlotted`. `spread-viewer.store` is **deleted entirely** — nothing in it survives (underlying already lives in `underlying-bars-feature`; `chartMode` leaves with the deleted page and is owned by Thread #1871).
- The emit path is the existing `emitEntriesToChart(PlottedEntry[])` — the contract-list picker's send gains a spread-aware branch (`rowsToPlottedEntries` widens or a sibling maps position rows → entries). Batch failures land on `rejectedEntries`, same as failed contract adds.
- No `Spread` runtime record, no `PENDING/LOADED/ERROR` staging — positions arrive pre-resolved; only `loadPlotted`'s loading/progress/error states apply.

### Chart rendering

- One rule: any aligned point with `open != null` → `Candle`; else `Line`. Applies uniformly to all items.
- **Visual wick clamp:** SA computes spread `high`/`low` as max/min of the two underlier-boundary evaluations only — `open` (and `close`) can lie outside. The rendered candle extends high/low to cover `open`/`close` (SA doc explicitly authorizes visual clamping).
- **Negative values:** spread candles can be negative; axis range must include them (no zero floor).
- `chartMode` is **not** part of this thread — normalized mode is prototyped in the dev sandbox and ported to the unified page under Thread #1871 (`normalized-chart-mode`). Deleting `app-spread-chart` removes the only normalized implementation; the feature gap until #1871 lands is accepted.
- Lower panes are presence-gated: a single focused spread renders the delta/gamma pane only; the hardcoded pane row indexes become dynamic.
- **No span markers on spread items (v1 — deferred).** The marker draws a pick→expiry span at a single `strike`; a multi-strike spread has no meaningful strike level. `openDate`/`markerDates` still drive clip-to-entry and context-window anchoring; a dedicated spread span treatment is tracked as a follow-up issue.
- Spread chip/series label = `{openDate} {templateId}` (interim — revisiting with the span-marker follow-up).
- Component and page names unchanged (`app-options-contract-chart`, `option-chart`) to limit diff.

### Decommissioning

- `SPREAD_CHART` route → redirect to `OPTION_CHART`; nav entry removed.
- `spread-chart-page.component.*`, `components/spread-chart/*`, `components/spread-builder-dialog/*`, and `components/save-list-dialog/*` deleted (superseded by `options/strategy/manage` authoring and list management).
- `spread-viewer.store` deleted entirely; `spread-list.service` + the `spread-lists` collection's security rules deleted (the legacy named-list format has no remaining readers — contract-list docs are the live list model); `spread.service` shrinks to the `getSpreadTimeSeriesBatch` call (or folds into the contract fetch service).
- Superseded on resolution: stale spread-viewer issues "Idea: Spread Time Series Viewer" (#78), "Plan: Spread Time Series Viewer" (#79), "FE Implementation" (#96), and Thread #1486 / Idea #1487 ("Spread Chart Support") — this thread subsumes them.

## Testing Decisions

- **Good test = external behavior at the seam.** Builder-level specs assert emitted series specs (type, fields, colors, gaps); store specs assert state transitions and record contents; component specs assert rendered panes/disclaimers/tooltips.
- `options-contract-chart-series.builder` spec — spread-shaped inputs: candle spec when OHLC present, wick-clamp coverage of `open`/`close`, negative values, line fallback, no span marker on spread items.
- Spread→points mapper spec — string OHLC parsing, greeks passthrough, `iv`/`volume`/`openInterest` nulls, `mark = price`.
- `plotted-contracts-feature` spec — mixed contract+spread `loadPlotted` sets; spread entries → batch fetch branch; ≤200 chunking; per-item failure → rejected/error status; `parsed`/`contextAnchor`/`allDates` on spread items.
- `contract-list-emit.util` spec — position rows → entries: ≥2 option legs → one spread entry (markerDates = leg-set pick days), 1 option leg → contract entry, stock legs → rejected.
- `getSpreadTimeSeriesBatch` callable spec — request shape, result mapping, per-item error propagation (mirror existing callable test conventions).
- Page spec — roster ordering across mixed items, disclaimer dedupe across contract + spread envelopes, spread chip label `{openDate} {templateId}`.
- Prior art: `options-contract-chart.component.spec.ts` (candle coverage added in Stream A), `contract-observation.utils.spec.ts`, `plotted-contracts-feature.spec.ts`, `contract-list-emit.util.spec.ts`.
- Deletion regression: no residual imports of removed modules; routes spec or manual check that `SPREAD_CHART` redirects.

## Out of Scope

- Per-leg series display (batch response deliberately omits leg series; the single-spread endpoint can supply them for a future detail view).
- SA-side caching of spread results (SA Phase 4) and any rel-str-side persistence of spread series.
- **Span markers on spread items** — deferred; a strike-level span is meaningless for multi-strike spreads. Tracked as #1875 — "Idea: Span markers for spread items on options chart"; `openDate` still drives clip-to-entry/context anchoring.
- **Spread label/record-key format** — interim `{openDate} {templateId}`; revisiting alongside the span-marker follow-up.
- **Textarea round-trip for spreads** — `emitEntriesToChart` rewrites the input as `date,id` lines; spread entries don't serialize to that format, so a manual re-Load of the textarea drops them. Acceptable v1 gap.
- **Share/stock legs** — rows containing `stock` legs are rejected; covered calls are deferred.
- **Parametric leg resolution** — none: contract-list position rows and `PaperTrade.legs` already carry concrete resolved contracts (SA pick docs did the resolution at list-generation time). No `selectOptionSpread`/pick-doc fetching on this path.
- Spread authoring and list management — creating/editing spread definitions, strategies, and named lists already lives at `options/strategy/manage`; the legacy `spread-builder-dialog` and `save-list-dialog` are deleted, not ported. The chart page consumes lists read-only.
- `partnerSpreadTimeSeries` strategy-scan endpoint (SA Phase 3, pending).
- Contract-list rendering bugs reported separately — tracked under Topic #1243.
- Renaming `options-contract-chart` to a generic name — kept to limit diff.
- Mixed contract+spread plotting UX refinements beyond uniform roster behavior (e.g., group-by-kind chips).
- **Normalized (rebase-×100) chart mode** — owned by Thread #1871: prototype in the dev sandbox first, then port to the unified page. Deleting `app-spread-chart` removes today's normalized toggle; the gap is accepted until #1871 lands.

## Technical Context

- Interpolated OHLC are **BSM model values, not observed trades** — every response declares `ohlcMethod: "interpolated"` and `ohlcDisclaimer`; the UI must show the disclaimer when present.
- `open`/`high`/`low` are formatted strings; all other numeric fields are JSON numbers — same convention as contract V2.
- OHLC presence is all-or-nothing per observation; absence = not interpolable that date (missing stored IV, no underlying bar, degenerate input).
- Spread candle values can be negative; `open`/`close` can fall outside the computed `low..high` wick.
- Batch limits: ≤200 spreads per request; serialized response rejected at >10 MiB (`413 RESPONSE_TOO_LARGE`) — narrows date range or batch size.
- No SA-side caching — every request recomputes; large batches take perceptible time (progress indication matters).
- Batch `results[]` are ordered by request index; failures are per-item, not all-or-nothing.

## Further Notes

### Reference docs

- SA consumption guide (contract OHLC): `av-proxy-api/docs/partner/options-data/interpolated-ohlc-consumption-guide.md`
- SA spread OHLC discovery: `av-proxy-api/docs/partner/options-data/spread-interpolated-ohlc-discovery.md` (live 2026-12-05)
- SA spread endpoint discovery incl. batch: `av-proxy-api/docs/partner/options-data/spread-time-series-discovery.md`

### Gotchas recorded during Stream A

- Syncfusion `bearFillColor` paints the **up** candle and `bullFillColor` the **down** candle (inverted naming — documented in code comments).
- Candle fallback rule exists because SA degrades OHLC silently per observation/response.
- Corpus-verified contract for manual checks: `QQQ261016C00710000` ($710 call, exp 2026-10-16).

### Decisions log

| Decision | Chosen | Rejected |
|---|---|---|
| Spread OHLC source | SA emits on spread endpoints (live 2026-12-05) | BE/FE leg composition — unnecessary |
| Spread list source | Existing contract-list picker → position-row `legs` (already concrete) | `spread-lists` collection, new picker UI, pick-doc/parametric resolution — all unnecessary |
| Spread acquisition | Sync batch callable via `loadPlotted`'s new fetch branch | Firestore run/task infra — deleted; second pipeline/store |
| Plotted model | `PlottedEntry`/`PlottedContract` widened — one store, one record | Two stores + page merge; separate `Spread` runtime type |
| Spread identity/label | Leg-set signature (internal key) + `{openDate} {templateId}` label | Concatenated contract ids — too long; revisit later |
| Span markers on spreads | Deferred — tracked follow-up issue | Strike-level span (meaningless for multi-strike) |
| `kind` discrimination | None — viewer can't distinguish | Tagged union — unnecessary |
| Plot pagination | None — same as contract viewer | Keep 20/page |
| chartMode | Moved to sibling Thread #1871 — dev-sandbox prototype first, then live port; dies with `app-spread-chart` in this thread | Port to unified page here / drop permanently |
| Spread lower panes | Greeks only (presence-gated) | None / all five greeks |
| Spread-chart route | Redirect to OPTION_CHART | Hard delete / keep nav entry |
| Spread + list authoring | `options/strategy/manage` (existing) — chart page is load-only | Port `spread-builder-dialog` / `save-list-dialog` to chart page |
