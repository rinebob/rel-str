# paper-trading-signal-review-callables-1650

**Task:** #1650 — BE-IMPL: signal-review callables (queue + bundle) (Thread #1117)

**What it verifies:** `handleGetSignalReviewQueue` end-to-end through
the real handler — the PRIMARY ∪ SECONDARY dedupe union,
`lastDailySignalDate`/`lastOpenedAt` merges, and missing `ownerUid` →
`failed-precondition`. The legacy `handleGetSignalReviewBundle` seam
was retired at #1768 — its occurrence-join and stamp checks went with
it; the queue is the surviving surface here.

**Mode:** DRY uses fixture deps — no env, safe in `run-all`. LIVE
(`--live`) exercises `signalReviewProdDeps` against real Firestore —
read-only: it resolves `ownerUid` and fetches real list members. No
writes on either stage.

## Usage

```bash
cd functions
npx tsx scripts/verify/paper-trading-signal-review-callables-1650.ts          # DRY
npx tsx scripts/verify/paper-trading-signal-review-callables-1650.ts --live   # + real Firestore (needs ADC)
```

## Pass

Exit 0 — every check prints `OK`. DRY ends `=== 4 passed, 0 failed ===`;
LIVE adds the prod-deps block.

## Fail

Any `FAIL` line names the broken seam — a queue merge regression, a
wrong error code, or ownerUid resolution drift.
