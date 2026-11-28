# strat-manage-exit-scan-1715 — 2 PM scan → EOD finalizer (#1715)

Verifies the #1715 reconcile/finalizer rewrite of `manageExitScanPass`
against real Firestore with scratch docs: the per-tick shadow-eval is the
primary evaluator, and the 2 PM pass now reconciles the day's matrix
instead of rebuilding blind — fresh/terminal priors carry verbatim
(no duplicate eval), stale/missing records re-evaluate via the SA daily
series (the RH-outage fallback), settled positions finalize to real
verdicts instead of dropping, and orphan priors never disappear.

```bash
cd functions && npx tsx scripts/verify/strat-manage-exit-scan-1715.ts
```

**Env:** ADC with Firestore access (rel-str). No RH MCP needed — the SA
historical endpoint needs no RH session (that's the point of the
fallback).

**What it seeds:** five `verify-1715-*` artifacts on real Firestore —

- `verify-1715-open-fresh` (T1) — OPEN put spread; prior docs carry a
  fresh tick `open` record on every rule (stamped today) → asserts the
  pass fetches its legs **zero** times and carries the records verbatim
  (AC3)
- `verify-1715-open-new` (T2) — OPEN put spread with no priors →
  full SA-series eval writes new records (decaying marks fire
  target-90; hold-to-expiry stays open)
- `verify-1715-settled` (T3) — EXPIRED single short put, contractID
  present → series path reaches the expiry bar → `expired` verdict
  with intrinsic at the real `2026-11-25` SDS close
- `verify-1715-settled-noid` (T4) — EXPIRED leg with no `contractID`
  (legacy/malformed shape) → intrinsic-at-own-expiry fallback still
  finalizes the row
- `verify-1715-ghost` — prior record for a position no longer in the
  repo listing → carried verbatim (reconcile never shrinks the matrix)

**Real surfaces exercised:** `listAllPositions` (real query over the
seeded trade docs), `readResultDoc`/`writeResultDoc` on real
`st-options-analysis-results`, `strategyInstanceDailyAnalysisRef`
observability write, `getCachedBarsFromSymbolData` underlying closes,
and a live probe of `callPartnerHistoricalOptionsContractV2` (the
fallback's data source). `fetchSeries` is a counting canned stub so the
matrix verdicts stay deterministic; `listActiveInstances` is injected
(the reader was verified under earlier tasks).

**Pass criteria:** 16 checks — seed/probe liveness, T1 zero-fetch carry,
T2 eval verdicts + one fetch per leg, T3 series-path `expired` with real
intrinsic, T4 intrinsic fallback, orphan carry, all six rule docs
written, observability counts (`scanned=1 carried=1 finalized=2
skipped=0`), second-run idempotence (zero new fetches), cleanup.

**Failure modes:** any FAIL line + non-zero exit. A missing SDS bar for
`2026-11-25` aborts early with one FAIL (adjust `SETTLED_EXPIRY` to a
recent trading day). Scratch docs are deleted at the end; a crashed run
leaves `verify-1715-*` docs which the next run's pre-cleanup removes.
