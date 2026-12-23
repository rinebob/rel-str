**Topic:** Data Pipeline Maintenance  
**Topic Slug:** data-pipeline-maintenance  
**Issue:** #2070  
**Topic Parent:** #1937  
**Task:** #2067  
**Domain:** DATA-PIPELINE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-22  
**Last Updated:** 2026-12-22  

# UAT — SA 4th intraday PDR tick (1315) (#2067)

## Scope

SA added a fourth intraday partner-data-ready (PDR) tick at 1:15 PM PT /
4:15 PM ET (`clockPt=1315`, runId suffix `-LIVE-1315`, phase=pre,
intraday-only; skipped on early-close days). The SDS consumer needed no
code changes — the PRE path is phase-driven. This task covered the only
surfaces that hardcoded the three-tick assumption:

- `getNextPdrWindowPt` (FE) — the "Next PDR" schedule display now includes
  the 13:15 PT window.
- `MONITORING.md` + `DISCUSSION-pdr-driven-pipeline.md` — tick lists, runId
  example, and SA cron table now describe four ticks.
- Review-round in-gate fixes also confirmed here: `windows` literal `as
  const`, PDT spec leg, `signals.ts` comment, `-LIVE-1315` example date.

Task acceptance criteria (from #2067 work items):
1. `getNextPdrWindowPt` returns the 13:15 PT window — the "Next PDR"
   display shows the post-close tick.
2. Pipeline docs describe all four ticks consistently.
3. No BE/parser changes (verified by review sweep — PRE path is
   `phase`-driven; nothing counts intraday ticks).

## Prerequisites

- Dev server already running; authenticated session (auth-gated route).
- `npx jest` available from repo root.
- **Time-dependent scenario:** S3 is only meaningful between 12:00 and
  13:14 PT on a weekday — the helper is wall-clock driven.
- **SA-side dependency:** the real `1315` tick fires only after SA's
  backend deploy (announced "next backend deploy"); S4 is deferred.

## Getting to the feature

Route: `signals/runs`. Entry point: left nav → **Runs** (Run Dashboard).
Surface: the run dashboard header line reads
`Last: {time} ({type}) • Next: {time} (pdr), {time} (nightly)` — the
`(pdr)` time is produced by `getNextPdrWindowPt`. A `Next PDR:` line also
appears in the run-schedule tooltip (`getRunScheduleTooltip`) where that
tooltip is bound.

## Automated evidence (executed this session)

- `npx jest src/app/features/savant-trader/utils/utils.spec.ts --coverage=false` — 1 suite / **56 tests green** (incl. `describe('getNextPdrWindowPt')` — 6 tests: 13:15 tick, next-weekday rollover, 8 AM same-day, noon window, weekend skip, PDT leg).
- `npx jest --coverage=false` — full suite **371/371 suites, 25,016/25,016 tests green** (run during `/proj review`, shared tree).
- `git log --oneline -3` — `14e61585` FE-CHORE + `03954ebb` DOCS landed under `1937-2067`.

## Scenarios

### S1 — helper returns the 13:15 window (automated)
- **Confirms:** AC1 — the 13:15 PT tick is reachable through the real
  function, not just documented.
- **Steps:** `npx jest src/app/features/savant-trader/utils/utils.spec.ts -t "getNextPdrWindowPt" --coverage=false`
- **Expected:** 6 tests green — `2026-12-21T20:30:00Z` (Mon 12:30 PT)
  resolves to `21:15Z` (13:15 PT); rollover after 13:15 → next weekday
  08:00; PDT leg `2026-07-20T19:30Z` → `20:15Z`.
- **Result:** ☑ PASS — 6/6 green (2026-12-22)

### S2 — docs describe four ticks consistently (automated)
- **Confirms:** AC2 — every schedule mention in the maintained docs agrees.
- **Steps:**
  ```bash
  grep -n "1315" docs/topics/159-data-pipeline/MONITORING.md docs/DISCUSSION-pdr-driven-pipeline.md
  ```
- **Expected:** MONITORING.md lists `0800, 1000, 1200, and 1315 PT` in the
  PRE pipeline intro and shows a `…-LIVE-1315` runId example;
  DISCUSSION doc tick table has the `1:15 PM` row, `clockPt` list shows
  four values, and the SA cron table's intraday row is annotated with the
  added tick.
- **Result:** ☑ PASS — all four sites verified (2026-12-22)

### S3 — "Next PDR" text shows 1:15 PM in-window (live, time-dependent)
- **Confirms:** AC1 end-to-end — the dashboard chip/tooltip renders the
  new window.
- **Steps:** between **12:00 and 13:14 PT** on a weekday, open
  `signals/runs` and read the header `Next:` line (and/or the
  run-schedule tooltip).
- **Expected:** the `(pdr)` entry shows **1:15 PM** today — not 8 AM
  tomorrow.
- **Result:** ☐ DEFERRED — executable only inside the 12:00–13:14 PT
  window; verify on the next trading day in-window. (jest covers the
  function; this leg is display confirmation.)

### S4 — real -LIVE-1315 run lands end-to-end (post-SA-deploy)
- **Confirms:** AC3 + the accepted behavior delta — the 1315 PDR drives a
  4th intraday SDS run + a 4th `pdr` ST run on post-close data.
- **Steps:** after SA's backend deploy and the first 1:15 PM PT tick,
  query Logs Explorer:
  `jsonPayload.runId=~"-LIVE-1315"` (expect `sds_pdr_received` →
  `sds_intraday_complete` → `sds_intraday_consumer_enqueued`), and check
  the run dashboard for a fourth `pdr`-triggered ST run for that
  marketDate.
- **Expected:** `symbol-data-sync-runs/{date}-{dow}-LIVE-1315` completes
  and dispatches `st-intraday` — no errors, no watchdog intervention.
- **Result:** ☐ DEFERRED — depends on SA's deploy date; observe the first
  natural tick. Treat a missed notification as transient per SA's
  announcement (their ops watchdog covers publish failures).

### S5 — regression: unchanged surfaces stay unchanged (automated + code check)
- **Confirms:** the window change didn't alter prior behavior —
  pre-13:15 windows identical, weekend/holiday semantics unchanged,
  nightly display untouched.
- **Steps:** S1's suite asserts 8 AM / noon windows and the Friday→Monday
  skip; confirm `getNextNightlyPt` and POST schedules were not edited
  (`git show 14e61585 --stat` shows only the two files).
- **Expected:** identical results to pre-change for all non-13:15 inputs;
  early-close days still show a 13:15 "Next PDR" (documented cosmetic
  limitation — the helper has always been holiday-blind).
- **Result:** ☑ PASS — spec + diff-verified (2026-12-22)

## Manual UI/UX refinement pass

- The changed surface is a **text value** ("1:15 PM") in an existing
  schedule line/tooltip — no layout, component, or interaction changed.
  Copy matches the existing `(pdr)`/`Next PDR:` phrasing; no new UI
  elements to inspect.
- **Result:** ☑ PASS — text-only surface; rendering path unchanged
  (dashboard computed + tooltip string builder untouched).

## Findings

- None during execution. Accepted note carried from review: on
  early-close days the helper still reports a 13:15 "Next PDR" that SA
  won't fire — cosmetic, self-corrects at 13:16 PT, same holiday
  blindness the helper always had. No task filed (documented in
  CODE-REVIEW + MONITORING.md).

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — 13:15 window in `getNextPdrWindowPt` / Next-PDR display | S1, S3 |
| AC2 — docs describe four ticks | S2 |
| AC3 — no BE changes needed / 4th pdr ST run delta | S4 |
| Regression — prior windows + weekend semantics | S1, S5 |

## Regression / smoke

- [x] `utils.spec.ts` full file green (56/56)
- [x] Full jest suite green (25,016/25,016)
- [x] `getRunScheduleTooltip` — window-agnostic (joins whatever
  `getNextPdrWindowPt` returns); `dashboard.component.ts` consumes both
  helpers unchanged
- [x] `getNextNightlyPt` untouched; POST A/B/C docs unchanged (their
  "three" refers to D/W/M intervals, not clock ticks)

## Verdict

PASS — S1, S2, S5 green (automated), refinement pass N/A-equivalent
(text-only surface). S3 deferred to the next 12:00–13:14 PT window
(display confirmation of a jest-covered function); S4 deferred to SA's
backend deploy (external dependency, observation-only).

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-22 | #2067 | agent | PASS | S1/S2/S5 automated green; S3 in-window live check deferred; S4 post-SA-deploy observation deferred |
