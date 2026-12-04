**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Two-Day Bars  
**Thread Slug:** two-day-bars  
**Issue:** #1817  
**Thread Parent:** #1086  
**Topic Parent:** #261  
**Task:** #1820  
**Domain:** SHARED  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-03  
**Last Updated:** 2026-12-03  

# Code Review — #1820 SHARED contracts: `2D_*` types + timeframe unions + prod interval key

## Verdict: PASS

Both major findings were fixed in-gate and spec-pinned. No critical or major findings remain open.

## Pass sequence

- **First pass** — three axes in parallel over `.devin/tmp/1820-review.diff` + `tests/functions/st-cloud-function/signal-persister-timeframe-1820.test.ts` (foreign #1800 earnings-marker hunks in shared files excluded).
- **Second pass** — serial coverage check over the same diff: every finding captured, remediated, or explicitly flagged; no error path left unexamined.
- **Convergence: PASS** — majors resolved with pins; mediums resolved or deferred to named successor tasks.

## Findings by severity

### Critical — none

### Major — 2 found, 2 remediated

1. **`flex-chart-sandbox.component.ts:299-302` — real-data 2D dataset stamped `DAILY`** (flagged by Standards + Thermo). `{ ...daily, bars: twoDayBars() }` preserved `interval: BarsInterval.DAILY`, so every emitted payload (`dotClick`/`barSnap`/`pagingState` + memo key) claimed a daily row for a pair-bar — defeating the change's own premise. **Fix:** re-stamp `interval: 'TWO_DAY'` + new spec pin asserting `chartData().interval === 'TWO_DAY'` on the real-data path.
2. **`scripts/verify/data-pipeline-st-types-998.ts:82` — stale pin** expected `ST_SIGNAL_TIMEFRAMES = ['D','W','M']`; would fail under `run-all`. **Fix:** updated to `['D','2D','W','M']`.

### Medium — 3 found, resolved or flagged

1. **`worker.ts` barStatusByTimeframe omitted `'2D'`** → persisted 2D signals could only ever be `INTERIM`. **Fix:** `'2D': lastDailyBarStatus` — the pair's status is its end-dated daily bar's status.
2. **`signal-date-writer.ts:156-166` else-daily gate** — a `'2D'` entry would silently stamp `lastDailySignalDate`/`Direction`, conflating families. **Decision deferred to #1823** (no 2D emission exists yet); explicit flag comment added at the else.
3. **`replay.ts` `sideTag`** stripped only `D_ST_TREND_RIDER_` — `'2D_…_V1_LONG'` mis-tagged `'2V1L'` and could collide with `'D'` tags on the same barDate. **Fix:** strip `_ST_TREND_RIDER_` keeping the timeframe prefix (`'2D_V1L'` / `'D_V1L'`); doc updated.

### Minor / nit — resolved or accepted

- **Canonical-type literals** — `StSignalTimeframe` now imported at `signals.ts`, `dashboard-callables.ts:34,44`, `signal-persister.ts` (replacing 5 duplicated literals). New `StDetectTimeframe` in `st-signal-detect.ts` replaced 9 duplicated `'D'|'W'|'2D'` literals across detect/emit/replay paths (kept distinct from `IbsTimeframe` — different semantic contract).
- **`2D_ST_TREND_RIDER_V2_LONG` unasserted** — pin added (`st-signal-detect.spec.ts`).
- **Emit/parse round-trip** — new pin asserts `deriveTimeframe(\`${tf}_ST_TREND_RIDER_*`) === tf` for every `ST_SIGNAL_TIMEFRAMES` member, so a convention drift can't silently stamp `'D'`.
- **'2D' IBS availability** — unpinned behavior change; pin added to `st-ibs.spec.ts` (pre/post-activation + completed-bar).
- **Stale "sandbox-only" comments** — updated in `base-indicators.ts`, `quick-charts.component.ts`, `chart-toolbar-state.service.ts` (×2), and the full-series conformance contract written into `st-two-day-bars.ts` header.
- **`deriveTimeframe` home** — exported from `signal-persister` for the node:test pin; acceptable today (testable-seam convention); if a second consumer appears (#1825), a `stSignalTimeframeOf()` in `@st/signals` is the canonical home — noted for #1825.
- **`dashboard-callables` request unions** still `'W'|'D'` — request timeframe is a display-mode param and never filters; 2D serving is #1824's decision. Noted.
- **`signal-review-callables.ts` D-filter** and `MINTABLE_SIGNAL_TYPE_RE` `^D`-anchor — 2D occurrences/ingest correctly excluded until #1825; #1825 must widen BOTH the allowlist and the regex (flagged).
- **`st-trend-rider-dots.indicator.ts` `'D'` literal** — granularity-agnostic emitter discards signalType; zero runtime effect; left with its existing justification comment.

## Spec axis — AC verdicts (issue #1820)

| AC | Verdict |
|---|---|
| `StSignalType` includes 4 `2D_ST_TREND_RIDER_*` members | **MET** — `signals.ts:31-34`, values exact |
| `StSignalEntry.timeframe` + sibling unions include `'2D'` | **MET** — zero remaining `'D'|'W'|'M'` unions on reachably-2D paths |
| Prod interval key TWO_DAY — dead-key tax removed (widen for real) | **MET** — `FlexChartInterval` union; sandbox + signal-detail re-keyed |
| All exhaustive maps updated or deliberately flagged | **MET** — gating sites audited (mint regex, review filter, request unions all correctly exclude/defer) |
| SignalType builder produces `2D_*` for `'2D'` (spec pin) | **MET** — 4/4 literals pinned |

Pine mirror + parity audit + conformance check are sibling tasks **#1821/#1822** — correctly out of scope.

## Test results

- Jest: **355/355 suites, 22,783/22,783 tests** green.
- `functions` node:test (`test:st-cloud-function`): 20/20 including new `signal-persister-timeframe-1820.test.ts`.
- `functions` tsc + root tsc: clean (pre-existing foreign errors in `bulk-swing-sweep.ts` / `portfolio-dashboard.store.spec.ts` only).
- Post-remediation re-run: 9 suites / 161 tests green on all touched spec files.
