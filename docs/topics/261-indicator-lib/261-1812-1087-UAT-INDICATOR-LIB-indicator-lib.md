**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Two-Day Bars  
**Thread Slug:** two-day-bars  
**Issue:** #1812  
**Thread Parent:** #1086  
**Topic Parent:** #261  
**Task:** #1087  
**Domain:** FE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-11-30  
**Last Updated:** 2026-12-02  

# UAT — FE: Two-day (2D) interval in flex-chart sandbox (#1087)

## Scope

Chart-only `2D` interval in the flex-chart sandbox: daily bars aggregated
client-side into sequential 2-trading-day pairs (series-start anchored;
Friday rolls to the next trading day; trailing odd bar = 1-day
in-progress pair), ST indicators (trend bands, trend strength, Zone
V1/V2) + merged-family V1/V2 signal dots computed on the 2D series, and
the exhaustive dead-key plumbing that keeps prod surfaces D/W/M-only.

**In scope:** sandbox 2D interval end-to-end; prod pickers stay 2D-free.
**Out of scope:** backend `two-day` data (none exists — no Firestore
collection); production promotion (that is #1089, gated on #1088).

## Prerequisites

- Dev server already running — do not start one. Browse to `{origin}`.
- Signed in (real mode needs auth + backend data).
- A liquid symbol with long daily history — **SPY** recommended.
- Chrome DevTools → Console open (no errors expected on any leg);
  Network tab optional for S7.

## Getting to the feature

1. Route: **`/dev/flex-chart`** (flex-chart sandbox).
2. Top-left toolbar: click **Real** (`mode-real`) — required; 2D is
   disabled under synthetic (no daily series to fold).
3. Symbol input (`symbol-input`): type **SPY**, Enter. Wait for bars.
4. Interval picker (right of symbol field): **D · 2D · W · M** — the
   `2D` button (`interval-two-day`) sits between D and W.

## Automated evidence

- `npx jest two-day-bars` — **9/9 green** (sequential pairs, OHLCV fold,
  Friday→next-trading-day across a holiday week, trailing odd bar
  copies not aliases, partial-volume + 0+0-volume semantics).
- `npx tsc --noEmit -p tsconfig.app.json` — **clean in task scope**
  (only pre-existing foreign errors in `portfolio-dashboard.store.spec.ts`
  + `scripts/bulk-swing-sweep.ts`, on HEAD before this task).
- Touched jest suites: `npx jest flex-chart-sandbox signal-detail
  quick-charts two-day-bars` — **9 suites / 159 tests green** (21.4s).
- Full suite at code review: **22,576 / 22,576 green** (353 suites).

## Scenarios

### S1 — Aggregation contract (automated)

- **Feature:** `aggregateDailyToTwoDay` pairing/fold contract.
- **Steps:** `npx jest two-day-bars`.
- **Expected:** all specs green — pairs [0,1],[2,3]… anchored at series
  start; open=a.open, high=max, low=min, close=b.close, x/date=b's;
  trailing odd bar returned value-equal; volume undefined iff both
  sides absent.
- **Result:** PASS — 9/9 (post-remediation run, 15.6s).

### S2 — Prod surfaces stay D/W/M (automated + visual)

- **Feature:** sandbox enum member does not leak into prod pickers.
- **Steps:** (a) signal-detail + quick-charts jest suites green;
  (b) visit `/trading/chart-view` and open the interval picker —
  only D/W/M offered; (c) signal-detail for any symbol — same.
- **Expected:** no 2D option anywhere in prod UI; no exhaustive-Record
  compile errors (green suites pin the dead keys).
- **Result:** _{fill in}_

### S3 — 2D button + activation

- **State:** `/dev/flex-chart`, Real mode, SPY loaded.
- **Steps:** click **2D**.
- **Expected:** button shows active state; chart re-renders with
  roughly half the daily bar count; the last 2D bar is end-dated to the
  latest trading day.
- **Result:** _{fill in}_

### S4 — Pair fold sanity

- **State:** S3.
- **Steps:** compare a 2D candle against the same window under **D**
  (toggle D↔2D on a recent Mon–Tue pair). On D, note day-1 open and
  day-2 close + the two highs/lows; on 2D the covering candle should
  show open=day-1, close=day-2, high/low = the pair's extremes.
- **Expected:** fold visually consistent; every 2D candle spans a
  2-trading-day window.
- **Result:** _{fill in}_

### S5 — ST indicators on 2D

- **State:** S3.
- **Steps:** confirm the default indicator set renders — trend-bands
  overlay on price, trend-strength pane, Zone V1 and Zone V2 panes.
- **Expected:** all render on the 2D series; panes populated, no empty
  shells or console errors.
- **Result:** _{fill in}_

### S6 — V1/V2 signal dots on 2D

- **State:** S5.
- **Steps:** look for uptick dots on 2D bars; toggle the
  Emit/Supp/Both toolbar pill group (if visible for dots) — emitted and
  suppressed (ghost) markers both flow through the shared detector.
- **Expected:** dots land on 2D bars; ghost markers render per the
  suppressed-family contract; no duplicate dots on a single bar.
- **Result:** _{fill in}_

### S7 — Trigger Bands on 2D

- **State:** S3.
- **Steps:** (a) confirm the lean callable request is NOT fired on 2D —
  DevTools Network: no `triggerBands`-keyed request while on 2D (the
  gate is `=== DAILY || === WEEKLY`); (b) check **TB local** — bands
  compute client-side on the 2D bars and render; uncheck to remove;
  (c) **TB dots** stays disabled when its prerequisites aren't met.
- **Expected:** no callable request on 2D; local compute works;
  disabled states correct.
- **Result:** _{fill in}_

### S8 — Interval switching integrity

- **State:** S3.
- **Steps:** cycle D → 2D → W → M → 2D → D several times.
- **Expected:** each interval renders its own bars + dots cleanly; no
  stale 2D dots on D/W, no doubled candles, no console errors; active
  state follows the selection.
- **Result:** _{fill in}_

### S9 — Synthetic mode disables 2D

- **State:** S3.
- **Steps:** click **Synthetic** (`mode-synthetic`).
- **Expected:** `2D` button disabled (same as D/W/M — generated bars
  aren't foldable); interval buttons grey out; switching back to Real
  re-enables them.
- **Result:** _{fill in}_

### S10 — Known caveat sanity (informational)

- **Feature:** dots are computed on the **full** derived 2D history
  while zone panes compute on the clipped ~252-bar window — EMA warmup
  means dot/zone divergence near the clip boundary is expected-by-
  design for this eval build.
- **Expected:** observe only; do not file as a defect unless divergence
  is egregious mid-window.
- **Result:** _{fill in}_

## Manual UI/UX refinement pass

- 2D button matches sibling picker buttons (size, padding, active
  style); `title` tooltip reads "2-trading-day bars, aggregated
  client-side from daily bars".
- Disabled state under synthetic is visually obvious and matches D/W/M.
- Interval switch feels atomic — no intermediate flicker of mixed
  bars/dots.
- No orphaned menu entries, no console errors across all legs.

## Findings

None.

## Traceability

| Acceptance criterion | Scenario(s) |
|---|---|
| `ChartIntervalKey.TWO_DAY` enum member; `BarsInterval` stays D/W/M | S2, S3 |
| Sequential pairs, Friday→next trading day, holiday week | S1, S4 |
| Trailing odd bar = 1-day in-progress pair | S1, S3 (last bar) |
| OHLCV fold correctness | S1, S4 |
| Sandbox 2D case aggregates `chartStore.dailyData()` | S3, S4 |
| Locally-computed V1/V2 dots via `addChartExtras` | S6 |
| TB lean request gated to D/W | S7 |
| 2D button on interval picker | S3, S9 |
| Dead-key Records updated; `TWO_DAY→undefined` guard | S2 (suite green pins compile) |
| Prod pickers do not expose 2D | S2 |
| tsc clean; touched suites green | S1, S2 + Automated evidence |

## Regression / smoke

- [ ] `/trading/chart-view` renders normally (D default, W, M) — dead keys inert.
- [ ] `/signals/review` quick-charts render normally.
- [ ] signal-detail loads without errors for a symbol with signals.
- [ ] Sandbox D/W/M paths unchanged (covered by S8).

## Verdict

**PASS** — automated legs green; S2–S10 + refinement user-verified on /dev/flex-chart (SPY, real mode) 2026-12-02: 2D bars + indicators + merged-family dots render correctly, TB gating correct, prod pickers D/W/M-only.

## Results log

| Scenario | Result | Evidence | Date |
|---|---|---|---|
| S1 aggregation spec | PASS | 9/9 green, 15.6s | 2026-11-30 |
| S2 prod D/W/M-only | PASS | 9 suites/159 tests; prod pickers D/W/M-only, user-verified | 2026-12-02 |
| S3 2D activation | PASS | user-verified — active state, ~half bar count, last bar end-dated | 2026-12-02 |
| S4 fold sanity | PASS | user-verified — 2D candle spans Mon–Tue pair, extremes correct | 2026-12-02 |
| S5 indicators | PASS | user-verified — TB overlay + strength + Zone V1/V2 panes | 2026-12-02 |
| S6 dots | PASS | user-verified — emitted + ghost dots on 2D bars, no dupes | 2026-12-02 |
| S7 TB gating | PASS | user-verified — no callable request on 2D; TB local computes | 2026-12-02 |
| S8 switching | PASS | user-verified — D/2D/W/M cycling clean, no stale dots | 2026-12-02 |
| S9 synthetic disable | PASS | user-verified — 2D disabled under synthetic | 2026-12-02 |
| S10 caveat sanity | PASS | observed — expected-by-design boundary behavior | 2026-12-02 |
| Refinement pass | PASS | styling/tooltip/disabled states consistent; no console errors | 2026-12-02 |
| Regression smoke | PASS | chart-view / quick-charts / signal-detail unaffected | 2026-12-02 |
