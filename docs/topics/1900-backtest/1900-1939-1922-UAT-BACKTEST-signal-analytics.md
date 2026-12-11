**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Historical Signal Date Histogram  
**Thread Slug:** signal-date-histogram  
**Issue:** #1939  
**Thread Parent:** #1901  
**Topic Parent:** #1900  
**Task:** #1922  
**Domain:** BACKTEST  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-11  
**Last Updated:** 2026-12-11  

# UAT — Task #1922: FE signal-histogram store (Phase 1)

## Scope

The `signal-histogram.store` NgRx signal store
(`src/app/features/savant-trader/stores/signal-histogram.store.ts`) — the
state layer for the Chart | Signals display mode: fetch + version-validate
`assets/data/signal-histogram.json`, hold `SignalHistogramFilter` sets,
derive `filterOptions` from the artifact attr table, re-aggregate `buckets`
via the shared `aggregateSignalRows`, `selectDate` → `selectedDateDetail`
drill-down, and ETF overlay bars via
`LocalBarReadService.getDailyBarsForRange$` with a `'none'` sentinel.

Task acceptance criteria:

- AC1 — store loads + version-validates the committed artifact; fetch
  failure and version mismatch surface `loadError`
- AC2 — `buckets` recomputes on filter change via `aggregateSignalRows`;
  options derive from the generated universe attrs (+ `UNCLASSIFIED` on
  scalar dims)
- AC3 — overlay pick → `LocalBarReadService` bars over the artifact's
  signal-date range; `'none'` clears
- AC4 — `signal-histogram.store.spec.ts` green

No UI surface in this phase — the dumb component is #1923 and the sandbox
wiring is #1924. QA of the rendered histogram/UX is deferred to those
tasks.

## Prerequisites

- Repo checkout on `prod`; Node deps installed (`npm install` already done).
- No Firestore, credentials, dev server, or browser needed — the store's
  seams are `fetch('assets/data/signal-histogram.json')` (stubbed in specs,
  real file on disk for the data scenarios) and `LocalBarReadService`
  (stubbed in specs).
- `src/assets/data/signal-histogram.json` present (committed — 74,913
  rows, ~3.2 MB).

## Getting to the feature

No route or nav path exists yet — the store is the headless state layer
behind the future `flex-chart-sandbox` `Chart | Signals` mode (#1924 wires
it). Everything is exercised from a terminal at the repo root:

```powershell
npx jest src/app/features/savant-trader/stores/signal-histogram.store.spec.ts --coverage=false   # S1, S4, S5
npx tsx .devin/tmp/uat-1922-aggregate.ts                                                         # S2, S3
```

## Automated evidence (executed this session)

- `npx jest src/app/features/savant-trader/stores/signal-histogram.store.spec.ts --coverage=false`
  — 14/14 tests green.
- `npx tsx .devin/tmp/uat-1922-aggregate.ts` — full output in S2/S3.
- Full suite (review time, this session): 360/360 suites, 23,790 tests —
  green.

## Scenarios

### S1 — Spec suite green (store behavior contract)

- **Confirms:** AC4 — and through the 14 specs, all of AC1–AC3 on the
  controlled fixture (6 symbols, 2 sectors, 2 capTiers, 1 attr-miss →
  UNCLASSIFIED, 12 rows on 4 dates).
- **Steps:** run the jest command above from the repo root.
- **Expected:** `Tests: 14 passed, 14 total`. The `console.error` lines
  during the run are the intentional error-path logging from S4 specs —
  not failures.
- **Result:** ☒ PASS ☐ FAIL ☐ BLOCKED ☐ SKIPPED — 14/14 green
  (2026-12-11, this session).

### S2 — Committed artifact satisfies the store's contract assumptions

- **Confirms:** AC1's load target is real and well-formed — the fields the
  store reads at runtime (`version`, `symbols` attr table, `signals` rows,
  `dir` values, `(d,s)` sort, signal-date range used for the overlay
  fetch window).
- **Steps:** run `npx tsx .devin/tmp/uat-1922-aggregate.ts` from the repo
  root.
- **Expected:** `version: 1` matching `SIGNAL_HISTOGRAM_ARTIFACT_VERSION`,
  hundreds of attr-table symbols, tens of thousands of rows, directions
  `long`/`short` only, `rows sorted (d,s): true`, `rows missing attr table
  entry: 0`, a sane date range, positive option counts.
- **Result:** ☒ PASS — observed: version 1, generatedAt
  2026-12-10T18:54:13Z, 349 symbols, 74,913 rows, dirs {long,short},
  sorted (d,s), 0 attr-miss rows, range 2019-08-19 → 2026-12-10, option
  counts 13 sectors / 6 capTiers / 72 industries (each scalar set incl.
  `unclassified`).

### S3 — Filter → re-aggregation on the real artifact

- **Confirms:** AC2 end-to-end on real data — `aggregateSignalRows` narrows
  buckets correctly and `unclassified` is a working filter bucket.
- **Steps:** same script — it calls `aggregateSignalRows` unfiltered, then
  `sectors: {'TECHNOLOGY'}`, then `sectors: {'unclassified'}` (real sector
  names are uppercase; the script uses `TECHNOLOGY`, not `Technology`).
- **Expected:** unfiltered bucket count covers all signal dates and all
  74,913 signals; TECHNOLOGY narrows to a subset; `unclassified` returns
  only the attr-unclassified rows; drill-down `longSymbols` sorted.
- **Result:** ☒ PASS — observed: all = 1,839 dates / 74,913 signals;
  TECHNOLOGY = 1,835 dates / 26,115 signals; unclassified = 9 dates / 9
  signals (6 symbols carry `unclassified` sector in the attr table);
  last bucket 2026-12-10 longs 6 / shorts 80, longSymbols sorted.

### S4 — Error and recovery paths

- **Confirms:** AC1's failure semantics — covered by spec names:
  `surfaces loadError when fetch rejects`, `surfaces loadError on a
  non-ok HTTP response`, `surfaces loadError naming regenerate on a
  version mismatch`, `a failed load can be retried on re-entry` (the
  review-fixed retry-lockout), plus `dedupes concurrent loads`.
- **Steps:** inspect the jest run from S1 — these specs are part of the
  14 and the `console.error` output during the run is the store's
  error-path logging firing as designed.
- **Expected:** all green; `loadError` message embeds the regenerate hint
  (`signal-histogram-generate`).
- **Result:** ☒ PASS — all error-path specs green in the S1 run; two
  intentional `console.error` emissions observed (network down, HTTP 404).

### S5 — Overlay pick → bars; `'none'` clears

- **Confirms:** AC3 — spec names: `fetches overlay bars over the
  artifact's signal-date range` (asserts
  `getDailyBarsForRange$` called with the artifact's first/last signal
  dates), `'none' clears overlay bars without a fetch` (asserts the
  service stub was NOT called), `a new symbol refetches`, and
  `overlayByDate maps bar dates to bucket categories`.
- **Steps:** same jest run. The service seam is stubbed —
  `{ getDailyBarsForRange$: jest.fn() }` — because the real service reads
  prod Firestore `symbol-data/{SYM}/daily/{year}` docs; a live overlay
  eyeball happens on the sandbox surface in #1924. The call signature
  `(symbol, from, to)` was verified against
  `src/app/core/services/local-bar-read.service.ts:193` at review.
- **Expected:** green.
- **Result:** ☒ PASS — all overlay specs green; call args asserted =
  (`'SPY'`, artifact first date, artifact last date) on the fixture.

## Manual UI/UX refinement pass

- **Result:** Not applicable — no user-facing surface. The store is
  headless state; the component is #1923 and the sandbox wiring is #1924.
  Refinement checklist is deferred to those tasks. Advisory carried
  forward from #1921: the artifact is ~3.2 MB / 74,913 rows — confirm
  load cost when the sandbox surface lands (the store pays the JSON parse
  once and caches).

## Findings

- None. Two documented nits from the code review are deferred, not
  defects: `UNCLASSIFIED` appears in scalar filter options even though the
  current artifact has zero *attr-miss* rows (the contract labels it a
  selectable bucket — and 9 real rows DO carry `unclassified` sector), and
  a concurrent `ensureLoaded()` during an in-flight load returns
  immediately rather than awaiting it (fine for reactive consumers).

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — load + version-validate; errors surface loadError | S2, S4 |
| AC2 — buckets recompute; options derive (+UNCLASSIFIED) | S3 |
| AC3 — overlay pick → bars; 'none' clears | S5 |
| AC4 — jest spec green | S1 |

## Regression / smoke

- `npx jest --coverage=false` (full suite, review time) — 360/360 suites,
  23,790 tests, no regressions.
- `npx tsc --noEmit` — no new errors from the changed files (remaining
  errors are pre-existing foreign files).
- tsconfig/jest alias additions only — no existing resolution changed.

## Verdict

PASS — S1–S5 green; no user-facing surface to refine; zero findings.

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-11 | #1922 | devin (sess-20261208-zx4k) | PASS | S1–S5; real-artifact contract + aggregation verified |
