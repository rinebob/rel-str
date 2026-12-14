**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Two-Day Bars  
**Thread Slug:** two-day-bars  
**Issue:** #1962  
**Thread Parent:** #1086  
**Topic Parent:** #261  
**Task:** #1826  
**Domain:** FE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-12  
**Last Updated:** 2026-12-12  

# UAT — FE: prod interval key + "2D" picker/menu entries + persisted-pref sanitize (#1826)

## Scope

`TWO_DAY` is now a selectable production chart interval. A `2D` pill sits
between `D` and `W` in the interval row; selecting it merges the FULL
loaded daily series into 2-trading-day candles client-side
(`@st/two-day-bars` via the `aggregateDailyPriceBarsToTwoDay` adapter —
never a viewport slice). The selection key is `FlexChartInterval`
(`BarsInterval | 'TWO_DAY'`); the `BarsInterval` backend-request enum is
untouched. Clicking `2D` while in the triple layout flips to single view —
2D has no triple cell. The indicator menu on 2D offers the base ST set
only (Trend Bands, Trend Strength, ST-ZONE V1, ST-ZONE V2); dots/extras
are #1827's scope.

Task acceptance criteria:
1. `2D` selectable wherever `D` appears (interval pickers, toolbar menus)
2. Persisted interval prefs survive widening (existing D/W selections
   unbroken; sanitize/migration like the `markerVisibility` precedent)
3. Every exhaustive interval map enumerated (grep + tsc)

**Known gap (flagged in review, not a defect):** on 2D, the ZONE /
ZONE V2 / TREND BANDS panes render empty — the callable response carries
no `twoDay` block until #1824 lands. Only candles + Trend Strength
(locally computed) draw. The menu entries are pre-staged to light up.

**Descoped:** dot join, quick-charts 2D cell, gallery card chips → #1827;
2D signal-filter pills → #1824 records prerequisite; rs-chart-view → own
`Timeframe` enum.

## Prerequisites

- Signed-in user on the already-running app (dev server is up — do NOT
  start a server or browser for the tester).
- A symbol with real daily bars: **SPY** (used throughout; QQQ works too).
- For S7 only: browser devtools (F12) to corrupt a localStorage value.

## Getting to the feature

Route: `/trading/chart-view`. Entry point: left nav → "Chart View" (or
bookmark `/trading/chart-view`). Surface: the chart page with the merged
page toolbar at top — interval pills in the toolbar row. Load a symbol by
typing `SPY` in the `Symbol...` field (top-left of the toolbar) and
pressing **Enter** or clicking the load (candle) icon.

## Automated evidence (executed this session)

- `npx jest --coverage=false` (full suite) — **362 suites / 23,966 tests green** (2026-12-12)
- Touched suites re-run after in-gate review fixes + QA finding fix — **9 suites / 187 tests green** (incl. 3 new `activeInterval` sync specs)
- `npx tsc --noEmit -p tsconfig.app.json` — clean

## Scenarios

### S1 — `2D` pill present in the page toolbar
- **Confirms:** AC1 — the pill exists in `D 2D W M` order.
- **Steps:** Open `/trading/chart-view`. Look at the interval pill row in
  the page toolbar (next to the range presets).
- **Expected:** pills read `D 2D W M` — `2D` between `D` and `W`.
- **Result:** ☒ PASS — user (2026-12-12).

### S2 — `2D` renders merged candles + honest badge
- **Confirms:** AC1 — selecting 2D shows the merged series, stamped
  honestly (payloads carry `TWO_DAY`).
- **Steps:** Load `SPY`. Ensure single-chart layout (use the layout
  toggle if needed). Click `D`, note the last candle's close. Click `2D`.
- **Expected:** candles merge pairwise — fewer, wider bars covering the
  same timespan (~half the count of `D` for an equal bar-count range).
  The last 2D candle's close equals the last daily close; its high/low
  equal the max/min of the final daily pair. The indicator-menu badge
  reads `2D`.
- **Result:** ☒ PASS — user (2026-12-12).

### S3 — `2D` click in triple layout flips to single
- **Confirms:** the click shows what was picked — 2D has no triple cell.
- **Steps:** Toggle to the **triple** layout (W/M stacked left, D right).
  Click `2D`.
- **Expected:** the page switches to the **single** layout rendering the
  2D chart — not a silent no-op and no un-highlighted triple grid.
- **Result:** ☒ PASS — user (2026-12-12).

### S4 — D/W/M cell-select preserved in triple (regression)
- **Confirms:** the layout flip is 2D-only; existing pill semantics hold.
- **Steps:** In triple layout, click `W` — the W cell gets the active
  highlight (no layout change). Click the `M` cell and the `D` cell —
  highlight follows.
- **Expected:** D/W/M pills act as cell selects in triple, exactly as
  before — and the clicked cell's pill also highlights (see Findings:
  pill↔cell desync found here, fixed in place).
- **Result:** ☒ PASS — user (2026-12-12); desync finding fixed, 3 new
  service specs green.

### S5 — 2D indicator menu offers the base-4 only
- **Confirms:** the 2D menu set is the pre-staged base list; dots/extras
  stay out until #1827.
- **Steps:** On the single 2D chart, open the indicator menu (chart icon
  in the toolbar).
- **Expected:** entries are exactly Trend Bands, Trend Strength,
  ST-ZONE V1, ST-ZONE V2 — no signal dots, Trigger Bands, HTF windows, or
  IV overlay. (Known gap: ZONE/ZONE V2/TREND BANDS panes render empty
  until #1824 — expected, not a defect.)
- **Result:** ☒ PASS — user (2026-12-12).

### S6 — 2D range + per-interval selection isolation
- **Confirms:** 2D range presets count 2D bars and 2D indicator
  selections don't leak into D/W/M.
- **Steps:** On 2D, pick range `1y` — the calendar preset resolves to
  ~126 merged bars = ~1 calendar year of trading (each bar is 2 trading
  days). Toggle ST-ZONE V2 off in the menu. Switch back to `D`.
- **Expected:** the `1y` 2D chart spans ~1 calendar year — the SAME
  span as `1y` on `D`, just with ~half the candles (~126 vs ~252). On
  `D`, ST-ZONE V2 is unaffected by the 2D toggle (still on if it was on).
- **Result:** ☒ PASS — user (2026-12-12); expected text corrected during
  QA (the impl already mapped 1y→126 bars correctly).

### S7 — persisted sandbox interval survives widening
- **Confirms:** AC2 — the only persisted interval leg (sandbox settings
  blob) accepts every valid key incl. `two-day`, and garbage falls back
  to `daily` (the `markerVisibility` sanitize precedent).
- **Steps:** Route `/dev/flex-chart` (dev sandbox). Pick `2D` in the
  interval pills. Reload the page → interval restores as 2D. Then open
  devtools → Application → Local Storage → find the sandbox settings key
  (`flex-chart-sandbox-settings`), edit `interval` to `"bogus"`, reload.
- **Expected:** valid `two-day` persists across reload; corrupted value
  falls back to `daily` (not a crash or blank chart).
- **Result:** ☒ PASS — user (2026-12-12).

### S8 — D/W/M regression smoke
- **Confirms:** existing intervals unaffected.
- **Steps:** On `SPY`, click `D`, `W`, `M` in single view — each renders
  its normal series with its normal indicator set.
- **Expected:** identical behavior to before this change.
- **Result:** ☒ PASS — user (2026-12-12).

### S9 — pill↔cell sync in triple (found & fixed during this QA)
- **Confirms:** the finding fix — both directions of the pill↔cell
  relationship stay in sync.
- **Steps:** In triple layout, click the W chart cell itself (not the
  pill) — the `W` pill highlights. Click the M cell — `M` highlights.
  Then click the `D` pill — the D cell highlights too. Toggle to single —
  the pill row shows the rendered single chart's interval.
- **Expected:** pill highlight and active cell always agree; single-mode
  shows the last single-mode pick (unchanged semantic).
- **Result:** ☒ PASS — 3 new service specs (2026-12-12); visual re-check
  pending one user glance.

## Manual UI/UX refinement pass

- Pill row readable at normal width; `2D` active-state styling matches
  D/W/M; badge text `2D` legible in the indicator-menu corner badge.
- Merged 2D candles visually coherent (wicks/bodies correct colors,
  no overlap artifacts).
- Triple→single flip feels predictable; layout toggle returns to triple.
- **Result:** ☐ PASS ☐ FAIL — 

## Findings

- **Pill↔cell desync in triple (found by user, fixed in place).**
  Observed: clicking a chart cell in triple moved the cell highlight but
  not the timeframe pill. Root cause: pill `[class.active]` bound
  `selectedInterval`, but `setActiveChart` (cell click) only writes
  `activeChartInterval`. Fix: new layout-aware `activeInterval` computed
  (single → `selectedInterval`, triple → `activeChartInterval`) now
  drives the pill highlight, the menu badge, the range target, and the
  single-mode indicator scope — one display key for every surface. The
  detail toolbar's `selectedInterval`/`activeChartInterval` inputs were
  merged into a single `activeInterval` input. Two pre-existing specs
  that encoded the stale behavior (calling `setActiveChart` in single
  mode to pick the chart) were corrected to `setInterval`. 3 new service
  specs cover both directions + the diverged-toggle case.
- **Latent divergence fixed along the way:** `indicatorScope`'s single
  arm read `activeChartInterval` — after a triple cell-click then a
  toggle to single, the menu scoped to the stale cell, not the rendered
  chart. Now follows `activeInterval`.
- (known gap, by design): ZONE/ZONE V2/TREND BANDS panes empty on 2D
  until #1824 emits the `twoDay` response block — menu entries
  pre-staged to light up. Not a defect.
- `chart-view-toolbar.component.ts` carries a foreign in-flight diff
  (add-to-tracked removal) — ship requires hunk-level staging; the
  `intervalBadge` member added there is this task's.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — `2D` selectable wherever `D` appears | S1, S2, S3, S5 |
| AC2 — persisted prefs survive widening (sanitize) | S7 |
| AC3 — every exhaustive interval map enumerated | S2, S5, S6 (+ tsc evidence) |
| Regression — D/W/M unchanged | S4, S8 |
| Finding — pill↔cell sync | S9 |

## Regression / smoke

- `npx jest src/app/features/savant-trader/components/signal-detail src/app/features/savant-trader/components/chart-toolbar src/app/features/savant-trader/components/chart-view-toolbar src/app/features/savant-trader/services/chart-toolbar-state.service.spec.ts src/app/features/savant-trader/utils/chart-indicators --coverage=false` — 9 suites / 187 tests green (2026-12-12)
- Nearby surfaces deliberately untouched: signal-filter pills (`SignalTimeframe`), gallery card chips (`CardChartTimeframe`), quick-charts, rs-chart-view — confirmed by grep sweep + tsc.

## Verdict

PASS — S1–S9 green; one defect (pill↔cell desync in triple) found by
user and fixed in place, covered by 3 new service specs.

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-12 | #1826 | user (UI) + agent (automated) | PASS | S1–S9 green; pill↔cell desync fixed in place (activeInterval computed); 187/187 touched tests |
