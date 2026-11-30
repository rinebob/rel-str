**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Trend Rider Zero Cross  
**Thread Slug:** trend-rider-zero-cross  
**Issue:** #324  
**Thread Parent:** #304  
**Topic Parent:** #261  
**Task:** #320  
**Domain:** INDICATOR-LIB  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-11-30  
**Last Updated:** 2026-11-30  

# UAT — FE: remove client-side zero-cross detection, use BE dotMarkers

## Scope

Task #320 completes the FE migration half of the zero-cross BE pipeline
(#319): all client-side zero-cross computation is removed and every prod
surface renders zero-cross dots from the BE-provided
`dotMarkers.zoneV1`/`zoneV2` arrays — the same merged arrays that carry
confirmation (uptick) dots. Zero-cross dots are Trend Rider dots: no
separate indicator option, no separate colors, no separate toggle.

Covered acceptance criteria (task #320 + PRD #316 US3):

- `detectZoneZeroCrossDots` removed from `st-trend-rider-dots.indicator.ts`
- `computeZeroCrossDots` removed from `signal-marker-converters.ts`
- `zeroCrossDotsV1`/`zeroCrossDotsV2` removed from chart extras
- Zero-cross indicator options removed from registry and barrel
- `StIndicator.ZONE_ZERO_CROSS_DOTS` removed from `flex-chart.types.ts`
- Zero-cross dots come from `dotMarkers.zoneV1`/`zoneV2` arrays
- Zero-cross dots render in the main price pane alongside confirmation dots
- No separate zero-cross toggle in the indicator menu
- TypeScript build passes; existing flex-chart tests pass

## Prerequisites

- Dev server already running on `:4200`.
- Logged-in session (routes are behind `authGuard`) with Firestore/ADC —
  signal-history and chart-view read live `st-signals`/`st-symbols` data.
- A symbol with real zero-cross signal activity. **SPY** — live probe during
  #1726 UAT measured 117 V1 + 99 V2 zero-cross candidates on ~1859 daily
  bars (~50–64% of the merged dot set), so SPY's stored daily dots are
  majority zero-cross already.
- **How to identify a zero-cross dot:** by design the dots are visually
  identical to confirmation dots — same `dotMarkers.zoneV*` arrays, same
  colors. Zero-cross signals are identifiable only through the signal
  record: the **Reason** column reads `ST Trend Rider: V1 zone crossed
  zero -N→+M` (or `V2`). `/signal-history` is the surface that exposes
  reasons.

## Getting to the feature

1. **`/signal-history`** — the signal table lists every stored signal with
   a **Reason** column. Find a row whose reason contains `zone crossed
   zero`; note its symbol, date, and version (V1/V2).
2. **`/trading/chart-view`** — the canonical chart surface. Pick the same
   symbol from the pane (or type it into the manual-symbol field); the
   detail chart is the signal-detail surface that renders
   `dotMarkers.zoneV*` on the main price pane.
3. **`/signals/review`** — the signal-review page hosting the quick-charts
   panel (daily + weekly charts per signal).
4. In the chart's indicator picker, the dots options are **ST Trend Rider
   V1 Dots** / **ST Trend Rider V2 Dots** — enabled by default. There is
   no zero-cross entry.

## Automated evidence

- **S1 — removal pins.** `grep -rn "ZONE_ZERO_CROSS\|detectZoneZeroCrossDots\|computeZeroCrossDots\|zeroCrossDots" src/ shared/` →
  **0 matches** — no client-side zero-cross code remains.
- **S2 — touched jest suites.** `npx jest --coverage=false st-trend-rider-dots zone-marker-visibility quick-charts signal-detail` — **5 suites / 83 tests green.**
- **S3 — typecheck.** `npx tsc --noEmit` — clean for all task-scope files; only pre-existing foreign errors on HEAD remain (`portfolio-dashboard.store.spec.ts`, `scripts/bulk-swing-sweep.ts` — unrelated, noted by earlier sessions).
- **S4 — build.** `ng build` — **clean**, bundle generated in 24.6s (only the pre-existing `papaparse` CommonJS warning).

## Scenarios

### S1 — client-side detection fully removed *(automated)*

- **Feature:** every client-side zero-cross artifact is gone (task ACs 1–5).
- **Steps:** `grep -rn "ZONE_ZERO_CROSS\|detectZoneZeroCrossDots\|computeZeroCrossDots\|zeroCrossDots" src/ shared/`
- **Expected:** 0 matches in `src/` and `shared/` (detector, converter,
  extras fields, indicator options, `StIndicator` enum member).
- **Result/evidence:** PASS — 0 matches across `src/` + `shared/` (2026-11-30).

### S2 — touched jest suites green *(automated)*

- **Feature:** existing flex-chart + surface specs still pass after the
  removal (task ACs 9–10).
- **Steps:** `npx jest --coverage=false st-trend-rider-dots zone-marker-visibility quick-charts signal-detail`
- **Expected:** all suites green.
- **Result/evidence:** PASS — 5 suites / 83 tests green (2026-11-30).

### S3 — typecheck + build *(automated)*

- **Feature:** TypeScript build passes (task AC 9; QA #324 steps 2–3).
- **Steps:** `npx tsc --noEmit`, then `ng build`
- **Expected:** clean typecheck; build completes without errors.
- **Result/evidence:** PASS — tsc clean in task scope (only pre-existing foreign
  errors in `portfolio-dashboard.store.spec.ts` / `scripts/bulk-swing-sweep.ts`,
  on HEAD before this task); `ng build` clean, 24.6s (2026-11-30).

### S4 — signal-detail daily: zero-cross dot renders at the cross bar *(manual)*

- **Feature:** zero-cross dots come from `dotMarkers.zoneV1`/`zoneV2` and
  render in the main price pane alongside confirmation dots (task ACs 6–7).
- **Starting state:** `/signal-history` loaded.
- **Steps:**
  1. On `/signal-history`, locate a row with reason `ST Trend Rider: V1
     zone crossed zero …` (SPY has ~117 V1 crosses — any recent one works).
     Note the **symbol**, **date**, and version.
  2. Go to `/trading/chart-view`, select that symbol, interval **D**.
  3. Confirm **ST Trend Rider V1 Dots** is enabled in the indicator picker.
  4. Locate the bar at the noted date.
- **Expected:** a dot renders at exactly that bar in the main price pane —
  same dot family and color as the surrounding confirmation dots (V1
  long = green, V1 short = red). The dot exists *because* the BE emitted it
  — there is no FE-side detector that could have fabricated it (S1 pins
  the removal).
- **Result/evidence:** PASS — user-verified (2026-11-30).
### S5 — signal-detail weekly: same on W *(manual)*

- **Feature:** weekly interval parity (QA #324 step: daily + weekly).
- **Steps:** repeat S4 with a `V1`/`V2` weekly `zone crossed zero` row and
  the chart interval set to **W**.
- **Expected:** a dot at the cross bar on the weekly chart.
- **Result/evidence:** PASS — user-verified (2026-11-30).
### S6 — quick-charts renders the same dots *(manual)*

- **Feature:** quick-charts (signal-review page) renders BE dots — daily
  and weekly (QA #324 step).
- **Starting state:** `/signals/review` loaded with a run's signals.
- **Steps:**
  1. Open `/signals/review`.
  2. In the quick-charts panel, open a symbol that has a stored
     `zone crossed zero` signal (from S4's row).
  3. Check both the daily and weekly quick-chart.
- **Expected:** the zero-cross bar carries a dot on both charts, identical
  to signal-detail — same position, same color.
- **Result/evidence:** PASS — user-verified (2026-11-30).
### S7 — no zero-cross toggle in the indicator menu *(manual)*

- **Feature:** the two zero-cross indicator options are gone (task AC 8).
- **Steps:** on `/trading/chart-view`, open the **ST indicators** picker
  and scan the full option list.
- **Expected:** options for V1 Dots / V2 Dots exist; **no** entry mentions
  "zero cross" / "zero-cross" / `ZONE_ZERO_CROSS`. Only the merged dots
  options remain.
- **Result/evidence:** PASS — user-verified (2026-11-30).
### S8 — confirmation dots still render alongside, colors per version *(manual regression)*

- **Feature:** removing the zero-cross path did not disturb the
  confirmation-dot path (QA #324 steps: confirmations render alongside;
  V1 green/red, V2 light-green/orange).
- **Steps:** on the same chart as S4 with **both** V1 and V2 dots enabled,
  scan the dots rendered.
- **Expected:** dots of both versions visible — V1 longs green / shorts
  red; V2 longs light-green / shorts orange. Mixed bars show dots from
  whichever signals fired (confirmations and crosses cohabit the same
  arrays by design).
- **Result/evidence:** PASS — user-verified (2026-11-30).
## Manual UI/UX refinement pass

- Dots sit in the main price pane at their ATR offsets (below lows for
  longs, above highs for shorts) — no floating dots in lower panes.
- No flicker, gaps, or duplicate dots when toggling V1/V2 options or
  switching D ↔ W.
- No console errors when opening the indicator picker or toggling options.
- Indicator picker layout unchanged otherwise — no leftover disabled or
  orphaned option rows where the zero-cross options used to be.
- **Result/evidence:** PASS — user-verified (2026-11-30).

## Findings

- None yet.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| `detectZoneZeroCrossDots` removed (task) | S1 |
| `computeZeroCrossDots` removed (task) | S1 |
| `zeroCrossDotsV1/V2` removed from extras (task) | S1 |
| Zero-cross options removed from registry/barrel (task) | S1, S7 |
| `StIndicator.ZONE_ZERO_CROSS_DOTS` removed (task) | S1 |
| Dots come from `dotMarkers.zoneV1/V2` (task, PRD US3) | S4–S6 |
| Dots render in main pane alongside confirmations (task, PRD US3) | S4–S6, S8 |
| No separate zero-cross toggle (task) | S7 |
| TS build passes (task) | S3 |
| Existing flex-chart tests pass (task) | S2 |
| Dot colors V1 green/red, V2 light-green/orange (QA #324) | S8 |
| Signal-detail daily + weekly (QA #324) | S4, S5 |
| Quick-charts daily + weekly (QA #324) | S6 |

## Regression / smoke

- [ ] Confirmation (uptick) dots unchanged — S8
- [ ] HTF zone window dots still render (sibling extras, same converters)
- [ ] Ghost/suppressed dots unaffected (`markerVisibility` param path in
      `convertZoneDotMarkers` — emitted set default untouched)
- [ ] Symbol-review / sandbox surfaces unaffected (separate paths: sandbox
      computes via `detectZoneSignalDots`, symbol-review via
      `computed-occurrences`)

## Verdict

**PASS** — automated legs S1–S3 green; manual legs S4–S8 + refinement
user-verified via `/proj ship` invocation (2026-11-30).

## Results log

| Date | Scenario | Result | Evidence |
|---|---|---|---|
| 2026-11-30 | S1 | PASS | grep: 0 matches in src/ + shared/ |
| 2026-11-30 | S2 | PASS | 5 suites / 83 tests green |
| 2026-11-30 | S3 | PASS | tsc clean-in-scope; ng build clean 24.6s |
| 2026-11-30 | S4 | PASS | user-verified |
| 2026-11-30 | S5 | PASS | user-verified |
| 2026-11-30 | S6 | PASS | user-verified |
| 2026-11-30 | S7 | PASS | user-verified |
| 2026-11-30 | S8 | PASS | user-verified |
| 2026-11-30 | Refinement | PASS | user-verified |
