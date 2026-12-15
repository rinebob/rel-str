**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Two-Day Bars  
**Thread Slug:** two-day-bars  
**Issue:** #1973  
**Thread Parent:** #1086  
**Topic Parent:** #261  
**Task:** #1823  
**Domain:** BE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-14  

# UAT — BE: nightly 2D_* st-signals emission (st-trend-rider worker) (#1823)

## Scope

`st-trend-rider.strategy` `execute()` — the function the Cloud Task worker
calls per symbol each night — gains a third timeframe arm: the full loaded
daily series is field-mapped (count-preserving → identical pairing to the
FE/#1824 raw fold) through shared `aggregateDailyToTwoDay` (start-anchored,
end-dated pairs), normalized, and run through the same V1/V2 last-bar
detection with timeframe `'2D'`. Persisted `st-signals` docs carry
`signalType: 2D_ST_TREND_RIDER_{V1,V2}_{LONG,SHORT}` and
`timeframe: '2D'` via `deriveTimeframe`; `barStatusByTimeframe['2D']` rides
the daily bar status; the IBS partition applies on the folded series with
the last pair as the developing-bar source. The symbol gate gets its own
family pair — `2D` occurrences write `lastTwoDaySignalDate`/
`lastTwoDaySignalDirection`, never `lastDaily*`. Gate: ≥45 normalized
folded bars (≈90 daily — the #1088 honest-zones precondition), independent
of the daily arm's gate.

Task acceptance criteria:
1. Nightly emission of `2D_ST_TREND_RIDER_{V1,V2}_{LONG,SHORT}` records —
   the worker path persists them through the existing
   `persistSymbolSignals` seam.
2. ≥45 folded-bar gate on the 2D arm, independent of the daily arm.
3. Same fold contract as the #1824/FE path — start-anchored, end-dated,
   and pairing must not shift on a mid-series degenerate bar.
4. IBS partition applies on the folded series.
5. Persisted records carry `timeframe: '2D'` — and the st-symbols gate
   fields stay family-correct (no 2D→daily clobber; `lastTwoDay*` tracked
   separately).

Review-round fixes this UAT also confirms: `updateGateDates` else-daily
clobber (thermo major → dedicated `lastTwoDay*` pair), vacuous verify
script (thermo major → FAIL-loud self-test leg), normalized-vs-raw fold
divergence (spec/thermo minor → raw field-mapped fold), `supportedTimeframes`
now lists `'2d'`.

Out of scope (siblings): `intervals.twoDay` response block (#1824 —
shipped), paper-ingest whitelist (#1825), FE consumption (#1827).

## Prerequisites

- Repo at `C:\aa\projects\rel-str`, working tree containing the #1823 diff
  (all commands below run against the working tree — no deploy needed for
  S1–S5; S6 is post-deploy).
- ADC credentials for prod Firestore (`rel-str`) — the verify script reads
  live `symbol-data` + `st-signals` docs; it is read-only (no writes).
- Run from `functions/`: `cd functions`.

## Getting to the feature

The feature is a nightly-emission arm on the worker's `execute()` — there
is no UI surface. The tester exercises it two ways:

- **Pre-deploy:** `cd functions && npx tsx scripts/verify/indicator-lib-1823-twoday-emission.ts`
  — runs a FAIL-loud self-test leg (a synthetic firing fixture MUST emit
  `2D_ST_TREND_RIDER_V1_LONG`), then drives the real `execute()` on live
  `symbol-data` for SPY/QQQ/MSFT and prints PASS/FAIL per check.
- **Post-deploy:** after `firebase deploy --only functions`, the next
  nightly worker run persists `st-signals` docs with `timeframe: '2D'` on
  firing symbols — S6 gives the exact audit.

## Automated evidence (executed this session)

- `npx tsx --test ../tests/functions/st-cloud-function/st-trend-rider-two-day-1823.test.ts` (from `functions/`) — **9/9 green**
- `npx tsx --test ../tests/functions/signal-date-writer.test.ts` — **10/10 green**
- st-cloud-function suite — **59/59** · signal-detection — **86/86** · st-signals — **49/49**
- `npx tsx scripts/verify/indicator-lib-1823-twoday-emission.ts` (live prod data) — **22/22 PASS**
- `npx tsc --noEmit` + `npm run build` (functions) — clean on all touched files

## Scenarios

### S1 — Emission unit battery
- **Confirms:** V1 LONG/SHORT and V2 LONG emit on proven firing shapes,
  every output carries a `2D_ST_TREND_RIDER_*` type, and `barDate` is the
  last folded pair's END date.
- **Steps:** `cd functions && npx tsx --test ../tests/functions/st-cloud-function/st-trend-rider-two-day-1823.test.ts`
- **Expected:** 9 tests, 0 failures — including `emits
  2D_ST_TREND_RIDER_V1_LONG`, `V1_SHORT on the mirrored path`, `V2_LONG
  on the V2 detector`, `dates the signal to the last folded pair end date`.
- **Result:** ☑ PASS — 9/9 green (2026-12-14, agent)

### S2 — Live-data emission audit (incl. non-vacuous self-test)
- **Confirms:** on real prod `symbol-data`, `execute()` produces only
  well-formed `2D_*` outputs — valid type, `deriveTimeframe→'2D'`, barDate
  on a re-folded pair end-date, LONG/SHORT action — and the emitted set is
  a subset of last-pair-detectable signals. The self-test leg guarantees a
  dead 2D arm FAILs loudly rather than passing vacuously on a quiet night.
- **Steps:** `cd functions && npx tsx scripts/verify/indicator-lib-1823-twoday-emission.ts`
  (defaults `SYMBOLS=SPY,QQQ,MSFT`, `PROJECT=rel-str`)
- **Expected:** `self-test: firing fixture emits 2D_ST_TREND_RIDER_V1_LONG`
  PASS + every per-symbol check PASS, `0 failed`; tail lines like
  `SPY: 1870 daily → 935 2D bars, 0 2D_* signal(s): none tonight` (0 is
  normal — last-bar-only emission).
- **Result:** ☑ PASS — 22/22 across self-test + SPY/QQQ/MSFT (2026-12-14,
  agent): SPY 935 folded, QQQ/MSFT 936; 0 signals tonight — expected.

### S3 — Folded-bar gate boundary
- **Confirms:** ≥45 folded bars gates the 2D arm independently — 90 daily
  (45 folded) fires the same shape that 88 daily (44 folded) blocks, and
  the 44-folded series is proven firing-capable at detection level (a
  silent result proves the gate, not a dead shape).
- **Steps:** spec legs `emits at the boundary: 90 daily → 45 folded` and
  `blocks below the boundary: 88 daily → 44 folded` (S1 command).
- **Expected:** both pass.
- **Result:** ☑ PASS — in S1 battery (2026-12-14, agent)

### S4 — Pairing conformance on degenerate input
- **Confirms:** a mid-series bar that `normalizeBars` would drop (invalid
  close) cannot shift 2D pairing — the fold is raw-field-mapped and
  count-preserving, so the nightly records land on the same pair
  end-dates the FE/#1824 fold produces.
- **Steps:** spec leg `a mid-series invalid-close bar does not shift 2D
  pairing` (S1 command).
- **Expected:** the emitted `barDate` matches the control run without the
  degenerate bar.
- **Result:** ☑ PASS — in S1 battery (2026-12-14, agent)

### S5 — Gate-field family separation (persistence seam)
- **Confirms:** persisted `2D_*` records write `lastTwoDaySignalDate`/
  `lastTwoDaySignalDirection` on the symbol doc and never touch
  `lastDaily*` — including a mixed D+2D same-barDate batch where each
  family's fields reflect its own signal.
- **Steps:** `cd functions && npx tsx --test ../tests/functions/signal-date-writer.test.ts`
  — the `gate-date families (#1823)` describe block.
- **Expected:** `a 2D entry stamps lastTwoDay* fields and never touches
  lastDaily*` + `D + 2D same-barDate batch: each gate field reflects its
  own family` both pass.
- **Result:** ☑ PASS — 10/10 incl. both new legs (2026-12-14, agent)

### S6 — Post-deploy records audit (runs after deploy + first nightly)
- **Confirms:** the deployed worker persists real `st-signals` docs with
  `timeframe: '2D'`; every doc's `signalType` matches the `2D_*` pattern
  and `barDate` lands on a pair end-date; `st-symbols.lastTwoDaySignal*`
  stamps while `lastDaily*` stays daily-only.
- **Steps:** `firebase deploy --only functions`, wait for the next nightly
  run, then re-run the S2 command — its post-deploy leg audits
  `st-signals timeframe='2D'` docs per symbol (informational: 0 docs on a
  quiet night is still expected; any doc present must be well-formed).
  Spot-check one firing symbol's `st-symbols` doc for
  `lastTwoDaySignalDate`.
- **Expected:** leg passes; 0 docs is acceptable until the first firing
  night.
- **Result:** ☐ pending deploy — the emission + persistence logic it
  checks is fully covered pre-deploy by S1/S2/S5; run as post-deploy
  smoke.

## Manual UI/UX refinement pass

- Not applicable — no user-facing surface. The change is a nightly worker
  emission arm + symbol gate fields; FE consumption is task #1827.
- **Result:** N/A

## Findings

None — all executable scenarios green. Deploy note: `firebase deploy
--only functions` makes the nightly arm live; zero-signal nights are
normal (last-bar-only detection), so absence of `2D` docs post-deploy is
not a failure signal — the verify self-test leg remains the always-on
tripwire.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| Nightly `2D_*` record emission | S1, S2, S6 |
| ≥45 folded-bar gate | S3 |
| Fold/pairing conformance with FE+#1824 | S4, S2 (pair end-date pin) |
| IBS partition on folded series | S1 (IBS-suppression leg), S2 |
| `timeframe: '2D'` + gate-field separation | S5, S6 |

## Regression / smoke

- [x] D/W emit arms unchanged — emitTimeframeSignals refactor; sibling
  suites st-cloud-function 59/59 · signal-detection 86/86 · st-signals
  49/49 green
- [x] `updateGateDates` D/W paths — legacy legs in
  signal-date-writer.test.ts still green (8/8 pre-existing + 2 new)
- [x] `backtest-simulator` (deprecated) — sees `2D_*` outputs; they carry
  no position metadata so no phantom positions form (review-doc note)
- [x] `computeIndicatorSeries` — untouched (D/W/M only); comment corrected
- [ ] Post-deploy `st-signals timeframe='2D'` audit — S6

## Verdict

**PASS** — S1–S5 green with unit, fake-db, and live-data evidence; S6
scripted for post-deploy (its logic is fully covered pre-deploy by
S1/S2/S5).

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-14 | #1823 | agent | PASS | S1 9/9 · S2 22/22 live · S5 10/10 · S6 deferred to post-deploy |
