# Task #1886 — SHARED: spread-definition.utils (legs→definition, classify, record key, label, normalize)

**Script:** `multi-leg-spread-1886-utils.ts`
**Run:** `npx tsx scripts/verify/multi-leg-spread-1886-utils.ts` (from repo root)
**Env:** none — pure-function checks, fully offline.

## What it verifies

| Leg | Checks |
|---|---|
| 1 — module surface | all five helpers exist on the module |
| 2 — `classifySpreadType` truth table | the four named shapes per SA's validation table + direction rejects (same-direction vertical, mixed-direction straddle), mixed-expiration, wrong leg counts |
| 3 — `positionLegsToSpread` | verbatim leg mapping (optionType from OCC contractId, side→direction) + named rejections (`no-option-legs`, `contains-stock-leg`, `non-classifiable`) |
| 4 — `spreadRecordKey` | order-independence + mutation sensitivity |
| 5 — `spreadResultToPlottedData` | envelope/identity passthrough, negative & zero string marks survive, absent fields stay absent, no batch/meta leakage |
| 6 — `spreadLabel` | `{date} {templateId}` format + degrade on missing parts |

## Pass / fail

- **Pass:** every leg prints `OK`, ends `ALL CHECKS OK`, exit 0.
- **Fail:** any `FAIL` line with the offending case; exit 1. The SA-rules legs mirror `av-proxy-api` `spread-time-series-discovery.md` §Validation Rules — a fail there means classify drifted from SA's table.
