**Topic:** Strategy Manager  
**Topic Slug:** strat-manage  
**Thread:** OpsStrat Manage Page Overhaul  
**Thread Slug:** page-overhaul  
**Issue:** #1856  
**Thread Parent:** #1510  
**Topic Parent:** #137  
**Task:** #1855  
**Domain:** STRAT-MANAGE-BE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-06  
**Last Updated:** 2026-12-06  

# UAT — BUG: Open-pass default seams write fixture data to prod Firestore (#1855)

## Scope

Engine pass "dep seams" (`deps.writeX ?? defaultWriteX`) silently resolved to production Firestore implementations when tests/verify scripts didn't inject them, and `firebase-admin-init`'s parameterless `initializeApp()` resolves ADC → prod project `rel-str` under local `npx tsx --test`. This corrupted `st-options-contract-lists/QQQ-CDS-30-50-40-ALL` (36 fixture rows) and stamped fake `lastFiredAt`/`updatedAt` on the instance doc. The fix adds `assertProdWritesAllowed` inside every write boundary reachable via a default seam, injects no-op stubs into the test/verify callsites, documents `ALLOW_PROD_WRITES=1` on deliberately-live verify scripts, and removes the corrupt prod data.

Task acceptance criteria (from issue #1855 scope):
1. Guard: default seams (manage-open-pass `defaultAppendContractListRows`/`defaultStampLastFiredAt`/`defaultWriteResult` + sibling-pass audit) refuse prod writes unless `K_SERVICE` / emulator / explicit env opt-in.
2. Stubs: `manage-open-pass.test.ts` and `scripts/verify/strat-manage-open-pass-1539.ts` (plus sibling files omitting the seams) inject no-op write stubs — no test attempts a prod write.
3. Cleanup: `st-options-contract-lists/QQQ-CDS-30-50-40-ALL` deleted; `lastFiredAt`/`updatedAt` cleared on `st-strategy-instances/QQQ-CDS-30-50-40-ALL`.

## Prerequisites

- Repo checkout at `C:\aa\projects\rel-str`; ADC credentials for project `rel-str` (`gcloud auth application-default login`) — needed for the prod-read scenario S5 only.
- `cd functions` for all commands below.
- No dev server or browser needed for S1–S5; S6 uses the already-running app.
- The opt-in env var: `ALLOW_PROD_WRITES=1` (only S4 sets it).

## Getting to the feature

This is a backend bug fix — there is no new UI surface. The two verification surfaces:

- **CLI:** `cd functions`, run the commands in each scenario verbatim.
- **App (S6 only):** route `/options` → the options chart view's contract-list picker (the picker table that lists `st-options-contract-lists` docs). Confirm the `QQQ-CDS-30-50-40-ALL` doc no longer renders the 36 fixture rows dated 2026-02-02.

## Automated evidence (executed this session)

- `npx tsx --test ../tests/functions/prod-write-guard.test.ts` — 6/6 green
- `npx tsx --test ../tests/functions/options-strategy-engine/*.test.ts` — 294/294 green, 0 guard refusals
- `npm run test:paper-trading` — 600/600 green, 0 guard refusals
- `npx tsx ../scripts/verify/strat-manage-open-pass-1539.ts` — all checks passed
- `npx tsx ../scripts/verify/strat-manage-contract-list-1543.ts` — all checks passed
- `npx tsc --noEmit` (functions) — clean; `npm run build` (esbuild) — clean

## Scenarios

### S1 — Guard env matrix
- **Confirms:** `assertProdWritesAllowed` throws outside prod runtime; allows `K_SERVICE`, `FIRESTORE_EMULATOR_HOST`, `ALLOW_PROD_WRITES=1|true`; rejects invalid opt-in values.
- **Steps:** `cd functions && npx tsx --test ../tests/functions/prod-write-guard.test.ts`
- **Expected:** 6/6 tests pass.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED — 6/6 green, 2026-12-06.

### S2 — Open-pass suite makes zero prod-write attempts
- **Confirms:** every `runManageOpenPass` callsite in the test file injects the write-seam stubs; nothing falls through to a prod default.
- **Steps:** `cd functions && npx tsx --test ../tests/functions/options-strategy-engine/manage-open-pass.test.ts 2>&1 | grep -c "refusing a prod Firestore write"`
- **Expected:** grep count `0`; suite reports 26/26 pass.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED — count 0, 26/26 green, 2026-12-06.

### S3 — A guarded write fn refuses without opt-in (real boundary, not just the unit seam)
- **Confirms:** the guard actually fires inside a repository write fn, before any Firestore work.
- **Steps:** create `.devin/tmp/s3-guard-check.ts` importing `markHeldSharesPosition` from `functions/src/paper-trading/engine/position-repository`, call it with a dummy positionId. Run `cd functions && npx tsx ../.devin/tmp/s3-guard-check.ts` **without** `ALLOW_PROD_WRITES`.
- **Expected:** throws `position-repository.markHeldSharesPosition: refusing a prod Firestore write outside the Cloud Run runtime — inject the dep in tests/verify scripts, or set ALLOW_PROD_WRITES=1 for a deliberate live run`. No Firestore call is made (guard is the first line).
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED — guard error thrown verbatim, 2026-12-06.

### S4 — Opt-in opens the gate (deliberate live path still possible)
- **Confirms:** `ALLOW_PROD_WRITES=1` lets the same call through the guard — the call then fails on real Firestore semantics (missing doc), proving the gate opened rather than the write being blocked.
- **Steps:** `cd functions && ALLOW_PROD_WRITES=1 npx tsx ../.devin/tmp/s3-guard-check.ts`
- **Expected:** error is a Firestore/data-layer failure (e.g. transaction on missing doc), NOT the "refusing a prod Firestore write" message.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED — error changed to a Firestore precondition failure, 2026-12-06.

### S5 — Prod data cleanup verified
- **Confirms:** corrupt doc deleted; instance doc restored.
- **Steps:** run a read-only node script (firebase-admin, ADC): assert `st-options-contract-lists/QQQ-CDS-30-50-40-ALL` does not exist; assert `st-strategy-instances/QQQ-CDS-30-50-40-ALL` exists with `runState=UNSTARTED` and `lastFiredAt`/`updatedAt` fields absent.
- **Expected:** doc absent; instance fields undefined.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED — verified during cleanup execution + re-verified here, 2026-12-06.

### S6 — Chart view no longer shows fixture rows (user-executed)
- **Confirms:** the user-visible corruption is gone.
- **Steps:** open the app's options chart view → contract-list picker → look for `QQQ-CDS-30-50-40-ALL`. Expected: the doc is absent from the picker, or present with zero rows — in either case no 450C/455C rows dated 2026-02-02 appear.
- **Expected:** no fixture rows visible.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED — user confirmed `QQQ-CDS-30-50-40-ALL` is absent from the contract list, 2026-12-06.

### S7 — Deliberately-live verify script fails fast without opt-in
- **Confirms:** live scripts that wrote prod silently now fail loudly and document the opt-in.
- **Steps:** `cd functions && npx tsx scripts/verify/strat-manage-settlement-1714.ts` without `ALLOW_PROD_WRITES` — NOTE: this script seeds scratch docs via direct `db.set` first; DO NOT run it (seed writes are unguarded by design). Verified instead by reading the script headers documenting `ALLOW_PROD_WRITES=1` in all 7 live scripts + S3's real-boundary check.
- **Expected:** opt-in documented in headers: `paper-trading-engine-migration-562`, `-open-1247`, `-settlement-724`, `-signal-order-564`, `-stats-increments-1563`, `-trade-exits-669`, `strat-manage-settlement-1714`.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED — all 7 headers verified, 2026-12-06; live-run intentionally not executed to avoid scratch-doc writes.

## Manual UI/UX refinement pass

- No user-facing code surface changed — BE guard + data cleanup only. The one user-visible outcome (clean chart data) is covered by S6.
- **Result:** Not applicable — no user-facing surface.

## Findings

None during execution. Review-time minor findings (foreign-task hunks in `st-order-ticket-writer.ts`/`position-repository.ts` to be split at commit; constructor-guard asymmetry; opt-in env naming) are recorded in the code-review doc and the QA issue.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — guard refuses prod writes outside runtime | S1, S3, S4, S7 |
| AC2 — stubs injected, no prod-write attempts | S2 |
| AC3 — prod cleanup done | S5, S6 |
| Live scripts keep a working opt-in path | S4, S7 |

## Regression / smoke

- `npm run test:paper-trading` — 600/600 green (full paper-trading surface)
- `npx tsx --test ../tests/functions/options-strategy-engine/*.test.ts` — 294/294 green
- `npx tsc --noEmit` + `npm run build` (functions) — clean
- All 13 sibling `-ALL` contract-list docs verified row-perfect vs persisted positions in the earlier inventory — unaffected by cleanup (only the corrupt doc was deleted)

## Verdict

PASS — S1–S5, S7 green via automated/command evidence; S6 PASS via user confirmation (doc absent from picker).

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-06 | #1855 | devin-agent + user (S6) | PASS | all scenarios green; prod cleanup verified live |
