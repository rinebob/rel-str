# Verify Guide — watchlist-add-to-tracked-1778

Task: #1778 — BE-IMPL: `promoteToTracked` callable + pending st-symbols contract
Pipeline stage: onCall wrapper → handler → dedupe/pending write to
`st-symbols/{SYM}` → proxy → OIDC → SA `partnerAddTrackedSymbol` (proposed,
not yet live) → synchronous status

## Script

`watchlist-add-to-tracked-1778.ts` — exercises the real
`handlePromoteToTracked` seam (the exact code the deployed `onCall` wrapper
dispatches to, minus the HTTPS framework) plus the proxy caller directly.

**Dry (default, offline)** — 12 checks:

1. **Validation-before-deps** — 6 reject cases (null/string/array data,
   missing/blank/non-ticker symbol) → `invalid-argument` with zero doc
   reads/writes and zero SA calls.
2. **Dedupe matrix** — `enabled:true` → `already-tracked`;
   `promotion.status:'pending'` → `already-pending`; both short-circuit
   with no writes and no SA call.
3. **Pending record** — absent doc → `{status:'accepted'}` with exactly
   one merge-write (`enabled:false`, `source:'manual-add'`,
   `promotion:{requestedAt,'pending'}`) followed by the SA call.
4. **Reject flip** — synchronous SA reject → doc merges
   `promotion:{status:'rejected', rejectReason}` carrying the same
   `requestedAt`, response `{status:'rejected', reason}`.
5. **Transport error ≠ reject** — `PartnerHttpError(503)` maps to
   callable code `unavailable`; the doc stays `pending`.
6. **Proxy validation** — blank symbol → `PartnerHttpError(400)` before
   any fetch/OIDC.

**`--live` (real environment)** — adds 5 checks:

7. **Firestore leg** — `buildPromoteDeps` (the true prod doc wiring,
   SA caller stubbed to `accepted`) runs the handler against real
   `st-symbols` — writes a pending doc for `ZZZTVERIFY`, reads it back
   asserting the contract shape, re-promotes to confirm
   `already-pending` dedupe, then **deletes the test doc** (created by
   this script; teardown only — passes only if the doc is gone).
8. **SA leg** — real `callPartnerAddTrackedSymbol` — OIDC mint →
   upstream fetch. The endpoint is proposed-but-not-yet-live on SA's
   side: a `PartnerHttpError` (404/4xx) is the EXPECTED result and
   proves auth + transport reach the SA host. A non-PartnerHttpError
   throw or network failure is a real defect; an `accepted` result means
   SA shipped early — pin the contract fields then.

## Usage

```bash
npx tsx scripts/verify/watchlist-add-to-tracked-1778.ts         # dry — offline, no creds
npx tsx scripts/verify/watchlist-add-to-tracked-1778.ts --live  # needs ADC or
      # GOOGLE_IMPERSONATE_SERVICE_ACCOUNT; writes+deletes ONE prod st-symbols doc
```

`NODE_OPTIONS=--require C:\Users\bob\.config\node\ipv4-only.cjs` may be
needed for outbound HTTPS on broken-IPv6 networks.

In `run-all.ts` the entry runs the **dry leg only** — `--live` touches
prod Firestore and the SA host, so it stays a deliberate manual invoke.

## Pass / fail

- Pass: every line `OK`, summary `0 failures`, exit 0.
- Fail: `FAIL` lines name the broken check; exit 1. The `--live` SA leg
  fails only on transport defects or unexpected non-partner throws — an
  upstream 4xx/5xx is OK while the endpoint is unshipped.
