**Topic:** Interpolated OHLC Options  
**Topic Slug:** interpolated-ohlc  
**Thread:** Spread Candles  
**Thread Slug:** spread-candles  
**Issue:** #1915  
**Thread Parent:** #1853  
**Topic Parent:** #1852  
**Task:** #1887  
**Domain:** MULTI-LEG-SPREAD  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-09  
**Last Updated:** 2026-12-09  

# UAT — Task #1887: BE getSpreadTimeSeriesBatch callable + batch proxy + run-infra deletion

## Scope

The BE half of the spread-candles sync path: `getSpreadTimeSeriesBatch` callable (≤200 ceiling + shape validation → verbatim passthrough → PartnerHttpError catalog mapping), `callPartnerSpreadTimeSeriesBatch` proxy, `PartnerEndpointPath.SPREAD_TIME_SERIES_BATCH`, and the wholesale deletion of the legacy run infrastructure (`spread-run-{orchestrator,worker,model}`, index exports, `spread-runs`/`spread-lists` rules blocks). No user-facing surface.

## Prerequisites

Repo checkout on `prod`. Leg-2 of the verify script needs ADC + SA transport env (same as `options-enabled-sync-fromsa-1867`) — present in this environment. No dev server needed; the callable is not yet deployed (post-deploy smoke is optional per TEST-BE — SA is the real upstream and is exercised directly).

## Getting to the feature

No route — BE functions only. All verification is command-line from `functions/` (and repo root for tsc).

## Automated evidence

```powershell
cd functions
npx tsx --test ../tests/functions/spread-proxy.test.ts ../tests/functions/spread-callables-1887.test.ts   # S1
npx tsx scripts/verify/multi-leg-spread-1887-callable.ts                                                  # S2 (offline + live SA)
npm run build && npx tsc --noEmit                                                                        # S3 (functions)
cd .. ; npx tsc --noEmit                                                                                 # S3 (root)
```

## Scenarios

### S1 — Callable + proxy specs green

- **Confirms:** validation matrix (21 reject cases → `invalid-argument` pre-upstream), 200/201 boundary, verbatim forwarding, mixed-result verbatim passthrough, PartnerHttpError→catalog code + `partner {status} code={partnerCode}:` suffix; proxy URL/verb/headers/body + null-stripping + error mapping.
- **Steps:** `cd functions && npx tsx --test ../tests/functions/spread-proxy.test.ts ../tests/functions/spread-callables-1887.test.ts`.
- **Expected:** `pass 31 fail 0`.

### S2 — Verify script: offline seam + LIVE SA batch

- **Confirms:** the real transport end-to-end — fetch-stubbed POST shape offline, then a live 2-definition batch against prod SA (QQQ 710/720 call verticals, debit + credit, exp 2026-10-16) plus a nonsense-symbol member producing a per-item `ok:false` while the sibling succeeds — the verbatim mixed-result contract.
- **Steps:** `cd functions && npx tsx scripts/verify/multi-leg-spread-1887-callable.ts`.
- **Expected:** every check `OK`, `ALL CHECKS OK`, exit 0. Live leg emits real SA responses.

### S3 — Build + typecheck

- **Confirms:** the esbuild bundle builds with the run trio deleted; `tsc --noEmit` clean on functions + root (no dangling references).
- **Steps:** `cd functions && npm run build && npx tsc --noEmit`; `cd .. && npx tsc --noEmit` (pre-existing foreign errors in portfolio-dashboard specs are documented exclusions).
- **Expected:** build `Done`, zero new tsc errors.

### S4 — Deletion regression

- **Confirms:** no residual references to the deleted run path; rules adjacent blocks untouched; index exports swapped.
- **Steps:**
  ```powershell
  rg "spread-run-orchestrator|spread-run-worker|spread-run-model|submitSpreadRun|spreadRunWorker|callPartnerSpreadTimeSeries\b|SPREAD_TIME_SERIES\b" --type ts functions/src tests scripts
  rg "match /spread-(runs|lists)/" firestore.rules
  git diff firestore.rules
  ```
- **Expected:** zero BE hits (only FE legacy files + comment references — FE task removes those); no rules matches; rules diff shows exactly two removed blocks.

### S5 — run-jobs-ttl regression

- **Confirms:** the TTL path classifier still rejects spread-runs jobs (the surviving semantic after collection deletion).
- **Steps:** `cd functions && npx tsx --test ../tests/functions/run-jobs-ttl-1010.test.ts`.
- **Expected:** `pass 16 fail 0`.

## Manual UI/UX refinement pass

Not applicable — no user-facing surface. BE callable + proxy + deletions only.

⚠ Deploy-window caveat (informational, not a scenario): the FE legacy spread-viewer still calls `submitSpreadRun`, which stops existing once this ships — that path 404s until the FE task removes it (blueprint-sanctioned ordering; GCP may also retain an empty `spreadRunWorker` Cloud Tasks queue — optional console cleanup).

## Findings

None.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| `SPREAD_TIME_SERIES_BATCH` enum member | S2, S4 |
| `callPartnerSpreadTimeSeriesBatch` POST/idToken/fetchWithRetry/null-stripped/PartnerHttpError/`SpreadBatchResponse` | S1, S2 |
| Single-spread caller + run worker deleted | S2 (deletion greps), S4 |
| Proxy logging mirrors convention | S2 (log lines on live leg) |
| Callable validation ≤200 + member shape + verbatim + error mapping (IMPL §3 / TEST-BE) | S1, S2 |
| Build + no dangling refs | S3, S4 |
| Adjacent rules/TTL untouched | S4, S5 |

## Regression / smoke

- `run-jobs-ttl` suite green (S5).
- `functions/scripts/verify/{README.md,run-all.ts}` carry foreign #1909 hunks — hunk-stage at ship.

## Verdict

**PASS** — all five scenarios green; live SA round-trip proven; no findings; ship-eligible.

## Results log

| Date | Run | Result |
|---|---|---|
| 2026-12-09 | S1–S5 executed during `/proj qa` | PASS |
