**Topic:** Watchlist management  
**Topic Slug:** watchlist-mgmt  
**Thread:** Add to Tracked  
**Thread Slug:** add-to-tracked  
**Issue:** #1783  
**Thread Parent:** #1345  
**Topic Parent:** #465  
**Task:** #1778  
**Domain:** WATCHLIST  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-11-28  
**Last Updated:** 2026-11-28  

# UAT — BE-IMPL: promoteToTracked callable + pending st-symbols contract (#1778)

## Scope

The `promoteToTracked` callable — the BE entry for ST-initiated "add to
tracked": auth → validation → dedupe (`already-tracked` / fresh-`pending`
short-circuit, stale-`pending` re-fires on a 15-min lease, `rejected` →
retry) → durable pending record on `st-symbols/{SYM}` → SA
`partnerAddTrackedSymbol` call via `callPartnerAddTrackedSymbol` →
synchronous `{status}` response. Plus the `StSymbol.promotion` schema,
`PartnerEndpointPath.ADD_TRACKED_SYMBOL`, index export, and the
`partner-callable-shared.ts` preamble extraction (iv-metrics refactor).

Task acceptance criteria:
1. Callable deployed-exported; validation rejects non-object/missing/
   non-string/non-ticker with `invalid-argument` before any fetch
2. Dedupe matrix: `enabled:true` → `already-tracked`; `pending` →
   `already-pending`; `rejected` → retries (no SA call where specified)
3. Pending doc `{symbol, enabled:false, source:'manual-add', createdAt,
   promotion:{requestedAt,'pending'}}` merged create-if-absent
4. `callPartnerAddTrackedSymbol` POSTs `{symbol, source:'manual-add'}`
   via OIDC proxy conventions + per-endpoint URL/AUDIENCE env overrides;
   `PartnerEndpointPath` registered
5. Synchronous reject → `promotion.status:'rejected'` +
   `{status:'rejected', reason}`; `PartnerHttpError` →
   `partnerHttpErrorToCallableCode`
6. Specs green per TEST doc; `cd functions && npm run build` clean

Review-round fixes this UAT also confirms: `unauthenticated` guard +
`invoker:'public'`; 15-min pending lease; fail-closed response
normalization; `rejectReason` delete sentinel on retry; `--live-sa`
gated verify leg.

Out of scope (deferred): consumer NEW-landing gate (#1779); all FE
surfaces (#1780/#1781); the SA endpoint itself (partner deliverable).

## Prerequisites

- Repo checkout at `C:\aa\projects\rel-str`, Node 24 + tsx.
- `--live` legs need Google ADC or
  `GOOGLE_IMPERSONATE_SERVICE_ACCOUNT` (same creds used for other
  partner verify scripts).
- Test symbol: `ZZZTVERIFY` (deliberately fake — the `--live` Firestore
  leg creates + deletes `st-symbols/ZZZTVERIFY`; aborts if it already
  exists).
- `NODE_OPTIONS=--require C:\Users\bob\.config\node\ipv4-only.cjs` for
  outbound HTTPS on broken-IPv6 networks.
- No dev server / browser needed — BE task, all steps are CLI.

## Getting to the feature

Route: N/A — backend callable (no UI surface this task). Entry point:
the `promoteToTracked` HTTPS callable (exported in
`functions/src/index.ts`; reachable post-deploy at
`https://us-central1-rel-str.cloudfunctions.net/promoteToTracked`).
Pre-deploy surface: the handler seam `handlePromoteToTracked` exercised
by the verify script and specs. Firestore surface:
`st-symbols/{SYMBOL}` docs (`promotion` sub-map).

## Automated evidence (executed this session)

- `cd functions && npm run test:tracked-symbols` — 32/32 green
- `cd functions && npm run test:iv-metrics` — 73/73 green (shared-preamble regression)
- `cd functions && npm run test:sds` — 81/81 green
- `cd functions && npm run build` + `npx tsc --noEmit -p tsconfig.json` — clean
- `npx tsx scripts/verify/watchlist-add-to-tracked-1778.ts` — dry 13/13
- `npx tsx scripts/verify/watchlist-add-to-tracked-1778.ts --live --live-sa` — 19/19
  (Firestore leg + SA transport leg exercised together)

## Scenarios

### S1 — Dry verification suite (offline)
- **Confirms:** validation matrix, auth guard, dedupe matrix, pending
  write payload + ordering, reject flip, error mapping, proxy
  validation — all at the real handler/proxy seams.
- **Steps:** `npx tsx scripts/verify/watchlist-add-to-tracked-1778.ts`
- **Expected:** every line `OK`, `0 failures`, exit 0.
- **Result:** ☑ PASS — 13 checks, 0 failures (2026-11-28)

### S2 — Spec suites + build
- **Confirms:** task specs, iv-metrics regression (shared-preamble
  refactor), SDS regression, typecheck + bundle.
- **Steps:** `cd functions && npm run test:tracked-symbols &&
  npm run test:iv-metrics && npm run test:sds && npm run build`
- **Expected:** 32/32, 73/73, 81/81; build clean.
- **Result:** ☑ PASS — 32/32 tracked-symbols, 73/73 iv-metrics
  (shared-preamble refactor regression), 81/81 SDS; esbuild bundle +
  `tsc --noEmit` clean (2026-11-28)

### S3 — Live Firestore leg (prod pending-doc lifecycle)
- **Confirms:** real `buildPromoteDeps` wiring writes the pending doc to
  prod `st-symbols/ZZZTVERIFY` in contract shape, dedupe re-promote
  returns `already-pending`, teardown deletes the test doc.
- **Steps:** `npx tsx scripts/verify/watchlist-add-to-tracked-1778.ts --live`
- **Expected:** Firestore checks OK incl. `pending doc persisted with
  contract shape`, `second promote dedupes to already-pending`,
  `test doc cleaned up`; SA leg `SKIP`ped (needs `--live-sa`).
- **Result:** ☑ PASS — 5/5 Firestore checks against prod:
  pre-existence guard, accepted response, pending doc in contract shape
  (`promotion={requestedAt, status:'pending'}`), `already-pending`
  dedupe, clean teardown (2026-11-28)

### S4 — Live SA transport leg
- **Confirms:** real OIDC mint + POST to the proposed endpoint path; the
  upstream response is honest.
- **Steps:** `npx tsx scripts/verify/watchlist-add-to-tracked-1778.ts
  --live --live-sa`
- **Expected while SA endpoint is unshipped:** `PartnerHttpError`
  upstream 4xx reported as OK (proves auth+transport reach the SA host).
  A non-PartnerHttpError/network failure is a real defect. If SA has
  shipped: an `accepted` result — warn: it enrolls `ZZZTVERIFY` into the
  prod universe (no removal endpoint yet).
- **Result:** ☑ PASS — real OIDC token minted, POST reached the SA host,
  upstream `PartnerHttpError` 404 reported (endpoint not yet shipped on
  SA's side — SA request doc `docs/dev-notes/SA-REQUEST-add-to-tracked-endpoint.md`;
  no prod state mutated). Transport + auth path verified end-to-end
  (2026-11-28)

### S5 — Negative / recovery coverage
- **Confirms:** unauthenticated → `unauthenticated` before deps;
  validation rejects before any read/SA call; transport 503 →
  `unavailable` with doc left `pending`; 4xx → `invalid-argument`;
  generic throw → `internal`; unrecognized 2xx → rejected
  (fail-closed).
- **Steps:** covered inside S1 (auth + validation + error-mapping
  checks) and the `tracked-symbols-{callables,proxy}` specs.
- **Expected:** all rejects throw the documented callable code with zero
  doc writes and zero SA calls.
- **Result:** ☑ PASS — unauthenticated rejects before deps fire;
  validation matrix throws `invalid-argument` pre-fetch; 503 →
  `unavailable` (doc stays `pending`, lease covers retry); 4xx/generic/
  fail-closed pins in the callables/proxy spec suites (32/32)
  (2026-11-28)

## Manual UI/UX refinement pass
- Not applicable — no user-facing surface this task (BE callable only;
  FE surfaces are tasks #1780/#1781).
- **Result:** N/A

## Findings
None — all scenarios green on first execution.

## Traceability
| Acceptance criterion | Scenario |
|---|---|
| AC1 validation + callable export | S1, S2, S5 |
| AC2 dedupe matrix | S1, S3 |
| AC3 pending doc contract | S1, S3 |
| AC4 proxy transport + env overrides + endpoint registration | S1, S4 |
| AC5 reject flip + error mapping | S1, S5 |
| AC6 specs green + build | S2 |
| Auth guard + invoker (review M2) | S1, S5 |
| Pending lease (review C1) | S1 (stale-lease spec), S3 |
| Fail-closed normalization (review M4) | S1 (spec), S5 |
| --live-sa gate (review M3) | S3 (SKIP evidence), S4 |

## Regression / smoke
- `npm run test:iv-metrics` — 73/73 (shared-module refactor verified)
- `npm run test:sds` — 81/81 (consumer untouched this task)
- Full functions suite 2127/2131 — 4 pre-existing failures in
  `paper-trading/analysis-dataset-writer.test.ts` (`deps.writeChunks`
  mismatch, commit 8be72113 — unrelated, zero shared files)

## Verdict
PASS — S1–S5 green: 13/13 dry checks, 19/19 live checks (prod Firestore
pending-doc lifecycle + real OIDC→SA transport), 32/32 + 73/73 + 81/81
spec suites, build/tsc clean. SA leg returns expected 404 until
`partnerAddTrackedSymbol` ships on SA's side (AC 5 by design — SA
availability gates live behavior, not the build).

## Results log
| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-11-28 | #1778 | Devin (sess-20261126-3c24) | PASS | dry 13/13; live 19/19 incl. SA transport (404, endpoint unshipped); specs 32+73+81; build clean |
