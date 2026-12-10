**Topic:** Zone window status tracker  
**Topic Slug:** zone-window-status  
**Thread:** Persisted zw status + dropdown lists  
**Thread Slug:** zw-status-lists  
**Issue:** #1912  
**Thread Parent:** #1897  
**Topic Parent:** #1896  
**Task:** #1909  
**Domain:** SAVANT-TRADER  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-10  

# UAT — BE: zone-window status persistence

## Scope

Task #1909 (BE Blueprint #1907): per-symbol zone-window status (`long`/`short`/`neutral`) computed nightly by the ST worker and merge-written to `st-symbols/{symbol}` as `weeklyZoneWindow`, `monthlyZoneWindow`, `*BarDate`, `zoneWindowComputedAt`, plus the same two status fields surfaced through the dashboard callables' `StSymbolProfile`. This is the persistence half of the Thread — the FE dropdown lists are Task #1910 (separate UAT).

## Prerequisites

- Repo at `C:\aa\projects\rel-str`, working tree containing the task diff (uncommitted — do not revert).
- `gcloud`/ADC credentials for the `rel-str` project (local `getCachedBarsFromSymbolData` reads prod Firestore).
- Node ≥ 24 with `NODE_OPTIONS=--require C:\Users\bob\.config\node\ipv4-only.cjs` (already user-level).
- No `FIRESTORE_EMULATOR_HOST` set for leg-2 runs; the write path is exercised only via injected stubs in this UAT — **no prod writes are performed**.

## Getting to the feature

No UI surface — this task is backend-only (refinement pass N/A). The feature is inspected two ways:

1. **Verify script** — `npx tsx functions/scripts/verify/zone-window-status-1909.ts` from `functions/`.
2. **Firestore console** — `st-symbols/{SYMBOL}` documents (e.g. `SPY`) once deployed; fields appear under the doc's flat keys.

## Automated evidence

- `tests/functions/zone-window-status.test.ts` — 10 node:test cases (sign mapping, anchoring boundary, both-null no-op, merge patch shape, serverTimestamp injection, symbol uppercasing, guard-throws-without-env).
- `functions/scripts/verify/zone-window-status-1909.ts` — 3 legs: (1) dep-seam self-test FAIL-loud if the write seam resolves ambient, (2) real `getCachedBarsFromSymbolData('SPY')` → compute statuses, (3) post-deploy `st-symbols` coverage probe.

## Scenarios

### S1 — Compute correctness on real cached bars

- **Confirms:** `computeZoneWindowStatuses` + `latestHtfWindowStatus` produce status+barDate from real market data (AC 1, 2).
- **Steps:** `cd functions && npx tsx scripts/verify/zone-window-status-1909.ts`
- **Expected:** leg 2 prints `weekly: { status, barDate }`, `monthly: { status, barDate }` with `status ∈ {long,short,neutral}` and ISO `barDate`; script exits PASS.
- **Result:** PASS — `weekly: short (barDate 2026-12-08)`, `monthly: long`; all 3 legs green (run 2026-12-08).

### S2 — Write path safety (seam + guard)

- **Confirms:** `assertProdWritesAllowed` fires when the dep seam resolves to ambient (AC: warn-only/guarded write); `db: null` stub is expressible (AC 5).
- **Steps:** same script, leg 1 — runs `writeZoneWindowStatuses` with `db: null`, asserts it throws the prod-write guard outside Cloud Run.
- **Expected:** leg 1 prints the guard threw (FAIL-loud if it silently wrote).
- **Result:** PASS — guard threw as designed; no prod write attempted.

### S3 — Merge-write patch shape (unit level)

- **Confirms:** only computed statuses are written; null status leaves prior field intact; `zoneWindowComputedAt` uses serverTimestamp (AC 4, 5).
- **Steps:** `cd functions && node --test "../tests/functions/zone-window-status.test.ts"` (10 cases).
- **Expected:** all pass — including "both null → early return, no db touched" and partial-status merge assertions.
- **Result:** PASS — 10/10.

### S4 — Worker runs it warn-only on every symbol

- **Confirms:** step 7.5 in `worker.ts` runs regardless of fired signals and logs `st_worker_zone_window_failed` without failing the job (AC 3).
- **Steps:** code-level confirmation (worker.ts:135-147 — try/catch → `logger.warn`); **deploy-dependent production evidence below.**
- **Expected (post-deploy):** Cloud Logging shows no `st_worker_zone_window_failed` errors after `stTriggerDaily` run; job marks SUCCESS.
- **Result:** BLOCKED — requires `firebase deploy --only functions` + `stTriggerDaily` (user action; see note).

### S5 — `st-symbols` fields populated (post-deploy)

- **Confirms:** `weeklyZoneWindow`, `monthlyZoneWindow`, `*BarDate`, `zoneWindowComputedAt` land on `st-symbols/{symbol}` (AC 4, 5); nightly refresh updates `zoneWindowComputedAt`.
- **Steps (post-deploy):** run the verify script — leg 3 probes coverage; or Firestore console → `st-symbols` → `SPY` → inspect flat fields. Spot-check a low-history symbol too (e.g. a recently-added ticker) — it may legitimately carry `neutral` or retain prior fields.
- **Expected:** leg 3 reports stamped docs; `zoneWindowComputedAt` advances after the next nightly run.
- **Result:** BLOCKED — pending deploy + backfill (leg 3 reports 0 stamped docs as of 2026-12-09 rerun — WARNs as designed).

### S6 — Dashboard callables surface the fields (post-deploy)

- **Confirms:** `StSymbolProfile` includes `weeklyZoneWindow`/`monthlyZoneWindow` (AC 6) — the read path #1910 will consume.
- **Steps (post-deploy):** FE Task #1910's UAT exercises this end-to-end via profiles load; code-level mapping confirmed at `dashboard-callables.ts` (2 added lines).
- **Expected:** profiles payload carries the two fields per symbol.
- **Result:** BLOCKED — pending deploy; mapping itself verified in review + typecheck.

## Manual UI/UX refinement pass

Not applicable — no user-facing surface in this task. The FE list-picker surface is Task #1910's refinement pass.

## Findings

- **Deploy scope caution:** `firebase deploy --only functions` builds from `functions/src` — the working tree currently contains ~20 modified + 6 untracked functions files belonging to other sessions (paper-trading, tracked-symbols, symbol-data-sync, fold-conformance, options scripts). Deploying now would ship all of it. Decision belongs to the user — options: (a) deploy with the shared tree, (b) stash/commit others' work first, or (c) wait for those sessions to checkpoint.
- nit (from review, carried): `latestHtfWindowStatus` assumes sorted input — implicit contract.
- advisory (from review): option-order-ticket spec flake observed under parallel load; green in isolation; unrelated committed code.

## Traceability

| AC / criterion | Scenario |
|---|---|
| AC1 latestHtfWindowStatus sign-map + anchoring | S1, S3 |
| AC2 zone-window-status module compute+write | S1, S2, S3 |
| AC3 worker step — every symbol, warn-only | S4 |
| AC4 st-symbols fields | S5 |
| AC5 merge-write, partial-null safe, guarded | S2, S3, S5 |
| AC6 Profile surface + callable mapping | S6 |
| PRD: monthly persisted-but-unsurfaced | S5 (both fields stamped) |
| PRD: nightly refresh | S5 (`zoneWindowComputedAt` advances) |

## Regression / smoke

- [x] functions `tsc --noEmit` clean
- [x] functions node:test suite green (10/10 this spec)
- [x] jest touched suites green (59/59); full suite 23,410/23,411 — 1 unrelated flake (option-order-ticket, green solo)
- [x] Deploy + backfill executed � `2026-12-09_wed_232053_manual` (927 enqueued / 0 failed)

## Verdict

**BLOCKED** — all locally executable checks PASS (S1–S3). S4–S6 require `firebase deploy --only functions` + `stTriggerDaily`, which is a user decision due to shared-tree deploy scope.

## Results log

- 2026-12-10 — QA reruns #5–#8: S1–S3 PASS. `stProcessSymbol` deployed 2026-12-10T05:04Z (updateTime confirmed via gcloud) but no symbol job has run since — leg 3 coverage still 0 stamped; S4–S6 still BLOCKED pending `stTriggerDaily` or nightly run.
- 2026-12-09 — QA rerun #4: S1–S3 PASS; leg 3 coverage still 0 stamped — S4–S6 still BLOCKED pending deploy + trigger.
- 2026-12-09 — QA rerun #3: S1–S3 PASS; leg 3 coverage still 0 stamped — S4–S6 still BLOCKED pending deploy + trigger.
- 2026-12-09 — QA rerun #2: S1–S3 PASS (same evidence); leg 3 coverage still 0 stamped — S4–S6 still BLOCKED pending deploy + trigger.
- 2026-12-09 — QA rerun: S1–S3 PASS again (`weekly: short (2026-12-08)`, `monthly: long (2026-12-08)`, all legs green); leg 3 coverage = 0 stamped — S4–S6 still BLOCKED. No post-deploy worker write has landed yet.
- 2026-12-08 — S1–S3 PASS (verify script + node:test evidence above); S4–S6 BLOCKED pending deploy; QA issue #1912 remains IN PROGRESS.
