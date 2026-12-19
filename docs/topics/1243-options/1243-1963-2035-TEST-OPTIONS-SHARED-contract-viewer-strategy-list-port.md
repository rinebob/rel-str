**Topic:** Option Contract Time-Series Viewer  
**Topic Slug:** option-contract-viewer  
**Thread:** Strategy List Option Chart Port  
**Thread Slug:** option-chart-strategy-lists  
**Issue:** #2035  
**Thread Parent:** #1963  
**Topic Parent:** #1243  
**Domain:** OPTIONS  
**Type:** TEST  
**Status:** Complete  
**Created:** 2026-12-18  
**Last Updated:** 2026-12-18  

# Test Plan — SHARED: Minted-position leg type

## Scope

SH-1 — `MintedOptionLeg` union member, `PositionLeg` widen, `isMintedOptionLeg` guard, and regression-proofing that pick-doc leg behavior is identical before and after the widen.

## E2E User Journeys

None — type-level area; user-visible behavior is covered by TEST-FE.

## Integration Tests

- `positionLegsToSpread` on a minted leg set classifies identically to the equivalent pick-doc leg set (same legs → same `SpreadType`, same `SpreadDefinition.legs`).
- `parseOccContractId` round-trip on minted `contractId` values.

## Unit Tests

- `isMintedOptionLeg` — true for minted legs, false for `PositionOptionLeg`/`PositionStockLeg`; narrows `PositionLeg` correctly.
- `MintedOptionLeg` — `kind:'option'` + `minted:true` satisfies every helper's field reads (`kind`, `contractId`, `side`, `strike`, `expiration`).
- `legsSignature`/`rowEmitKey`-equivalent key on minted legs — deterministic, order-independent.
- Union regression: existing `positionLegsToSpread`/`classifySpreadType`/`spreadRecordKey` specs stay green unmodified on pick-doc fixtures.

## Test Seams

- Highest: `shared/options-replay-contracts.spec.ts` — pure type/guard asserts, no fixtures needed beyond literals.
- `shared/spread-definition.utils.spec.ts` — minted-leg legs through the classifier.

## Test data / fixtures

- Minted 1-leg: `{kind:'option', minted:true, contractId:'QQQ261016C00710000', optionType:'CALL', side:LONG, strike:710, expiration:'2026-10-16', openDate:'2026-03-24'}`
- Minted 2-leg CDS: long `QQQ261016C00710000` + short `QQQ261016C00750000`, same open/expiration.
- Minted closed leg: same + `closeDate:'2026-08-03'`, `outcome:'EXPIRED_WORTHLESS'`.
- Equivalent pick-doc `PositionOptionLeg` fixtures (existing spec fixtures) for the parity asserts.

## Existing Test Coverage

- `spread-definition.utils.spec.ts` — 27 specs covering classify/positionLegsToSpread/recordKey/label on pick-doc legs; minted specs append beside them.
- `options-replay-contracts.spec.ts` — v1→v2 narrowing + union guards.

## Edge Cases

- Minted leg with `quantity>1` — spread emission ignores quantity (per-unit series), assert it doesn't break classification.
- Missing `closeDate`/`outcome` on open positions — optional fields absent.
- Minted leg with a `contractId` that doesn't parse → `non-classifiable` reject (same as pick-doc path).

## Verify relay

- `npx jest shared/options-replay-contracts shared/spread-definition --coverage=false`
- `npx tsc --noEmit`
