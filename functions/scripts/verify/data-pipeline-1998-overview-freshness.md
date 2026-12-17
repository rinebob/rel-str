# data-pipeline-1998-overview-freshness

Verification for **#1998** (Topic #1937): `stOverviewSyncWeekly` fired
Sunday 6:00 UTC (1–2 AM ET) — 3–4 h **before** SA's Alpha Vantage
fundamentals refresh (Sunday 5:00 AM ET), so every weekly pull read
pre-refresh data and `st-symbols` overview fields stayed a full cycle
stale. Fix: `OVERVIEW_SYNC_WEEKLY_SCHEDULE = '0 12 * * 0'` (7–8 AM ET,
2–3 h after SA lands).

Unit seam: `tests/functions/st-cloud-function/overview-sync-schedule-1998.test.ts`
pins the schedule invariant (Sunday, hour > 10:00 UTC).

## Script

`scripts/verify/data-pipeline-1998-overview-freshness.ts`

Read-only freshness census over `st-symbols` enabled docs: buckets
`overviewFetchedAt` age, reports tolerated symbols, and FAILs when any
symbol outside the tolerated set is >14d stale or missing the stamp —
the on-demand canary for the "scheduler silently stopped" failure mode
SA hit upstream.

Tolerated (reported, never FAIL):
- **Provider gaps** — DISK, HBMX, LAZR (SA-confirmed AV-side; HBMX
  returns "invalid API call" from the provider)
- **Never-fetchable by design** — KMEM + CSM (ETFs → partner 404), IPG
  (believed delisted ~Nov 2025), BRK.B (punctuation symbol)

The tolerated set is static and self-validating — re-validate it
periodically (e.g. quarterly): a provider gap that gets fixed upstream,
or a tolerated symbol failing for a *new* reason, won't flag on its own.

### Usage

```powershell
cd functions
npx tsx scripts/verify/data-pipeline-1998-overview-freshness.ts [--emit-symbols-file <path>] [--fresh-within <days>]
```

| Flag | Effect |
|---|---|
| (default) | offline classifier self-test + prod census; FAIL on stale/missing stamps outside the tolerated set |
| `--emit-symbols-file <path>` | also writes the enabled symbol list (one per line) — input for `scripts/backfill-overview.ts` |
| `--fresh-within <days>` | extra assertion: every non-tolerated doc was fetched within N days — the post-pull proof |
| `SKIP_LIVE=true` | offline leg only — no ADC needed |

### Pass / Fail

- **PASS**: self-test green + census shows no stale/missing stamps
  outside the tolerated set (exit 0).
- **FAIL**: prints the offending symbols (exit 1).

### Post-pull proof (the #1998 acceptance leg)

```powershell
npx tsx scripts/verify/data-pipeline-1998-overview-freshness.ts --emit-symbols-file ../.devin/tmp/enabled-symbols.txt
npx tsx scripts/backfill-overview.ts ../.devin/tmp/enabled-symbols.txt   # enqueues 938 stOverviewSyncSymbol tasks
# wait ~5 min for the queue to drain (maxDispatchesPerSecond=5)
npx tsx scripts/verify/data-pipeline-1998-overview-freshness.ts --fresh-within 1.5
```
