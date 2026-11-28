**Topic:** Watchlist management  
**Topic Slug:** watchlist-mgmt  
**Thread:** Add to Tracked  
**Thread Slug:** add-to-tracked  
**Issue:** #1772  
**Thread Parent:** #1345  
**Topic Parent:** #465  
**Domain:** WATCHLIST  
**Type:** TEST  
**Status:** Complete  
**Created:** 2026-11-28  
**Last Updated:** 2026-11-28  

# Test Plan — BE: Add to Tracked

## Scope

BE Blueprint: `promoteToTracked` callable + `callPartnerAddTrackedSymbol` transport + `StSymbol.promotion` schema + `processSymbolAdded` NEW-landing gate. Two tasks (callable, consumer gate).

## E2E User Journeys

- Filing an untracked symbol to PRIMARY (FE gesture) → `promoteToTracked` fires → pending doc exists (`enabled:false`, `promotion.status:'pending'`) → SA accepts → `partner-symbol-added` publish (manual harness publish or SA sandbox) → `processSymbolAdded` upgrades `enabled:true`, `promotion.status:'enrolled'`, **skips NEW landing** → overview + run triggered. Verify in Firestore: doc fields, NEW list untouched.
- Same flow for an SA-initiated add (publish with `source:'partner-universe'` or no pending marker) → **NEW landing still happens** — the regression path.

## Integration Tests

- **Callable ↔ Firestore:** dedupe read → pending write merge → `st-symbols` doc shape (fields, `createdAt` preserved on upgrade).
- **Callable ↔ SA transport:** `callPartnerAddTrackedSymbol` injected as dep — assert request shape `{symbol, source:'manual-add'}`; response mapping to `accepted`/`rejected`.
- **Consumer ↔ Firestore:** publish decode → `syncSymbolToSymbolData` mocked at dep seam → doc merge asserts + NEW-list write presence/absence per gate.
- **Callable ↔ partner infra:** `PartnerHttpError` → `partnerHttpErrorToCallableCode` code mapping (`unavailable`, `internal`, `invalid-argument`).

## Unit Tests

- **Validation:** non-object data, missing/non-string/non-ticker `symbol` → `invalid-argument` before any fetch (mirror the iv-metrics validation matrix).
- **Dedupe matrix:** `enabled:true` → `already-tracked` (no SA call); `promotion.status:'pending'` → `already-pending` (no SA call); `promotion.status:'rejected'` → retries (fresh `requestedAt`, `status:'pending'`).
- **Pending write payload:** `enabled:false`, `source:'manual-add'`, `promotion:{requestedAt,'pending'}` merged create-if-absent.
- **Reject path:** SA synchronous reject → `promotion.status:'rejected'` + `{status:'rejected', reason}` response.
- **Consumer gate:** pending marker present → `addSymbolToDefaultList` not invoked, other legs (enable merge, overview, run) invoked; marker absent → all four legs invoked (regression pin).
- **`promotion.status:'enrolled'` stamp** written on the consumer upgrade.

## Test Seams

- Highest: the callable handler (`handle`-style function with dep-injected `callPartnerAddTrackedSymbol` + Firestore, per the `ivMetricsProdDeps` pattern) — everything observable without emulators.
- Transport mocked at the dep/function seam (fetch-mock at `globalThis.fetch` where `iv-metrics-proxy.test.ts` precedent applies — pin URL, auth header presence, payload).
- Consumer at the publish boundary: feed `decodeSymbolAddedMessage`-valid payloads into the per-symbol path with Firestore + `syncSymbolToSymbolData` stubbed.

## Test data / fixtures

- Symbols: `ZZZT` (promote), `AAPL` (already-tracked fixture — `enabled:true`), `PEND` (pre-seeded pending), `RJCT` (pre-seeded rejected).
- Publish fixture: `{version:'v1', symbols:['ZZZT'], addedAtUTC:'2026-11-28T20:00:00Z', status:'ready', availableIntervals:['D','W','M'], source:'manual-add'}` + a `source:'partner-universe'` twin.

## Existing Test Coverage

- `iv-metrics-callables.test.ts` — the validation/dep/error-mapping matrix to mirror.
- `iv-metrics-proxy.test.ts` — fetch-mocked transport pins.
- `symbol-added` consumer specs (functions tests dir) — the regression floor for NEW-landing.

## Edge Cases

- Reject mid-flight (SA 4xx) → doc flips rejected, response honest.
- Transport error ≠ reject → callable error propagates as HttpsError, doc stays `pending` (retry possible on next filing).
- Publish for a symbol with `promotion.status:'rejected'` (SA published anyway) → still upgrades `enabled:true`, still skips NEW (marker present) — document the acceptance.
- Simultaneous double-call race → second call sees `pending` and dedupes; SA-side idempotency absorbs any residual double-call.

## Verify relay

- `cd functions && npm run test:tracked-symbols`
- `npm run test:sds` (consumer suite)
- `cd functions && npm run build`
