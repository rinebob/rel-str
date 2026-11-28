# Verify Guide — iv-metrics-1737

Task: #1750 — BE: iv-metrics verify script (dry + --live)
Pipeline stage: onCall wrapper → handler → proxy → OIDC → SA `partnerIvMetricsV2`/`partnerIvRankV2` → verbatim response

## Script

`iv-metrics-1737.ts` — exercises the real `handleGetIvMetrics` /
`handleGetIvRank` seam (the exact code the deployed `onCall` wrappers
dispatch to, minus the HTTPS framework) plus the proxy callers directly.

**Dry (default, offline)** — 37 checks:

1. **Passthrough + param forwarding** — handler returns the dep payload
   verbatim AND forwards normalized params: request sends `symbol:'qqq'`,
   captured dep params show `'QQQ'` (proves `.toUpperCase()`); `from`/`to`,
   `metrics` whitelist, and `sort`/`dir`/`minN` forward unchanged; exactly
   one dep call per handler.
2. **Validation-before-dep (handler seam)** — 19 reject cases across both
   handlers (missing/blank/non-string/non-ticker symbol, malformed/
   impossible/inverted dates, >10y span, `metrics` non-array/unknown
   member, array `data`; non-whitelist/wrong-window/non-string `sort`,
   bad/non-string `dir`, negative/non-integer/non-number `minN`) — every
   one throws `invalid-argument` with `deps.calls === 0`.
3. **Validation-before-fetch (proxy seam, IMPL §4)** — 7 cases calling
   `callPartnerIvMetrics`/`callPartnerIvRank` directly →
   `PartnerHttpError(400)` thrown before any fetch/OIDC.
4. **Error mapping** — `OPTIONS_NOT_ENABLED` → `failed-precondition`,
   404 → `not-found`, 429 → `resource-exhausted`, 503 → `unavailable`,
   400 → `invalid-argument`, generic → `internal`.

**`--live` (real SA calls)** — adds 13 checks through the same handlers
wired to the real proxy callers (OIDC → upstream fetch):

5. `getIvMetrics` QQQ rolling ~90d (`metrics=[iv30,ivRank360,ivN360]`) —
   `ok:true`, rows>0, **every** row carries `date`+`iv30`, rows
   date-ascending, `metrics` echo round-trips (order-insensitive).
6. `getIvRank` (`sort=ivRank360, dir=desc, minN=20`) — `ok:true`,
   `count === rows.length`, param echoes, every row `ivN360 >= 20`,
   `ivRank360` present on ranked rows, every present rank-family field is
   a finite number (**absent-key semantics**: missing = absent key, never
   a synthesized value), desc sort order.

The live deps wrap the real proxy callers and **capture the raw
`PartnerHttpError`** before the handler maps it to `HttpsError` — that's
what lets the allowlist check see the true upstream status (a mapped
`HttpsError` reads `invalid-argument` for 403).

## Usage

```bash
npx tsx scripts/verify/iv-metrics-1737.ts         # dry — offline, no creds
npx tsx scripts/verify/iv-metrics-1737.ts --live  # needs ADC or
                                                # GOOGLE_IMPERSONATE_SERVICE_ACCOUNT
```

`NODE_OPTIONS=--require C:\Users\bob\.config\node\ipv4-only.cjs` may be
needed for outbound HTTPS on broken-IPv6 networks.

In `run-all.ts` the entry runs the **dry leg only** (no `needsAdc`) so
offline CI still exercises both seams; run `--live` manually for the
real-call leg.

## Pass

Every check prints `OK` and the script exits 0 (37 dry checks, 50 with
`--live`).

Verified 2026-11-28: **50/50 green live** — OIDC + SA round-trip
succeeded (metrics 32 rows QQQ, rank 130 rows, minN floor honored,
absent-key semantics confirmed). The function-URL audience default and
the upstream allowlist are confirmed working.

## Fail

The offending check prints `FAIL` with the actual value; exit 1.

- A **`401`/`403` on a live leg** prints "upstream allowlist/onboarding
  gap — SA-side, not a code defect": SA hasn't granted our caller's
  invoker/allowlist for that endpoint — escalate to SA, don't patch code.
- A **`403` naming `audience`** means SA repinned `EXPECTED_GOOGLE_AUDIENCE`
  to base-host — set `PARTNER_IV_METRICS_AUDIENCE` /
  `PARTNER_IV_RANK_AUDIENCE` env overrides (no redeploy needed).
