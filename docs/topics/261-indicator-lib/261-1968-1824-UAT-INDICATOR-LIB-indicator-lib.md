**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Two-Day Bars  
**Thread Slug:** two-day-bars  
**Issue:** #1968  
**Thread Parent:** #1086  
**Topic Parent:** #261  
**Task:** #1824  
**Domain:** BE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-14  

# UAT — BE: generateSymbolSignals twoDay response block + 2D dotMarkers (#1824)

## Scope

The `stGetSymbolIndicatorSeriesV2` callable's response gains an
`intervals.twoDay` block: the loaded daily `OhlcBar` series is folded via
shared `aggregateDailyToTwoDay` (start-anchored, end-dated pairs), the
indicator families compute on the folded series, zone signals emit through
the shared detect→IBS-partition pipeline with timeframe `'2D'`
(`2D_ST_TREND_RIDER_{V1,V2}_{LONG,SHORT}`), and the weekly HTF window
attaches as 2D's higher-timeframe context. The block is opt-in at both
layers — compute runs only when the request lists `ChartInterval.TWO_DAY`,
and `filterResponse` discloses the block only for that request.

Task acceptance criteria:
1. `generateSymbolSignals` returns a `twoDay` series block beside daily/weekly.
2. 2D dotMarkers (emitted + suppressed, merged family) included in response.
3. Response shape consumed identically to D/W by FE adapter (wiring = #1827;
   this AC is shape parity — the FE mirror type carries `twoDay?:`).

Review-round fixes this UAT also confirms: `includeTwoDay` source-level
opt-in (thermo major), non-empty marker-set pins (vacuous-truth guard),
trailing-odd-bar and pre-activation IBS legs.

Out of scope (sibling tasks): nightly `2D_*` st-signals records (#1823),
paper-ingest whitelist (#1825), FE consumption (#1827).

## Prerequisites

- Repo at `C:\aa\projects\rel-str`, working tree containing the #1824 diff
  (all commands below run against the working tree — no deploy needed for
  S1–S5; S6 is post-deploy).
- ADC credentials for prod Firestore (`rel-str`) — the verify script reads
  live `symbol-data` docs; it is read-only (no writes).
- Run from `functions/`: `cd functions`.

## Getting to the feature

The feature is a response block on the `stGetSymbolIndicatorSeriesV2`
callable — there is no UI surface (FE consumption is #1827). The tester
exercises it two ways:

- **Pre-deploy:** `cd functions && npx tsx scripts/verify/indicator-lib-1824-twoday-response.ts`
  — loads live `symbol-data` for SPY/QQQ/MSFT, runs
  `computeSymbolIndicatorSeries` + `filterResponse`, and prints PASS/FAIL
  per check.
- **Post-deploy:** any client call with `intervals: ['daily','weekly',
  'monthly','twoDay']` — S6 gives the exact request.

## Automated evidence (executed this session)

- `npx tsx --test ../tests/functions/st-cloud-function/indicator-series-two-day-1824.test.ts` (from `functions/`) — **20/20 green**
- `npm run test:st-cloud-function` — **40/40** · `npm run test:signal-detection` — **86/86** · `npm run test:st-signals` — **34/34**
- `npx jest --coverage=false` (repo root) — **362/362 suites, 24,096 tests green**
- `npx tsc --noEmit -p tsconfig.json` (functions) + `npx tsc --noEmit -p tsconfig.app.json` (root) — clean on all touched files

## Scenarios

### S1 — Unit + integration battery
- **Confirms:** the 2D detector arm emits `2D_*` signalTypes, IBS partition
  applies, pair end-dating holds, the response block is index-aligned to
  the folded series, and the ≥45-folded/≥30-weekly gate and opt-in legs
  behave.
- **Steps:** `cd functions && npx tsx --test ../tests/functions/st-cloud-function/indicator-series-two-day-1824.test.ts`
- **Expected:** 20 tests, 0 failures — including `the folded series
  produces a NON-EMPTY 2D marker set`, `trailing ODD bar`, `developing
  pair pre-activation`, `includeTwoDay=false skips the block`.
- **Result:** ☑ PASS — 20/20 green (2026-12-14, agent)

### S2 — Live-data response audit
- **Confirms:** on real prod `symbol-data`, `intervals.twoDay` exists with
  all five indicator families index-aligned to a locally re-folded series;
  every point `d` is a pair end-date; every zone marker carries a `2D_*`
  signalType on a folded bar date.
- **Steps:** `cd functions && npx tsx scripts/verify/indicator-lib-1824-twoday-response.ts`
  (defaults `SYMBOLS=SPY,QQQ,MSFT`, `PROJECT=rel-str`)
- **Expected:** every check prints PASS, `0 failed`; tail lines like
  `SPY: 1869 daily → 935 2D bars, 74 V1 + 50 V2 emitted dots`.
- **Result:** ☑ PASS — 36/36 across SPY/QQQ/MSFT (2026-12-14, agent):
  SPY 935 folded / 74 V1 + 50 V2 dots; QQQ, MSFT identical leg coverage.

### S3 — Zone-attach gate boundaries
- **Confirms:** <45 folded bars suppresses zone signals/dots/htfWindows
  (no half-warmed zones); exactly 45 attaches; weekly <30 blocks the
  attach even at ≥45 folded.
- **Steps:** covered by spec legs `44 folded bars (88 daily)…`, `45
  folded bars (90 daily)…`, `weekly <30 bars blocks…` (S1 command).
- **Expected:** 88 daily → `signals.zoneV1/zoneV2` and
  `dotMarkers.zoneV1` and `htfWindows` all undefined, indicators still
  present; 90 daily → attach fires.
- **Result:** ☑ PASS — in S1 battery (2026-12-14, agent)

### S4 — Opt-in at both layers
- **Confirms:** compute opt-in (`includeTwoDay=false` → `intervals.twoDay`
  absent, not empty) and disclosure opt-in (`filterResponse` under
  `DEFAULT_INTERVALS` strips the block; request listing
  `ChartInterval.TWO_DAY` surfaces it).
- **Steps:** spec legs `default intervals strip…`, `ChartInterval.TWO_DAY…`,
  `includeTwoDay=false skips…` (S1) + verify script legs `includeTwoDay=false
  emits no block`, `DEFAULT_INTERVALS strips`, `TWO_DAY request surfaces`
  (S2).
- **Expected:** all pass — the block never leaks to callers that didn't
  ask and the fold never runs for them.
- **Result:** ☑ PASS — in S1 + S2 evidence (2026-12-14, agent)

### S5 — Unrequested-call regression
- **Confirms:** D/W/M blocks unchanged for existing callers; the full app
  suite is green (no consumer depends on the block's absence/presence).
- **Steps:** `npx jest --coverage=false` from repo root; plus spec leg
  `includeTwoDay=false` asserts daily/weekly/monthly still emitted.
- **Expected:** all suites pass; D/W/M blocks identical in shape.
- **Result:** ☑ PASS — 362/362 suites, 24,096 tests (2026-12-14, agent)

### S6 — Post-deploy wire leg (runs after `firebase deploy --only functions`)
- **Confirms:** the deployed callable actually returns the block on the
  wire when requested and not when unrequested.
- **Steps:** from the dev app, `getFunctions()` + `httpsCallable` for
  `stGetSymbolIndicatorSeriesV2` with
  `{symbol:'SPY', intervals:['daily','weekly','monthly','twoDay']}` —
  assert `response.intervals.twoDay.indicators.zoneV1.length` equals the
  folded count and `response.intervals.twoDay.dotMarkers.zoneV1.emitted`
  is non-empty; repeat without `'twoDay'` and assert the key is absent.
- **Expected:** block present and shaped per S2 when requested; absent
  otherwise.
- **Result:** ☐ pending deploy — scripted legs S2/S4 cover the same logic
  pre-deploy; run as the first post-deploy smoke after ship.

## Manual UI/UX refinement pass

- Not applicable — no user-facing surface. The change is a callable
  response block; FE consumption/rendering is task #1827.
- **Result:** N/A

## Findings

None — all scenarios green on live data. Deploy note: the block is
invisible to clients until a request lists `'twoDay'`, and the compute is
skipped on unrequested calls, so deployment is zero-risk to existing
consumers.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| twoDay series block beside daily/weekly | S1, S2 |
| 2D dotMarkers (emitted + suppressed) in response | S1, S2 |
| Shape parity for FE adapter | S1 (spec shape legs), S6 (wire leg) |
| ≥45-folded/≥30-weekly gate | S3 |
| Opt-in compute + disclosure | S4 |
| No regression on unrequested calls | S5 |

## Regression / smoke

- [x] D/W/M interval blocks unchanged — S5 (full jest + spec legs)
- [x] `filterResponse`/`ChartInterval` consumers (screenshot-capture,
  FE stores) — enum member is additive; `CaptureInterval` type untouched;
  `Record<CaptureInterval>` maps still exhaustive by construction
- [x] `deriveTimeframe` `2D_` arm — pinned by
  `signal-persister-timeframe-1820.test.ts` (unchanged, in
  `test:st-cloud-function` 40/40)
- [ ] Post-deploy wire check — S6

## Verdict

**PASS** — S1–S5 green with live-data evidence; S6 scripted for
post-deploy confirmation (the same logic it checks is fully covered
pre-deploy by S2/S4).

## Results log

- 2026-12-14 — S1 (20/20), S2 (36/36 live), S3/S4 (in S1+S2), S5
  (362/362, 24,096) — agent, PASS. S6 deferred to post-deploy.
