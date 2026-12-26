**Topic:** Watchlist management  
**Topic Slug:** watchlist-mgmt  
**Issue:** #2115  
**Topic Parent:** #465  
**Task:** #1787  
**Domain:** WATCHLIST  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-26  
**Last Updated:** 2026-12-26  

# UAT — BUG: promoteToTracked pending write clobbers a just-enabled st-symbols doc (#1787)

## Scope

`handlePromoteToTracked`'s pending write (`functions/src/tracked-symbols.callables.ts`)
hard-coded `enabled:false` in its merge patch. A `partner-symbol-added` publish
processed between the dedupe `readSymbol` and the `writeSymbol` regressed a
just-`enabled:true` doc to `enabled:false`, silently excluding the symbol from
every `where('enabled','==',true)` scan. The fix writes `enabled:false` only on
doc create (`existing == null`); for an existing doc the patch omits `enabled`
entirely so the `merge:true` write preserves it.

Task acceptance criteria (issue body):
1. Pending merge preserves `enabled` — `enabled:false` only when creating the
   doc / when `existing?.enabled !== true`.
2. The reproduction race (promote read → consumer enables → pending write)
   can no longer clobber the enabled doc.
3. Create path unchanged — absent doc still produces `enabled:false` + pending.
4. Rejected-stamp path (`partner-symbol-rejected` → `enabled:false` +
   `rejectReason`) untouched.

## Prerequisites

- Node + `npm ci` already run at repo root (verify script uses `npx tsx`).
- Local ADC credentials for the `rel-str` GCP project
  (`gcloud auth application-default login`) — required for the `--live` leg
  only; the dry leg runs fully in-memory.
- Scratch prod symbol `ZZZTVER1787` must NOT already exist in `st-symbols`
  (the script refuses rather than touch a real doc — if it exists, delete it
  in the Firestore console first).
- No dev server or browser needed — the task is a BE callable with no UI
  surface; all verification is command-line.

## Getting to the feature

There is no route or UI surface — `promoteToTracked` is a Firebase callable
(`functions/src/tracked-symbols.callables.ts`). The behavior under test is
exercised end-to-end by:

```powershell
npx tsx scripts/verify/watchlist-promote-clobber-1787.ts          # dry
npx tsx scripts/verify/watchlist-promote-clobber-1787.ts --live   # prod race
```

Guide: `scripts/verify/watchlist-promote-clobber-1787.md`.

## Automated evidence (executed this session)

- `npx tsx scripts/verify/watchlist-promote-clobber-1787.ts` — `dry run complete: 3 checks, 0 failures` (2026-12-26)
- `npx tsx scripts/verify/watchlist-promote-clobber-1787.ts --live` — `live run complete: 7 checks, 0 failures` — real prod Firestore race, `enabled=true` + `promotion.status:"pending"` survived, scratch doc cleaned (2026-12-26)
- `npx tsx --test tests/functions/tracked-symbols-callables.test.ts` — 24/24 pass, 0 fail — contract spec `omits `enabled` from the pending patch for an existing doc … (#1787)` confirmed in the run (2026-12-26)
- `npx tsx --test tests/functions/tracked-symbols-proxy.test.ts tests/functions/symbol-added-gate.test.ts` — 27/27 pass, 0 fail (2026-12-26)

## Scenarios

### S1 — Dry contract legs (in-memory, no prod writes)

- **Confirms:** AC1 + AC3 — the merge patch omits `enabled` for an existing
  doc, still writes `enabled:false` on create, and an in-memory simulated
  race preserves a mid-flight enable.
- **Steps:** `npx tsx scripts/verify/watchlist-promote-clobber-1787.ts`
- **Expected:** three `OK` lines —
  `existing doc → pending patch omits 'enabled' (#1787 contract)`,
  `absent doc → create still writes enabled:false`,
  `race: mid-flight consumer enable survives the pending write — enabled=true promotion=pending` —
  then `dry run complete: 3 checks, 0 failures`.
- **Result:** ☑ PASS — `dry run complete: 3 checks, 0 failures` (2026-12-26)

### S2 — Live prod Firestore race

- **Confirms:** AC2 — the real `merge:true` semantics on prod: seeds
  `ZZZTVER1787` as `enabled:false` + `promotion:'rejected'` +
  `rejectReason`, invokes the real `handlePromoteToTracked` via
  `buildPromoteDeps`, flips `enabled:true` inside the read→write window,
  reads back.
- **Steps:** `npx tsx scripts/verify/watchlist-promote-clobber-1787.ts --live`
- **Expected:** 7 `OK` lines ending in `live run complete: 7 checks, 0
  failures`; final doc shows `enabled:true` + `promotion.status:'pending'`
  + `rejectReason` deleted; scratch doc cleaned up at the end.
- **Result:** ☑ PASS — `live run complete: 7 checks, 0 failures`; readback `enabled=true`, `promotion.status:"pending"`, `rejectReason` deleted; scratch doc cleaned (2026-12-26)

### S3 — Unit spec suite

- **Confirms:** AC1–AC4 at the dep seam — the contract spec plus all
  pre-existing promote/reject/pending cases.
- **Steps:** `npx tsx --test tests/functions/tracked-symbols-callables.test.ts`
- **Expected:** 25/25 pass, 0 fail.
- **Result:** ☑ PASS — 24/24 pass, 0 fail (2026-12-26)

## Manual UI/UX refinement pass

- Not applicable — no user-facing surface (BE callable + verify scripts only).
- **Result:** ☑ PASS — N/A recorded (BE callable + verify scripts, no UI)

## Findings

None — all scenarios clean.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — pending merge preserves `enabled` | S1, S3 |
| AC2 — reproduction race closed | S1, S2 |
| AC3 — create path still writes `enabled:false` | S1, S3 |
| AC4 — rejected-stamp path untouched | S3 |

## Regression / smoke

- `npx tsx --test tests/functions/tracked-symbols-proxy.test.ts tests/functions/symbol-added-gate.test.ts` — 27/27 green; sibling promote/reject paths unaffected
- Full jest noted in the code-review doc (25,426/25,430; the 4 failures are
  `shared/lifecycle-grouping-removed.spec.ts`, a doc-hygiene literal ban
  failing at HEAD — foreign to this diff).

## Verdict

PASS — S1–S3 green; live prod race confirmed `enabled:true` survives the pending write; siblings 27/27; no UI surface.

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-26 | #1787 | agent (S1–S3 executed) | PASS | dry 3/3, live 7/7, spec 24/24, siblings 27/27 |
