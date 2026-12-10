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

# Test Plan — BE: Spread time-series batch callable + run-infra deletion

## Scope

`getSpreadTimeSeriesBatch` callable + `callPartnerSpreadTimeSeriesBatch` proxy + `PartnerEndpointPath` enum + deletions (run trio, index exports, rules blocks). Mirror the existing callable spec conventions.

## E2E User Journeys

None on BE alone — FE plan covers the chart journey. Manual post-deploy smoke: invoke the callable with a 2-definition batch, confirm per-item results.

## Integration Tests

- Callable → proxy seam: mock `callPartnerSpreadTimeSeriesBatch`, assert the request body reaches SA-shaped `{spreads, startDate?, endDate?}` and the response returns verbatim.
- Proxy → SA seam (unit): `fetchWithRetry` mocked — URL resolves to `.../partnerSpreadTimeSeriesBatch`, Authorization header present, body is the cleaned request.

## Unit Tests

**Callable validation:**

- `spreads` missing/empty → error thrown (mirrors existing callables' bare `throw new Error` or `invalid-argument` — match the file's convention)
- `spreads.length > 200` → `invalid-argument` before any upstream call
- Malformed member (missing `spreadType`/`symbol`/`legs`, legs < 2) → rejected without upstream call
- `startDate`/`endDate` pass through when present
- 201 vs 200 boundary

**Result mapping:**

- Mixed success/failure `results[]` returns verbatim (no swallowing, no reordering)
- `PartnerHttpError` → `HttpsError` with upstream status code + `partnerCode` suffix (catalog pattern)
- Non-Partner error propagates

**Deletion regression:**

- Repo grep: zero imports of `spread-run-orchestrator|spread-run-worker|spread-run-model|submitSpreadRun|spreadRunWorker` outside deleted files
- `functions/src/index.ts` exports still compile; `npm run build` clean
- `firestore.rules` — no `spread-runs`/`spread-lists` match blocks remain; adjacent rules untouched

## Test Seams

- Callable body (mocked proxy) — highest seam, mirrors `options-contract` callable specs.
- Proxy transport (mocked `fetchWithRetry`/`generateIdTokenWithEmail`) — mirrors `options-contract-proxy` spec conventions if they exist; otherwise add lightweight coverage.

## Test data / fixtures

Request: `{spreads: [{spreadType:'vertical', symbol:'QQQ', legs:[{optionType:'C',strike:710,expiration:'2026-10-16',direction:'long'},{optionType:'C',strike:720,expiration:'2026-10-16',direction:'short'}], entryDate:'2026-06-01'}]}` — real QQQ contract legs consistent with corpus ids (`QQQ261016C00710000`). Response fixture: `{ok:true, total:1, succeeded:1, failed:0, results:[{index:0, ok:true, ...spreadResponse}]}` + a mixed `{index:1, ok:false, error:'...'}` failure item.

## Existing Test Coverage

`options-contract.callables` specs (proxy-mocked request/response mapping) are the template. Existing `spread-run-*` specs are DELETED with the code — no migration needed.

## Edge Cases

- Exactly 200 / 201 boundary.
- Empty `results` on `ok:false` batch — propagates.
- SA 4xx/5xx — `PartnerHttpError` mapping preserved.
- Concurrent calls — stateless, nothing shared.
- Definition with `entryDate`/`startDate`/`endDate` optional fields — strip nulls (proxy cleaning loop), don't fabricate.

## Verify relay

`cd functions && npm run build` + `cd functions && npx jest` + `npx tsc --noEmit`. Deploy smoke optional.
