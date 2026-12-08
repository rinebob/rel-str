**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1879  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Task:** #1863  
**Domain:** OPTIONS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# UAT — BE: firestore.rules st-config allow-list += optionsEnabledSymbols (#1863)

## Scope

`'optionsEnabledSymbols'` added to the `docId in [...]` allow-list in the `match /st-config/{docId}` read rule. The `st-config/optionsEnabledSymbols` singleton doc (contract from #1861) carries no `userId`, so without the entry every authed client read falls through to `request.auth.uid == resource.data.userId` and is denied — the FE options-enabled watch (#1866) is permission-blocked until this deploys. Client write rules are untouched: the doc stays backend-write-only via Admin SDK.

Task acceptance criteria:
1. `match /st-config/{docId}` read rule lists `'optionsEnabledSymbols'` alongside `'status'` and `'autoPaper'`.
2. Rules spec (`tests/functions` firestore-rules convention) updated to assert the new allow-list contents.
3. Rules deploy noted for ship (manual `firebase deploy --only firestore:rules`).

## Prerequisites

- Repo checkout at the state containing this task's changes (no commit required — the files are on disk).
- Node + dependencies installed (`npm ci` already done for the `functions/` workspace).
- No credentials, no Firestore, no dev server — the change is a rules-text declaration verified statically; live enforcement begins only after `firebase deploy --only firestore:rules`.

## Getting to the feature

Not an app surface — security-rules text has no route or UI. Verified from the repo root in a terminal:

1. `cd` to the repo root (`C:\aa\projects\rel-str`).
2. Run the scenarios below verbatim.

## Automated evidence (executed this session)

- `cd functions && npm run test:st-rules-indexes` — rules-text spec suite.
- `cd functions && npx tsx scripts/verify/options-enabled-symbols-rules-1863.ts` — structural rules checks.

## Scenarios

### S1 — Rules-text spec asserts the new allow-list

- **Confirms:** the spec's literal pin `docId in ['status', 'autoPaper', 'optionsEnabledSymbols']` matches the deployed-intent text — a dropped or misspelled entry fails the suite.
- **Steps:** run `cd functions && npm run test:st-rules-indexes`.
- **Expected:** `pass 15`, `fail 0` — including `splits st-config singletons from per-user trading-config docs`.
- **Result:** ☑ PASS — 15/15 pass, `fail 0` (2026-12-08)

### S2 — Task verify script asserts the allow-list structure

- **Confirms:** the `st-config` match block exists; the allow-list sits inside the `allow read` clause (not a write rule); `'optionsEnabledSymbols'` is listed; `'status'`/`'autoPaper'` retained; `'rhCredentialCanary'` NOT listed (it admits per-owner via `userId` — a different admission mode); the per-user fallthrough survives.
- **Steps:** run `cd functions && npx tsx scripts/verify/options-enabled-symbols-rules-1863.ts`.
- **Expected:** seven `OK` lines ending with `All checks passed.` and exit code 0.
- **Result:** ☑ PASS — 7/7 `OK`, `All checks passed.`, exit 0 (2026-12-08)

### S3 — Source spot-check of the rules block (negative / drift check)

- **Confirms:** the three-entry list is inside `allow read`; the block comment names all three singletons; `allow create/update/delete` remain `uid == resource.data.userId` (client writes still denied — the doc stays backend-written via Admin SDK); `rhCredentialCanary` admission untouched.
- **Steps:** open `firestore.rules` around the `st-config` block (~line 311) and confirm the four observations.
- **Expected:** all observations true.
- **Result:** ☑ PASS — three-entry list inside `allow read` at firestore.rules:319; comment names all three singletons; create/update/delete remain `uid == resource.data.userId`; canary admission untouched (2026-12-08)

### S4 — Deploy requirement documented (boundary check)

- **Confirms:** the gap between declaration and enforcement is explicit — the rule only takes effect on `firebase deploy --only firestore:rules`, and the post-deploy verification path (any authed read of `st-config/optionsEnabledSymbols` succeeds) is documented in the verify guide.
- **Steps:** read `functions/scripts/verify/options-enabled-symbols-rules-1863.md` — confirm the deploy note and post-deploy verification line are present.
- **Expected:** both documented.
- **Result:** ☑ PASS — deploy note + post-deploy verification line present in the guide (lines 45-48) (2026-12-08)

## Manual UI/UX refinement pass

Not applicable — no user-facing surface. Security-rules declaration; the FE watch consumption lands in #1866 and carries its own refinement pass.

## Findings

None.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — `optionsEnabledSymbols` in the st-config read allow-list | S1, S2, S3 |
| AC2 — rules spec updated to assert the new list | S1 |
| AC3 — rules deploy noted for ship | S4 |

## Regression / smoke

- `npx jest --coverage=false` (full suite) — **355 suites / 23,011 tests green** (executed this session during `/proj review`, same working tree — no code changes since)
- Existing singletons (`status`, `autoPaper`) and the `rhCredentialCanary` userId-admission path verified unchanged by S2/S3 — the edit is additive within the list literal only.

## Verdict

PASS — S1–S4 green; rules-declaration task, no UI surface, no findings.

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-08 | #1863 | Devin (this session) | PASS | S1 15/15 rules spec; S2 7/7 verify OK; S3 source spot-check; S4 deploy note documented |
