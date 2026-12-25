**Topic:** Watchlist management  
**Topic Slug:** watchlist  
**Thread:** Add to Tracked  
**Thread Slug:** add-to-tracked  
**Issue:** #1777  
**Thread Parent:** #1345  
**Topic Parent:** #465  
**Task:** #1839  
**Domain:** WATCHLIST  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-30  
**Last Updated:** 2026-11-30  

# Code Review — #1839: SA contract reconciliation (V2 endpoint + `failed` events)

Review of the uncommitted working-tree change for BUG #1839 (Thread
#1345, Topic #465, FE Blueprint #1777). Subagent execution was
unavailable in this session (no API providers for sub-agents, same as
the #1781 review), so the three axes ran **inline** by the reviewer;
in-gate findings were remediated and re-verified.

## Scope

```
functions/src/types/partner.ts
functions/src/common/st-symbol-added-helpers.ts
functions/src/symbol-data-sync/symbol-data-symbol-added.ts
functions/src/tracked-symbols-proxy.ts
functions/src/tracked-symbols.callables.ts          (comment only)
tests/functions/rh-agent-symbol-added-helpers.spec.ts
tests/functions/symbol-added-gate.test.ts
tests/functions/tracked-symbols-proxy.test.ts
docs/dev-notes/SA-REQUEST-add-to-tracked-endpoint.md (status → SUPERSEDED)
```

## First pass

### Standards — 1 pre-existing defect remediated in-gate

- `symbol-added-gate.test.ts` `depsFor` merge-simulator had two latent
  typecheck errors (`typecheck:tests` — a suite outside the normal gate
  flow): the patch-type `promotion` union (`rejectReason?: string |
  FieldValue`) can't overlap the stored `StSymbolPromotion`. Fixed via
  rest-destructuring (`delete` keeps the key in the *type* — a real
  TypeScript subtlety worth naming) + `as unknown as` on the resolved
  cast. Behavior unchanged; 18/18 still green.
- `handleFailedSymbol` follows the `handleAddedSymbol` convention —
  deps-injected, try/catch → `AddedSymbolResult`, namespaced logger.
- Parser widening is backward-compatible: `'ready'` bodies normalize
  identically; `availableIntervals` required on ready, tolerant on failed
  (per as-built doc it's `[]` there — we accept absent too).
- `PartnerAddTrackedSymbolResponse` gained `error`/`code` fields matching
  the as-built error envelope.
- Comments/docs corrected everywhere the endpoint is named (proxy header,
  callables header, types comment); SA-REQUEST doc marked SUPERSEDED with
  a pointer to the as-built doc.

### Spec — all bug items met

| Bug item | Disposition | Evidence |
|---|---|---|
| V2 endpoint name | **Met** | `ADD_TRACKED_SYMBOL = 'partnerAddTrackedSymbolV2'`; proxy spec `ADD_PATH` pins the full URL; `functions/.env` carries no override |
| `failed` events → rejected stamp | **Met** | parser accepts `status:'failed'` + `failureReason`; `handleFailedSymbol` stamps `rejected`+reason on `pending` markers only; entry dispatch routes `failed` away from all enrollment legs; 5 specs |
| Response log fidelity | **Met** | `upstreamStatus` logged on accept; ACCEPTED/ALREADY_TRACKED/REACTIVATED distinguishable |
| TICKER_RE nit | **Deferred (documented)** | `---`/`...` reach SA → 400 → `Failed to track` snackbar — acceptable; recorded in bug body |
| Spec coverage | **Met** | +5 gate specs (pending→rejected, default reason, no-doc, enrolled, already-rejected), +2 helper specs, V2 path pin |

### Thermo-nuclear — no critical/major

- **Mid-re-promote race:** `failed` event landing while a fresh `pending`
  write is in flight → worst case the rejected stamp wins → next promote
  re-fires SA → tombstone→202 → self-heals. Non-transactional read-write
  is the established pattern here (documented at both call sites).
- **No-doc / enrolled / already-rejected markers:** no-ops, spec'd —
  at-least-once delivery and out-of-order `ready`-then-`failed` tolerance.
- **Missing `failureReason`:** defaults to `'onboarding_failed'` — spec'd.
- **`ready` path untouched:** every pre-existing spec passes unmodified —
  the gate matrix (NEW-landing skip, enrolled stamp, sentinel deletes) is
  unchanged.
- **Dispatch un-spec'd:** `processSymbolAdded`'s status branch isn't
  directly spec'd — consistent with convention (per-symbol seams are the
  spec'd unit; the `onMessagePublished` wrapper has never had entry-level
  coverage). Accepted.
- **Accepted minor:** `handleAddedSymbol`'s `body` param accepts the
  widened union but assumes `ready` — the single call site guards it.
  A `Ready` narrowing alias would harden it; not worth restructuring the
  payload type for one call site.

## Second pass

- All three first-pass items verified in the final diff (sim fix green
  under both `tsx --test` and `typecheck:tests`).
- Union coverage: every changed line traced to an axis finding or an AC.
- No unexamined error path: the `failed` handler's catch →
  `{ok:false}` joins the existing per-symbol failure reporting;
  non-2xx SA responses still throw `PartnerHttpError` (unchanged).
- `typecheck:tests` repo-wide has ~70 foreign errors (paper-trading WIP
  and others) — outside this task's scope; flagged, not remediated.

## Test results

- `tsx --test` (symbol-added-gate + tracked-symbols-proxy +
  tracked-symbols-callables): **50/50 green** (incl. 5 new
  `handleFailedSymbol` specs, V2 path pin).
- jest `rh-agent-symbol-added-helpers.spec.ts`: **14/14 green**
  (incl. 2 new `failed`-payload specs).
- `functions tsc --noEmit`: clean. `typecheck:tests` for
  symbol-added-gate: clean (foreign breakage elsewhere pre-dates).

## Pass sequence

```text
First pass complete — 0 critical/major; 1 in-gate remediation
  (depsFor merge-sim typecheck pair + narrow-literal spec error);
  all bug items met; TICKER_RE deferred-documented
Second pass complete — remediations verified green; union coverage
  traced; one accepted minor (handleAddedSymbol body narrowing);
  foreign typecheck:tests breakage flagged out-of-scope
Convergence: PASS — second pass clean; leftovers documented or
  foreign-owned
```

## Verdict

**PASS** — no critical or major findings. All reconciliation items met.
