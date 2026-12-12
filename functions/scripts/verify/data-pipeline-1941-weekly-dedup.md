# Verify: data-pipeline-1941-weekly-dedup

**Script:** `data-pipeline-1941-weekly-dedup.ts`
**Run:** `cd functions && npx tsx scripts/verify/data-pipeline-1941-weekly-dedup.ts [--all] [--sample N]`
**Env:** ADC for leg 2 (prod Firestore **reads only** — the write path is replayed in memory; nothing is written). `SKIP_LIVE=true` runs only the no-env seam leg. Default scope is a ~50-doc sample seeded with known-affected symbols; `--all` scans every `symbol-data` doc (~5 min).

## What it verifies

Task #1941 (Topic #1937): `sds-worker-core.ts` `writeMergedFlatDoc` merged
weekly/monthly bars keyed by calendar date only — no `dedupByPeriod` — so
SA's daily re-dating of the same incomplete weekly/monthly bar accumulated
one stored bar per trading day per period. The fix applies
`dedupByPeriod(merged, isoWeekKey|monthKey)`, matching the older
`writeWeeklyMonthlyBars` path. Unit seam is pinned by
`tests/functions/sds-worker-core.test.ts`; this script replays the new
write sequence against real prod docs.

| Leg | Invocation / seam | Pass condition |
|---|---|---|
| 1 — seam self-test (no env) | in-process `mergeBars` + `dedupByPeriod` + `isoWeekKey`/`monthKey` | same-ISO-week and same-month bars collapse to the latest-dated survivor carrying incoming values; a deliberately-wrong expectation proves FAIL-loud |
| 2 — prod audit + replay (ADC, read-only) | `symbol-data/{SYM}/weekly|monthly/all` | dup-period doc count + dropped-bar count reported; replayed merge+dedup on every stored doc yields exactly one bar per period with the latest-dated survivor |

Note: the intraday W/M refresh writer already dedups, so it sweeps SDS
accumulation on its next run — leg 2's dup count can legitimately read 0
depending on which writer ran last. A non-zero count is informational
(the next write drops them), not a fail; a FAIL means the dedup logic
itself is wrong.

## Pass / fail

- **PASS** — every check `OK`, exit 0.
- **FAIL** — exit 1 with the offending symbol/doc + detail.

## Post-deploy re-run

After `firebase deploy --only functions` + the next SDS weekly/monthly
run, leg 2's dup count should be 0 and stay 0 regardless of which writer
ran last — previously it could fluctuate with the SDS/intraday write order.
