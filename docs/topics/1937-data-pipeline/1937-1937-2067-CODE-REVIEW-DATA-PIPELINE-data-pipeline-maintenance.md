**Topic:** Data Pipeline Maintenance  
**Topic Slug:** data-pipeline-maintenance  
**Issue:** #1937  
**Topic Parent:** #1937  
**Task:** #2067  
**Domain:** DATA-PIPELINE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-22  
**Last Updated:** 2026-12-22  

# Code Review — #2067 SA 4th intraday PDR tick (1315)

Maintenance chore (no Blueprint); the issue body serves as spec. Review of the
task-scoped diff: `src/app/features/savant-trader/utils/utils.ts`
(`getNextPdrWindowPt` windows → `[hour, minute]` pairs incl. 13:15),
`utils.spec.ts` (new `describe('getNextPdrWindowPt')` — 6 tests),
`docs/topics/159-data-pipeline/MONITORING.md` + `docs/DISCUSSION-pdr-driven-pipeline.md`
(tick lists, runId example, SA cron table annotation). Committed as
`14e61585` (FE-CHORE) + `03954ebb` (DOCS) — committed pre-review at the
user's direction; the gate runs on the same diff.

## Axes summary

- **Standards** — clean. Change mirrors the file's existing loop shape
  (`getNextNightlyPt`), doc comment updated, spec block follows jest
  conventions (plain `expect().toEqual()`, no jasmine APIs, deterministic
  fixed `now`). One minor found: the SA PDR publishing-schedule table in
  the DISCUSSION doc (`0 8,10,12 * * 1-5`) self-contradicted the updated
  four-tick table — annotated in-gate.
- **Spec** — both issue work items met (FE window + docs); the critical
  sweep verified the BE claim: the whole PRE path is `phase`-driven —
  parser ignores `clockPt` content, watchdog is status-based, fallback is
  POST-A-only, nothing counts intraday ticks, `barStatus*` message attrs
  are never parsed (per-bar `barStatus` only). A 4th `pdr` ST run/day is
  the documented accepted delta.
- **Thermo-nuclear** — no critical/major. Verified: all spec UTC↔PT
  mappings correct; DST-safe (weekday filter skips Sunday transitions,
  `toDateTimePt` dual-offset probe works for minute=15); spec is
  TZ-env-independent (all formatting pinned `America/Los_Angeles`); the
  holiday-blind `Next PDR` display on early-close days is inherited
  behavior, correctly out of scope.

## Pass log

- First pass — 3 axes in parallel: 0 critical / 0 major / 4 minor /
  ~6 nit. Fixed in-gate: DISCUSSION SA cron table annotation;
  `signals.ts:90` stale comment ("8AM vs 10AM vs 12PM" → all four ticks);
  `windows` literal → `as const` tuple; MONITORING `-LIVE-1315` example
  date moved to a post-Dec-2026 date; PDT test added (was PST-only, now
  both `toDateTimePt` offset probes exercised).
- Second pass — serial re-check of the full diff plus in-gate fixes:
  every finding captured, all hunks covered by ≥1 axis, no unexamined
  error path; utils spec 56/56 green post-fix; full suite 371/371
  suites, 25,016/25,016 tests.
- Convergence: **PASS**.

## Findings

| Sev | Location | Finding | Disposition |
|---|---|---|---|
| minor | `docs/DISCUSSION-pdr-driven-pipeline.md:138` | SA cron table still listed `0 8,10,12 * * 1-5` — contradicted the updated four-tick table | FIXED in-gate (annotated; SA's new constant/cron unverified — purpose text only) |
| minor | `utils.spec.ts` | PST-only coverage — offset-7 (PDT) branch of `toDateTimePt` unexercised | FIXED in-gate (July-2026 case added) |
| minor | `utils.ts:476` | `Next PDR` displays a 13:15 tick on early-close days that won't fire | ACCEPTED — inherited holiday blindness, cosmetic, self-corrects; holiday-calendar plumbing is out of chore scope |
| nit | `functions/src/st-cloud-function/signals.ts:90` | Comment enumerated only three PDR runs | FIXED in-gate |
| nit | `utils.ts:478` | `number[][]` inference on `windows` literal | FIXED in-gate (`as const`) |
| nit | `MONITORING.md:133` | `-LIVE-1315` example used a pre-Dec-2026 date | FIXED in-gate |
| nit | `utils.spec.ts` | 60s-buffer boundary case (13:14:30 → next-day 8 AM) untested | NOTED — inherited semantics, boundary implicit |
| nit | `utils.ts` | File ~550 lines, over the 400-line smell threshold | PRE-EXISTING — not introduced by this change |
| nit | `PRD-data-pipeline-pdr-migration.md`, RH-AGENT planning docs | Historical docs still say 3 ticks / 12 messages | NOTED — historical specs, not load-bearing |

## Test results

- `npx jest --coverage=false` — **371/371 suites, 25,016/25,016 tests
  green** (includes other sessions' uncommitted WIP in the shared tree).
- `utils.spec.ts` post-in-gate-fix: 56/56 (new `getNextPdrWindowPt`
  describe incl. PDT leg).

## Verdict

**PASS** — task #2067 → `7_QA`.
