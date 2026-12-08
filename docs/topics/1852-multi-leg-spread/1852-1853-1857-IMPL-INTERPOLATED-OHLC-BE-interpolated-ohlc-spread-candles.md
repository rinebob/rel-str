**Topic:** Interpolated OHLC Options  
**Topic Slug:** interpolated-ohlc  
**Thread:** Spread Candles  
**Thread Slug:** spread-candles  
**Issue:** #1857  
**Thread Parent:** #1853  
**Topic Parent:** #1852  
**Domain:** MULTI-LEG-SPREAD  
**Type:** IMPL  
**Status:** Draft  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# Implementation Plan — BE: Spread time-series batch callable + run-infra deletion

## Architecture overview

One new passthrough callable `getSpreadTimeSeriesBatch` posts `SpreadDefinition[]` to SA's `partnerSpreadTimeSeriesBatch` and returns the per-item response verbatim — the exact pattern `getHistoricalOptionsContract` already follows (callable → proxy → `partner-infrastructure` idToken + `fetchWithRetry`). Simultaneously the entire spread run infrastructure is deleted: the orchestrator, Cloud Task worker, run model, run service callable, and the Firestore `spread-runs`/`spread-lists` rules. The single-spread proxy call dies with them — only the batch path remains.

## Boundary

**In scope:** `functions/src/types/partner.ts` (endpoint enum), `functions/src/spread-proxy.ts` (batch caller), `functions/src/options-contract.callables.ts` or a sibling `spread.callables.ts` (the callable), `functions/src/index.ts` (exports), `firestore.rules` (two match blocks), dead file deletions.

**NOT in scope:** any FE code, shared type definitions (SHARED blueprint owns `SpreadTimeSeriesBatch*` shapes — BE imports them), Firestore data migration (no docs to preserve — run/job/list docs are abandoned), SA-side changes.

## Files

```
functions/src/types/partner.ts          — modified: PartnerEndpointPath += SPREAD_TIME_SERIES_BATCH
functions/src/spread-proxy.ts           — modified: callPartnerSpreadTimeSeries → callPartnerSpreadTimeSeriesBatch (single-spread caller deleted with the worker)
functions/src/spread.callables.ts       — NEW: getSpreadTimeSeriesBatch onCall (or fold into options-contract.callables.ts — same pattern)
functions/src/index.ts                  — modified: export getSpreadTimeSeriesBatch; remove run exports
functions/src/spread-run-orchestrator.ts — DELETED
functions/src/spread-run-worker.ts      — DELETED
functions/src/spread-run-model.ts       — DELETED
functions/src/*.spec.ts                 — NEW/updated callable spec
firestore.rules                         — modified: delete `match /spread-runs/{runId}` and `match /spread-lists/{listId}` blocks (+ any spread-jobs sub-match)
firestore.indexes.json                  — verify: remove any spread-runs/spread-lists indexes
```

## Modules

### 1. `functions/src/types/partner.ts` — `PartnerEndpointPath` (modified)

```ts
SPREAD_TIME_SERIES_BATCH = 'partnerSpreadTimeSeriesBatch',
```

### 2. `functions/src/spread-proxy.ts` — `callPartnerSpreadTimeSeriesBatch` (modified)

Replace `callPartnerSpreadTimeSeries` — same `generateIdTokenWithEmail` + `fetchWithRetry` skeleton, `POST` to `${PARTNER_AUDIENCE}/partnerSpreadTimeSeriesBatch`, body `JSON.stringify(req)` where `req: SpreadTimeSeriesBatchRequest` with null-stripped optionals (same cleaning loop). Returns `SpreadTimeSeriesBatchResponse`; `!resp.ok` → `PartnerHttpError(errorText, resp.status)` unchanged. Keep per-call logging identical in spirit (`spread-count`, `succeeded`, `failed`).

### 3. `functions/src/spread.callables.ts` — `getSpreadTimeSeriesBatch` (new)

```ts
export const getSpreadTimeSeriesBatch = onCall(
  { region: 'us-central1', cors: ST_ALLOWED_ORIGINS },
  async (req): Promise<SpreadTimeSeriesBatchResponse> => {
    const { spreads, startDate, endDate } = (req.data || {}) as SpreadTimeSeriesBatchRequest;
    // validate: non-empty array, ≤200, each {spreadType ∈ 4 named, symbol, legs[] ≥2}
    // → callPartnerSpreadTimeSeriesBatch → return verbatim
    // PartnerHttpError → partnerHttpErrorToCallableCode + HttpsError (catalog pattern)
  },
);
```

Validation is shape-level only (array bounds, required fields present, named spreadType) — **not** leg semantics; SA's per-item results carry real rejections. Enforce the ≤200 ceiling with `invalid-argument` so a bad chunk can't reach SA.

### 4. `functions/src/index.ts` + deletions

- Export `getSpreadTimeSeriesBatch`; remove all exports for `spread-run-orchestrator`, `spread-run-worker`, `spread-run-model` (and any `submitSpreadRun`/run-status callables + the `spreadRunWorker` Cloud Tasks queue registration — find every export line referencing the deleted trio).
- Delete the three run files + their specs.
- `firestore.rules` — delete the `match /spread-runs/{runId}` block (~line 184) and `match /spread-lists/{listId}` (~line 196), including nested `jobs`/subcollection matches inside them.
- `firestore.indexes.json` — remove any indexes on `spread-runs`/`spread-lists`/jobs (verify presence first — there may be none).

## Contracts

`getSpreadTimeSeriesBatch` wire shape = `SpreadTimeSeriesBatchRequest` → `SpreadTimeSeriesBatchResponse` verbatim (SHARED blueprint). No Firestore doc shapes — the callable is stateless.

## Decisions

- **Stateless passthrough, no caching** — mirrors `getHistoricalOptionsContract`; SA recomputes per call (Phase 4 caching is SA-side).
- **Chunking stays frontend** — over BE-side fan-out: one callable invocation per ≤200-batch keeps the callable trivial and lets `plottedLoadProgress` reflect real per-batch completion.
- **Whole run infra deleted rather than disabled** — the sync batch path fully replaces it; no orphan queues/collections.
- **`callPartnerSpreadTimeSeries` (single) deleted** — its only caller was the worker; nothing else references it.

## Sequence / phases

1. Endpoint enum + proxy batch caller + shared types (SHARED done or in parallel).
2. Callable + index export + spec.
3. Deletions: run trio, index exports, rules blocks, indexes.
4. `cd functions && npm run build` + `npx jest`.

## Prior art / regression

- `options-contract.callables.ts` — callable pattern, `ST_ALLOWED_ORIGINS` cors, `PartnerHttpError`→`HttpsError` mapping (`queryContractAvailability`/`getHistoricalOptionsChain` show the exact idiom).
- `options-contract-proxy.ts` — proxy transport pattern.
- Rules deletion must not touch adjacent match blocks — diff review carefully.

## Verify relay

- `cd functions && npm run build` clean.
- `cd functions && npx jest` — callable spec green + no dangling imports of deleted modules.
- `npx tsc --noEmit` on repo root + functions to catch external references.
- Manual (post-deploy, optional): curl-shaped callable invocation against emulator or staging SA.

## Risks / open seams

- **External references to deleted files** — `spread-run-*` files may be imported by specs, scripts, or firebase.json queue config; `tsc --noEmit` + a repo-wide grep for `spread-run|spreadRun|submitSpreadRun` before declaring deletion done.
- **firestore.indexes.json** — unknown whether spread indexes exist; deleting none is fine, missing existing ones is a deploy regression.
- **SA batch deployment** — discovery doc says live 2026-12-05; if staging diverges, the callable is correct but requests will 404/400 — verify against SA health before blaming rel-str code.
