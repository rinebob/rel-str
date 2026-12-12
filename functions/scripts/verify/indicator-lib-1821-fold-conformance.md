# #1821 — Same-Series Fold Conformance Audit

**Script:** `indicator-lib-1821-fold-conformance.ts`
**Task:** #1821 · Blueprint #1817 · Thread #1086 (2D promotion)
**Env:** needs ADC (prod Firestore) · read-only · ~seconds

## What it verifies

The 2D contract (pinned in `shared/st-two-day-bars.ts`) requires every
surface to fold its **full** daily series from the first bar — never a
truncated slice. A surface folding a window that starts mid-history lands
on the opposite parity phase and produces a different pair set entirely.
This audit proves, on live prod data, that the two fold inputs are the
same series:

- **FE fold input** — literal replica of `chart.service.ts`
  `fetchSymbolBars`: every `symbol-data/{symbol}/daily` year shard,
  concat `bars`, sort by `d`.
- **BE fold input** — `getCachedBarsFromSymbolData(symbol, '9999-12-31')`;
  the far-future `marketDate` disables the `<= marketDate` trim, yielding
  the full-history series the nightly emitter folds.

Checks per symbol: both series non-empty, identical first daily bar,
identical series length, identical folded pair end-date set
(`aggregateDailyToTwoDay` output dates). A self-test leg runs once per
invocation and asserts the comparator **rejects** an offset-by-one and a
tail-truncated series — a conformance check that can't fail isn't a check
(AC3: mismatched parity FAILS loud, never warns).

## Usage

```bash
cd functions
npx tsx scripts/verify/indicator-lib-1821-fold-conformance.ts
```

| Flag / env | Values | Meaning |
|---|---|---|
| `SYMBOLS` | comma list, default `SPY,QQQ,MSFT` | Symbol slice to audit |
| `PROJECT` | default `rel-str` | Firebase project override |

## Passing

Every check prints `PASS`, summary shows `0 FAIL`, exit code 0:

```text
PASS  SPY: both series non-empty
PASS  SPY: identical first daily bar
PASS  SPY: identical series length
PASS  SPY: identical folded pair end-date set
PASS  SELF-TEST: offset-by-one fold input is rejected
PASS  SELF-TEST: tail-truncated fold input is rejected
... (per symbol)
14 PASS / 0 FAIL
```

## Failing

Any divergence prints `FAIL` with the contract and first mismatched pair,
and the script exits 1. First action: determine which side drifted — a
new bound/filter in `chart.service.ts`, or a changed trim/source in
`data-loader.ts` — then either revert the drift or update the replica in
the script deliberately (the replica is the contract record).

## Related

- Node:test pin for the comparator semantics:
  `tests/functions/fold-conformance-1821.test.ts`
  (`npx tsx --test ../tests/functions/fold-conformance-1821.test.ts`
  from `functions/`)
- Fold implementation: `shared/st-two-day-bars.ts` (`aggregateDailyToTwoDay`)
