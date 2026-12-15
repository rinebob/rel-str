# #1824 — twoDay Response Block Audit

**Script:** `indicator-lib-1824-twoday-response.ts`
**Task:** #1824 · Blueprint #1818 · Thread #1086 (2D promotion)
**Env:** needs ADC (prod Firestore) · read-only · ~seconds

## What it verifies

`computeSymbolIndicatorSeries` folds the loaded daily series via the
shared `aggregateDailyToTwoDay` (start-anchored, end-dated pairs) and
emits a `twoDay` block beside `daily`/`weekly`/`monthly`. On live prod
`symbol-data` the audit checks:

- `intervals.twoDay` exists; all five indicator families are index-aligned
  to a locally re-folded series and every point `d` is a pair END date.
- The zone attach gate (≥45 folded bars + ≥30 weekly bars) yields
  `dotMarkers.zoneV{1,2}` as `{emitted, suppressed}`; every zone marker
  carries a `2D_ST_TREND_RIDER_{V1,V2}_{LONG,SHORT}` signalType and a `d`
  equal to its folded bar's end date.
- `htfWindows.weekly` is attached (weekly is 2D's HTF context).
- `filterResponse` opt-in: `twoDay` is stripped under `DEFAULT_INTERVALS`
  and surfaces when the request lists `ChartInterval.TWO_DAY`.

## Usage

```bash
cd functions
npx tsx scripts/verify/indicator-lib-1824-twoday-response.ts
```

| Flag / env | Values | Meaning |
|---|---|---|
| `SYMBOLS` | comma list, default `SPY` | Symbol slice to audit |
| `PROJECT` | default `rel-str` | Firebase project override |

## Expected output

```
PASS  SPY: series loaded
PASS  SPY: intervals.twoDay present
PASS  SPY: indicator points == folded length
…
····  SPY: 1869 daily → 935 2D bars, 74 V1 + 50 V2 emitted dots
10 passed, 0 failed
```

Marker counts vary with the symbol's history — what matters is every
count is a real `2D_*` type on a pair end-date, and 0 failures.
