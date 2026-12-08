# Verification Guide — StSymbol optionsEnabled mirror fields (#1862)

Task [#1862](https://github.com/rinebob/rel-str/issues/1862) — BE contract:
`StSymbol.optionsEnabled` / `optionsEnabledSyncedAt` + `StSymbolPatch`
delete-sentinel admittance in `functions/src/common/st-collections.ts`.

## Scripts

| Script | Stage | Purpose |
|---|---|---|
| `options-enabled-symbol-fields-1862.ts` | contract | Asserts `FieldValue.delete()` exists on the installed firebase-admin SDK and produces a sentinel instance (the exact call the sync script's clear op uses); that a clear-shaped `StSymbolPatch` carries the sentinel rather than `false`; that a flag-shaped patch carries `true` + an ISO-parseable `optionsEnabledSyncedAt` |

### Usage

```bash
cd functions && npx tsx scripts/verify/options-enabled-symbol-fields-1862.ts
```

No arguments, no environment variables, no Firestore access — the script
only exercises SDK surface + object shapes.

**Pass:** every check prints `OK` and the script ends with
`All checks passed.` (exit 0).

**Fail:** the offending line prints `FAIL` with expected vs actual; the
script ends with `N check(s) failed.` (exit 1).

## Setup / teardown

None — read-only, no side effects.

## What this does NOT cover

The type-level invariants (`optionsEnabled` present-only-when-true; patch
rejects `false`) — those live in
`tests/functions/options-enabled-symbols-1862.test.ts` and are enforced by
`npm run typecheck:tests` + `tsx --test`, not here. Whether any prod
`st-symbols` doc actually carries the flag — that is the sync script's
(#1865) verification surface.
