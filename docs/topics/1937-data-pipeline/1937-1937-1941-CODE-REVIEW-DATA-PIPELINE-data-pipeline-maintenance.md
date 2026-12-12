**Topic:** Data Pipeline Maintenance  
**Topic Slug:** data-pipeline-maintenance  
**Issue:** #1937  
**Topic Parent:** #1937  
**Task:** #1941  
**Domain:** DATA-PIPELINE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-11  
**Last Updated:** 2026-12-11  

# Code Review — #1941 SDS weekly/monthly period dedup

Maintenance task (no Blueprint); the issue body serves as spec. Review of the
uncommitted task-scoped diff: `functions/src/symbol-data-sync/sds-worker-core.ts`,
`tests/functions/sds-worker-core.test.ts`,
`functions/scripts/verify/data-pipeline-1941-weekly-dedup.{ts,md}`,
`functions/scripts/verify/run-all.ts`, `functions/scripts/verify/README.md`.

## Axes summary

- **Standards** — clean. `dedupByPeriod(mergeBars(...), periodKey)` composition
  is identical to the established `writeWeeklyMonthlyBars` pattern; Firestore
  contract usage correct; verify script is genuinely read-only (no prod-write
  guard needed — the write seam is a required injected dep, not a `??` default).
- **Spec** — full match. Weekly → `isoWeekKey`, monthly → `monthKey`, both
  applied to the merged array so the next write collapses accumulated
  duplicates (self-healing per spec). Tests prove the contract including the
  survivor carrying incoming values.
- **Thermo-nuclear** — the change is the minimal inevitable move; `periodKey`
  param is the right seam. Findings below.

## Findings by severity

- **Critical:** none.
- **Major:** verify script `dups` example filter was dead code —
  `countDupPeriods([x], key) === 1` can never be true (single-bar input
  always returns 0), so `e.g. […]` always printed empty. **Fixed in review**:
  replaced with `bars.filter((x) => bars.some((y) => y !== x && key(y.d) === key(x.d)))`,
  verified against synthetic same-week input (returns `2026-01-20, 2026-01-22`).
- **Minor:**
  - Audit log line said "docs" while counting doc×interval pairs — **fixed in
    review** ("doc/interval pairs").
  - `replayCheck` calls `mergeBars(bars, [])` — a no-op merge kept deliberately
    to mirror the real write sequence; harmless.
  - Missing unit coverage for the "incoming bar older than stored survivor"
    case — covered by verify leg 2 replay instead; acceptable.
- **Nit:** `interval` string + `periodKey` travel as parallel params at two
  callsites — fine at this size.
- **Follow-up (pre-existing, not this diff):** `writeMergedFlatDoc` get→set is
  non-transactional while `writeWeeklyMonthlyBars` uses `runTransaction` — two
  writers on the same docs with different concurrency semantics; possible
  lost-update race. Worth its own task if it ever bites.

## Test results

- `npm run test:sds` — 101/101 pass (incl. 2 new period-dedup tests; fixture
  reworked to distinct periods).
- Full jest suite — 360 suites / 23,855 tests pass.
- `npx tsx scripts/verify/data-pipeline-1941-weekly-dedup.ts` — PASS (leg 1
  seam self-test + leg 2 prod audit/replay; prod audit reports 0 dup docs —
  the intraday dedup'd writer already swept the SDS accumulation).
- `npx tsc --noEmit` — clean for touched files (pre-existing unrelated errors
  in `multi-leg-spread-1890-emit-qa.ts` remain).

## Pass sequence

```text
First pass complete — three axes ran in parallel; one consensus defect found (dead dups filter in verify script — fixed + verified), plus one cosmetic log-wording nit fixed; all other findings minor/follow-up
Second pass complete — fix verified against synthetic dup input; all diff hunks covered by the axes' union; full jest suite (23,855) + SDS suite (101) + verify script all green; pre-existing non-transactional asymmetry logged as follow-up, out of scope
Convergence: PASS — no critical or major findings remain
```

## Verdict

**PASS**
