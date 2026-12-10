# Verify guide — #1887: `getSpreadTimeSeriesBatch` callable + batch proxy + run-infra deletion

**Task:** #1887 — BE: PartnerEndpointPath + callPartnerSpreadTimeSeriesBatch proxy caller
**Topic:** #1852 (Interpolated OHLC Options) · **Thread:** #1853 · **Blueprint:** #1883

## Script

`multi-leg-spread-1887-callable.ts` — two legs:

| Leg | Env | What it proves |
|---|---|---|
| 1 — offline seam | none | fetch-stubbed transport: POST hits `…/partnerSpreadTimeSeriesBatch`, verb + JSON + Bearer headers, body verbatim, response passthrough. Handler boundary via stub deps: 200 accepted / 201 `invalid-argument` with zero upstream calls, empty + unclassifiable-member rejects. Deletion greps: index exports swapped, `spread-run-*` files + importers gone, rules matches gone. FAIL-loud self-test. |
| 2 — live SA batch | ADC + SA transport | Real `callPartnerSpreadTimeSeriesBatch` against prod SA: 2-definition batch (QQQ 710/720 call verticals exp 2026-10-16, debit + credit directions — corpus-verified contracts) → `ok:true`, `total:2`, `succeeded+failed==total`, indexed `results[]`, string-mark series. Then a mixed batch (good member + `ZZZZZ9` nonsense symbol) → per-item `ok:false` while the good member succeeds — the verbatim mixed-result contract the FE relies on. |

## Usage

```powershell
# From functions/
npx tsx scripts/verify/multi-leg-spread-1887-callable.ts
SKIP_LIVE=true npx tsx scripts/verify/multi-leg-spread-1887-callable.ts   # offline leg only
```

Leg 2 needs ADC + SA transport env (`PARTNER_AUDIENCE`, `PARTNER_CALLER_SA`, or impersonation/ADC — same requirements as `options-enabled-sync-fromsa-1867.ts`). Both POSTs are read-only — the endpoint computes, nothing persists.

## Expected output

Every check prints `OK`, ends `ALL CHECKS OK`, exit 0. A `FAIL` line prints the leg name + detail and exits 1.
