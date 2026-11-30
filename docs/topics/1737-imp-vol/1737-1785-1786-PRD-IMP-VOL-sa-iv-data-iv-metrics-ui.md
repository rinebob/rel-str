**Topic:** SA IV Data  
**Topic Slug:** sa-iv-data  
**Thread:** Implement FE support for all IV Metrics  
**Thread Slug:** iv-metrics-ui  
**Issue:** #1786  
**Thread Parent:** #1785  
**Topic Parent:** #1737  
**Domain:** IMP-VOL  
**Type:** PRD  
**Status:** Draft  
**Created:** 2026-11-29  
**Last Updated:** 2026-11-29  

# PRD: FE support for all IV Metrics

## Problem Statement

Thread #1738 shipped the plumbing — shared `@iv-metrics/contracts` types, partner proxy callers, and the `getIvMetrics`/`getIvRank` onCall wrappers — but nothing in the app invokes them. The data answers two distinct questions and needs two distinct surfaces:

- **Per-symbol:** "how has this underlying's IV behaved over time — especially around earnings?" The `iv30` constant-maturity series (deployed daily since SA materialized it) is the only product that answers this. Without it on a chart, reading the IV-ramp-into-earnings / post-earnings-crush pattern requires mentally diffing a spreadsheet.
- **Cross-sectional:** "which of my tracked underlyings have elevated IV **right now**?" `getIvRank` returns SA's latest daily snapshot — one row per options-enabled tracked symbol with `ivRank{W}`/`ivPct{W}`/`ivN{W}` across lookback windows `[30, 60, 180, 360]`. The user only cares about symbols filed in PRIMARY/SECONDARY, so the raw market table must be scoped to those lists.

## Solution

Two surfaces, each thin over the existing callables:

1. **IV overlay on chart-view** — a chart-view indicator toggle draws the `iv30` series on the **main price pane bound to a second (opposed) y-axis** (flex-chart's `chartAxes` already supports it — no separate pane). The full available series is fetched once per symbol (the callable caps at 10y) and windowed client-side to whatever range the user views — no refetch on pan/zoom. **Earnings markers** render as small marks along the bottom edge of the chart at each report date, honoring `report.timing`: `am` reports mark their own bar, `pm` reports mark the next trading bar (where the crush lands). Earnings come from RH `get_earnings_results` through the existing `RobinhoodMcpClientService` → `rhApi` path — informational markers only, not an earnings module.
2. **IV-rank table at `/options/iv-rank`** — a dedicated page rendering SA's daily snapshot **filtered to symbols in the PRIMARY and SECONDARY lists**. Columns: symbol · `ivRank{30,60,180,360}` · `ivPct{30,60,180,360}` · `ivN{30,60,180,360}` — 13 columns (`ivN` = the sample count inside each lookback window — the data-quality companion; `ivRank` requires `ivN ≥ 2`, `ivPct` requires `ivN > 0`, absent keys render as `—`, never 0). Chrome: symbol text filter, client-side sort on every numeric column, and row click → chart-view for that symbol with the IV overlay enabled.

## System Context

```mermaid
flowchart LR
    subgraph SA["SA (av-proxy-api)"]
        E1["partnerIvMetricsV2<br/>iv30 series"]
        E2["partnerIvRankV2<br/>daily snapshot"]
    end

    subgraph BE["ST Backend"]
        C1["getIvMetrics callable"]
        C2["getIvRank callable"]
        RH["rhApi (existing)<br/>get_earnings_results"]
    end

    subgraph FE["ST Frontend"]
        CV["chart-view<br/>price pane + iv30 on 2nd y-axis<br/>earnings marks @ bottom edge"]
        RT["/options/iv-rank<br/>rank table → PRIMARY+SECONDARY"]
    end

    LISTS["st-symbol-lists<br/>PRIMARY + SECONDARY"]

    E1 --> C1 --> CV
    RH --> CV
    E2 --> C2 --> RT
    LISTS --> RT
    RT -- "row click → symbol + IV on" --> CV
```

## User Stories

### US-1 — IV series on the symbol chart

As a trader, I want to toggle an IV display on a symbol's chart so I can see how `iv30` has moved over the whole available history — particularly ramp/crush behavior around events — without leaving chart-view.

**Acceptance criteria:**

- Chart-view offers an IV indicator option; enabling it draws the `iv30` line on the price pane bound to a second (opposed-side) y-axis — price and IV scales independent.
- One `getIvMetrics` call per symbol fetches the full available series (cap: 10y); pan/zoom/range changes window the cached series client-side with no additional fetches.
- Days where `iv30` is absent render as gaps — never as zero.
- The option persists like other indicator toggles (the existing indicator-options persistence).

### US-2 — Earnings markers on the chart

As a trader, I want earnings report dates marked along the bottom edge of the chart so I can correlate IV movement with earnings without an external calendar.

**Acceptance criteria:**

- Each RH `get_earnings_results` entry renders a small bottom-edge marker at its `report.date` — `am` timing marks that bar, `pm` timing marks the following trading bar.
- Markers are informational (tooltip carries date + am/pm + quarter); no EPS values on the chart.
- Symbols with no earnings data still render the IV line — markers are absent, not an error.

### US-3 — IV-rank table scoped to my lists

As a trader, I want a page showing today's IV rank for symbols in my PRIMARY and SECONDARY lists, so I can see which of my underlyings have elevated IV right now.

**Acceptance criteria:**

- `/options/iv-rank` renders one row per symbol that is BOTH a member of PRIMARY or SECONDARY AND present in SA's snapshot. Members with no snapshot row are not rendered — SA's IV universe (~130 symbols) is far smaller than a typical list, so `—` rows would dominate the table; coverage rides a header stat ("N of M list members ranked") instead. (`—` rows were spec'd originally, removed in QA #1806 F2.)
- Columns: symbol · `ivRank30/60/180/360` · `ivPct30/60/180/360` · `ivN30/60/180/360` — 13 columns; `iv30` isn't on the rank wire (SA emits it on the per-symbol series endpoint only). Absent keys render `—`.
- All member rows render regardless of `ivN` — a `minN` row-hide control was spec'd originally but removed in QA (#1806 F1): a fixed floor is unsatisfiable on short windows (`ivN30` maxes ~21), and per-cell `—` gating already surfaces thin data. Thin rows show `—` in their gated cells, never a misleading number.

### US-4 — Filter and sort the table

As a trader, I want to filter rows by symbol and sort by any numeric column so I can scan for elevated IV quickly.

**Acceptance criteria:**

- A text input filters rows by symbol substring (case-insensitive).
- Clicking a numeric column header sorts client-side; a second click reverses direction. Default sort = `ivRank360` descending.

### US-5 — Table row → IV chart

As a trader, I want to click a table row and land on that symbol's chart with the IV overlay already on, so the flow from "elevated IV" to "IV over time" is one click.

**Acceptance criteria:**

- Row click navigates to chart-view for the row's symbol with the IV indicator enabled.
- The navigation is deep-linkable (route state or query param drives both the symbol and the IV toggle).

## Implementation Decisions

- **Second y-axis, not a pane:** the `iv30` line binds to an opposed-side axis on the price pane (flex-chart `chartAxes` — Syncfusion multi-axis). Chosen over a separate pane so IV and price share the same x-coordinates without splitting the viewport.
- **Fetch-once, window client-side:** `getIvMetrics` is called once per symbol for the full available range (callable cap 10y); all range/interval display behavior is local. SA materializes the series server-side — there's no pagination to exploit.
- **Earnings via existing RH path:** `get_earnings_results` (read-gated catalog tool) through `RobinhoodMcpClientService` → `rhApi`. No new BE surface, no allowlist work. `{date, timing: am|pm, verified}` per quarter.
- **am/pm marker placement:** `am` (pre-open) reports mark their own bar; `pm` (post-close) reports mark the next trading bar — that's the bar where the IV crush actually prints.
- **PRIMARY+SECONDARY scope client-side:** `getIvRank` returns SA's whole options-enabled population; the page intersects it with `st-symbol-lists` PRIMARY ∪ SECONDARY. SA's population is already a subset of the tracked universe, so no `symbols[]` server param is needed.
- **Absent key = `—`, never 0:** contract semantics (absent = no data) are preserved through the render path; `ivRank{W}` cells also require `ivN{W} ≥ 2` to display a rank (contract rule).

## Testing Decisions

- Jest specs pin: the opposed-axis series config, absent→gap rendering, am/pm marker placement, list∩snapshot intersection (incl. missing-symbol `—` rows), sort/filter, and row→route navigation state.
- The `scripts/verify/` pattern gets an `iv-metrics-ui` script: dry leg pins contract shapes through the FE seams; `--live` calls both callables + `get_earnings_results` for a real symbol and asserts row/column presence.
- UAT doc drives a manual pass: toggle IV on a real symbol chart, verify earnings markers against known report dates, open `/options/iv-rank`, filter/sort/click through to the chart.

## Out of Scope

- **Earnings module** — markers are informational only; EPS data, surprise metrics, calendars, and alerts are a someday module (deferred deliberately).
- **Historical rank series** — ranks on historical metrics rows are frozen at compute time; only the latest day is a live rank. No rank-over-time line (user noted it would be valuable for price-correlation work — a later Thread).
- **Scanner legacy field convergence** — the scanner's `ivRank`/`iv52weeksHigh/Low` come from a different source; coexistence vs replacement is a separate decision.
- **`symbols[]` server-side filter, caching, rate-limit work** — SA's population is already the options-enabled subset; fetch-once-per-view suffices.
- **BE changes** — both callables are live and unchanged; earnings rides the existing `rhApi` catalog.

## Technical Context

- `getIvMetrics`/`getIvRank` are deployed onCall callables (`us-central1`, `ST_ALLOWED_ORIGINS`, `invoker:'private'` per the #1749 ship).
- `getIvMetrics` request: `{symbol, from, to, metrics?[]}` — validation rejects before any SA call (ticker shape, real dates, ≤10y span, metrics whitelist).
- `getIvRank` request: `{sort?, dir?, minN?}` — `sort`/`dir`/`minN` are server-side; the page additionally sorts/filters client-side.
- `IV_RANK_WINDOWS = [30, 60, 180, 360]` — no 90-day column.
- `ivN{W}` = sample count in the lookback window: `ivRank{W}` requires `ivN{W} ≥ 2`; `ivPct{W}` requires `ivN{W} > 0`. New IPOs will show small `ivN` values — their rank cells gate to `—` while `ivN` stays visible as the trust signal.
- Live-verified 2026-11-28 (#1750): QQQ metrics returned 32 rows over ~90d (`iv30=0.197` latest); rank returned 130 rows at `minN=20` — SA's population is the options-enabled tracked universe (~80% of tracked symbols).
- `get_earnings_results` captures in `docs/topics/657-rh-mcp/captures/ro-earn-res-01.json` — shape `{symbol, year, quarter, eps:{estimate,actual}, report:{date, timing:'am'|'pm', verified}}`; quarterly history plus upcoming quarters (`actual:null`).

## Further Notes

- Deep-link convention for "open symbol X on chart-view with indicator Y on" needs to match however chart-view currently accepts symbol/indicator state (implementation-time check — scanner row→chart-view is the closest precedent).
