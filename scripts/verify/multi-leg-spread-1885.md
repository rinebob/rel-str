# Task #1885 — SHARED spread batch + plotted-entry contracts

**Topic:** #1852 (Interpolated OHLC Options) · **Thread:** #1853 (Spread Candles)

## What it verifies

Offline structural pin of the shared types the spread-candles pipeline consumes,
through the real tsconfig aliases (`@spread/contracts`, `@options-contract/contracts`):

- `SpreadObservation` wire shape — `mark`/`bid`/`ask`/greeks as strings,
  all-or-nothing interpolated `open`/`high`/`low`, legacy numeric `price` absent
- `SpreadBatchRequest`/`SpreadBatchResponse` — per-item `{index, ok}` results,
  success items carry `SpreadOhlcEnvelope` but **no `legs`** (SA omits them in
  batch mode), failure items carry `error` + `SpreadErrorCode`
- `SpreadTimeSeriesResponse` — single-spread response keeps `legs` + envelope
- `PlottedEntry` union — `isSpreadEntry` discriminates spread vs contract
  entries; `PlottedSpreadPayload` carries `{symbol, expiration, spreadType,
  legs, label}`
- `PlottedSeriesResponse` — `PartnerHistoricalOptionsContractV2Response` is
  assignable (the normalize-at-insert target for both branches)

Shapes verified against `av-proxy-api/functions/src/v2/partner/
spread-request.types.ts` + `spread-time-series-batch-partner.ts` (2026-12-08).

## Run

```powershell
npx tsx scripts/verify/multi-leg-spread-1885-contracts.ts
```

No credentials, no Firestore — pure types + structural checks. Registered in
`run-all.ts`. Companion spec: `shared/spread-contracts.spec.ts` (jest, in suite).
