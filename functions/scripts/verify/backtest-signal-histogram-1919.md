# Verify guide — #1919 SHARED: histogram artifact contract + aggregateSignalRows

Task #1919 (Thread #1901, Topic #1900 — Signal Analytics / Historical Signal Date Histogram). Scope: `shared/signal-histogram-artifact.ts` (artifact contract) and `shared/signal-histogram-aggregate.ts` (pure filter→bucket function).

## `backtest-signal-histogram-1919-aggregate.ts`

**Pipeline stage:** the whole task surface — contract constants, artifact shape round-trip, and every `aggregateSignalRows` filter path — exercised by running the real `shared/` module under tsx against an artifact-shaped payload (the shape #1921 will write and #1922 will read). No Firestore involved — nothing in this task touches the backend.

**Usage (from `functions/`):**

```
npx tsx scripts/verify/backtest-signal-histogram-1919-aggregate.ts
```

No flags, no env vars, no ADC needed — pure computation.

**Pass:** every check prints `PASS` and the script exits 0 with `ALL CHECKS PASSED` — version constant = 1, `UNCLASSIFIED = 'unclassified'`, JSON round-trip preserves the artifact shape, unfiltered buckets match hand-computed expectations, each filter dimension narrows correctly, cross-filters AND, `lists` ORs, and attr-table misses bucket under `unclassified` instead of being dropped.

**Fail:** any `FAIL` line with the check name; nonzero exit. A fail means the shared module or contract drifted — fix the code (or the expectation, if the contract intentionally changed) before relying on the artifact downstream.
