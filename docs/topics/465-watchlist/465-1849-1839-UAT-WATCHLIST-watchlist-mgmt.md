**Topic:** Watchlist management  
**Topic Slug:** watchlist  
**Thread:** Add to Tracked  
**Thread Slug:** add-to-tracked  
**Issue:** #1849  
**Thread Parent:** #1345  
**Topic Parent:** #465  
**Task:** #1839  
**Domain:** WATCHLIST  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-11-30  
**Last Updated:** 2026-12-24  

# UAT — #1839: SA contract reconciliation (V2 endpoint + `failed` events)

## Scope

BUG #1839 (Thread #1345, Topic #465, FE Blueprint #1777): reconciles the
shipped `promoteToTracked`/`partner-symbol-added` consumer pair against
SA's as-built contract (`av-proxy-api/docs/partner/add-tracked-symbol-endpoint.md`,
2026-12-04). Three fixes: (a) call path `partnerAddTrackedSymbol` →
`partnerAddTrackedSymbolV2`; (b) `status:'failed'` onboarding events now
parse and flip a `pending` promotion marker to `rejected` + SA's
`failureReason` (previously ACK'd-and-dropped → stranded pending docs);
(c) upstream 2xx status logged for fidelity (`upstreamStatus`).

Acceptance items:
1. Endpoint path = `partnerAddTrackedSymbolV2`
2. `failed` event → `promotion.status:'rejected'` + `rejectReason`; no
   NEW-landing/backfill/overview/run legs; no-op for
   absent/enrolled/rejected markers
3. `upstreamStatus` in the accept log
4. Ready-path regression unchanged

## Prerequisites

- Dev server running; signed in to prod.
- `firebase deploy --only functions` **after** commit/ship — the V2 path
  + failed-branch live only post-deploy.
- SA's `partnerAddTrackedSymbolV2` reachable (as-built doc published
  2026-12-04).
- Observability: Firebase console Functions logs (`promoteToTracked`,
  `partnerAddTrackedSymbol_*`, `symbol_data_symbol_added_*`) + Firestore
  `st-symbols` collection.
- Test symbols: an untracked real ticker for Q2/Q3 (any scanner `NEW`
  row); `ZZZZQ` — a well-formed-but-nonexistent ticker for Q4 (passes
  `TICKER_RE`, expected to fail SA's symbol-search leg with
  `SYMBOL_NOT_FOUND`).

## Getting to the feature

No UI surface. Exercise via the FE gesture (`/trading/scanner` → file a
`NEW` row to PRIMARY) and verify in Firebase console: Functions logs +
Firestore `st-symbols/{SYM}` document.

## Automated evidence (executed this session)

- `cd functions && npx tsx --test ../tests/functions/symbol-added-gate.test.ts ../tests/functions/tracked-symbols-proxy.test.ts ../tests/functions/tracked-symbols-callables.test.ts` — **50/50 green**.
- `npx jest --coverage=false rh-agent-symbol-added-helpers` — **14/14 green**.
- `cd functions && npx tsc --noEmit -p tsconfig.json` — clean.
- `npm run typecheck:tests` — `symbol-added-gate.test.ts` clean (repo-wide
  foreign breakage in unrelated files, flagged).

## Scenarios

### S1 — V2 path live-verified
- **Confirms:** item 1 — the deployed callable reaches SA's V2 endpoint.
- **Steps:** post-deploy, file an untracked symbol to PRIMARY on
  `/trading/scanner` → Functions logs → find `partnerAddTrackedSymbol_request`.
- **Expected:** `url` field ends `/partnerAddTrackedSymbolV2`; no
  `upstream 405/404` error; `partnerAddTrackedSymbol_accepted` follows
  with `upstreamStatus` ∈ `ACCEPTED`/`ALREADY_TRACKED`/`REACTIVATED`.
- **Result:** ☑ PASS — `partnerAddTrackedSymbol_request` logs show
  `url: …/partnerAddTrackedSymbolV2` for SPOT (15:00:56Z), VIK
  (15:03:22Z), ZZZZQ (17:37:44Z) on 2026-12-24; each followed by
  `partnerAddTrackedSymbol_accepted` with `upstreamStatus: ACCEPTED`.

### S2 — durable pending → enrolled (unblocks #1794/#1837)
- **Confirms:** the full file-and-track path end-to-end (the blocked QA
  legs on both prior UATs).
- **Steps:** same filing → Firestore `st-symbols/{SYM}` → watch
  `promotion.status`; wait for the `ready` publish (~1–2 min per SA).
- **Expected:** `pending` → `enrolled`; `enabled:true`; scanner badge
  resolves `TRACKING`→`tracked` on refresh; no `Failed to track` snackbar.
- **Result:** ☑ PASS — SPOT + VIK filed from scanner NEW badges
  (2026-12-24): TRACKING chip client-side; `ready` publishes landed
  ~30s later (`symbol_data_symbol_added_new_landing_skipped`,
  priorStatus `pending` — the gate correctly skipped NEW-landing for
  already-listed symbols); both docs now `enabled:true`,
  `promotion.status:'enrolled'`. No snackbar — silent success.

### S3 — `failed` event → rejected stamp
- **Confirms:** item 2 — async reject now lands durably instead of being
  dropped.
- **Steps:** file `ZZZZQ` (typed into the chart-view Load box or any
  filing surface) to PRIMARY → wait for SA's `failed` publish → Firestore
  `st-symbols/ZZZZQ`.
- **Expected:** `promotion.status:'rejected'`,
  `rejectReason:'SYMBOL_NOT_FOUND'`; `enabled` stays `false`; no NEW-list
  membership; Functions log shows `symbol_data_symbol_added_failed_rejected`.
  Recovery: re-file → new `pending` write + fresh SA call.
- **Result:** ☑ PASS — ZZZZQ filed to PRIMARY via chart-view
  (17:37:44Z): `partnerAddTrackedSymbolV2` → `202 ACCEPTED`;
  `symbol_data_symbol_added_failed_rejected` logged 12s later
  (17:37:56Z); doc `enabled:false`,
  `promotion.status:'rejected'`, `rejectReason:'SYMBOL_NOT_FOUND'`.

### S4 — regression: ready path unchanged
- **Confirms:** item 4 — SA-initiated adds still land in NEW; tracked
  filings short-circuit.
- **Steps:** (a) file an already-tracked symbol to PRIMARY → callable
  returns `already-tracked`, zero `partnerAddTrackedSymbol_request` log;
  (b) any SA-initiated publish → symbol lands in NEW as before.
- **Expected:** (a) no SA call, no marker; (b) NEW-landing intact.
- **Result:** ☑ PASS — (a) C filed SECONDARY (already `enabled:true`
  since June): zero `promoteToTracked` invocations in the 6h window —
  gate skipped correctly (the callable's `already-tracked` return is
  spec-pinned, unmodified). (b) SA-initiated `ready` publishes (HACK,
  SKYY, FINX ~13:17–15:10Z) landed in NEW via `symbol_data_symbol_added_
  new_landed` — untouched path works post-deploy.

## Manual UI/UX refinement pass

Not applicable — no user-facing surface. Log-field verification covered
in S1/S3.

## Findings

- **F1 (non-finding — test-symbol clarification, 2026-12-24):** first
  filing attempt used C (Citigroup) — already `enabled:true` since
  June, so the gate correctly skipped enrollment (zero promote calls).
  Enrollment legs re-ran on genuinely untracked scanner NEW badges
  (SPOT, VIK) — all green. Lesson recorded for future UATs: enrollment
  legs require a NEW-badged symbol, not a headline ticker.
- **F2 (observed, by design — NEW badge on listed symbols):** SKHY in
  PRIMARY, RY/NVS in SECONDARY showed NEW badges — the badge reflects
  *tracking state*, not list membership. Symbols filed before the
  sidecar existed (or during the SA-down window) remain untracked-
  in-list; re-filing to a different gated list enrolls them.

## Traceability

| Acceptance item | Scenario |
|---|---|
| V2 endpoint path | S1 |
| failed → rejected stamp | S3 |
| upstreamStatus log | S1 |
| Ready-path regression | S2, S4 |

## Regression / smoke

- 50/50 node:test + 14/14 jest + functions tsc (this session).
- `promoteToTracked` dedupe/`already-pending`/`already-tracked` contract
  unchanged (spec-pinned, unmodified).

## Verdict

**PASS** — all four scenarios verified live on prod 2026-12-24 after
`firebase deploy --only functions`. V2 path confirmed in request logs;
pending→enrolled flips durable (SPOT, VIK); `failed` event →
`rejected` + `rejectReason` (ZZZZQ, 12s SA turnaround); ready-path
regression clean (SA-initiated NEW landings continue; already-tracked
filings skip the callable).

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-11-30 | #1839 | Devin | Automated green | 50/50 node:test, 14/14 jest, tsc clean; live legs need functions deploy + SA V2 up |
| 2026-12-24 | #1839 | Devin + user | **PASS** | S1–S4 all green live: V2 URL in request logs (SPOT/VIK/ZZZZQ); enrolled flips on `ready`; `failed`→`rejected`/`SYMBOL_NOT_FOUND` for ZZZZQ; FINX NEW-landing + C skip regression clean |
