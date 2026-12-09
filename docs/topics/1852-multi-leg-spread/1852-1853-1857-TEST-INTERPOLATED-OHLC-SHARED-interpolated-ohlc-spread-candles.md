**Topic:** Interpolated OHLC Options  
**Topic Slug:** interpolated-ohlc  
**Thread:** Spread Candles  
**Thread Slug:** spread-candles  
**Issue:** #1857  
**Thread Parent:** #1853  
**Topic Parent:** #1852  
**Domain:** MULTI-LEG-SPREAD  
**Type:** TEST  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# Test Plan — SHARED: Spread entries, batch types, and normalization

## Scope

`shared/options-contract-contracts.ts` (`PlottedEntry` union, `PlottedSeriesResponse`), `shared/spread-contracts.ts` (OHLC/envelope/batch types, dead-type deletions), `shared/spread-definition.utils.ts` (leg→definition, classify, record key, label, normalize). Pure types + pure functions — the highest-value coverage is the utils' truth tables.

## E2E User Journeys

None — shared has no user surface; FE/BE plans cover journeys.

## Integration Tests

- Type-compat compile check: `PartnerHistoricalOptionsContractV2Response` assigns into `PlottedSeriesResponse` (guards against downstream drift); a normalized batch item assigns cleanly.
- `isSpreadEntry` narrows both union arms (compile + one runtime assert).

## Unit Tests

**`classifySpreadType`** — the truth table:

- 2 legs same type+exp, different strikes → `vertical`
- 2 legs call+put, same strike+exp, same direction → `straddle`
- 2 legs call+put, different strikes, same exp+direction → `strangle`
- 4 legs: 2 calls + 2 puts, same exp → `iron_condor`
- rejects: 1 leg, 3 legs, mixed expirations, mismatched directions, ≥5 legs, unrecognized arrangements → `null`
- Assert against SA's documented validation rules, not invented ones — each case cites the SA leg rule it mirrors.

**`positionLegsToSpread`** — option legs map `optionType/strike/expiration` verbatim + `side`→`direction`; 0-option-legs and stock-leg sets reject with named reasons.

**`spreadRecordKey`** — deterministic across leg order (canonical sort), differs on any leg field change (side, strike, exp, type), stable across calls.

**`spreadLabel`** — `'2026-06-01 QQQ-CDS'` format; missing templateId degrades sanely.

**`spreadResultToPlottedData`** — `mark`→`mark` string passthrough (SA emits string marks — no conversion), `open`/`high`/`low` string passthrough (absent → absent, not zeroed), greeks string passthrough, `iv`/`volume`/`openInterest` absent on output, `ohlcMethod`/`ohlcDisclaimer`/`contractLength` passthrough; `legs`/`gaps`/`spreadType`/`debitOrCredit` fields do NOT leak into the series rows.

## Test Seams

Pure functions — no mocking, no Firestore, no DI. The classification truth table and normalization mapper are the only seams that matter; both fully deterministic.

## Test data / fixtures

Concrete leg sets: `QQQ` vertical `C 710/C 720 exp 2026-10-16`; straddle `C/P 710`; iron condor `C 700/705 + P 695/690`; rejects (1 leg, 3 legs, mixed exp, stock leg). Fixture batch item (SA-verified wire — string marks, no `legs` in batch items): `{index: 0, ok: true, spreadType:'vertical', symbol:'QQQ', debitOrCredit:'debit', series:[{date:'2026-06-01', mark:'-1.24', open:'-1.30', high:'-1.10', low:'-1.45', delta:'-0.31', gamma:'0.02', ...}], gaps:[], startDate, endDate, ohlcMethod:'interpolated', ohlcDisclaimer:'...', contractLength:'6M'}` — negative mark/OHLC strings included deliberately.

## Existing Test Coverage

None for the new helpers (new module). `options-replay-contracts` has no specs today; this module starts the convention for shared spread utils — keep it dense since it's the only guard on the leg→definition contract BE/FE both trust.

## Edge Cases

- Leg order permutations on every classification case (key + classify must be order-insensitive where SA allows).
- `price`/greeks of `0` and negatives — must survive `String()` conversion.
- OHLC present on some observations only — per-observation passthrough.
- Duplicate legs / degenerate inputs — classified `null`, never thrown.
- `entryDate`/`startDate`/`endDate` optional propagation into the definition.

## Verify relay

`npm run build:shared` + `npx jest shared` (or the new spec path) + `cd functions && npx tsc --noEmit` for cross-side type compat.
