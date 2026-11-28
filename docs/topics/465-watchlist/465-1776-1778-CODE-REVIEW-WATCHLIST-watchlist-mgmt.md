**Topic:** Watchlist management  
**Topic Slug:** watchlist-mgmt  
**Thread:** Add to Tracked  
**Thread Slug:** add-to-tracked  
**Issue:** #1776  
**Thread Parent:** #1345  
**Topic Parent:** #465  
**Task:** #1778  
**Domain:** WATCHLIST  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-28  
**Last Updated:** 2026-11-28  

# Code Review — BE-IMPL: promoteToTracked callable + pending st-symbols contract

## Verdict: PASS

Three axes converged with in-gate remediation: 1 critical + 4 majors fixed
before verdict. All acceptance criteria met; suites green.

```text
First pass complete — 1 critical (pending dead-state strands symbol on every failure path), 4 majors (no auth guard on mutating callable, fail-open response normalization, --live SA leg could enroll verify symbol in prod universe, phase-1/phase-2 ship-order hazard + TEST-vs-IMPL gate drift), ~10 minors/nits
Second pass complete — all critical/major findings remediated in-gate (pending TTL lease, auth+invoker, --live-sa gate, fail-closed normalization, rejectReason sentinel, shared preamble extraction, IMPL/#1779 doc reconcile); remaining minors dispositioned
Convergence: PASS — axes union covers the full diff; tests green; no third pass needed
```

## Diff under review

New: `functions/src/tracked-symbols-proxy.ts`, `functions/src/tracked-symbols.callables.ts`,
`functions/src/partner-callable-shared.ts` (in-gate extraction),
`tests/functions/tracked-symbols-{callables,proxy}.test.ts`,
`scripts/verify/watchlist-add-to-tracked-1778.{ts,md}`.
Modified: `functions/src/common/st-collections.ts` (`StSymbolPromotion`),
`functions/src/types/partner.ts` (endpoint + types), `functions/src/index.ts`,
`functions/src/iv-metrics.callables.ts` (shared-preamble refactor),
`functions/package.json`, `scripts/verify/{run-all.ts,README.md}`,
IMPL doc + #1779 body (gate-semantics/ship-order reconciliation).

## Axis summaries

### Standards — 1 major, 4 minors, nits
- Major: no `request.auth` check on a mutating callable (every write-side
  callable precedent guards auth — only read-only iv-metrics skips).
- Minors: third verbatim `mapPartnerError`/`TICKER_RE`/`invalid` copy;
  dead `PartnerAddTrackedSymbolRequest`; stale `rejectReason` surviving
  deep-merge on retry; non-transactional dedupe (documented accepted risk).
- Clean: file size/SRP, fetchWithRetry POST usage, Firestore path/merge
  semantics, dep seam matches test assumptions, onCall options vs siblings,
  secrets fail closed, test conventions verbatim iv-metrics precedent.

### Spec — all 6 ACs MET; 1 major + minors
- F1: same auth finding. F2: stale rejectReason. F3: `partnerHttpErrorToCallableCode`
  breadth gap (only `unavailable` pinned vs doc's 3 codes). F4/F5: dead type +
  dead spec import. F6: issue-text typo (`promoteToExported`) — impl follows
  IMPL/FE contract name `promoteToTracked`, no change.
- Full-path tracing confirmed: validation → dedupe read → pending write →
  SA call → response → doc state.

### Thermo-nuclear — 1 critical, 4 majors, minors/nits
- **C1 (critical):** `pending` was a terminal state — dedupe blocked every
  retry path (transport error, crash, SA-4xx, accept-then-no-publish).
- **M2:** auth guard + undeclared invoker — same as other axes.
- **M3:** `--live` SA leg could enroll `ZZZTVERIFY` into the prod universe
  with no removal path (publish → consumer → enabled doc → SDS forever).
- **M4:** response normalization failed open — any non-rejected 2xx →
  `accepted`, the dangerous drift direction for an unconfirmed contract.
- **M5:** ship-order hazard — phase 1 creates pending docs; phase-2 gate
  must deploy before SA enables the endpoint. TEST-vs-IMPL drift on gate
  key (`pending` vs marker-present) reconciled to marker presence.
- Verified-not-problems: `enabled:false`+pending doesn't leak into any
  tracked-universe surface (all readers filter `enabled:true`).

## In-gate remediation (applied before verdict)

| Finding | Fix |
|---|---|
| C1 pending dead-state | `PENDING_TTL_MS` (15 min) lease — stale pending re-fires SA (idempotent); spec pinned |
| M2 auth | `auth?.uid` guard → `unauthenticated` + `invoker:'public'` + spec |
| M3 live-SA blast radius | leg B gated behind `--live-sa` + loud warning; leg A aborts if verify doc pre-exists |
| M4 fail-open | explicit `accepted`/`ok:true` only; accept body logged; 2 fail-closed specs |
| M5 doc drift | IMPL doc reconciled (marker-presence gate, lease, ship order); #1779 body updated |
| stale rejectReason | `FieldValue.delete()` sentinel on pending write + spec pin |
| mapping breadth | specs: 4xx→invalid-argument, generic→internal |
| duplication | `partner-callable-shared.ts` extracted; iv-metrics refactored (73 specs confirm) |
| dead type | `PartnerAddTrackedSymbolRequest` now types the POST body |
| misc specs | unauthenticated, stale-lease retry, enabled+pending ordering, exact-2-fetch pin, Response factory, sentinel pin |

Dispositioned not fixed: non-transactional dedupe (documented; SA
idempotency absorbs), `createdAt` mixed string/Timestamp (pre-existing
wart, m10), `memDeps` helper duplication (nit), reject-write failure →
`internal` (lease covers retry).

## Test results

- `test:tracked-symbols` — 32/32 green.
- `test:iv-metrics` — 73/73 green (shared-module regression).
- `test:sds` — 81/81 green.
- tsc `--noEmit` + esbuild — clean.
- Verify script: dry 13/13; `--live` 18/18 (real Firestore pending write +
  dedupe + cleanup on `ZZZTVERIFY`; SA leg skipped — needs `--live-sa`).
- Full functions suite: 2127/2131 — **4 failures are pre-existing committed
  breakage** in `paper-trading/analysis-dataset-writer.test.ts`
  (`deps.writeChunks is not a function`, commit `8be72113`, Oct 20 —
  unrelated module, zero files shared with this diff).
