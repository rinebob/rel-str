**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Historical Signal Date Histogram  
**Thread Slug:** signal-date-histogram  
**Issue:** #1953  
**Thread Parent:** #1901  
**Topic Parent:** #1900  
**Task:** #1924  
**Domain:** BACKTEST  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-12  
**Last Updated:** 2026-12-12  

# UAT — Task #1924: FE flex-chart-sandbox Chart|Signals view mode (Phase 3)

## Scope

The `Chart | Signals` view-mode toggle on `flex-chart-sandbox` —
`viewMode` signal + `setViewMode`, header button group
(`view-chart`/`view-signals` testids, `mode-real`/`mode-synthetic`
pattern), and the `@if/@else` region swap that mounts
`app-signal-histogram` in place of the whole chart region. Completes
Blueprint #1918 (all three FE phases shipped at ship time).
**Signals is the default view** — the page loads in Signals mode.

Post-checkpoint extensions covered by this QA (same task, same
surface — exercised live throughout the session):

- **mat-select dropdowns** — the four filter dims (Sector / Industry /
  Cap tier / Universe) are checkbox multi-selects; Overlay is a
  grouped single-select (`index` optgroup: none/SPY/QQQ/DIA/IWM;
  `sector etfs` optgroup: XLB XLC XLE XLF XLI XLK XLP XLU XLV XLY XME
  XPH XSD — the STATIC_BASELINES heatmap baselines).
- **Member-stacked bars** — with a filter dimension active, each
  date's column stacks per member (priority sectors > industries >
  capTiers > lists); member = hue, longs stack up / shorts stack
  down in one mirrored column.
- **Dual-axis snap** — both y-axes fit the visible window on
  zoom/scrollbar gestures and on data/domain change; the signals
  axis snaps to symmetric ±ceil(max|count|) with integer ticks.
- **DOM crosshair** — flex-chart-style full H/V lines + date/count
  edge labels on mousemove; shared tooltip pinned upper-left (x70)
  with the zoom toolbar offset right of it (x290).
- **Imperative series sync** — clearSeries/addSeries instead of
  e-series children (wrapper's length-only diff ghosted same-count
  swaps; covered by component specs, regression-observed live).

This QA also owns the **UI-eyeball items deferred from QA #1944** —
the histogram surface is reachable in-app for the first time here.

Task acceptance criteria:

- AC1 — `view-signals` toggles to the histogram surface; `view-chart`
  restores the chart
- AC2 — toggle follows the `mode-real`/`mode-synthetic` button pattern
  + testids
- AC3 — all existing `flex-chart-sandbox.component.spec.ts` specs pass
  unmodified (chart mode regression-identical)
- AC4 — real-data eyeball against the committed asset

## Prerequisites

- Repo checkout on `prod`; Node deps installed.
- Dev server running at `http://localhost:4200` (`npx ng serve`).
- Committed artifact `src/assets/data/signal-histogram.json` (74,913
  rows, ~3.2 MB, 349 symbols, 2019-08-19 → 2026-12-10).

## Getting to the feature

- **Route:** `http://localhost:4200/flex-chart-sandbox` — direct URL;
  the sandbox is a dev surface reached by route (no nav link).
- **Entry point:** the page loads in **Signals** mode (the default —
  viewMode flipped during QA). The button group **Chart | Signals**
  is the FIRST control in the header, left of the Real | Synthetic
  group; **Chart** restores the symbol sandbox.
- **Surface:** the filter bar (Sector / Industry / Cap tier /
  Universe mat-selects + grouped Overlay select + generatedAt), then
  the histogram chart below.

## Automated evidence (executed this session)

- `npx jest src/app/features/savant-trader/pages/flex-chart-sandbox/flex-chart-sandbox.component.spec.ts src/app/features/savant-trader/components/signal-histogram src/app/features/savant-trader/stores/signal-histogram.store.spec.ts shared/signal-histogram-aggregate.spec.ts --coverage=false`
  — **107/107 green** (4 suites: sandbox incl. view-mode specs,
  histogram component 23, store 18, shared aggregate 16).
- `npx jest --coverage=false` (full suite, at review) — 361/361
  suites, 23,875 tests.
- `curl localhost:4200/flex-chart-sandbox` → 200;
  `curl localhost:4200/assets/data/signal-histogram.json` → 200,
  3,255,515 bytes.
- `npx tsc --noEmit -p tsconfig.app.json` — clean.
- Real-artifact facts (verified in #1923's QA, cited for eyeball
  expectations): 1,839 signal-date categories; **1,812 dual-direction
  dates**; peak **2022-10-07: +5 longs / −163 shorts (168 contributing
  symbols)**; example early date 2019-08-20 +3/−25; zero weekend
  dates.

## Scenarios

### S1 — Spec suite green

- **Confirms:** AC1–AC3 on the stubbed seam — region swap both
  directions, active-class toggle, imperative-series spec coverage.
- **Steps:** run the jest command above.
- **Expected:** `Tests: 107 passed`.
- **Result:** ☒ PASS — 107/107 (2026-12-12, this session).

### S2 — Live route + asset serve

- **Confirms:** AC4 prerequisites — the dev surface resolves and the
  committed artifact is fetchable.
- **Steps:** curl both URLs above.
- **Expected:** route 200; artifact 200, ~3.2 MB.
- **Result:** ☒ PASS — 200 / 200 (3,255,515 B).

### S3 — Signals mode renders the histogram surface — USER

- **Confirms:** AC1 + the deferred "mounts and loads" item.
- **Steps:** open the route — **Signals is the default**, the
  histogram mounts immediately.
- **Expected:** `Loading signal histogram…` appears briefly (3.2 MB
  fetch + first aggregation), then the filter bar + mirrored column
  chart render. No console errors.
- **Result:** ☒ PASS — rendered live throughout the session; user
  confirmed ("ok thats good", 2026-12-12).

### S4 — Category axis + scrollbar over real data — USER

- **Confirms:** deferred eyeball — 1,839 categories: scrollbar pans,
  labels thin sensibly, axis is date-ordered.
- **Steps:** in Signals mode, drag the axis scrollbar left/right.
- **Expected:** columns pan smoothly; visible labels thin to a
  readable subset; earliest dates ~2019-08, latest ~2026-12.
- **Result:** ☒ PASS — user panned/zoomed repeatedly while
  exercising the axis-snap work (2026-12-12).

### S5 — Mirrored columns + drill-down — USER

- **Confirms:** mirrored long/short rendering (one column per date,
  longs up / shorts down at the same x) + `pointClick` → drill-down
  on the REAL chart (`point.x` = category date).
- **Steps:** pan to **2022-10** → click the peak column at
  **2022-10-07**.
- **Expected:** the drill-down panel opens showing the contributing
  symbol lists — ~168 symbols (longs ~5 / shorts ~163). `✕` clears.
- **Result:** ☒ PASS — user confirmed the drill-down panel opens with
  the contributing symbol lists and clears (2026-12-12).

### S6 — Overlay: opposed axis + grouped picks — USER

- **Confirms:** overlay joins only signal dates; opposed axis
  appears/disappears; sector-ETF picks render.
- **Steps:** Overlay dropdown → `index` group shows none/SPY/QQQ/
  DIA/IWM, `sector etfs` group shows XLB…XSD. Pick **XSD** → line
  renders on the opposed axis; then `none` removes line + axis.
- **Expected:** a close-price line joining only signal dates; a
  second y-axis labeled `{symbol} close`; `none` removes both.
- **Result:** ☒ PASS — SPY line + `SPY close` axis confirmed
  in-session; user confirmed a sector-ETF pick renders on the opposed
  axis and `none` removes line + axis (2026-12-12).

### S7 — Filter re-aggregation + member stacking — USER

- **Confirms:** filters → `setFilters` → live re-aggregation, and
  member-stacked bars while a dimension is active.
- **Steps:** open the **Sector** mat-select → check `ENERGY` +
  `TECHNOLOGY` → observe the chart; then uncheck both.
- **Expected:** columns shrink to the filtered signals AND stack
  per member (ENERGY segments one hue, TECHNOLOGY another, on the
  same column); unchecking restores flat green/red bars. No stale
  bars/legend on any toggle.
- **Result:** ☒ PASS — exercised repeatedly while debugging the
  series-sync fix; user confirmed ("looks like thats working now",
  "much better", 2026-12-12).

### S8 — Chart mode restore + sandbox regression — USER

- **Confirms:** AC1 restore + AC3 visible regression.
- **Steps:** click **Chart** → confirm the flex-chart + debug readout
  return; click **Synthetic** then **Real**, try an interval button.
- **Expected:** sandbox behaves exactly as before — chart renders,
  toggles switch sources, intervals switch datasets.
- **Result:** ☒ PASS — user confirmed Chart mode returns intact
  (2026-12-12).

### S9 — Chart fills the host — USER

- **Confirms:** the `flex: 1; min-height: 0` host rule — ejs-chart
  occupies the region (not a collapsed/default height, not
  overflowing).
- **Steps:** Signals mode → eyeball chart height vs viewport; resize
  the window.
- **Expected:** chart fills the space below the controls and tracks
  resize.
- **Result:** ☒ PASS — visible in session screenshots (chart fills
  the region under the controls).

### S10 — Axis snap + integer counts — USER

- **Confirms:** both y-axes fit the visible window; signals axis is
  symmetric ±ceil(max|count|) with integer ticks; overlay axis is
  born-snapped and refits on gestures.
- **Steps:** zoom (selection or wheel) → both axes rescale; pan via
  scrollbar → same; change a filter → refit.
- **Expected:** columns fill the plot vertically for the window;
  count ticks whole numbers; overlay axis tracks the windowed closes.
- **Result:** ☒ PASS — iterated live until user confirmed
  ("ok thats good", 2026-12-12).

### S11 — Crosshair + pinned tooltip — USER

- **Confirms:** flex-chart-style DOM crosshair (full H/V lines +
  date/count edge labels) on mousemove; shared tooltip pinned
  upper-left, zoom toolbar offset right of it.
- **Steps:** hover over the columns → crosshair lines track, edge
  labels show date + count; tooltip stays in the corner, not under
  the cursor.
- **Expected:** lines + labels follow the mouse; tooltip fixed at
  x70/y8 inside the plot; toolbar draggable at x290.
- **Result:** ☒ PASS — user confirmed ("ok thats good",
  2026-12-12).

### S12 — Stale-render regression (Bug A + Bug B) — USER

- **Confirms:** the imperative clearSeries/addSeries fix — no ghost
  bars, legend entries, or stray overlay paint on ANY series-set
  change.
- **Steps:** load → select one sector → deselect it → select 2–3 →
  deselect all → repeat on Industry.
- **Expected:** first single select renders correctly (no bars-to-
  edge artifact); deselect-all returns clean flat bars + SPY line
  (no blue-line ghosts, legend matches rendered series).
- **Result:** ☒ PASS — user re-ran the exact failing sequence and
  confirmed ("ok that looks like its working now. much better!",
  2026-12-12).

## Manual UI/UX refinement pass

S3–S12 constitute the pass. Known cosmetic nits carried from review:
header controls stay live in Signals mode (symbol input can still
fire `loadBars$`); `Reset` doesn't restore Chart mode; `viewMode`
is session-only; a multi-selected `lists` member can double-count a
symbol in two members (stacked height > distinct-symbol total — by
design, axis fits the stack).

## Findings

- (none yet)

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — toggle + restore | S1, S3, S8 |
| AC2 — pattern + testids | S1 (active-class spec), S3 (visible group) |
| AC3 — existing specs unmodified | S1 (sandbox suite green) |
| AC4 — real-data eyeball | S2–S12 |

## Regression / smoke

- Full jest suite 361/361 / 23,875 at review; sandbox + histogram +
  store + aggregate 107/107 this session.
- Chart mode is structurally unchanged (same `@if` contents, same
  bindings) — regression surface is the wrapper only.
- Imperative series sync replaced e-series children — regression
  covered by S7/S12 (stale-render sequence re-run clean).

## Verdict

PASS — S1–S12 green; the stale-render defect (ghost series on
same-count swaps) was found by the user during this QA and fixed in
place (imperative clearSeries/addSeries), covered by S12 + specs.

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-12 | #1924 | devin (sess-20261208-zx4k) | S1–S2 PASS | S3–S9 pending user |
| 2026-12-12 | #1924 | devin (sess-20261208-zx4k) | S1–S4,S7,S9–S12 PASS | S5 drill-down, S6 sector-ETF, S8 pending user |
| 2026-12-12 | #1924 | user (UI) + devin (automated) | PASS — S1–S12 | user confirmed S5, S6 sector-ETF, S8; stale-render fix verified live |
