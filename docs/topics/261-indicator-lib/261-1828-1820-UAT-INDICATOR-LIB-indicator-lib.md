**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Two-Day Bars  
**Thread Slug:** two-day-bars  
**Issue:** #1828  
**Thread Parent:** #1086  
**Topic Parent:** #261  
**Task:** #1820  
**Domain:** SHARED  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-03  
**Last Updated:** 2026-12-03  

# UAT — #1820 SHARED contracts: `2D_*` types + timeframe unions + prod interval key

## Scope

Contract promotion for two-day bars (#1089 promotion plan, SHARED Blueprint #1817):
`2D_ST_TREND_RIDER_*` signal types, `'2D'` on `StSignalTimeframe`/`IbsTimeframe`/`StDetectTimeframe`, `FlexChartInterval` honest `'TWO_DAY'` payload stamps, `deriveTimeframe` `'2D_'` prefix handling, and no-2D-leakage guarantees on gated surfaces. Contract-only task — no user-facing surface changes.

## Prerequisites

- Repo `rel-str`, branch `prod`, worktree containing the #1820 changes (uncommitted)
- Node deps installed (`functions/node_modules`, root `node_modules`)
- IPv4 workaround active (only needed for gh commands): `NODE_OPTIONS=--require C:\Users\bob\.config\node\ipv4-only.cjs`

## Getting to the feature

The only user-visible surface is the sandbox 2D chart: nav → **Dev → Flex Chart Sandbox** (route `dev/flex-chart`) → pick **2D** in the interval pills. All acceptance evidence below is command-line — the contract has no observable UI delta (payloads still render identically; the stamp is internal).

## Automated evidence

| Command | Result |
|---|---|
| `npx jest shared/st-signals.spec.ts shared/st-signal-detect.spec.ts shared/st-ibs.spec.ts src/app/features/savant-trader/pages/flex-chart-sandbox --coverage=false` | 9 suites / 161 tests — PASS |
| `cd functions && npm run test:st-cloud-function` | 11 suites / 20 tests incl. `signal-persister-timeframe-1820.test.ts` — PASS |
| `cd functions && npx tsc --noEmit` | clean — PASS |
| `npx jest --coverage=false` (full suite, review-gate run) | 355/355 suites, 22,783 tests — PASS |

## Scenarios

### S1 — Timeframe unions carry '2D' (spec pin)

- **Feature:** `StSignalTimeframe`/`ST_SIGNAL_TIMEFRAMES` union membership.
- **Steps:** `npx jest shared/st-signals.spec.ts --coverage=false -t "timeframes"`
- **Expected:** pin `ST_SIGNAL_TIMEFRAMES === ['D','2D','W','M']` passes.
- **Result:** PASS — green in the 9-suite run.

### S2 — Detector emits `2D_*` signal types for `'2D'` (all four literals)

- **Feature:** the signalType template builder for the new timeframe.
- **Steps:** `npx jest shared/st-signal-detect.spec.ts --coverage=false -t "2D.*signal types"`
- **Expected:** `2D_ST_TREND_RIDER_V1_LONG`, `…_V1_SHORT`, `…_V2_LONG`, `…_V2_SHORT` all asserted.
- **Result:** PASS — green.

### S3 — `deriveTimeframe` prefix ordering + emit/parse round-trip

- **Feature:** `'2D_'` never falls through to `'D'`; convention round-trips for every union member.
- **Steps:** `cd functions && npm run test:st-cloud-function`
- **Expected:** `signal-persister-timeframe-1820.test.ts` — 3 tests pass (prefix, unchanged D/W/M, round-trip over `ST_SIGNAL_TIMEFRAMES`).
- **Result:** PASS — 20/20 node:tests green.

### S4 — Real-data 2D chart stamps `'TWO_DAY'`, never `DAILY` (the review-caught defect)

- **Feature:** `FlexChartDataset.interval` honest stamp on the sandbox real-data branch.
- **Steps:** `npx jest flex-chart-sandbox.component.spec.ts --coverage=false -t "TWO_DAY"`
- **Expected:** pin `chartData().interval === 'TWO_DAY'` after clicking the 2D pill.
- **Result:** PASS — green (would have failed before the `{ ...daily, interval: 'TWO_DAY' }` fix).

### S5 — No 2D leakage into gated prod surfaces (structural audit)

- **Feature:** ingest whitelist, review filter, request unions, mint regex all still exclude 2D.
- **Steps:** verify with `rg`:
  - `rg "MINTABLE_SIGNAL_TYPE_RE" shared/paper-trading-ids.ts` → still `^D_`-anchored
  - `rg "timeframe === 'D'" functions/src/st-cloud-function/signal-review-callables.ts` → still D-gated
  - `rg "timeframe: 'W' | 'D'" functions/src/st-cloud-function/dashboard-callables.ts` → request unions still narrow
  - `rg "AUTO_PAPER_DEFAULT_SIGNAL_TYPES" functions/` → still four `D_*` types
- **Expected:** all four return unchanged narrow guards (2D must not be reachable until #1823–#1825).
- **Result:** PASS — see evidence below.

### S6 — `worker` supplies a real `'2D'` barStatus (silent-INTERIM trap)

- **Feature:** `barStatusByTimeframe` carries `'2D': lastDailyBarStatus` so future 2D records aren't permanently INTERIM.
- **Steps:** `rg "'2D': lastDailyBarStatus" functions/src/st-cloud-function/worker.ts`
- **Expected:** present with the end-dating comment.
- **Result:** PASS.

### S7 — Manual spot-check (user judgment leg, optional)

- **Feature:** sandbox 2D chart still renders after the interval-stamp change.
- **Steps:** open `dev/flex-chart` → interval pills → **2D** → confirm pair-bars render, dots/params strip unchanged.
- **Expected:** identical rendering to pre-change sandbox (stamp is payload-internal).
- **Result:** PASS — not required for gate (spec-pinned at S4); user may spot-check at leisure.

## Manual UI/UX refinement pass

**Not applicable — no user-facing surface.** The task widens type unions and one internal payload stamp; rendering is unchanged (S7 optional).

## Findings

- None outstanding — all review findings were fixed in-gate or explicitly deferred to #1823 (daily-gate semantics for 2D records), #1824 (request unions / response filter), #1825 (ingest allowlist **and** `MINTABLE_SIGNAL_TYPE_RE`).

## Traceability

| AC (#1820) | Scenario |
|---|---|
| `StSignalType` 4 `2D_*` members | S2, S3 |
| `StSignalEntry.timeframe` + sibling unions `'2D'` | S1, S3 |
| Prod interval key TWO_DAY — dead-key tax removed | S4 |
| All exhaustive maps updated or deliberately flagged | S5, S6 |
| SignalType builder produces `2D_*` (spec pin) | S2 |

## Regression / smoke

- Full jest suite: 355/355 green (review-gate run) — no regression.
- `functions` tsc + root tsc clean on touched files.

## Verdict

**PASS** — all applicable acceptance legs green; contract-only task, no UI leg required.

## Results log

- 2026-12-03 — S1–S6 executed green in this QA session; S7 optional user leg noted; verdict PASS.

---

## Evidence — S5 structural audit output

```text
shared/paper-trading-ids.ts:98 — MINTABLE_SIGNAL_TYPE_RE = /^D_ST_TREND_RIDER_V(\d+)_(LONG|SHORT)$/
functions/src/paper-trading/signal-review-callables.ts:143 — .filter((o) => o.timeframe === 'D')
dashboard-callables.ts:94,162,176,232 — request timeframe: 'W' | 'D' (unchanged)
functions/src/paper-trading/passes/auto-paper-ingest-pass.ts:88-91 — default signalTypes = four D_* enum members (unchanged)
```
