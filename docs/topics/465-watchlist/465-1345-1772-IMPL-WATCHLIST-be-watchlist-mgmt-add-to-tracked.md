**Topic:** Watchlist management  
**Topic Slug:** watchlist-mgmt  
**Thread:** Add to Tracked  
**Thread Slug:** add-to-tracked  
**Issue:** #1772  
**Thread Parent:** #1345  
**Topic Parent:** #465  
**Domain:** WATCHLIST  
**Type:** IMPL  
**Status:** Complete  
**Created:** 2026-11-28  
**Last Updated:** 2026-11-28  

# Implementation Plan — BE: Add to Tracked

## Architecture overview

Two pieces of backend work:

1. **`promoteToTracked` callable** — the ST-side entry to SA enrollment. On invocation it (a) reads `st-symbols/{SYM}` to dedupe (already-tracked / already-pending → early return), (b) writes the pending record (`enabled:false`, `source:'manual-add'`, `promotion:{requestedAt,status:'pending'}` — deleting any stale `rejectReason`), (c) calls the SA add endpoint through the existing partner proxy infrastructure (OIDC `generateIdTokenWithEmail` + `fetchWithRetry` + `PartnerHttpError` mapping), and (d) returns a synchronous result `{status}` to the caller — `accepted`, `already-pending`, `already-tracked`, or `rejected` (pending doc flipped to `status:'rejected'` on a synchronous SA reject).

2. **NEW-landing gate in `processSymbolAdded`** — when the `partner-symbol-added` publish lands for a manually promoted symbol, skip `addSymbolToDefaultList`: the user already filed it. The gate keys on **marker presence** (`existingData.promotion != null` on the pre-merge doc read — any `promotion.status`, since rejected/enrolled markers equally mean the user filed the symbol), not the publish's `source` — `normalizeSource` maps any non-`'partner-universe'`/missing source to `MANUAL_ADD`, so source alone would wrongly suppress NEW-landing for SA-initiated adds that arrive sourceless. On the upgrade merge the consumer stamps `promotion.status:'enrolled'` (requestedAt carried, stale rejectReason dropped via delete sentinel). The invariant is ALSO enforced at the write leg — `addSymbolToDefaultList` re-reads the doc and skips when a marker is present — closing the promote-publish race window and covering non-consumer callers (replay tooling).

Everything after the publish — `syncSymbolToSymbolData`, `st-symbols` enable merge, overview, single-symbol run — is unchanged.

## Boundary

**This area covers:** the `promoteToTracked` callable + SA transport caller, the `st-symbols` pending-record contract, the `processSymbolAdded` NEW-landing gate, and the `StSymbol` schema addition (`promotion` field). BE specs under `tests/functions/`.

**NOT scope:** anything FE (the `toggleSymbolInList` sidecar, chip unhide, session marker — FE Blueprint), the SA endpoint itself (partner deliverable — contract in `docs/dev-notes/SA-REQUEST-add-to-tracked-endpoint.md`), a remove/demote endpoint (future ask), bulk enrollment, and any change to `partnerListTrackedSymbolsV2` reading.

**Cross-area handoff:** the callable contract (`{symbol}` → `{status}`) is consumed by the FE Blueprint's `promoteToTracked$`; the `promotion` doc shape is the FE-visible pending state (FE reads it only via its own session marker — no FE Firestore read).

## Files

```
functions/src/tracked-symbols-proxy.ts                — NEW: callPartnerAddTrackedSymbol transport (partner-proxy conventions)
functions/src/tracked-symbols.callables.ts            — NEW: promoteToTracked onCall handler
functions/src/common/st-collections.ts                — modified: StSymbol += promotion field; StSymbolPromotion type
functions/src/symbol-data-sync/symbol-data-symbol-added.ts — modified: NEW-landing gate on the pending marker
functions/src/types/partner.ts                        — modified: PartnerEndpointPath += partnerAddTrackedSymbol (name TBC w/ SA)
functions/src/index.ts                                — modified: export promoteToTracked
tests/functions/tracked-symbols-callables.test.ts     — NEW: callable specs (validation, dedupe, pending write, reject path)
tests/functions/symbol-added.test.ts (or existing file) — modified: NEW-landing gate specs
functions/package.json                                — modified: test:tracked-symbols script
```

## Modules

### 1. `functions/src/tracked-symbols-proxy.ts` — `callPartnerAddTrackedSymbol` (new)

SA transport, mirroring `iv-metrics-proxy.ts` (`callPartnerIvMetrics`): `PartnerEndpointPath` entry, per-endpoint `PARTNER_ADD_TRACKED_SYMBOL_URL`/`_AUDIENCE` env overrides, OIDC `generateIdTokenWithEmail`, `fetchWithRetry` POST `{symbol, source:'manual-add'}`, `PartnerHttpError` with `extractPartnerCode` on non-2xx. Response shape TBC with SA — code against the SA-REQUEST doc's contract (`accepted`/`rejected` + reason); keep the caller-side mapping thin so contract drift is a one-file edit.

### 2. `functions/src/tracked-symbols.callables.ts` — `promoteToTracked` (new)

`onCall` handler following `iv-metrics.callables.ts` structure: input validation (`symbol` string → trim/uppercase → `TICKER_RE`-style shape check → `invalid-argument` before any fetch), then the dedupe→pending→call→respond flow in the architecture overview. Dep-injected `callPartnerAddTrackedSymbol` + Firestore handle for spec seams (the `ivMetricsProdDeps` pattern). `mapPartnerError` → `partnerHttpErrorToCallableCode`.

Dedupe/read-then-write on `st-symbols/{SYM}`:
- `enabled:true` → `{status:'already-tracked'}`
- `promotion.status:'pending'` younger than `PENDING_TTL_MS` (15 min) → `{status:'already-pending'}` (no SA call); a stale pending falls through and re-fires SA — the lease is what keeps transport-error/crash/no-publish paths recoverable (SA re-add is idempotent)
- else → write pending doc (`merge`), call SA:
  - accept → `{status:'accepted'}` (publish comes later via `partner-symbol-added`)
  - synchronous reject → merge `promotion.status:'rejected'` + return `{status:'rejected', reason}`

### 3. `functions/src/common/st-collections.ts` — `StSymbol.promotion` (modified)

```ts
export interface StSymbolPromotion {
  requestedAt: string;                    // ISO — when the user promoted
  status: 'pending' | 'rejected' | 'enrolled';
  rejectReason?: string;
}
// StSymbol +=  promotion?: StSymbolPromotion;
```

### 4. `functions/src/symbol-data-sync/symbol-data-symbol-added.ts` — NEW-landing gate (modified)

In `processSymbolAdded`'s per-symbol path, `existingSnap` is already read before the doc merge — reuse it: when `existingData?.promotion` is present (any `promotion.status`), skip the `addSymbolToDefaultList` leg of the `Promise.all` and stamp `promotion.status:'enrolled'` in the doc merge. All other steps unchanged; a publish for a symbol with no pending marker behaves exactly as today (NEW-landing preserved for SA-initiated adds).

## Contracts

- **Callable `promoteToTracked`:** request `{symbol: string}` → response `{status: 'accepted'|'already-pending'|'already-tracked'|'rejected', reason?: string}`. HttpsError codes on validation/transport failures.
- **`st-symbols/{SYM}` pending record:** `{symbol, enabled:false, source:'manual-add', createdAt, promotion:{requestedAt, status:'pending'}}`; consumer merge upgrades `enabled:true` + `promotion.status:'enrolled'` — `createdAt` preserved (existing merge semantics).
- **SA endpoint:** per `docs/dev-notes/SA-REQUEST-add-to-tracked-endpoint.md` — POST `{symbol, source}`, OIDC proxy auth, sync accept/reject preferred, publish carries `source` through (audit; the NEW-gate does NOT depend on it).

## Decisions

- **Pending-doc gate over source gate** — `normalizeSource` default makes source unreliable for distinguishing SA-initiated vs ST-initiated adds; our marker is ST-controlled truth.
- **Dedupe inside the callable, not the caller** — session state can't be trusted across reloads; the doc is the durable gate.
- **Reject marks the doc, doesn't delete it** — keeps the audit trail and gives the retry path a defined state to transition out of.
- **No optimistic `enabled:false` filtering needed elsewhere** — nothing reads `enabled:false` docs as tracked; the universe is `partnerListTrackedSymbolsV2`, not `st-symbols`.

## Sequence / phases

- **Phase 1 (one task):** `StSymbol.promotion` schema + `callPartnerAddTrackedSymbol` + `promoteToTracked` callable + index export + specs.
- **Phase 2 (one task):** `processSymbolAdded` NEW-landing gate + specs.

Phases are independent (the gate is inert until a pending doc exists). FE Blueprint task "store sidecar" is doc-blocked on this area's callable contract — no code-level blocker since the contract is pinned above; SA endpoint availability gates *live behavior*, not builds.

## Prior art / regression

- `iv-metrics.callables.ts` + `iv-metrics-proxy.ts` — callable structure, dep-injection, validation order, `TICKER_RE`, `mapPartnerError`.
- `partner-proxy.ts` (`callPartnerTrackedSymbols`) — transport conventions, env override naming, PartnerEndpointPath registration.
- `symbol-data-symbol-added.ts` — the consumer being gated; its existing specs are the regression floor: SA-initiated (`'partner-universe'`-sourced or marker-less) publishes must still land in NEW.

## Verify relay

- `cd functions && npm run test:tracked-symbols` (new spec suite)
- `npm run test:sds` — consumer regression
- `cd functions && npm run build` — tsc clean

## Risks / open seams

- **SA contract unknowns** — endpoint name, exact request/response shape, whether a sync reject exists. The proxy layer is the designated drift absorber.
- **Pending with no publish** — if SA accepts but never publishes (deploy gap, dropped message), the marker stays `pending` until its 15-min lease expires, after which the next promote re-fires SA (idempotent). A symbol where the user never re-files can sit pending indefinitely — inspectable in Firestore; no sweep in v1.
- **Ship-order constraint** — the NEW-landing gate is only inert while SA is dark. Phase 1 *creates* pending docs: if SA ships the endpoint before phase 2 is deployed, a promoted symbol's publish lands on the ungated consumer → NEW-filing clobber + lingering `pending` marker. Deploy phases 1 and 2 before SA enables the endpoint.
- **Re-adds while pending across sessions** — deduped by the doc; the SA endpoint's idempotency covers the residual double-call race (two simultaneous pending writes).
