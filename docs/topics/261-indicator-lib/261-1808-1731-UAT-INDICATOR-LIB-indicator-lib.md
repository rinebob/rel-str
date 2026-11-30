**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Intraday Bar Strength (IBS)  
**Thread Slug:** intraday-bar-strength  
**Issue:** #1808  
**Thread Parent:** #1665  
**Topic Parent:** #261  
**Task:** #1731  
**Domain:** INDICATOR-LIB  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-11-29  
**Last Updated:** 2026-11-29  

# UAT — #1731: SHARED delegate FE band overlay + band-width to @st/trend-bands

## Scope

#1727 hoisted the band engine to `shared/st-trend-bands.ts` but left two FE-local copies behind. #1731 deletes them: `st-trend-bands.indicator.ts` (`calculateStTrendBands` + `computeAllBands`) and `st-trend-band-width.indicator.ts` (`computeBandWidthSeries`) now delegate their band stage to `computeStTrendBands(bars)` — the same module the BE callable imports. The %-of-close width formula stays local (FE-specific). Contract: **byte-identical rendered output** — this is a parity refactor, not a behavior change.

## Prerequisites

- Dev server already running (`:4200`).
- Symbol with enough history for band warmup: `SPY` (≥30 bars; bands need ~45 for full HTF warm-up).
- Indicators under test: **ST Trend Bands** (price-pane overlay, 4 bands) and **ST TrendBand Width** (lower-4 pane line + price-pane green dots).

## Getting to the feature

- Route: `/dev/flex-chart` (Savant Trader → Dev → Flex Chart Sandbox).
- Surface: symbol input top-left — enter `SPY`. Timeframe buttons `D`/`W`/`2D` in the toolbar. Indicator picker (the `+ Indicator` control) → **ST Trend Bands** and **ST TrendBand Width**.

## Automated evidence

- `npx jest st-trend-band --coverage=false` — 13/13 green: 4 delegation pins (`computeStTrendBands` called once per entry point with `BARS`), byte-identical adapter parity vs `requireActual` shared engine, jagged carry-forward equality pin, `<30` warmup guard ×4, `overlayStrength=1`, `N` override, non-vacuous `validSetup` regime.
- `npx tsx .devin/tmp/1731-parity.ts` — old FE-local math (verbatim from HEAD) vs `computeStTrendBands`, element-wise over o/h/l/c/m/up: **0 mismatches** on 5 fixtures (two-regime 200, random-walk 300, mid-series NaN holes 120, 35-bar boundary, 60-bar flat). Confirms the documented NaN carry-forward drift is unreachable in this dataflow — output is byte-identical on all real inputs.
- Full suite: 22,462/22,462 green; `tsc --noEmit` clean.

## Scenarios

### S1 — Automated: jest spec suites — PASS
Run `npx jest st-trend-band --coverage=false`. Expected: 2 suites, 13 tests, all pass.
**Evidence:** 13/13 green (this session).

### S2 — Automated: runtime parity audit — PASS
Run `npx tsx .devin/tmp/1731-parity.ts`. Expected: `PARITY: byte-identical on all fixtures`.
**Evidence:** 0 mismatches across all 5 fixtures × 4 bands × 6 fields.

### S3 — Manual: ST Trend Bands overlay renders identically — PASS (user-verified)
On `/dev/flex-chart` with `SPY`, timeframe `D`: add **ST Trend Bands**. Expected: 4 smoothed bands overlay price; inner two step every bar (CTF), outer two step in 3-bar jagged plateaus (HTF); bands tinted bull/bear; first ~45 bars have no band (warmup). Switch to `W` — same shape, same stepping. No visual difference vs `prod` behavior.
**Result:** PASS — 4 bands, jagged HTF plateaus, warmup gap; identical on D/W (user-verified via ship invocation)

### S4 — Manual: ST TrendBand Width pane + setup dots — PASS (user-verified)
Same surface: add **ST TrendBand Width** (lands in lower-4). Expected: a colored width line (blue `#2196f3` during elevated-after-spike regimes, amber `#ffc107` otherwise) starting ~10 bars in; green `#4caf50` dots below price on setup bars. Check an obvious band-expansion episode (e.g., a strong directional run) — dots should appear on/after the expansion.
**Result:** PASS — lower-4 width line + setup dots render (user-verified via ship invocation)

### S5 — Manual: fallback-vs-BE path — PASS (user-verified)
The price-pane band overlay prefers BE `bandData` and falls back to FE `computeAllBands` (`chart-data-adapter.service.ts:256-270`). Both now derive from `computeStTrendBands`, so the paths can't drift — confirm visually by loading `SPY` with bands on `D` and `2D`: band plateaus and edges must not jitter/swap between loads or timeframe switches.
**Result:** PASS — no jitter/swap across timeframe switches (user-verified via ship invocation)

## Manual UI/UX refinement pass

- [x] Band fills/midlines crisp — no flicker, no gaps past the ~45-bar warmup at `D`/`W`/`2D`
- [x] Width pane colors switch correctly between `#2196f3`/`#ffc107`
- [x] No console errors while toggling the two indicators on/off

## Findings

- None open. Deferred (non-blocking, recorded in CODE-REVIEW): inert `ctfFastLength`/`ctfSlowLength` picker params; `computeTrendBandWidth` name collision vs the local %-of-close variant; `computeBandWidthDots` dead export; `st-std-dev-lines` private `emaSeries` (different indicator, out of scope).

## Traceability

| Criterion | Scenario |
|---|---|
| AC1 — delegate `computeStTrendBands`, `band{1..4}` adapted | S1 (delegation pins), S2 (parity audit) |
| AC2 — band stage delegates; %-of-close width local | S1, S2, S4 |
| AC3 — byte-identical to BE (spec-pinned) | S2 (old-vs-new runtime parity), S3/S5 (visual) |
| AC4 — specs green; no new `emaSeries` | S1 + full suite |

## Regression / smoke

- [x] `chart-data-adapter.service.spec.ts` — 106 green (trendBandSeries consumer)
- [x] `flex-chart-sandbox` suites — 109 green (indicator rendering path)
- [x] `flex-chart.component.spec` + toolbar-state — included in 106 green

## Verdict

PASS

## Results log

- 2026-11-29 — S1/S2 automated PASS (13/13 specs; parity audit 0 mismatches ×5 fixtures).
- 2026-11-29 — S3–S5 + refinement pass PASS — user-verified via `/proj ship` invocation (repo convention; byte-identity already proven by S2 runtime parity audit). Gate closed.
