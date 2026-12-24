**Topic:** Watchlist management  
**Topic Slug:** watchlist-mgmt  
**Thread:** ETF List  
**Thread Slug:** etf-list  
**Issue:** #2079  
**Thread Parent:** #2077  
**Topic Parent:** #465  
**Domain:** WATCHLIST  
**Type:** TEST  
**Status:** Draft  
**Created:** 2026-12-23  
**Last Updated:** 2026-12-23  

# Test Plan — BE: ETF List seed script

## Scope

The `functions/scripts/seed-etf-list.ts` maintainer script — seed-data validation, uid resolution, doc shape, idempotent write.

## E2E User Journeys

- `--dry-run` → prints the resolved uid, the doc shape, group histogram, and the validation report; writes nothing.
- `--apply` → writes `st-symbol-lists/{uid}_ETFS`; read-back prints `symbols.length` and registry fields.
- `--apply` twice → second run merges cleanly — same doc id, no duplicate symbols, `createdAt` preserved, `updatedAt` refreshed.
- Firestore console → the doc renders under `st-symbol-lists` beside the other `{uid}_*` list docs; FE picks it up on next `watchLists$` emission.

## Integration Tests

- Live-write path: script → real `st-symbol-lists` doc → FE `watchLists$` emits it (manual, post-`--apply` verification on a running app).
- uid discovery against the real collection: resolves the same uid carried by `{uid}_PRIMARY`.

## Unit Tests

- Validation (pure, importable from the script or a small shared helper): rejects an unknown group tag; rejects an entry with no specific tag; rejects a `meta` key missing from `symbols[]`; dedupes + uppercases raw symbols.
- `resolveUserId`: prefers `--uid`; falls back to a discovered `userId`; throws when neither exists.

## Test Seams

- Validation functions are the unit seam — exported for spec-free node assert or a jest spec under `functions/`, whichever matches sibling-script conventions (most `functions/scripts` are assert-driven rather than jest specs — follow the nearest precedent).
- `--dry-run` is the integration seam — full doc construction without the write.

## Test data / fixtures

- The real ~90-symbol `ETF_SEED` array — the script asserts its own integrity on every run, so the fixture is the production data.
- Spot-check symbols: `SPY` (`broad-market`, `us-large`), `XLK` (`sector`, `technology`), `XME` (`industry`, `metals-mining`), `EWJ` (`country`, `japan`), `TLT` (`bond`, `long-treasury`).

## Existing Test Coverage

- None — new script. `functions/scripts/` siblings establish the pattern (self-validating scripts + manual verify); `shared/st-collections.spec.ts` pins collection constants if the script imports them.

## Edge Cases

- `--uid` given → skip discovery entirely.
- No `userId`-carrying docs found → hard error, no write.
- Doc already exists → merge only `symbols`/`meta`/`updatedAt` (+def fields); never clobber `createdAt`.
- Empty `ETF_SEED` → validation fails loudly (guards a botched edit).
- Duplicate/lowercase seed entries → normalized before write.

## Verify relay

- `npx tsx functions/scripts/seed-etf-list.ts --dry-run`
- `npx tsx functions/scripts/seed-etf-list.ts --apply` (deliberate prod write — verify the resolved uid in the output before accepting the write)
- Read-back in console or a follow-up `get()`.
