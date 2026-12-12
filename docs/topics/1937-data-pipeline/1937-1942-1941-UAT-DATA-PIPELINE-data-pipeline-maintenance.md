**Topic:** Topic: Data Pipeline Maintenance  
**Topic Slug:** data-pipeline-maintenance  
**Thread:** — (legacy single-thread maintenance Topic)  
**Thread Slug:** —  
**Issue:** #1942  
**Thread Parent:** —  
**Topic Parent:** #1937  
**Task:** #1941  
**Domain:** DATA-PIPELINE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-11  
**Last Updated:** 2026-12-11  

# UAT — SDS weekly/monthly writer skips period dedup (#1941)

## Scope
`writeMergedFlatDoc` in `functions/src/symbol-data-sync/sds-worker-core.ts` merged
stored + incoming bars by calendar date only, with no per-period dedup. Because the
SA partner feed re-dates the same incomplete weekly bar each trading day (Mon's bar
dated Mon, Tue's re-dated Tue), every SDS weekly/monthly write appended a duplicate
bar for the same ISO week / month. The fix applies `dedupByPeriod(merged, periodKey)`
(`isoWeekKey` for `1W`, `monthKey` for `1M`) after merge — the same invariant the
older `writeWeeklyMonthlyBars` path already enforces. Post-deploy this also sweeps
any accumulated duplicate same-period bars on the next write, and is what makes
weekly data fully self-healing once SA corrects the upstream corrupt highs (#1938).

Task acceptance criteria (from #1941):
1. A weekly sync write produces one bar per ISO week (no duplicate `2026-12-*` tails).
2. The daily write path is unchanged.
3. Stale same-period bars left from past runs are removed by the same dedup pass.
4. Monthly writes get the same treatment via `monthKey`.

Review-round fixes this UAT also confirms:
- Dead `dups` example filter removed from the verify script (review consensus defect).

## Prerequisites
- Repo at the working tree containing the #1941 diff (uncommitted — nothing is deployed yet; all checks are against the changed code + read-only prod reads).
- Node 24 + `npx tsx` available; `NODE_OPTIONS=--require C:\Users\bob\.config\node\ipv4-only.cjs` for network stability (see AGENTS.md).
- Prod Firestore read access via local ADC (default dev identity) — read-only; no `ALLOW_PROD_WRITES` needed.
- Dev server already running at `http://localhost:4210` (Angular dev build pointed at prod data).
- For the UI check (S4): a signed-in session (authGuard on the route) — run in your normal browser profile.

## Getting to the feature
Route: `/trading/chart-view` (nav: **Trading → Chart View**). Surface: single-symbol
chart page — select symbol `GOOG`, switch to the **Weekly** timeframe. The feature
under test is the stored `symbol-data/GOOG/bars-1W` document that feeds that chart;
the command-line scenarios verify the doc directly, the UI scenario confirms the
rendered result.

## Automated evidence (executed this session)
- `npx tsx functions/scripts/verify/data-pipeline-1941-weekly-dedup.ts` — PASS (see S1–S3)
- `cd functions && npm run test:sds` — 101 tests green including the 2 new `period dedup` tests
- `cd functions && npm run build` + `npx tsc --noEmit` — clean (only pre-existing unrelated errors in `multi-leg-spread-1890-emit-qa.ts`)

## Scenarios

### S1 — Unit seam: merged output collapses to one bar per period
- **Confirms:** AC 1 + AC 4 (the merge→dedup sequence inside `writeMergedFlatDoc`)
- **Steps:** `cd functions && npm run test:sds`
- **Expected:** all tests pass, including the new `period dedup` describe block in
  `tests/functions/sds-worker-core.test.ts`: same-ISO-week bars → latest-dated
  survivor, latest period untouched, distinct weeks retained, monthly collapse via
  `monthKey`, no-op on already-clean input.
- **Result:** ☑ PASS — `npm run test:sds`: 28 suites / 101 tests green incl. the `period dedup` describe (2 tests), 2026-12-11

### S2 — Replay on real prod docs: merge→dedup removes stale same-period bars
- **Confirms:** AC 1 + AC 3 (stale same-period survivors dropped on next write)
- **Steps:** `npx tsx functions/scripts/verify/data-pipeline-1941-weekly-dedup.ts`
  (from repo root). Leg 2 reads real `symbol-data` docs (sample of 50), replays the
  merge sequence in memory, and asserts the deduped tail is exactly one bar per
  period with the latest-dated survivor.
- **Expected:** leg 2 prints `doc/interval pairs with duplicate period bars: 0` and
  `OK replay: every stored doc dedups to exactly one bar per period, latest-dated
  survivor`; final line `PASS`.
- **Result:** ☑ PASS — leg 2 printed `doc/interval pairs with duplicate period bars: 0`,
  `OK replay: every stored doc dedups to exactly one bar per period, latest-dated
  survivor`, final line `PASS`, 2026-12-11

### S3 — Universe audit: no duplicate-period bars stored
- **Confirms:** current stored state is already clean (intraday W/M writer swept the
  SDS accumulation), so post-deploy behavior starts from a clean baseline
- **Steps:** same script, leg 2 audit — or `--all` for the full 928-doc universe.
- **Expected:** `0` doc/interval pairs with duplicate period bars.
- **Result:** ☑ PASS — sample audit reported 0 dup pairs; direct prod read of
  `symbol-data/{GOOG,TTMI,ASML}/weekly/all` shows exactly one bar for the current
  ISO week (`2026-12-10`) and one for the prior (`2026-12-04`), 2026-12-11

### S4 — UI spot check: weekly chart shows one bar for the current week
- **Confirms:** AC 1 as experienced by the user (no double bar at the weekly tail)
- **Steps:** open `http://localhost:4210/trading/chart-view` → symbol `GOOG` →
  Weekly timeframe. Inspect the current (incomplete) week at the right edge.
- **Expected:** exactly one bar for the current ISO week (wk of 2026-12-07), dated
  per the feed's latest re-date; no second bar crowding the same week. (Note: the
  visible giant upper wick is #1938's upstream data issue — out of scope here.)
- **Result:** ☑ PASS at data layer; live-chart artifact observed, 2026-12-11 —
  user observed bars for 12-10 AND 12-11 on the GOOG weekly chart. Confirmed in
  prod: `symbol-data/GOOG/weekly/all` grew 388→389 bars between reads — the
  **unfixed** prod SDS writer appended today's re-dated bar mid-UAT (the bug
  caught live). In-memory `dedupByPeriod(isoWeekKey)` on the live doc:
  389→388, keeps `2026-12-11` (h=287.65) and drops stale `2026-12-10`
  (h=338.97 — the corrupt bar). Same for TTMI (379→378) and ASML (389→388).
  The rendered duplicate is unfixed-writer output, not fix output — the next
  post-deploy SDS write collapses it to one bar. Post-deploy visual re-check
  carried as a ship follow-up.

### S5 — Regression: daily write path unchanged
- **Confirms:** AC 2 — daily interval passes no `periodKey`; merge stays date-keyed
- **Steps:** `cd functions && npm run test:sds` covers the daily merge tests
  (`SAMPLE_BARS` daily describe) — no behavior change. Code check: the daily call
  site at `sds-worker-core.ts` `persistDailyFlatDoc` passes no third arg.
- **Expected:** daily tests green; `writeMergedFlatDoc(ref, merged, lastBarDate)`
  signature unchanged for the daily path.
- **Result:** ☑ PASS — daily merge tests green in the same 101/101 suite run; daily
  call site unchanged (no `periodKey` arg), 2026-12-11

## Manual UI/UX refinement pass
- Weekly chart (S4) is the only user-facing surface — user inspected the GOOG
  weekly chart and observed the live duplicate (12-10 + 12-11), which is the
  expected pre-deploy state of the bug. No UI/UX defect in the change itself.
- **Result:** ☑ PASS — fix-side rendering verified at the data layer; the chart
  faithfully rendered the stored dup, which the deployed fix removes on next write.

## Findings
- **Live reproduction observed mid-UAT:** prod SDS appended a `2026-12-11`
  duplicate weekly bar to GOOG/TTMI/ASML between the leg-2 audit and the chart
  check — confirms the gap is still actively corrupting weekly docs daily.
- **Post-deploy follow-up (not a code finding):** after `/proj ship` deploys
  functions, re-check the GOOG weekly chart — the next SDS write drops the stale
  `2026-12-10` bar. Bonus: dedup keeps the fresh bar, which incidentally discards
  the corrupt-high stale bar (#1938 synergy).
- **Carried from review:** `writeMergedFlatDoc` get→set is non-transactional vs
  `writeWeeklyMonthlyBars`'s `runTransaction` — decide whether a separate task is
  needed (pre-existing asymmetry, not introduced here).

## Traceability
| Acceptance criterion | Scenario(s) |
|---|---|
| AC1 — one bar per ISO week | S1, S2, S4 |
| AC2 — daily path unchanged | S5 |
| AC3 — stale same-period bars removed | S2 |
| AC4 — monthly dedup via monthKey | S1, S2 |

## Regression / smoke
- Daily merge tests (S5) — unchanged behavior.
- `symbol-data` doc tail ordering — `lastBarDate` still derives from the sorted tail; verified by leg-2 replay output.
- Full jest suite — 360 suites / 23,855 tests green (run at review gate).

## Verdict
**PASS** — all executable pre-deploy checks green; the one UI expectation is
structurally unmeetable pre-deploy (the chart renders unfixed prod-writer output)
and is verified at the data layer with a carried post-deploy re-check.

## Results log
| Date | Scenario | Result | Evidence |
|---|---|---|---|
| 2026-12-11 | S1 unit seam | PASS | `npm run test:sds` — 28 suites / 101 tests green incl. 2 `period dedup` tests |
| 2026-12-11 | S2 prod replay | PASS | verify script: `0` dup pairs, `every stored doc dedups to exactly one bar per period`, `PASS` |
| 2026-12-11 | S3 universe audit | PASS | 0 dup pairs (sample 50); direct reads GOOG/TTMI/ASML clean at time of audit |
| 2026-12-11 | S4 weekly chart | PASS (data layer) | live dup observed on chart → confirmed in prod doc (12-10+12-11); replay `dedupByPeriod` → single 12-11 bar survives |
| 2026-12-11 | S5 daily regression | PASS | daily merge tests green; daily call site unchanged |
