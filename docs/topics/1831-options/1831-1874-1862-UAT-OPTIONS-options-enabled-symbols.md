**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1874  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Task:** #1862  
**Domain:** OPTIONS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# UAT — BE: StSymbol optionsEnabled/optionsEnabledSyncedAt + StSymbolPatch delete semantics (#1862)

## Scope

The `optionsEnabled` mirror fields on the `st-symbols/{symbol}` doc type: `StSymbol.optionsEnabled` (present only when `true` — absent = disabled/never-flagged, matching SA semantics), `StSymbol.optionsEnabledSyncedAt` (ISO stamp of the last sync run), and the `StSymbolPatch` union admitting the `FieldValue` delete sentinel so clears delete the key instead of persisting `false`. This is a compile-time/data contract only — the sync-script writer lands in #1865, rules in #1863, FE consumption in #1864+.

Task acceptance criteria:
1. `StSymbol` gains `optionsEnabled` — present only when `true` (absent = disabled/never-flagged, matching SA semantics). Implemented as `?: true` (deliberate tightening vs the plan's `boolean` — makes the invariant compile-enforced; recorded in the code-review doc).
2. `StSymbol` gains `optionsEnabledSyncedAt?: string` (ISO timestamp of last sync).
3. `StSymbolPatch` admits `FieldValue` delete for `optionsEnabled` (same pattern as `promotion.rejectReason`) so clears never write `false`.
4. `cd functions && npm run build` passes.

## Prerequisites

- Repo checkout at the state containing this task's changes (no commit required — the files are on disk).
- Node + dependencies installed (`npm ci` already done for the `functions/` and root workspaces).
- No credentials, no Firestore, no dev server — this task has no runtime feature surface; every check is a type-level, pure-constant, or SDK-surface assertion run from a terminal.

## Getting to the feature

Not an app surface — there is no route, nav path, or UI for a type-contract task. The "feature" is verified from the repo root in a terminal:

1. `cd` to the repo root (`C:\aa\projects\rel-str`).
2. Run the scenarios below verbatim.

## Automated evidence (executed this session)

- `npx tsx --test tests/functions/options-enabled-symbols-1862.test.ts` — spec suite.
- `cd functions && npx tsc -p ../tests/tsconfig.json --noEmit` — tsc enforces the `@ts-expect-error` pins (tsx strips types at runtime).
- `cd functions && npx tsx scripts/verify/options-enabled-symbol-fields-1862.ts` — SDK-sentinel + patch-shape checks.
- `cd functions && npm run build` — esbuild compile of the barrel.

## Scenarios

### S1 — Spec suite pins the flag-field contract

- **Confirms:** the new spec's 5 cases pass — fields satisfiable on `StSymbol`, absent-by-default allowed, patch stamps `true` + ISO stamp together, `FieldValue.delete()` admitted as a patch value.
- **Steps:** from repo root run `npx tsx --test tests/functions/options-enabled-symbols-1862.test.ts`.
- **Expected:** `tests 5`, `pass 5`, `fail 0`.
- **Result:** ☑ PASS — 5/5 pass, `fail 0` (2026-12-08)

### S2 — Type-level negatives enforced by tsc (`@ts-expect-error`)

- **Confirms:** `optionsEnabled: false` is not assignable to either `StSymbol` or `StSymbolPatch` — the "clears never write `false`" invariant is compile-enforced, not just convention.
- **Steps:** run `cd functions && npx tsc -p ../tests/tsconfig.json --noEmit` and filter for `options-enabled-symbols-1862` in the output (pre-existing errors in other files are unrelated sessions' work).
- **Expected:** zero errors in `tests/functions/options-enabled-symbols-1862.test.ts` — meaning every `@ts-expect-error` consumed a real error (an unused directive would itself error).
- **Result:** ☑ PASS — zero errors in `options-enabled-symbols-1862.test.ts`; every `@ts-expect-error` consumed a real error (2026-12-08)

### S3 — Task verify script pins the installed SDK surface + patch shapes

- **Confirms:** `FieldValue.delete()` exists on the installed firebase-admin SDK and returns a `FieldValue` sentinel; a clear patch carries the sentinel (not a boolean); a flag patch carries `true` + a parseable ISO `optionsEnabledSyncedAt` — the exact shapes the #1865 sync writer will `.set(..., {merge:true})`.
- **Steps:** run `cd functions && npx tsx scripts/verify/options-enabled-symbol-fields-1862.ts`.
- **Expected:** six `OK` lines ending with `All checks passed.` and exit code 0.
- **Result:** ☑ PASS — 6/6 `OK`, `All checks passed.`, exit 0 (2026-12-08)

### S4 — Functions barrel compiles (build)

- **Confirms:** the widened `Omit<Partial<StSymbol>, 'promotion' | 'optionsEnabled'>` and the new fields leave the barrel type-clean.
- **Steps:** run `cd functions && npm run build`.
- **Expected:** esbuild completes with no type errors.
- **Result:** ☑ PASS — esbuild clean, `lib/index.js` emitted, no type errors (2026-12-08)

### S5 — Source spot-check of the contract (negative / drift check)

- **Confirms:** the fields sit on `StSymbol` beside `promotion` with documented semantics; `StSymbolPatch` keeps `promotion.rejectReason` untouched while adding `optionsEnabled?: true | FieldValue`; `optionsEnabledSyncedAt` stays a plain `string` in the patch (never deleted — re-stamped on every sync).
- **Steps:** open `functions/src/common/st-collections.ts` around lines 155–185 and confirm (a) `optionsEnabled?: true` + `optionsEnabledSyncedAt?: string` on `StSymbol` with the absent-means-disabled comment, (b) `StSymbolPatch` Omits `'promotion' | 'optionsEnabled'` and re-adds `optionsEnabled?: true | FieldValue`, (c) the `promotion` block is unchanged.
- **Expected:** all three observations true.
- **Result:** ☑ PASS — `optionsEnabled?: true` + `optionsEnabledSyncedAt?: string` at st-collections.ts:180-184; patch Omit widened + `optionsEnabled?: true | FieldValue` at :161/:167; `promotion` block unchanged (2026-12-08)

## Manual UI/UX refinement pass

Not applicable — no user-facing surface. BE type contract only; the FE dropdown/list consumption lands in #1864+ and carries its own refinement pass.

## Findings

None.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — `StSymbol` gains `optionsEnabled` present only when `true` | S1, S2, S5 |
| AC2 — `StSymbol` gains `optionsEnabledSyncedAt?: string` | S1, S3, S5 |
| AC3 — `StSymbolPatch` admits `FieldValue` delete so clears never write `false` | S1, S2, S3, S5 |
| AC4 — `cd functions && npm run build` passes | S4 |

## Regression / smoke

- `npx jest --coverage=false` (full suite) — **355 suites / 22,991 tests green** (executed this session during `/proj review`, same working tree — no changes since)
- `StSymbolPatch` consumers (`symbol-data-symbol-added.ts`, `tracked-symbols.callables.ts`) never assign `optionsEnabled` — the Omit/intersection change is source-compatible; verified at code review.

## Verdict

PASS — S1–S5 green; contract-only task, no UI surface, no findings.

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-08 | #1862 | Devin (this session) | PASS | S1 5/5 tsx-test; S2 0 tsc errors in spec; S3 6/6 verify OK; S4 esbuild clean; S5 spot-check |
