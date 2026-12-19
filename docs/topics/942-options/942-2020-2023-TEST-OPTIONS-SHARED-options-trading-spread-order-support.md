**Topic:** Options Trading Support  
**Topic Slug:** options-trading-support  
**Thread:** Option spread orders  
**Thread Slug:** option-spread-orders  
**Issue:** #2023  
**Thread Parent:** #2020  
**Topic Parent:** #942  
**Domain:** OPTIONS  
**Type:** TEST  
**Status:** Complete  
**Created:** 2026-12-17  
**Last Updated:** 2026-12-19  

# Test Plan — SHARED: Live leg resolution

## Scope

`shared/option-live-resolution.ts` orchestrator + the
`signal-expression-fill` re-point — tasks S1–S2.

## E2E User Journeys

- None — pure shared module; the journey lands in the FE test plan.

## Integration Tests

- `signal-expression-fill` suite stays green through the shared impl —
  the re-point is the integration proof (no behavior change expected on
  existing recorded-fixture legs).

## Unit Tests

`resolveOptionLegLive` with stub fetchers — assert, not just call:

- nearest-DTE expiration ordering: picks the closest positive DTE;
  tie → larger DTE; only top-`MAX_EXPIRATIONS` expirations fetched.
- instrument→candidate mapping: strike/mark/delta parse; rows missing
  `contractID`, expiration, strike, or delta are excluded.
- `resolved` carries `contractId`, `optionId`, `strike`, `expiration`,
  `mark`, `delta`; `optionId` comes from the instrument row, not the
  OCC string. `optionId` is required by construction — an id-less
  instrument can't carry a quote, so it never becomes a candidate.
- `no_contract` for: empty expiration list, zero candidates, select
  returns null, all deltas unparseable.
- put legs: negative target deltas select by signed value (SA parity).
- two-leg resolution never reuses one contract for both legs.

## Test Seams

- Highest: orchestrator + stub fetchers (no transport, no Firestore).
- Lower: `selectContractAtCoordinate` already covered in
  `options-common.spec.ts` — don't re-cover.

## Test data / fixtures

- Reuse the `signal-expression-fill.test.ts` recorded live-chain fixture
  (expirations/instruments/quotes payload blocks already in-repo).
- CDS example leg set: `{type:'call', targetDelta:0.50, dte:30}` long +
  `{type:'call', targetDelta:0.40, dte:30}` short against the fixture chain.

## Existing Test Coverage

- `shared/options-common.spec.ts` covers the coordinate select.
- `signal-expression-fill.test.ts` covers fill-pass guards (mark-required
  stays caller-side — assert it still rejects mark-less resolutions).

## Edge Cases

- malformed `marketDate` → throw (SA parity).
- instrument id missing → row excluded upstream (id-less instruments
  can't carry a quote); `optionId` is therefore always present on a
  resolved leg — no absent-optionId edge exists.
- quote map missing an instrument's id → mark/delta absent → row
  excluded by unparseable-delta rule.

## Verify relay

- `npx jest shared/option-live-resolution.spec.ts`
- `npm run test:sds` — signal-expression-fill regression green.
