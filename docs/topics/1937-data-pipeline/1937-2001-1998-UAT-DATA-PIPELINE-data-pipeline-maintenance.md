**Topic:** Data Pipeline Maintenance  
**Topic Slug:** data-pipeline-maintenance  
**Issue:** #2001  
**Topic Parent:** #1937  
**Task:** #1998  
**Domain:** DATA-PIPELINE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-16  
**Last Updated:** 2026-12-16  

# UAT — #1998 overview-sync schedule vs SA AV refresh

Backend scheduler + data-pipeline change — no UI surface. Acceptance is by
the schedule-pin spec, the registered freshness census against prod
`st-symbols`, and post-deploy confirmation that the first Sunday noon-UTC
pull lands fresh stamps (deferred to `/proj ship` + the natural run, same
deferral pattern as #1955/#1965 S5).

## Scope

`stOverviewSyncWeekly` schedule moved from `0 6 * * 0` UTC (1–2 AM ET —
*before* SA's Sunday 5 AM ET Alpha Vantage fundamentals refresh) to
`OVERVIEW_SYNC_WEEKLY_SCHEDULE = '0 12 * * 0'` (7–8 AM ET, 2–3 h after).
Companion remediation already executed: a one-off `stOverviewSyncSymbol`
enqueue pulled SA's catch-up backfill into `st-symbols` overview fields
(931/938 enabled docs refreshed). Tolerated set documented: DISK/HBMX/LAZR
(provider gaps) + BRK.B/CSM/IPG/KMEM (never-fetchable).

## Prerequisites

- Local: repo at `C:\aa\projects\rel-str`, `functions/node_modules` installed.
- ADC: the user's Google account with prod `rel-str` read access —
  `gcloud auth application-default login` already configured.
- No `ALLOW_PROD_WRITES=1` needed — every leg here is read-only or
  enqueue-only (the remediation enqueue ran via
  `scripts/backfill-overview.ts`, which does not write Firestore directly).
- Deploy state: irrelevant for local legs; S5 applies after `/proj ship`
  deploys functions.

## Getting to the feature

No UI entry point. The "feature" is the weekly scheduler and the
`st-symbols` overview fields it maintains; acceptance is by command-line
evidence:

```text
cd functions
npx tsx --test ../tests/functions/st-cloud-function/overview-sync-schedule-1998.test.ts
npx tsx scripts/verify/data-pipeline-1998-overview-freshness.ts
```

Consumers that surface the fields (unchanged readers): swing-analysis
company-info strip, nav autocomplete, gallery/portfolio-gallery cards —
they read the same `st-symbols` docs, so freshness is their only contract.

## Automated evidence

- `tests/functions/st-cloud-function/overview-sync-schedule-1998.test.ts` —
  3 cases: Sunday dow, plain weekly cadence (dom/month `*`), hour > 10 UTC
  (after SA's 09:00–10:00 UTC refresh window).
- `functions/scripts/verify/data-pipeline-1998-overview-freshness.ts` —
  registered in `run-all.ts` + README; leg 1 classifier self-test
  (FAIL-loud), leg 2 prod census with tolerated-set reporting and
  `--emit-symbols-file` / `--fresh-within` flags.

## Scenarios

### S1 — Schedule-pin spec — AGENT

- **Confirms:** the invariant the bug violated — the weekly fire lands
  Sunday, after SA's refresh window, at plain weekly cadence.
- **Steps:** `cd functions && npx tsx --test ../tests/functions/st-cloud-function/overview-sync-schedule-1998.test.ts`
- **Expected:** 3 tests pass; the old `0 6 * * 0` value fails the
  hour assertion (red confirmed during implement).
- **Result:** PASS — 3/3 (2026-12-16).

### S2 — Freshness census on prod — AGENT

- **Confirms:** no enabled `st-symbols` doc outside the tolerated set is
  stale (>14d) or missing `overviewFetchedAt`.
- **Steps:** `cd functions && npx tsx scripts/verify/data-pipeline-1998-overview-freshness.ts`
- **Expected:** leg 1 all PASS; census prints the age distribution and the
  7 tolerated symbols; zero non-tolerated offenders.
- **Result:** PASS — 7/7. Census: `938 enabled — <1d:931, 7-14d:1 (CSM,
  tolerated), >14d:3 (DISK/HBMX/LAZR, tolerated), none:3 (BRK.B/IPG/KMEM,
  tolerated)`; oldest DISK 155d, newest ZVRA 0.2d (2026-12-16).

### S3 — Remediation pull executed — AGENT (already run, evidence retained)

- **Confirms:** the ~920 docs holding pre-backfill data picked up SA's
  catch-up backfill.
- **Steps (executed 2026-12-16):**
  1. `npx tsx scripts/verify/data-pipeline-1998-overview-freshness.ts --emit-symbols-file ../.devin/tmp/enabled-symbols.txt`
  2. `npx tsx scripts/backfill-overview.ts ../.devin/tmp/enabled-symbols.txt` — enqueued 938 `stOverviewSyncSymbol` tasks (`forceRefresh: true`; queue self-throttles at 5 dispatches/s)
  3. after ~5 min: `npx tsx scripts/verify/data-pipeline-1998-overview-freshness.ts --fresh-within 1.5`
- **Expected:** 931/938 docs move to <1d stamps; only tolerated symbols
  remain unfetched.
- **Result:** PASS — post-pull census `--fresh-within 1.5` reported all
  non-tolerated docs fetched within 1.5d; CSM retried twice and confirmed
  partner 404 in worker logs → added to tolerated set. Equivalent-of-`stOverviewSyncAdmin`
  noted in the review doc (same queue + payload, stronger identity).

### S4 — Regression sweep — AGENT

- **Confirms:** nothing else moved.
- **Evidence:** `npx jest --coverage=false` — 363 suites / 24,465 tests
  pass (run during review; the only in-review edits since touched
  jest-invisible files — the verify script and the node:test spec).
  `tsx --test` functions tree: 1297/1304 — the 7 failures are in
  `options-replay`/`paper-trading` specs whose sources carry other
  sessions' in-flight edits; disjoint from this diff.
- **Result:** PASS.

### S5 — Post-deploy Sunday pull — DEFERRED (runs at ship + natural cron)

- **Confirms:** the deployed scheduler actually fires Sunday noon UTC and
  stamps fresh data.
- **Steps (after `/proj ship` deploys + the following Monday):**
  1. `firebase deploy --only functions` happens at ship — verify the
     `stOverviewSyncWeekly` scheduler entry shows the new cron in the
     Firebase console (functions → scheduler) or
     `gcloud scheduler jobs describe firebase-schedule-stOverviewSyncWeekly-us-central1`.
  2. Monday after the first post-deploy Sunday: re-run the S2 census —
     expect a `1-2d` cluster (Sun-noon fetches read ~1.5d old by Monday).
- **Result:** DEFERRED — deploy happens at `/proj ship`; the natural run
  populates the evidence. Same deferral pattern as #1955/#1965 S5; does
  not block the gate.

## Manual UI/UX refinement pass

Not applicable — no user-facing surface. Scheduler + worker behavior only;
all consumers read unchanged `st-symbols` fields.

## Findings

- None blocking. Follow-ups already filed on the QA issue: tolerated-set
  re-validation cadence / possible `overviewFetchable: false` marker if the
  census graduates to a standing canary.

## Traceability

| Requirement (issue #1998) | Scenario |
|---|---|
| `stOverviewSyncWeekly` schedule is `0 12 * * 0` UTC and deployed | S1 (code pin), S5 (deploy + live fire, deferred) |
| One manual overview-sync run pulls SA's backfilled fundamentals | S3 (executed, verified via census), S2 (still holds) |
| DISK / HBMX / LAZR documented as upstream provider gaps | S2 (tolerated-set report), guide `.md` + issue body |
| Review-added: `--fresh-within` NaN guard | manual run — bad arg exits 1 (verified at review) |
| Review-added: weekly cadence pin (dom/month) | S1 |

## Regression / smoke

- [x] jest full suite — 24,465 green (S4).
- [x] Schedule spec — 3/3 (S1); existing `overview-sync-admin` spec 3/3.
- [x] Census script offline + live legs — 7/7 (S2).
- [ ] Post-deploy live fire — S5 (deferred to natural run).

## Verdict

**PASS** — all executable legs green; the only deferred evidence (S5) is
the post-deploy live-fire check, which cannot exist before `/proj ship`.

## Results log

| Date | Task | Runner | Result |
|---|---|---|---|
| 2026-12-16 | #1998 | devin (sess-20261215-1a19) | S1–S4 PASS; S5 deferred to post-deploy natural run |
