**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Intraday Bar Strength (IBS)  
**Thread Slug:** intraday-bar-strength  
**Issue:** #1672  
**Thread Parent:** #1665  
**Topic Parent:** #261  
**Task:** #1731  
**Domain:** INDICATOR-LIB  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-29  
**Last Updated:** 2026-11-29  

# CODE REVIEW — #1731: SHARED delegate FE band overlay + band-width to @st/trend-bands

## Verdict: PASS

## Pass sequence

```text
First pass complete — 3 axes, union = 0 critical / 0 major / 4 minor / 8 nit / 6 info; 4 remediated in-gate (weak jagged oracle, vacuous validSetup fixture, dead i0 ceremony, 3 stale doc claims)
Second pass complete — no new findings; remaining minors are structural (inert picker params → shared-API change) or pre-existing/out-of-scope (dead computeBandWidthDots export, st-std-dev-lines emaSeries, computeTrendBandWidth name collision)
Convergence: PASS — second pass clean; residual items are scope-deferred, recorded below
```

## Scope of change

- `st-trend-bands.indicator.ts` — deleted private `emaSeries` + `computeBand` + `HTF_MULTIPLIER` (~105 lines); `calculateStTrendBands` destructures `band1`/`band3` from `computeStTrendBands(bars)`; `computeAllBands` maps all four shared `BandResult`s → `BandSeriesData`.
- `st-trend-band-width.indicator.ts` — deleted private `emaSeries` + `computeBandHL` + `HTF_MULTIPLIER` (~67 lines); `computeBandWidthSeries` pulls `band{1..4}.h/.l` from `computeStTrendBands(bars)`; the %-of-close width formula + `validSetup` regime logic stay local (FE-specific, per AC2).
- NEW `st-trend-bands.indicator.spec.ts` (6 specs), `st-trend-band-width.indicator.spec.ts` (7 specs) — delegation pins (jest.mock + requireActual spy-wrap) + byte-identical parity pins.

## AC table (Spec axis)

| AC | Verdict | Evidence |
|---|---|---|
| AC1 — delegate to `computeStTrendBands`; `band{1..4}` adapted from shared `BandResult` | MET | `st-trend-bands.indicator.ts:84,:105`; `PriceBar` structurally satisfies `OHLCV` (`flex-chart.types.ts:13-21` vs `shared/st-trend-bands.ts:16-22`) — no cast needed. All 9 BandResult fields present; `dn`/`crossUp`/`crossDn` ride unused. |
| AC2 — band stage delegates; %-of-close width formula local | MET | `st-trend-band-width.indicator.ts:66` delegates; `(maxH−minL)/close*100` stays at `:71-76`. |
| AC3 — byte-identical to BE for same bars (spec-pinned) | MET | Structural: BE (`functions/src/st-cloud-function/indicator-computation.ts:293`, `st-trend-rider.strategy.ts:126`, `replay.ts:260`) and FE import the same `@st/trend-bands` module. Parity spec pins the adapter mapping (`st-trend-bands.indicator.spec.ts:50-69`). Line-by-line equivalence verified: the only code-path delta is the NaN carry-forward on an HTF-close bar with NaN continuous value — **unreachable** in this dataflow (`emaSeries` output cannot regress to NaN post-seed, so the divergence needs a finite predecessor + NaN continuous that can't occur). Byte-identical on all real inputs; the fix closes the divergence structurally. |
| AC4 — existing specs green; no new `emaSeries` copies | MET | 13/13 new specs green; zero `emaSeries` remaining in either file; full suite 22,462/22,462. |

## Findings by severity (union of 3 axes)

### Critical / Major
None.

### Minor — remediated in-gate
1. `st-trend-bands.indicator.spec.ts` — jagged-step test was tautological (asserted finite on pre-filtered data). **Fixed:** now asserts exact carry-forward equality on non-HTF-close bars + non-zero carry/step counts.
2. `st-trend-band-width.indicator.spec.ts` — fixture produced **zero** `validSetup=true` bars; dots + color-branch tests passed vacuously. **Fixed:** two-regime fixture (90 tight bars → sustained directional expansion); vacuity pins added (`#2196f3` + `#ffc107` both present, `dots.length > 0`).
3. `st-trend-bands.indicator.ts` header — `htfMultiplier` documented as default 5 / "e.g., 5" vs actual `HTF_MULTIPLIER = 3` (`shared/st-primitives.ts:9`), and six documented tunables with no live path. **Fixed:** header corrected to ×3, params documented as currently inert.
4. `st-trend-band-width.indicator.ts:20` — doc said pane `lower-1`, actual `lower-4`. **Fixed.**
5. `st-trend-band-width.indicator.spec.ts` — dead `i0`/`void i0` ceremony. **Fixed.**

### Minor — deferred (recorded, not fixed)
6. **Inert picker params** — `ctfFastLength`/`ctfSlowLength` are user-visible knobs with zero effect (pre-existing; delegation makes wiring require a shared-API change). Header now documents them as inert. Recommend a follow-up triage: either wire lengths through `computeStTrendBands` or remove the params from the picker.
7. **Name collision** — FE %-of-close `validSetup` vs shared `computeTrendBandWidth`'s absolute-span `validSetup` (`shared/st-trend-bands.ts:345-391`, currently zero BE callers). Identical names, different units — a parity trap if BE ever consumes the shared one. Recommend a note/comment or rename in a future pass.

### Nit / Info
- `computeBandWidthDots` has no production caller (registry re-export only) — pre-existing dead export; ~half the width spec exercises it.
- FE `validSetup` pass-2 structurally mirrors shared `computeTrendBandWidth` pass-2 on different units — a parameterized shared derived-series helper could unify later; not required.
- `st-std-dev-lines.indicator.ts:135` keeps a private `emaSeries` ("matches BE emaSeries" comment) — same drift class, different indicator, out of scope. Generic `ema`/`macd` indicators keep private EMAs — fine (not st-* surfaces).
- Direct `PriceBar[]`→`computeStTrendBands` pass vs st-zone's explicit OHLCV adapter — structurally sound, diverges from file-family convention only in style.
- Perf: full-engine delegation ≈ 44–50 O(n) passes vs ≈28 old — sub-ms at realistic bar counts; correct trade for parity-by-construction (an h/l-only seam would dilute the single-seam guarantee).
- Boundary/NaN-hole/close≤0 edges unpinned — low risk given the trivial `<30` guard, which is tested.

## Architectural assessment (thermo-nuclear / Dr. Reed lens)

Net architectural win: eliminates the last FE-local Heiken-Ashi band copy. It matters specifically because `trendBandSeries` in `chart-data-adapter.service.ts:256-270` prefers BE-callable `bandData` and falls back to `computeAllBands` — before this change the fallback and the callable could drift; now both derive from `computeStTrendBands`, so BE/FE visual parity holds by construction per the shared-signal-engine directive. No Angular state / signal-store / Firebase concerns; `fallbackBandData` memoization already isolates recompute cost.

## Test results

- Full jest suite: **22,462/22,462 green (351 suites)**.
- New specs: 13/13 green, all four public entry points delegation-pinned (`computeAllBands`, `calculateStTrendBands`, `calculateStTrendBandWidth`, `computeBandWidthDots`), `<30` warmup guard pinned ×4, `overlayStrength=1` pinned, `N` override pinned, jagged carry-forward pinned, `validSetup` regime exercised non-vacuously.
- `tsc --noEmit` clean on touched files.

## Explicit non-findings

- Unused `params` on `calculateStTrendBands` — was unused pre-change; same signature pattern as `calculateStZone`/`calculateStZoneV2` — convention satisfied.
- Delegation pins via jest.mock spy-wrap are module-boundary pins (the seam this task changed), not implementation-detail coupling.
- Parity specs recompute expected via `requireActual` — valid adapter pins, not tautologies; a shared-engine regression is the engine's own (script-pinned) contract.
