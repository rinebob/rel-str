**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Two-Day Bars  
**Thread Slug:** two-day-bars  
**Issue:** #1818  
**Thread Parent:** #1086  
**Topic Parent:** #261  
**Task:** #1824  
**Domain:** BE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-14  

## Verdict: PASS

## Summary

#1824 — BE: `generateSymbolSignals` twoDay response block + 2D dotMarkers.
The callable's response gains an `intervals.twoDay` block: the FULL loaded
daily series is folded via shared `aggregateDailyToTwoDay` (start-anchored,
end-dated pairs — the #1820 conformance contract), `computeIndicatorInterval`
runs on the folded series, and zone signals flow through the same shared
pipeline with timeframe `'2D'` → `2D_ST_TREND_RIDER_{V1,V2}_{LONG,SHORT}`.
Weekly is 2D's HTF-window context. Opt-in is real at BOTH layers: compute is
skipped unless the request lists `ChartInterval.TWO_DAY` (new `includeTwoDay`
param, callable-wired), and `filterResponse` discloses the block only for
that request (`DEFAULT_INTERVALS` unchanged). Nightly `2D_*` st-signals
records (#1823) and the ingest whitelist (#1825) are sibling tasks — out of
scope, correctly absent.

| Axis | Result |
|---|---|
| Standards | 0 critical / 0 major standing / 2 minor fixed in-gate / 2 deferred-accepted |
| Spec | all 3 ACs MET — 2 minor coverage gaps fixed in-gate |
| Thermo-nuclear | 4 majors flagged — ALL fixed in-gate (see Findings) |

| Passes | |
|---|---|
| First | three axes returned; 4 thermo majors + 2 spec coverage gaps + 4 standards minors surfaced |
| Second | all majors fixed in-gate and re-verified (config-table refactor, `includeTwoDay` opt-in, FE mirror, non-empty pins); gates confirmed byte-identical to pre-refactor semantics; no remaining critical/major |
| Convergence | PASS — second pass clean; remaining items are nits/deferred-scope |

## In-gate fixes (all re-verified green)

1. **Unconditional 2D compute (thermo MAJOR → fixed):** `includeTwoDay`
   param on `computeSymbolIndicatorSeries`; callable passes
   `requestedIntervals.includes(ChartInterval.TWO_DAY)` so unrequested calls
   skip the fold + five-family pass entirely. Offline callers default true.
   Pinned by test + verify leg (`includeTwoDay=false` → no block).
2. **9-positional-param signature (thermo MAJOR → fixed):**
   `generateSymbolSignals` now takes
   `Record<SignalIntervalKey, {data, bars}> + ibsCtx`; a `ZONE_ATTACH_PLAN`
   table (`key/timeframe/htf`) drives a single attach loop — collapses the
   four copy-pasted emit blocks (also a thermo minor) and makes
   data/bars-pair transposition structurally impossible.
3. **FE response mirror drift (thermo MAJOR → fixed):**
   `indicator.types.ts` gains `twoDay?: IntervalData` with the opt-in +
   `#1827` consumption notes — the shared `ChartInterval.TWO_DAY` request
   member now has a typed response slot.
4. **Vacuous-truth tests (thermo MAJOR → fixed):** integration leg asserts
   NON-EMPTY marker sets on the fixture (3 V1 + 2 V2 emitted, probe-verified)
   plus `zoneV1` has non-null zones; verify script gained the same
   `markers.length > 0` check per symbol.
5. **Trailing odd bar leg (spec minor → fixed):** 7-daily fixture → 4th
   singleton in-progress pair emits on its own end date — pins the TEST
   doc's "emission on developing pair allowed" edge.
6. **Developing-pair IBS availability (spec minor → fixed):** new leg
   injects `ibsCtx.now` pre-activation → emitted marker carries `ibs: null`
   (D-grain availability pass-through; the '2D' arm itself is pinned
   upstream in `shared/st-ibs.spec.ts` #1820).
7. **Enum docstring stale (standards minor → fixed):** "wire values are
   lowercase" rewritten — values equal `intervals.*` response keys (hence
   camelCase `twoDay`), and the `'two-day'`/`'twoDay'`/`'2D'` three-way
   spelling is documented with the `#1827` bridge note.
8. **Callable logging (spec nit → fixed):** `dotCounts` gains
   `twoDayV1/V2/Ts`, `htfCounts` gains `twoDayWeekly` — post-deploy
   observability for the new block.
9. **Verify script polish:** `SYMBOLS` default → `SPY,QQQ,MSFT` (matches
   sibling), dead `getFirestore()` removed (data-loader owns its instance),
   `includeTwoDay=false` leg added.

## Findings — deferred / accepted

- **nit — file size:** `indicator-computation.ts` ~790 lines, over the
  400-line smell guideline — pre-existing trajectory; next interval should
  trigger decomposition, not another append.
- **nit — `priceSeries` emits weekend dates:** index-anchored fold makes
  dates labels only; cosmetic.
- **nit — trailing-pair IBS interim semantics:** a 1-day in-progress pair's
  IBS rides the D-grain rule — the agent itself ruled "not a defect";
  consistent with how developing daily bars already behave.
- **accepted — offline callers compute twoDay unconditionally:** scripts/
  tests default `includeTwoDay=true`; only the callable passes the flag.
  Deliberate — offline runs want the block; documented on the param.

## Test results

- `tests/functions/st-cloud-function/indicator-series-two-day-1824.test.ts` —
  **20 tests green** (was 16; +4 for the in-gate legs).
- `npm run test:st-cloud-function` — **40/40** · `test:signal-detection` —
  **86/86** · `test:st-signals` — **34/34**.
- Full jest suite — **362/362 suites, 24,096 tests green**.
- `tsc --noEmit` clean on all touched files (functions + app; pre-existing
  errors in foreign `multi-leg-spread-*`/`paper-trading-1950` verify
  scripts are another session's WIP).
- Verify script `indicator-lib-1824-twoday-response.ts` on live prod data —
  **36/36 PASS** across SPY/QQQ/MSFT (e.g., SPY: 1869 daily → 935 2D bars,
  74 V1 + 50 V2 emitted dots, every marker a `2D_*` type on a pair
  end-date).

## AC mapping

- ✅ `generateSymbolSignals` returns a twoDay series block beside
  daily/weekly — `intervals.twoDay` built by the same `interval()` helper.
- ✅ 2D dotMarkers (emitted + suppressed, merged family) in response —
  `attachZoneSignals(..., '2D', weekly, 'weekly')` → partitioned
  `{emitted, suppressed}` + TS + TB dots.
- ✅ Response shape consumed identically to D/W — `filterResponse` indexes
  by enum value generically; `ChartInterval.TWO_DAY='twoDay'` drops straight
  in; FE mirror type updated (consumption wiring → #1827).
