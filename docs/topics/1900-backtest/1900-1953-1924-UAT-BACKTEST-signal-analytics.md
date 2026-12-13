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
- **Entry point:** the page loads in **Chart** mode (existing symbol
  sandbox). The new button group **Chart | Signals** is the FIRST
  control in the header, left of the Real | Synthetic group.
- **Surface:** click **Signals** → the filter bar (Sector / Industry /
  Cap tier / Lists multi-selects + overlay input + generatedAt), then
  the histogram chart below.

## Automated evidence (executed this session)

- `npx jest src/app/features/savant-trader/pages/flex-chart-sandbox/flex-chart-sandbox.component.spec.ts src/app/features/savant-trader/components/signal-histogram --coverage=false`
  — **64/64 green** (50 sandbox incl. 3 new view-mode specs + 14
  histogram).
- `npx jest --coverage=false` (full suite, at review) — 361/361
  suites, 23,875 tests.
- `curl localhost:4200/flex-chart-sandbox` → 200;
  `curl localhost:4200/assets/data/signal-histogram.json` → 200,
  3,255,515 bytes.
- Real-artifact facts (verified in #1923's QA, cited for eyeball
  expectations): 1,839 signal-date categories; **1,812 dual-direction
  dates**; peak **2022-10-07: +5 longs / −163 shorts (168 contributing
  symbols)**; example early date 2019-08-20 +3/−25; zero weekend
  dates.

## Scenarios

### S1 — Spec suite green

- **Confirms:** AC1–AC3 on the stubbed seam — region swap both
  directions, active-class toggle, all 47 prior specs unmodified.
- **Steps:** run the jest command above.
- **Expected:** `Tests: 64 passed`.
- **Result:** ☒ PASS — 64/64 (2026-12-12, this session).

### S2 — Live route + asset serve

- **Confirms:** AC4 prerequisites — the dev surface resolves and the
  committed artifact is fetchable.
- **Steps:** curl both URLs above.
- **Expected:** route 200; artifact 200, ~3.2 MB.
- **Result:** ☒ PASS — 200 / 200 (3,255,515 B).

### S3 — Signals mode renders the histogram surface — USER

- **Confirms:** AC1 + the deferred "mounts and loads" item.
- **Steps:** open the route → click **Signals**.
- **Expected:** `Loading signal histogram…` appears briefly (3.2 MB
  fetch + first aggregation), then the filter bar + clustered column
  chart render. No console errors.
- **Result:** ☐ PASS ☐ FAIL

### S4 — Category axis + scrollbar over real data — USER

- **Confirms:** deferred eyeball — 1,839 categories: scrollbar pans,
  labels thin sensibly, axis is date-ordered.
- **Steps:** in Signals mode, drag the axis scrollbar left/right.
- **Expected:** columns pan smoothly; visible labels thin to a
  readable subset; earliest dates ~2019-08, latest ~2026-12.
- **Result:** ☐ PASS ☐ FAIL

### S5 — Dual-direction columns + drill-down — USER

- **Confirms:** grouped long/short rendering + `pointClick` →
  drill-down on the REAL chart (`point.x` = category date).
- **Steps:** pan to **2022-10** → click the peak column at
  **2022-10-07**.
- **Expected:** grouped columns (positive longs above zero, negative
  shorts below); the drill-down panel opens showing the contributing
  symbol lists — ~168 symbols (longs ~5 / shorts ~163). `✕` clears.
- **Result:** ☐ PASS ☐ FAIL

### S6 — Overlay: SPY line on opposed axis — USER

- **Confirms:** overlay joins only signal dates; opposed axis
  appears/disappears.
- **Steps:** type `SPY` in the overlay input → observe the line; then
  clear/select `none`.
- **Expected:** a close-price line on the secondary axis joining only
  signal dates (gaps on non-signal days); a second y-axis labeled
  `SPY close` appears; `none` removes line + axis.
- **Result:** ☐ PASS ☐ FAIL

### S7 — Filter re-aggregation — USER

- **Confirms:** filters → `setFilters` → live re-aggregation.
- **Steps:** pick `TECHNOLOGY` in the Sector select (Ctrl+click for
  multi), observe the chart; then deselect.
- **Expected:** column counts shrink to tech-only signals
  (recomputed, not rescaled); clearing restores all 349 symbols'
  signals.
- **Result:** ☐ PASS ☐ FAIL

### S8 — Chart mode restore + sandbox regression — USER

- **Confirms:** AC1 restore + AC3 visible regression.
- **Steps:** click **Chart** → confirm the flex-chart + debug readout
  return; click **Synthetic** then **Real**, try an interval button.
- **Expected:** sandbox behaves exactly as before — chart renders,
  toggles switch sources, intervals switch datasets.
- **Result:** ☐ PASS ☐ FAIL

### S9 — Chart fills the host — USER

- **Confirms:** the `flex: 1; min-height: 0` host rule — ejs-chart
  occupies the region (not a collapsed/default height, not
  overflowing).
- **Steps:** Signals mode → eyeball chart height vs viewport; resize
  the window.
- **Expected:** chart fills the space below the controls and tracks
  resize.
- **Result:** ☐ PASS ☐ FAIL

## Manual UI/UX refinement pass

S3–S9 constitute the pass (all USER — this is the first in-app
surface). Known cosmetic nits carried from review: header controls
stay live in Signals mode (symbol input can still fire `loadBars$`);
`Reset` doesn't restore Chart mode; `viewMode` is session-only.

## Findings

- (none yet)

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — toggle + restore | S1, S3, S8 |
| AC2 — pattern + testids | S1 (active-class spec), S3 (visible group) |
| AC3 — existing specs unmodified | S1 (47 prior green) |
| AC4 — real-data eyeball | S2–S9 |

## Regression / smoke

- Full jest suite 361/361 / 23,875 at review; sandbox + histogram
  64/64 this session.
- Chart mode is structurally unchanged (same `@if` contents, same
  bindings) — regression surface is the wrapper only.

## Verdict

Pending USER pass on S3–S9 (dev server running; browser automation
unavailable in this session).

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-12 | #1924 | devin (sess-20261208-zx4k) | S1–S2 PASS | S3–S9 pending user |
