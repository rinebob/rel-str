**Topic:** Interpolated OHLC Options  
**Topic Slug:** interpolated-ohlc  
**Thread:** Spread Candles  
**Thread Slug:** spread-candles  
**Issue:** #1883  
**Thread Parent:** #1853  
**Topic Parent:** #1852  
**Task:** #1887  
**Domain:** MULTI-LEG-SPREAD  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-09  
**Last Updated:** 2026-12-09  

# Code Review — Task #1887: BE PartnerEndpointPath + callPartnerSpreadTimeSeriesBatch + run-infra deletion

## Verdict: PASS

Zero critical, zero major, zero minor open. One minor fixed in review (PartnerHttpError message suffix), one nit fixed (type-erased fixture). Axes run in-context (sub-agents unavailable).

## Axes

### Standards

- `spread.callables.ts` (135 lines) mirrors `iv-metrics.callables.ts` verbatim — deps-injected handler, `invalid()`/`mapPartnerError`/`TICKER_RE` from `partner-callable-shared`, `ST_ALLOWED_ORIGINS` cors, onCall wrapper thin. ✓
- `spread-proxy.ts` (44 lines) is a field-for-field port of the deleted single-spread caller — same `generateIdTokenWithEmail` + `fetchWithRetry` skeleton, null-stripping body loop, `PartnerHttpError` on `!ok`. ✓
- Validation is shape-level per IMPL §3: array bounds (1..200), named `spreadType` (four shapes, `custom` explicitly rejected), ticker-shaped `symbol`, `legs[]` ≥2 with per-leg field shapes (optionType ∈ call|put, finite strike, YYYY-MM-DD expiration, direction ∈ long|short), optional startDate/endDate shape-checked. No leg semantics (per-item SA rejections carry those). ✓
- Deletion is clean: `git rm` ×3, index.ts exports swapped, rules blocks removed with adjacent blocks untouched (diff verified), zero dangling imports repo-wide, `firestore.indexes.json` had no spread indexes, `st-run-jobs-ttl.ts` only mentions spread-runs in an explanatory comment (correctly untouched — the path classifier still rejects them). ✓
- External SDK contract verified for real: live POST against prod SA succeeded (2-definition batch, succeeded:2). ✓
- `tests/functions/*.test.ts` (node:test + `tsx --test`) is the real BE convention — IMPL's "functions/src/*.spec.ts" was a drafting assumption; no spec.ts files exist under functions/. Named script `test:spread` added (the old `spread-proxy.test.ts` had no runner — was orphaned). ✓

### Spec

| AC | Status |
|---|---|
| `PartnerEndpointPath.SPREAD_TIME_SERIES_BATCH = 'partnerSpreadTimeSeriesBatch'` | met — also deleted `SPREAD_TIME_SERIES` (only consumer was the deleted single-spread caller) |
| `callPartnerSpreadTimeSeriesBatch` POST/idToken/fetchWithRetry/null-stripped/`PartnerHttpError`/`SpreadBatchResponse` | met — transport proven fetch-stubbed AND live |
| Single-spread caller + run worker deleted | met — exceeded: orchestrator + model + index exports + rules blocks also deleted per IMPL §4 |
| Proxy logging mirrors convention | met — spreads in, succeeded/failed out |
| Callable validation (IMPL §3, TEST-BE matrix) | met — 21 reject cases + 200/201 boundary + passthrough + mixed-results verbatim + error mapping |

Deviations (same amendment convention as #1885/#1886):
- Shared types are `SpreadBatchRequest`/`SpreadBatchResponse` — the AC text's `SpreadTimeSeriesBatchResponse` was pre-blueprint naming.
- Env vars renamed `PARTNER_SPREAD_TIME_SERIES_BATCH_{URL,AUDIENCE}` (old names would have pointed at the single-spread endpoint).
- `Symbol` field validation adds `TICKER_RE` check — shape-level, consistent with `partner-callable-shared` convention.
- FIXED IN REVIEW: TEST-BE's "status code + partnerCode suffix (catalog pattern)" — handler originally delegated the whole catch to `mapPartnerError`, which maps the code but drops the `partner {status} code={partnerCode}:` message prefix. Now an explicit `PartnerHttpError` branch mirrors `options-contract.callables.ts` exactly; non-partner errors still flow through `mapPartnerError` → `internal`. Spec asserts `/partner 502 code=INTERNAL_ERROR: boom/`.

### Thermo-nuclear

- No state, no Firestore surface, no caching — callable is a pure passthrough; statelessness is correct (SA recomputes per call; Phase-4 caching is SA-side).
- `data as unknown as SpreadBatchRequest` cast after validation is the standard wire-seam; chosen deliberately over field-by-field narrowing to preserve verbatim passthrough (unknown extra fields ride through rather than being silently dropped).
- FIXED IN REVIEW (nit): `debitOrCredit: 'debit' as never` type-erased fixture in the verify script → `DebitOrCredit.DEBIT`.
- Dr. Reed lens: deleting the whole run path rather than leaving a zombie toggle is the right call — no dead-state ambiguity. One deploy-side note: GCP may retain the old `spreadRunWorker` Cloud Tasks queue empty after deploy; harmless, optional console cleanup.
- KNOWN WINDOW (not a finding — blueprint-sanctioned): FE still calls `submitSpreadRun` until #1890–#1893 land; the deployed callable disappears on this commit, so the legacy spread-viewer submit path 404s in the interim. FE task removes it next.

## Test results

- `tests/functions/spread-callables-1887.test.ts` — 27/27 (validation matrix, boundary, forwarding, mixed verbatim, error mapping incl. suffix assertion)
- `tests/functions/spread-proxy.test.ts` — 4/4 (URL/verb/headers/body, null-stripping, PartnerHttpError, verbatim response)
- `tests/functions/run-jobs-ttl-1010.test.ts` — 16/16 (path classifier still rejects spread-runs jobs)
- `npx tsc --noEmit` clean (functions + root); `npm run build` clean (2.2mb bundle)
- `scripts/verify/multi-leg-spread-1887-callable.ts` — **ALL CHECKS OK incl. live leg**: 2-definition batch `ok:true total:2 succeeded:2`; nonsense-symbol member → per-item `ok:false`, sibling succeeds

## Findings

None open. Foreign hunks flagged for ship staging: `functions/scripts/verify/{README.md,run-all.ts}` carry #1909-session rows alongside the #1887 entries; the 3 run-file deletions are already staged in the index.
