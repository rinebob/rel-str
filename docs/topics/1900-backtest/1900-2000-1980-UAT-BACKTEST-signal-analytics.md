**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Signal-Type Filtering  
**Thread Slug:** signal-type-filter  
**Issue:** #2000  
**Thread Parent:** #1969  
**Topic Parent:** #1900  
**Task:** #1980  
**Domain:** BACKTEST  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-14  

# UAT — SHARED: artifact v2 contract + signalTypes filter dim (#1980)

## Scope

The SHARED-area deliverable for Signal-Type Filtering (Thread #1969): the
v2 `SignalHistogramArtifact` contract — `SignalHistogramRow.t: string[]`
sorted co-fire set, `signalTypes` registry snapshot, `version` bump 1→2 —
plus `SIGNAL_HISTOGRAM_TYPES` / `signalTypeId`, and the `signalTypes`
filter dimension on `aggregateSignalRows` / `aggregateSignalRowsByMember`
(OR-within-selection, empty/undefined = merged view). In-gate review also
pulled the generator-side contract-completion forward from #1981:
`dedupeSignals` unions `t` on (s|d|dir) collision and the generator emits
`t: [signalTypeId(sig.signalType)]`. This task has **no user-facing
surface** — consumers are the BE regen (#1981) and the FE dropdown (#1982).

Task acceptance criteria:
1. `SignalHistogramRow` gains `t: string[]` (sorted type ids, ≥1)
2. `SignalHistogramArtifact` gains `signalTypes: {id,label}[]`; `version` = 2
3. `SIGNAL_HISTOGRAM_TYPES`: `D_ST_TREND_RIDER_V1`/`V2` → `Trend Rider V1`/`V2`
4. `signalTypeId(signalType)` strips a trailing `_LONG`/`_SHORT` only
5. `SignalHistogramFilter.signalTypes` — `row.t ∩ selected ≠ ∅`; empty/undefined = no-op; both aggregates
6. Artifact + aggregate spec suites green per TEST-BACKTEST-SHARED

## Prerequisites

- Repo checkout at the commit containing this task's files; Node deps installed (`npm i` at root and `functions/` if stale).
- No Firebase auth/ADC, dev server, browser, or UI involved — pure shared module.

## Getting to the feature

No route or UI surface. "Getting to the feature" = exercising the real
module directly:

- Spec suites: `npx jest shared/signal-histogram functions/scripts/analysis/signal-histogram-universe src/app/features/savant-trader/stores/signal-histogram --coverage=false`
- Real-runtime verify: `npx tsx .devin/tmp/uat-1980-typefilter.ts` (24 checks)

## Automated evidence (executed this session)

- `npx tsx .devin/tmp/uat-1980-typefilter.ts` — 24/24 checks PASS, exit 0
- `npx jest shared/signal-histogram functions/scripts/analysis/signal-histogram-universe src/app/features/savant-trader/stores/signal-histogram` — 58/58 specs green (4/4 suites)
- `cd functions && npm run build` — esbuild bundle OK (2.2mb, 463ms) with the generator's new `@st/histogram-artifact` import
- `npx jest --coverage=false` (full suite, post-fix) — 363 suites / 24,381 specs / 0 failures

## Scenarios

### S1 — v2 contract surface

- **Confirms:** AC1, AC2, AC3 — `version === 2`; `signalTypes` required
  readonly field on the artifact; `SignalHistogramRow.t` sorted `string[]`;
  `SIGNAL_HISTOGRAM_TYPES` exposes `D_ST_TREND_RIDER_V1`/`V2` with labels
  `Trend Rider V1`/`V2`; `SignalHistogramTypeId` alias exported.
- **Steps:** `npx tsx .devin/tmp/uat-1980-typefilter.ts` S1 block (checks 1–4)
  + read `shared/signal-histogram-artifact.ts` against IMPL-SHARED.
- **Expected:** all checks PASS; fields match IMPL field-for-field.
- **Result:** ☑ PASS — 24/24 incl. version=2, registry ids + labels — 2026-12-14

### S2 — `signalTypeId` suffix semantics

- **Confirms:** AC4 — `_LONG`/`_SHORT` stripped; mid-string direction
  families (`TRIGGER_BANDS_LONG_PULLBACK`) untouched; bare id passthrough.
- **Steps:** S2 block of the tsx script (checks 4–7).
- **Expected:** `D_ST_TREND_RIDER_V1_LONG`→`V1`, `..._V2_SHORT`→`V2`,
  `TRIGGER_BANDS_LONG_PULLBACK` unchanged, `D_ST_TREND_RIDER_V1` unchanged.
- **Result:** ☑ PASS — 2026-12-14

### S3 — `dedupeSignals` unions `t` on collision

- **Confirms:** review critical fix — co-fired V1+V2 same (s,d,dir)
  collapses to one row carrying `t:[V1,V2]` sorted; non-colliding rows
  untouched; first position wins.
- **Steps:** S2 dedupe block of the tsx script + `npx jest functions/scripts/analysis/signal-histogram-universe`.
- **Expected:** 3-input → 3 rows, survivor `t=[V1,V2]` sorted.
- **Result:** ☑ PASS — union merge + sort verified — 2026-12-14

### S4 — `aggregateSignalRows` type-filter semantics

- **Confirms:** AC5 — OR-within-selection; empty/undefined = merged;
  co-fire row passes under either single selection; type ∧ sector
  compose; unregistered ids both ways (row filtered when unregistered
  selection, row passes when its unregistered `t` is selected — the
  registry is display metadata, not a gate).
- **Steps:** S3 block of the tsx script (checks 11–19) + aggregate spec suite.
- **Expected:** V1→`[AAA,CCC]`, V2→`[BBB,CCC]`, V1+V2→3, `D_FUTURE_TYPE`→0 rows / 1 row.
- **Result:** ☑ PASS — 2026-12-14

### S5 — `aggregateSignalRowsByMember` gated identically

- **Confirms:** AC5 second aggregate — `typePasses` gates before member
  resolution; per-date × member counts respect the selection.
- **Steps:** S4 block of the tsx script — V1-selected member buckets:
  Tech longs=1 (BBB excluded), Health longs=1 (CCC co-fire counts).
- **Expected:** as stated.
- **Result:** ☑ PASS — 2026-12-14

### S6 — Generator-side contract completion (in-gate scope)

- **Confirms:** `assembleArtifact` emits `signalTypes` + `version: 2`;
  generator pushes `t: [signalTypeId(sig.signalType)]` (id from the
  emitted signalType, not the loop variable).
- **Steps:** S5 block of the tsx script + read `signal-histogram-generate.ts:101`; universe spec suite green.
- **Expected:** artifact envelope v2 with the registry snapshot.
- **Result:** ☑ PASS — 2026-12-14

## Manual UI/UX refinement pass

- Not applicable — no user-facing surface (pure shared module + script-side emit paths; UI arrives with FE task #1982).

## Findings

None.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 `t: string[]` sorted ≥1 | S1, S3 |
| AC2 `signalTypes` + version 2 | S1, S6 |
| AC3 registry ids + labels | S1 |
| AC4 `signalTypeId` strip | S2 |
| AC5 filter dim both aggregates | S4, S5 |
| AC6 specs green | Automated evidence |

## Regression / smoke

- `npx jest --coverage=false` full suite — 363 suites / 24,381 specs / 0 failures — no cross-module breakage.
- `cd functions && npm run build` — esbuild bundle succeeds (generator's `@st/histogram-artifact` import resolves).
- `npx tsc --noEmit` clean on all touched paths (pre-existing foreign errors elsewhere only).

## Verdict

PASS — S1–S6 green; no UI surface; zero findings.

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-14 | #1980 | devin | PASS | tsx 24/24; touched suites 58/58; functions build OK |
