**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Two-Day Bars  
**Thread Slug:** two-day-bars  
**Issue:** #2003  
**Thread Parent:** #1086  
**Topic Parent:** #261  
**Task:** #1827  
**Domain:** FE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-16  
**Last Updated:** 2026-12-16  

## Scope

#1827 wires the `intervals.twoDay` response block onto the three remaining FE
chart surfaces so the 2D interval carries real backend data, not just folded
candles:

- **signal-detail** (`/trading/chart-view` chart pane) — 2D candles folded from
  the full daily series + ZONE/ZONE V2/TREND BANDS series from
  `intervals.twoDay`, signal dots + zone uptick dots (emitted **and**
  suppressed families) joined on pair end-dates, weekly HTF window overlay,
  per-interval indicator selection for `TWO_DAY`.
- **quick-charts** (`/signals/review` right-hand panel) — a 4th cell
  (`2-Day`) inserted between `Daily` and `Weekly`; full-series fold; same
  extras families as the daily cell; shared crosshair sync.
- **gallery card charts** (`/trading/gallery`) — 3-way D/2D/W lane: per-card
  chips + header `Chart` pill, lazy full-series fetch folded once in the
  store (`GalleryCardChartStore.twoDayBars`), card's own `2D`-timeframe
  occurrences rendered as dots on pair end-dates.

Acceptance criteria covered (issue #1827):

- AC1 — Each surface folds the FULL loaded daily series via `@st/two-day-bars`
  — never a viewport slice (pinned).
- AC2 — 2D candles render pair bars; emitted + suppressed dot families join
  on pair end-dates.
- AC3 — Per-surface spec pins on the 2D arm.

## Prerequisites

- The dev server is already running — every step below works against the
  live app; no server or browser setup needed.
- Prod Firestore data: the app reads `rel-str` prod. `2D_ST_TREND_RIDER_*`
  `st-signals` records have been emitted nightly since #1823 shipped
  (2026-12-14), and the callable serves `intervals.twoDay` when the request
  lists `ChartInterval.TWO_DAY` (#1824; `DEFAULT_CHART_INTERVALS` now includes
  it).
- Example symbols: **AAPL** and **MSFT** — liquid names with multi-year daily
  history and nightly 2D signal emission. Any symbol whose daily chart shows
  recent bars works; AAPL is the canonical pick below.

## Getting to the feature

| Surface | Route | Entry point |
|---|---|---|
| signal-detail 2D | `/trading/chart-view` | Nav → chart view; pick a symbol; click the **`2D`** pill in the `D 2D W M` toolbar above the chart |
| quick-charts 2D cell | `/signals/review` | Nav → signal review; click the **quick-charts (chart) action on an AAPL row** — the right panel renders the 4-cell stack `Daily → 2-Day → Weekly → Monthly` |
| gallery 2D lane | `/trading/gallery` | Nav → gallery; either click a card's **`2D` chip** in the card header (`D 2D W`), or the page-level **`Chart: D 2D W`** pill in the gallery header to flip every card |

## Automated evidence

Full jest suite green at QA time (task surface + shared wiring):

- `gallery-card-chart.component.spec.ts` — 2D lane renders the store-folded
  slot (not the windowed daily fetch), `ensureTwoDayBars` fired on mount,
  `TWO_DAY` dataset stamp, extras injected from `intervals.twoDay`, dots on
  pair end-dates, suppressed ghosts hidden under `'emitted'` + shown under
  `'both'`, 2D-slot error → card-unavailable isolation.
- `gallery-card-chart.store.spec.ts` — `ensureTwoDayBars` fetches
  `getAllDailyBars$` (NOT `getRecentDailyBars$`), folds 4 dailies → 2
  end-dated pairs, dedupe, error isolation across lanes, clearCache retry.
- `local-bar-read.service.spec.ts` — `getAllDailyBars$` lists every year
  shard, concatenates + sorts ascending, error → `[]`.
- `quick-charts.component.spec.ts` — 4-cell order, `TWO_DAY` dataset stamp,
  full-series fold (trailing odd bar = in-progress pair), extras incl.
  weekly HTF window, suppressed-family pins, crosshair sync.
- `signal-detail.component.spec.ts` — response-key bridge
  (`two-day`→`twoDay`), 2D extras arm incl. suppressed join, weekly window,
  default menu selection, degrade-all-empty.
- `extras-signals.spec.ts` — 2D arm pins for window/dots emitted+suppressed.

Result: **24,504/24,504 tests, 365 suites** (`npx jest --coverage=false`,
2026-12-16).

## Scenarios

### S1 — signal-detail: 2D renders real data, not the #1826 stub

**Feature:** 2D data path on the main chart (AC2).
**Start:** `/trading/chart-view`, symbol `AAPL`, daily interval active.

1. Click the **`2D`** pill in the chart toolbar (`D 2D W M` order).
2. Confirm candles are merged pairs: each bar's open = the pair-start day's
   open, close = the pair-end day's close; bars are stamped on the pair END
   date (a real trading day — weekends/holidays never appear).
3. Confirm the indicator panes are populated (the #1826 gap rendered them
   empty): ZONE and ZONE V2 bands draw; signal dots sit ON candle end-dates;
   uptick dots appear on qualifying bars; the weekly HTF zone-window markers
   overlay the price pane.
4. Hover/crosshair a dot — its date matches a 2D bar's end-date exactly
   (never a phantom date between bars).

**Expected:** fully populated 2D chart; no empty panes, no dots floating on
non-bar dates.
**Result:** ☒ PASS (2026-12-16/17, user-verified) — dots render, zone/band
panes populated, dots land on pair end-dates. Initially BLOCKED on the stale
prod deploy (B-1); cleared by `firebase deploy --only functions` —
`stGetSymbolIndicatorSeriesV2` updateTime 2026-12-17T06:26Z, live
`st_indicator_series_v2_computed` log now carries `twoDay*` keys.

### S2 — signal-detail: suppressed dot families honor the visibility gate

**Feature:** emitted + suppressed families join on pair end-dates (AC2).
**Start:** `AAPL` on `2D` (from S1).

1. With the default zone-marker visibility (`emitted`): only solid emitted
   dots render — no faint cross ghosts.
2. Use the chart toolbar's **zone-marker visibility pills** (`emitted /
   suppressed / both` — a pill row, not an indicator-list option); select
   `both`.
3. Suppressed dots appear as ghost crosses on pair end-dates, positioned on
   real 2D bars.
4. Restore `emitted`.

**Expected:** suppressed family only under `both`; ghosts join on real pair
end-dates (same join rule as emitted).
**Result:** ☒ PASS (2026-12-16/17, user-verified) — emitted-only under
default; ghost crosses join on pair end-dates under `both` via the
visibility pills. (Step text corrected at execution: the control is a pill
row in the toolbar, not an indicator-list option.)

### S3 — signal-detail: selection flips are per-interval, no remount artifacts

**Feature:** per-interval indicator selection on `TWO_DAY`.
**Start:** `AAPL` on `2D`.

1. Note the selected indicators on `2D` (default = daily-parity set).
2. Flip `2D → D → 2D` and `2D → W → 2D` quickly.
3. Add/remove an indicator on `2D` (e.g., toggle `ST StdDevLines`).

**Expected:** the 2D chart re-renders cleanly each flip; the `2D` selection
never leaks into D/W/M selections and vice versa.
**Result:** ☒ PASS (2026-12-16/17, user-verified) — clean flips, no leaks.

### S4 — quick-charts: the 2-Day cell folds the full series

**Feature:** 4th cell + full-series fold (AC1, AC2).
**Start:** `/signals/review`; click the quick-charts action on an `AAPL` row.

1. Confirm the panel renders **four** cells in order:
   `Daily → 2-Day → Weekly → Monthly`.
2. In the `2-Day` cell: candles are end-dated pairs; the dataset stamp is
   `TWO_DAY` (not `DAILY`); dot/zone series populate like the Daily cell.
3. The 2-Day cell's bar count ≈ half the Daily cell's for the same history —
   the fold consumed the FULL series (not a viewport slice).
4. Drag a crosshair — all four cells sync to matching dates.

**Expected:** cell order + fold parity + populated extras.
**Result:** ☒ PASS (2026-12-16/17, user-verified) — 4-cell order, `TWO_DAY`
stamp, full-series fold, extras populated post-deploy.

### S5 — gallery: header Chart 2D pill flips every card to the store-folded lane

**Feature:** 3-way lane + lazy full-series store slot (AC1, AC2).
**Start:** `/trading/gallery`, any run loaded (cards on `D`).

1. Click the **`Chart: 2D`** pill in the gallery header.
2. Every card switches to 2D candles — pairs end-dated, honest `2D` badge.
3. Cards arrive progressively but none hang on the loading state (the lazy
   full-series fetch is one listing read per symbol, folded once in the
   store — a 16-card grid should NOT stall).
4. Pick one card (e.g., AAPL buy): compare its 2D pair end-dates against
   `/trading/chart-view` `AAPL` on `2D` (S1) — **every bar date must match
   exactly** (same start-anchored parity on both surfaces — this is the
   review-corrected contract: the card lane folds the full series, not its
   own ~220d window).
5. Cards that carry `2D`-timeframe occurrences show dots on pair end-dates.

**Expected:** uniform 2D lane; cross-surface pair-boundary parity; no grid
stall.
**Result:** ☒ PASS (2026-12-16/17, user-verified) — all cards flip to 2D,
no grid stall, pair end-dates match chart-view exactly (full-series
parity contract holds).

### S6 — gallery: per-card chips + error isolation

**Feature:** per-card D/2D/W chips and per-interval error isolation (AC2,
regression).
**Start:** `/trading/gallery` (from S5).

1. On one card, click its `W` chip — only that card flips to weekly.
2. Click its `2D` chip — it returns to the 2D lane.
3. If any card's 2D fetch fails (e.g., a symbol with no daily history), that
   card shows `chart unavailable` while its `D` chip still renders a healthy
   daily chart (error slots are per-interval).

**Expected:** chips are per-card; a 2D failure never poisons the card's
daily lane or the grid.
**Result:** ☒ PASS (2026-12-16/17, user-verified).

### S7 — full-suite green (automated)

Already executed — see **Automated evidence** (24,504/24,504).

**Result:** ☒ PASS — jest run 2026-12-16.

## Manual UI/UX refinement pass

User-facing surfaces — user-verified on the running app (2026-12-16/17):

- [x] `chart-view` `2D`: candle readability (pair spacing feels right, not
  cramped); `2D` badge + pill state; zone-window markers legible.
- [x] `signals/review` quick-charts: 4 cells fit the panel width; `2-Day`
  label reads correctly; no horizontal overflow.
- [x] `trading/gallery` `2D`: card render pacing is acceptable on a full
  page (lazy fetch shouldn't grid-lock); chip hit-targets usable.
- [x] Loading/empty: a card/chart with no data shows the standard
  unavailable state, not a blank.

## Findings

- **B-1 (resolved, 2026-12-16/17): prod functions stale.** Deployed
  `stGetSymbolIndicatorSeriesV2` (updateTime 2026-12-14T06:42Z) predated
  #1824's `twoDay` response block and #1823's nightly 2D emission worker —
  `intervals.twoDay` was absent, every 2D pane/dot family empty.
  **Resolved by `firebase deploy --only functions`** (updateTime
  2026-12-17T06:26Z): live logs now carry `twoDayTs/twoDayV1/twoDayV2`
  counts. The deploy also retired the legacy `getSignalReviewBundle`
  callable (#1768). **Process note for the Topic:** shipped ≠ deployed —
  BE tasks marked `8_LIVE` sat un-deployed ~2 days; the gap only surfaced
  at FE QA. Consider a deploy step in the ship checklist or a
  deploy-recency check.

## Traceability

| Criterion | Scenario(s) |
|---|---|
| AC1 — full-series fold, never a slice | S4, S5 (+ store/service spec pins) |
| AC2 — pair bars; emitted + suppressed dots on pair end-dates | S1, S2, S4, S5, S6 |
| AC3 — per-surface spec pins | S7 (Automated evidence) |

## Regression / smoke

- D/W/M surfaces unchanged: flip `D → W → M` on chart-view and gallery —
  same rendering as before (covered by existing suite; spot-check once).
- `chart-view` daily signal-detail behavior unchanged (dot clicks,
  `onDotClick`, curation rings) — spot-check `AAPL` on `D`.

## Verdict

**PASS** — all scenarios + refinement pass user-verified (2026-12-16/17).
One blocker found and resolved in-gate (B-1: stale prod deploy); one doc
correction (S2's visibility control is the toolbar pill row, not the
indicator-list options).

## Results log

- 2026-12-16 — UAT doc created; automated evidence recorded (24,504/24,504).
  Manual scenarios S1–S6 + refinement pass pending user execution.
- 2026-12-16/17 — S1/S2 user-run: **no dots at all** → root-caused to a
  stale prod deploy (B-1, evidence chain on QA #2003). `firebase deploy
  --only functions` landed (stGetSymbolIndicatorSeriesV2 + stProcessSymbol
  updateTime 2026-12-17T06:26Z; live logs carry `twoDay*` keys). User
  re-ran all scenarios: **S1–S6 + refinement pass = PASS** → verdict PASS.
