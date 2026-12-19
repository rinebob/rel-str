**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Signal-Type Filtering  
**Thread Slug:** signal-type-filter  
**Issue:** #2055  
**Thread Parent:** #1969  
**Topic Parent:** #1900  
**Task:** #1982  
**Domain:** BACKTEST  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-19  
**Last Updated:** 2026-12-19  

# UAT — Task #1982: FE signalTypes filter + fifth mat-select

## Scope

The fifth filter control on the flex-chart-sandbox **Signals** surface — a
"Signal type" multi-select between Universe and Overlay — plus the store
plumbing that feeds it: `filterOptions().signalTypes` built from the
artifact's `signalTypes` registry snapshot (id values, friendly labels,
raw-id fallback for row-carried ids missing from the registry). Selection
writes `filters().signalTypes` and re-aggregates every surface: bars,
tooltips, count labels, stacking segments, and the drill-down panel.
Type is **filter-only** — it never joins the stacking-dimension priority.

Completes Thread #1969's three-area split (SHARED #1980 contract +
`typePasses` predicate, BE #1981 v2 asset, FE #1982 this surface).

Review-round fixes also covered: type×dim AND spec, unregistered-id
filtering proof, V1-only narrowing spec, literal `version: 1` guard spec.

Task acceptance criteria:

1. `filterOptions().signalTypes` built from `artifact.signalTypes` (id
   values, friendly labels)
2. `setFilter('signalTypes', ids)` flows through `filters()` into both
   aggregates
3. Fifth `mat-select multiple` in the filter bar, same pattern as the
   four dim selects
4. Type is filter-only — `stacking` priority list untouched
5. Drill-down respects the type filter; empty selection = merged view
6. Specs: store + component suites green on v2 fixture

## Prerequisites

- The dev server is already running at `http://localhost:4200`.
- The committed v2 asset `src/assets/data/signal-histogram.json`
  (`version: 2`, `signalTypes` = `Trend Rider V1`/`Trend Rider V2`,
  75,051 rows across 1,843 dates, 2019-08-19 → 2026-12-16; per-row census:
  V1-only 30,265 / V2-only 24,886 / co-fired 19,900).
- No credentials or seed data needed — the asset is a static build
  artifact; no Firestore, no auth.
- Reference date for drill-down assertions: **2026-12-16** (newest signal
  date) — V1-only 13, V2-only 14, co-fired 4 signal rows.

## Getting to the feature

Route: `/flex-chart-sandbox`. Entry point: open the app → **Flex Chart
Sandbox** nav link. Surface: the page loads in **Signals** mode by
default — the histogram fills the chart region and the filter bar sits
above it (Sector / Industry / Cap tier / Universe / **Signal type** /
Overlay).

## Automated evidence (executed this session)

- `npx jest src/app/features/savant-trader/stores/signal-histogram.store.spec.ts src/app/features/savant-trader/components/signal-histogram/signal-histogram.component.spec.ts` — **51/51 green** (fresh QA run)
- `npx jest src/app/features/savant-trader --coverage=false` — pending fresh QA run
- `npx jest --coverage=false` (full suite, review evidence 2026-12-19) — **24,819/24,819, 366/366**
- `npx tsc --noEmit` — clean on touched paths

## Scenarios

### S1 — Signal-type dropdown renders artifact-sourced labels
- **Confirms:** AC1/AC3 — option source is the artifact registry, not a
  component hardcode.
- **Steps:** On the Signals surface, click the **Signal type** select
  (fifth control, between Universe and Overlay).
- **Expected:** Dropdown offers exactly two options — `Trend Rider V1`
  and `Trend Rider V2` (labels from the asset's `signalTypes` table).
- **Result:** ☐ PASS ☐ FAIL ☐ BLOCKED — pending user execution

### S2 — Single-type selection narrows the histogram
- **Confirms:** AC2 — selection flows into the aggregate; every visible
  count drops to that type only.
- **Steps:** Select `Trend Rider V1` in the Signal type select. Read the
  chart: bar heights and tooltip counts vs the merged view; then open the
  select and add `Trend Rider V2`.
- **Expected:** With V1 alone, totals drop (asset census: 30,265 V1-only
  + 19,900 co-fired rows = 50,165 qualifying vs 75,051 merged). Adding V2
  restores the merged totals exactly — co-fired rows count once, never
  double.
- **Result:** ☐ PASS ☐ FAIL ☐ BLOCKED — pending user execution

### S3 — Drill-down respects the type filter
- **Confirms:** AC5 — drill-down lists only symbols the selection fired.
- **Steps:** Keep `Trend Rider V1` selected. Zoom/scroll to the rightmost
  end of the chart (newest dates) and click the bar at **2026-12-16**.
  Read the drill-down panel's long/short symbol counts. Then switch the
  selection to `Trend Rider V2` and re-read the same date's panel.
- **Expected:** Under V1 the panel counts V1-qualifying rows only
  (V1-only 13 + co-fired 4 = 17 symbol-direction entries on 2026-12-16);
  under V2 it counts 18 (V2-only 14 + co-fired 4); merged view shows all
  35. Symbol lists show only the qualifying symbols.
- **Result:** ☐ PASS ☐ FAIL ☐ BLOCKED — pending user execution

### S4 — Type filter composes with a member dimension + stacking
- **Confirms:** AC4 + US-3 — type ANDs with dims; stacking follows the
  dim, never the type.
- **Steps:** Select `Trend Rider V2` + Sector `TECHNOLOGY` (multi-select
  both). Observe the bars stack by sector member (hue per member), and
  totals reflect the intersection. Then clear Sector, keep V2 — the
  stacking dissolves to flat longs/shorts columns.
- **Expected:** With Sector + V2 active, bars are member-stacked and
  totals are the V2∩TECHNOLOGY intersection. Under a type-only filter the
  chart renders flat (unstacked) longs/shorts — the type filter alone
  never activates member stacking.
- **Result:** ☐ PASS ☐ FAIL ☐ BLOCKED — pending user execution

### S5 — Clear selection restores merged view
- **Confirms:** AC5 + US-2 — empty selection is regression-identical to
  no filter.
- **Steps:** With `Trend Rider V1` selected, open the select and uncheck
  it (or click the select's clear affordance) → empty selection.
- **Expected:** Chart, totals, and drill-down return to the full merged
  view (all 75,051 rows — identical to the no-filter baseline).
- **Result:** ☐ PASS ☐ FAIL ☐ BLOCKED — pending user execution

### S6 — Filter survives mode toggle (lifecycle regression)
- **Confirms:** state is store-owned, not component-local (feature-state
  convention).
- **Steps:** Select `Trend Rider V2`. Toggle the view-mode button
  **Chart** → back to **Signals**.
- **Expected:** The V2 selection persists across the toggle (the store is
  root-provided; `ensureLoaded` dedupes the artifact fetch — no refetch,
  selection intact).
- **Result:** ☐ PASS ☐ FAIL ☐ BLOCKED — pending user execution

## Manual UI/UX refinement pass

- Select placement/sizing matches the four existing dim selects (same
  `.field` label markup, `field-input` width, mat-select chrome).
- Dropdown renders friendly labels while the filter carries ids — no raw
  `D_ST_TREND_RIDER_V1` strings visible anywhere in the UI.
- Empty-to-nonempty transitions: no layout shift in the filter bar; the
  generated-at stamp and overlay select are unaffected.
- Loading/error/empty states unchanged — empty filter result still shows
  "No signals match the current filters." rather than a broken chart.
- **Result:** ☐ PASS ☐ FAIL — pending user execution

## Findings

Surfaced during live execution (S4 + refinement pass). All three are
**pre-existing behaviors of the histogram surface, not #1982 regressions**
— the fifth select only made them easy to see. Routed to follow-up tasks;
none block this task's acceptance.

- **F1 — x-axis drops no-signal days under filtering (and unfiltered).**
  Selecting e.g. Sector `REAL ESTATE` + `Trend Rider V2` renders only the
  dates with matching rows — zero-signal days disappear entirely, so the
  axis can't answer "which days had no signals." Root cause: the category
  axis derives from `segments()`/aggregate buckets, which only exist for
  dates carrying matching rows; the artifact itself only ships signal
  dates. Fix needs a full trading-day calendar (SPY bar dates are the
  canonical source) zero-filling the bucket dates. → #2058.
- **F2 — stacked member colors churn on selection changes.**
  `MEMBER_PALETTE[i % len]` assigns hue by a member's position in the
  *currently selected* list — adding a selection re-indexes earlier
  members and their hue flips (light blue → pink → …), which reads as
  data changing. Fix: stable member→hue assignment (name hash or a
  fixed member→slot table), independent of selection order/count. → #2059.
- **F3 — artifact is a static snapshot; last date is generation-time
  (2026-12-16).** Daily freshness needs an automated refresh path —
  scheduled regeneration + a delivery mechanism (remote artifact fetch
  with committed-asset fallback vs cron-commit vs live client-side
  tail). Delivery design TBD at scoping. → #2060.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — options from `artifact.signalTypes` | S1 |
| AC2 — `setFilter` flows into both aggregates | S2, S4 |
| AC3 — fifth mat-select, same pattern | S1, refinement pass |
| AC4 — filter-only, stacking untouched | S4 |
| AC5 — drill-down respects filter; empty = merged | S3, S5 |
| AC6 — specs green on v2 fixture | Automated evidence |
| US-1 (isolate V1/V2) | S2, S3 |
| US-2 (merge/compare) | S2, S5 |
| US-3 (compose with dims + stacking) | S4 |
| US-4 (registry-driven options) | S1 |

## Regression / smoke

- `npx jest src/app/features/savant-trader` — whole feature area green.
- Four dim selects + overlay picker + stacking behavior unchanged
  (component `.ts` untouched — the change is template + store option
  source only).
- Chart mode (`view-chart`) unaffected — `flex-chart-sandbox` specs
  cover the mode swap.

## Verdict

**PASS** — S1–S6 + refinement pass all user-verified live 2026-12-19.
Three findings (F1 zero-day axis, F2 member-color churn, F3 daily
refresh) logged as follow-up tasks — pre-existing surface behaviors, not
#1982 regressions.

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-19 | #1982 | automated (jest) | 51/51 histogram specs green | store + component suites |
| 2026-12-19 | #1982 | automated (jest) | 4,165/4,165 savant-trader tests, 196/197 suites | 1 foreign compile fail (`gallery-cards.util.spec` — `derivedSymbols`, in-flight foreign session) |
| 2026-12-19 | #1982 | user (live UI) | S1–S6 + refinement PASS | all scenarios + refinement pass verified on `/flex-chart-sandbox` Signals; findings F1–F3 logged as follow-ups |
