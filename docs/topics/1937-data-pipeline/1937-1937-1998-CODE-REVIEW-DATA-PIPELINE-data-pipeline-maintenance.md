**Topic:** Data Pipeline Maintenance  
**Topic Slug:** data-pipeline-maintenance  
**Issue:** #1937  
**Topic Parent:** #1937  
**Task:** #1998  
**Domain:** DATA-PIPELINE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-16  
**Last Updated:** 2026-12-16  

# Code Review — #1998 overview-sync schedule vs SA AV refresh

Maintenance task (no Blueprint); the issue body serves as spec. Review of the
task-scoped diff: `functions/src/st-cloud-function/overview-sync-orchestrator.ts`
(schedule extracted to `OVERVIEW_SYNC_WEEKLY_SCHEDULE = '0 12 * * 0'`),
`tests/functions/st-cloud-function/overview-sync-schedule-1998.test.ts` (new),
`functions/scripts/verify/data-pipeline-1998-overview-freshness.ts` + `.md`
(new), `run-all.ts` / `README.md` registration lines. The remediation pull
itself was executed out-of-band as a one-off prod operation
(`scripts/backfill-overview.ts` over an emitted symbol file — 938
`stOverviewSyncSymbol` tasks) and is not part of the code diff.

## Axes summary

- **Standards** — clean. `onSchedule` v2 config contract correct
  (`timeZone: 'UTC'` makes `0 12 * * 0` unambiguous); constant extraction +
  invariant-pinning test is the right pattern; script mirrors sibling verify
  scripts (header, legs, `check()` PASS/FAIL, `SKIP_LIVE`, ADC read-only);
  lazy `await import('../../src/firebase-admin-init')` is consistent with 5
  other scripts and strictly better for `SKIP_LIVE`. `isTimestamp` /
  `ST_SYMBOLS_ROOT` imports verified against the same call sites the worker
  uses.
- **Spec** — all three ACs met. AC1 code-correct (deploy rides to ship).
  AC2: `backfill-overview.ts` is a semantically faithful equivalent of
  `stOverviewSyncAdmin` — same `'stOverviewSyncSymbol'` queue, same
  `{ symbol, forceRefresh: true }` payload, same enabled-symbol source;
  queue self-throttles at 5 dispatches/s so the admin path's
  `scheduleDelaySeconds` spread is immaterial. AC3: provider gaps documented
  in issue, guide, and script tolerated sets.
- **Thermo-nuclear** — no critical/major. Two minors fixed in review
  (`--fresh-within` NaN bypass, dead `export`s on a self-executing script);
  one test under-constraint fixed (dom/month now pinned `*`). Remaining
  items are documented notes below.

## Pass log

- First pass — 3 axes in parallel: 0 critical / 0 major / 4 minor / ~5 nit.
  Fixed in review: NaN arg bypass (`--fresh-within` could print PASS while
  asserting nothing), dead exports on a self-executing script, cron-pin test
  gap (`'0 12 15 * 0'` would have passed — dom/month now asserted `'*'`).
- Second pass — serial re-check of the full diff after fixes: `SKIP_LIVE`
  leg 5/5, guard exits 1, spec 3/3, diff byte-clean (earlier PowerShell
  BOM/mojibake corruption reverted and re-applied via edit tool). Tolerated
  set documented with a periodic re-validation note in the guide. No
  unexamined error paths; nothing in the change slipped past all axes.
- Convergence: **PASS**.

## Findings

### Fixed in review

| Sev | Location | Finding | Resolution |
|-----|----------|---------|------------|
| Minor | `data-pipeline-1998-overview-freshness.ts:47` | `--fresh-within` with a missing/non-numeric arg produced `NaN` — every stamped doc passed vacuously, so the post-pull proof could print PASS while asserting nothing | `Number.isFinite` guard; exits 1 on a bad arg |
| Minor | `data-pipeline-1998-overview-freshness.ts:74,80` | `FreshnessDoc`/`offenders` were `export`ed from a module whose top level runs a prod census and calls `process.exit` — a future `import` would run the live leg and kill the importer | exports dropped; classifier is module-private |
| Minor | `overview-sync-schedule-1998.test.ts:19` | cron parse ignored dom/month — `'0 12 15 * 0'` (≈2×/yr) satisfied the invariant | added `dom === '*'` and `month === '*'` assertions pinning weekly cadence |

### Open — minors and notes (non-blocking)

- **Minor (asymmetric rot)** — the tolerated sets are static: a provider gap
  fixed upstream, or a tolerated symbol failing for a *new* reason, won't
  flag. Fail-loud direction is preserved (a new never-fetchable symbol FAILs
  loudly). Re-validation note added to the guide; if this script graduates
  to a standing canary, a prod-written `overviewFetchable: false` marker is
  the better mechanism — candidate follow-up, not this task.
- **Nit** — `--emit-symbols-file` emits tolerated symbols too, so a backfill
  run enqueues ~7 known-futile tasks (worker logs 404, moves on). Harmless —
  doubles as a provider-gap re-probe.
- **Nit** — negative `ageDays` (future-dated stamp) would count as fresh;
  impossible on this write path.
- **AC2 wording** — the issue says "one manual `stOverviewSyncAdmin` run";
  the equivalent `backfill-overview.ts` enqueue was used instead (same
  queue/payload, stronger identity). Recorded here so QA doesn't read the
  AC literally.
- **Scope note** — sibling verify scripts share the top-level await +
  `process.exit` + ADC-when-not-skipped shape; any hygiene change applies
  to the whole family, not this file alone.

## Test results

- `npx tsx --test tests/functions/…` (functions tree) — **1297/1304**;
  the 7 failures are all in `options-replay`/`paper-trading` specs whose
  sources carry other sessions' in-flight edits in this shared tree
  (`functions/src/paper-trading/engine/*`, `shared/*` modified) — disjoint
  from this diff's surface. The 1998 spec itself: **3/3 pass**.
- `npx jest --coverage=false` — **363 suites / 24,465 tests, all pass**.
- Verify script — `SKIP_LIVE` leg 5/5; full census 8/8 PASS incl. the
  `--fresh-within 1.5` post-pull proof (931/938 enabled docs <1d stamps;
  7 tolerated).

## Verdict

**PASS** — no open critical or major findings. The schedule invariant is
pinned, the remediation pull is verified complete, and the census script
gives the topic a reusable canary for this failure class.
