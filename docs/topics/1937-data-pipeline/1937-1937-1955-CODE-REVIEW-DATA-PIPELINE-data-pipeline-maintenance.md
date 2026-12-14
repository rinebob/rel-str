**Topic:** Data Pipeline Maintenance  
**Topic Slug:** data-pipeline-maintenance  
**Issue:** #1937  
**Topic Parent:** #1937  
**Task:** #1955  
**Domain:** DATA-PIPELINE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-12  
**Last Updated:** 2026-12-12  

# Code Review — #1955 W/M basis divergence + zero-value guard

Maintenance task (no Blueprint); the issue body serves as spec. Review of the
uncommitted task-scoped diff: `functions/src/symbol-data-sync/symbol-data-bar-helpers.ts`,
`functions/src/symbol-data-sync/sds-worker.ts`,
`functions/src/symbol-data-sync/symbol-data-backfill.ts`,
`tests/functions/sds-worker-core.test.ts`. The zero-value purge itself was
executed out-of-band as a one-off prod operation (`.devin/tmp/purge-zero-value-bars.ts`,
backup `.devin/tmp/purge-zero-value-backup.json`) and is not part of the code diff.

## Axes summary

- **Standards** — clean: comment style matches file conventions; tests match the
  node:test/assert pattern of the suite; `normalizeBar` confirmed as the single
  normalization gate for all `symbol-data` ingest paths (task worker, backfill,
  symbol-added consumer, intraday W/M refresh).
- **Spec** — the guard scope of #1955 is met; basis-divergence repair remains
  intentionally deferred pending SA's re-delivery answer, matching the issue's
  own sequencing.
- **Thermo-nuclear** — two majors found and fixed in-review (below); remaining
  minors are documented assumptions.

## Pass log

- First pass — 2 majors (ac-shadowing, partial-placeholder o/h/l), 3 minors,
  1 scope finding, 2 nits → fixes applied mid-review.
- Second pass — serial re-check of the full diff: all majors fixed and pinned
  by tests; remaining findings are minors/scope notes. No unexamined error paths.
- Convergence: **PASS**.

## Findings

### Fixed in review

| Sev | Location | Finding | Resolution |
|-----|----------|---------|------------|
| Major | `symbol-data-bar-helpers.ts:27` | `raw.c ?? raw.ac` shadowed a valid `ac` whenever `c` was present-but-zero — a good adjusted close was discarded | `ac` now preferred when finite and ≥0.01, else `c` — matches the documented "adjusted close preferred" intent and handles shadowing in both directions |
| Major | `symbol-data-bar-helpers.ts:24–35` | Finite `0.0001` in `o/h/l` (partial placeholder) was stored verbatim beside a valid `c` | `ok()` helper: non-finite **or** `< 0.01` o/h/l fields fall back to `c` |
| Minor | `sds-worker.ts`, `symbol-data-backfill.ts` | A placeholder-only upstream response was indistinguishable from "no data" in logs | `sds_worker_bars_dropped` / `symbol_data_backfill_bars_dropped` warn logs now record dropped/total counts |
| Nit | `symbol-data-bar-helpers.ts:27` | Comment "adjusted close preferred" contradicted `c`-preferring code | Code now matches the documented intent |

### Open — minors and scope notes (non-blocking)

- **Minor** — `c < 0.01` drops legitimate sub-penny closes should one ever be
  promoted into the tracked universe. Documented assumption in the code
  comment; universe is liquid equities/ETFs today. No enforcement at the
  universe boundary.
- **Scope note (follow-up)** — the parallel `rs-symbol-cache`/pairs pipeline
  stores raw SA bars with only `> 0` positivity checks, so `0.0001` values
  still pass there: `webhooks/symbol-fetch.ts:120–124`,
  `webhooks/rs-series.ts:83–84`, `webhooks/pairs-writer.ts:112,121,211`,
  `admin/backfill-symbol-data-from-trades.ts:52`. Outside this issue's
  `symbol-data` scope — file as follow-up; a shared `MIN_VALID_PRICE`
  constant is recommended if a second site is added.
- **Nit** — `st-trend-rider.strategy.ts:75–84` `normalizeBars` does no
  validation; it consumes downstream stored data and inherits whatever the
  cache holds. Not a defect of this diff.
- **Deferred** — wrong-basis W/M repair, SA re-delivery, post-fix audit:
  all gated on SA's response (issue steps 1, 3, 4).

## Test results

- `npm run test:sds` — **108/108 pass** (incl. 6 new `normalizeBar` cases:
  full placeholder, non-positive/sub-penny, `ac`-only placeholder,
  `ac`-shadow fallback, `ac` preference, partial-placeholder o/h/l).
- `npx jest --coverage=false` — **362 suites / 23,966 tests, all pass**.
- `npm run build` (functions esbuild bundle) — clean.

## Verdict

**PASS** — no open critical or major findings. The guard correctly closes the
`symbol-data` ingest hole; the `rs-symbol-cache` parallel path is recorded as
a documented follow-up rather than scope creep.
