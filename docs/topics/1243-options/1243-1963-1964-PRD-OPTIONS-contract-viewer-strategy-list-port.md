**Topic:** Option Contract Time-Series Viewer  
**Topic Slug:** option-contract-viewer  
**Thread:** Strategy List Option Chart Port  
**Thread Slug:** option-chart-strategy-lists  
**Issue:** #1964  
**Thread Parent:** #1963  
**Topic Parent:** #1243  
**Domain:** OPTIONS  
**Type:** PRD  
**Status:** Approved  
**Created:** 2026-12-17  
**Last Updated:** 2026-12-17  

# PRD: Option Chart — Strategy List Port

## Problem Statement

The `/options/chart` list chooser can only browse `st-options-contract-lists` docs — options-replay run output whose position rows are mostly single-leg. The strategies the user actually runs live in Options Strategy Manage (OSM): strategy *instances* (a template + symbol + delta/dte targets) mint real positions on a cadence — multi-leg spreads, condors, single-leg writes — each carrying fully resolved legs (OCC contractID, type, strike, expiration, side, openDate). None of that position data is reachable from the chart.

The user wants to point the chart at a strategy instance and see its positions plotted — each multi-leg position rendered as one SA-composed spread price series — to evaluate what a time-based strategy actually did. This was the original intent of the OCV list feature; the replay-doc source that shipped was the wrong shape for it.

## Solution

The chart's "Lists…" chooser inventories **strategy instances** instead of contract-list docs. Each instance row identifies the strategy (name/template expression, symbol, lifecycle state, cadence) — picking one fetches its positions (open and closed) via the existing `listStrategyPositions` callable and loads them into the picker as rows keyed on each position's open date. The picker's full selection machinery (rows/chunks/lines tabs, toolbar ops) works on position rows unchanged.

Send emits through the existing entries channel: positions with two or more option legs become `PlottedSpreadEntry`s plotted as **one SA-composed spread series each** (`partnerSpreadTimeSeriesBatch` — legs in, one time series out; no leg-composition logic anywhere in the app); single-leg positions emit contract mark lines exactly as today. Each spread's series is anchored at its position's open date — pre-entry history is noise for lifecycle evaluation. A position group is not required: the instance's position list IS the list.

Picking an instance on a different symbol switches the chart's symbol first — the same rule contract-list deep links follow today.

`?list=` and `?results=` deep links are untouched: contract-list docs still load into the session through those doors, and the backtest analysis-results narrowing flow keeps working in full. Contract-list docs simply stop appearing in the chooser's browse inventory.

## User Stories

### US-1 — Browse strategy instances

As a trader, I want the chart's list chooser to show my strategy instances, so that I can reach the positions a strategy minted without leaving the chart page.

*Acceptance criteria:*
- The chooser lists the current user's strategy instances — each row carrying symbol, template/expression, lifecycle state, and cadence — sorted newest first.
- Only the current user's instances appear (uid-scoped, same query strategy-manage uses).
- Instances with zero positions still appear (their positions load as an empty row set, per US-9).

### US-2 — Load an instance's positions as rows

As a trader, I want picking an instance to load its positions — open and closed — into the picker, so I can select which ones to plot.

*Acceptance criteria:*
- Each position becomes one picker row keyed by its open date, showing status (open/closed family), leg count/legs, and open date (close date when closed).
- Both `openPositions` and `closedPositions` from the callable appear as rows.
- Rows sort and partition like contract-list rows — the chunks timeline, DOW presets, range/stride/random ops all operate on position open dates.

### US-3 — Send multi-leg positions as SA spread series

As a trader, I want each selected multi-leg position to plot as one spread line composed by SA, so the chart shows the position's actual net value over time.

*Acceptance criteria:*
- A selected position with ≥2 option legs emits one `PlottedSpreadEntry` carrying the position's resolved legs (contractID, type, strike, expiration, side per leg).
- The chart requests `partnerSpreadTimeSeriesBatch` with those legs and renders one series per spread — no per-leg series composition in the app.
- A per-spread failure in the batch response surfaces as that spread's error without cancelling the rest of the send.

### US-4 — Single-leg positions emit contract marks

As a trader, I want single-leg positions (e.g., a short put) to plot as contract mark lines, so CSP-style instances remain viewable too.

*Acceptance criteria:*
- A selected position with exactly one option leg emits one `PlottedContractEntry` — the existing single-contract path, unchanged.

### US-5 — Series anchored at position open

As a trader, I want each spread's series to begin at the date the position opened, so pre-entry history doesn't pollute the lifecycle view.

*Acceptance criteria:*
- The SA request carries a start date derived from each position's open date (see Implementation Decisions — the per-spread vs per-batch mechanism is a verified-at-impl detail).
- Series visibly begin at/near the position's open date, not at the leg contracts' first availability.

### US-6 — Cross-symbol instance switches the page

As a trader, I want picking an instance on another symbol to switch the chart to that symbol and load its positions, so I can hop between strategies without manual symbol changes.

*Acceptance criteria:*
- Choosing an instance whose symbol differs from the chart's switches the page's symbol first, then loads positions — matching the cross-symbol rule for contract-list deep links.

### US-7 — Selection parity with contract-list rows

As a trader, I want the picker's selection tools to work on positions exactly as they do on contract-list rows, so there's nothing new to learn.

*Acceptance criteria:*
- All/none/invert/stride/random/range/filter ops, chunk stepping + timeline toggles, and ↻ repeat badges behave identically on position rows.
- The Lines tab and the send result reflect the same selection.

### US-8 — Deep links keep working

As a trader with saved `?list=` links and backtest `?results=` links, I want them to keep loading their docs, so existing send paths don't silently die.

*Acceptance criteria:*
- `?list={docId}` still loads the named contract-list doc into the picker.
- `?results={resultDocId}` still plots results, including the over-threshold narrow flow that opens the picker over the backing list doc.
- Contract-list docs no longer appear in the chooser's inventory — deep-link access only.

### US-9 — Empty and failed loads name themselves

As a trader, I want an instance with no positions or a failed positions fetch to tell me plainly, so I'm not staring at an empty picker wondering.

*Acceptance criteria:*
- An instance returning zero positions opens the picker with a named empty state (or a named error before opening — one behavior, not a silent blank).
- A failed `listStrategyPositions` call surfaces its error message on the page's list-error channel, same as failed doc loads today.
- Positions whose legs can't be classified into an emit entry produce named rejection reasons on send (existing `rejected` channel).

### US-10 — Closed positions plot their full lifecycle

As a trader, I want to send closed positions and see their complete open-to-close lifecycle, so I can post-mortem what a strategy's exits looked like.

*Acceptance criteria:*
- Closed positions' rows carry close date; the emitted entry's markers span open date through close date (or expiration if earlier — per marker semantics).

## Implementation Decisions

### Data sources

- **Instance inventory**: direct Firestore read of `st-strategy-instances` — `where('userId','==',uid)` plus the same client-side manage-shape filter strategy-manage uses, sorted `createdAt` desc. No new rules needed (uid-scoped read already granted); no new callable.
- **Positions**: existing `listStrategyPositions` callable with `{ instanceId }` — returns `{ openPositions, closedPositions }`. One call per instance pick.
- **`st-options-contract-lists`**: removed as a chooser source; doc loading preserved for `?list=`/`?results=` deep links only.

### Row adaptation

- A `Position` adapts into the session's existing pick-row shape: `entryDate := position.openDate`; `legs[]` maps onto the leg-meta shape the v2 contract-list rows already carry (contractID, type, strike, expiration, side, quantity); `status`/`closeDate` ride as row badges.
- `rowsToMixedEntries` / `positionLegsToSpread` classify unchanged — contract-list position rows and `Position.legs[]` are the same shape; 1 leg → `PlottedContractEntry`, ≥2 legs → `PlottedSpreadEntry` keyed by `spreadRecordKey` (leg-set signature — the same spread minted by two instances dedupes to one plotted record).
- `markerDates`/`label` follow the existing conventions: open date on the span marker; label = `{openDate} {strategy-expression or instance label}` — exact label format settled at impl.

### Series start (startDate)

- Each position's `openDate` is its series start. `SpreadDefinition.startDate` exists per-spread and rides inside the batch `spreads[]` payload; whether SA honors per-spread `startDate` in batch mode is **unverified** — a live verify-script gate at impl. Fallbacks in order: top-level `SpreadBatchRequest.startDate` = min(openDate) of the send; or chunking the send by openDate (one batch call per distinct date — call-count tradeoff for cadence instances with many open dates).

### Chooser UX

- Instance rows show: symbol, template/expression (e.g. BCS, IC, CSP), lifecycle state, cadence, and a position count when cheap to show. Retired/deactivated instances appear with a state badge — their positions are still plottable history.
- Cross-symbol picks reuse the existing switch-then-load rule.

### What does NOT change

- Emit channel (`RowsToEntriesResult` → `emitEntriesToChart`), the `loadPlotted` spread branch, ≤200-per-call batch chunking, per-item error normalization, focused-fill.
- `?list=`/`?results=` deep links and the session's contract-list doc loading.
- Textarea paste, OCC group generator, backtest pages.
- No write path: nothing creates or edits positions or instances from the chart — this is read-and-send only.

## Testing Decisions

### Session + emit (jest)

- Position→row adapter: mixed leg counts (1 → contract entry, ≥2 → spread entry), open+closed statuses, missing legs field (stale deploys omit `legs` → named rejection).
- Chooser/instance inventory specs: uid-scoped listing, sort, cross-symbol switch trigger, empty/error states.
- Reuse the existing emit-util and picker specs' conventions — position-row fixtures beside the contract-list fixtures.

### Verify script (functions/scripts/verify)

- Read-only prod check mirroring `multi-leg-spread-1890-emit-qa`: enumerate a real user's instances, fetch positions, assert each maps to the expected entry type/count.
- SA live check: does `partnerSpreadTimeSeriesBatch` honor per-spread `startDate` inside `spreads[]`? Result decides the US-5 mechanism before impl lands.

### UAT

- Live pass on a real instance with mixed open/closed, multi-leg and single-leg positions; verify series start ≈ openDate, one line per spread, closed positions' lifecycle visible.

## Out of Scope

- **Legacy `spread-lists` docs** (`{uid}_{name}` SpreadListDoc[]) — orphaned data whose only read/write path dies with #1893; no revival, no migration.
- **Contract-list doc path changes** — `?list=`/`?results=` and doc loading untouched; the only change is they leave the chooser's browse inventory.
- **Write side** — no authoring, renaming, or deleting instances/positions/lists from the chart.
- **Position groups** (`st-position-groups` sends) — Thread #1994.
- **Co-plot/merge mechanism** — `loadPlotted` remains replace-semantics; spread+contract co-plotting is a #1994 decision.
- **User-visible plotted-id format** — the instance-style id grammar is deferred to #1994 design.
- **Live/broker position resolution** — this source is the strategy-position callable's output (paper-ledger positions); broker tax-lot resolution is a #1994 question.

## Technical Context

- Batch calls chunk at ≤200 spreads per request (existing); very large sends can hit `RESPONSE_TOO_LARGE` — surfaces as a named error.
- SA serves 0.01 placeholder marks on dates a leg has no data — can produce impossible nets on incomplete leg coverage (known #1891 QA finding; startDate anchoring mitigates the common case).
- `Position.legs` is optional on the wire (stale functions deploys omit it) — rows without legs must reject with a named reason, not emit garbage.
- The `?results=` large-send narrow flow loads the backing contract-list doc — preserved, so contract-list doc loading must keep working even though the chooser no longer lists them.

## System Context

```mermaid
flowchart LR
  subgraph OCV["/options/chart page"]
    CHOOSER["Lists chooser"]
    SESS["Contract-list session store"]
    PICKER["Picker dialog (rows/chunks/lines)"]
    LOAD["loadPlotted"]
  end
  INST[("st-strategy-instances")]
  CALL[["listStrategyPositions callable"]]
  TRADES[("paper-trading trades")]
  SA[["SA partnerSpreadTimeSeriesBatch"]]

  INST -->|"uid-scoped inventory"| CHOOSER
  CHOOSER -->|"pick instance"| CALL
  CALL --> TRADES
  CALL -->|"open + closed Position[]"| SESS
  SESS --> PICKER
  PICKER -->|"send: PlottedEntry[]"| LOAD
  LOAD -->|"legs per spread"| SA
  SA -->|"one series per spread"| LOAD
```

## Further Notes

### Origin

- Found during #1891 QA (Topic #1852) — hunting a list to reproduce SA out-of-bounds spread marks. Session handoff: `sess-20261206-ohlc` → `sess-20261217-495b`.

### Verified groundwork

- `partnerSpreadTimeSeriesBatch` is live and consumed — UAT-verified SA series = long−short (MAE=0.000), interpolated OHLC. Response binds positionally (`spreads[]` slot ↔ `results[].index`).
- `listStrategyPositions$` already serves the OSM/manage pages with `Position.legs[]` — this thread adds a consumer, not a backend.
- Prior art for send-source emit: `rowsToMixedEntries`, `positionLegsToSpread`, `spreadRecordKey` in `shared/spread-definition.utils.ts`; verify-script precedent `multi-leg-spread-1890-emit-qa`.
