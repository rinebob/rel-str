# indicator-lib-2017-emit-all-candidates

**Task:** #2017 — BE: post-deploy emit-all-candidates census verify script
(Thread #1996, Blueprint #2014, Topic #261)

Post-deploy census for #2016's emit-all widening: `emitZoneSignals` now
persists EVERY signal candidate (emitted ∪ suppressed — the IBS partition
is display-only classification on the records path) and stamps
`indicators.ibsVersion = IBS_ALGO_VERSION` on every new `st-signals` doc.
This script re-derives the would-be-suppressed classification from live
bars and audits the persisted corpus.

## Run

```powershell
cd functions
npx tsx scripts/verify/indicator-lib-2017-emit-all-candidates.ts
```

Needs ADC (prod Firestore). Read-only — no `ALLOW_PROD_WRITES` needed.

| Env var | Default | Meaning |
|---|---|---|
| `SYMBOLS` | `SPY,QQQ,MSFT` | comma-separated symbol slice for the census |
| `SINCE` | today's PT market date | `marketDate` floor for the doc window — set to the deploy date |
| `EXPECT_LIVE` | unset | `=1` asserts the deploy has happened (post-deploy mode) |
| `PROJECT` | `rel-str` | Firebase project override |

## Legs

- **Self-test (offline, FAIL-loud)** — fabricated zone fixtures fire a
  suppressed-class LONG (close at bar low → `ibs ≈ 0 < T`) and a
  suppressed-class SHORT (close at bar high → `ibs ≈ 1 > 1−T`) through the
  real `detectAllStTrendRiderSignals` emit path; both must still produce
  records stamped `ibsVersion === 1` carrying the failing `ibs`. Pre-#2016
  emitted-only code returns zero output → a reverted emit can't print
  all-PASS. A third leg pins the doc-side re-derivation predicate against
  the canonical `partitionByIbs` on the same fixtures, plus an
  emitted-class control.
- **Recompute** — per symbol, rebuilds V1/V2 candidates on the D/W/2D
  series exactly as the nightly `execute()` does (same `normalizeBars`,
  same `aggregateDailyToTwoDay` fold, same detect calls; IBS ctx built via
  `ibsFilterFromConfig(metadata.defaultConfig)` so config drift tracks)
  → expected signalType sets per `(timeframe, barDate)` and the
  suppressed-class ground truth. Assumes zone/bands are causal (bar-i
  depends only on bars ≤ i); the current last bar is still mutable
  intraday, so parity **defers** those groups.
- **Census** — `st-signals` docs with `marketDate >= SINCE`, filtered to
  the `_ST_TREND_RIDER_` family (other families sharing a barDate are
  reported, not parity-checked). Parity leg: per `(timeframe,barDate)`
  group containing a stamped doc, persisted signalTypes must equal the
  recomputed emitted∪suppressed set — a missing suppressed-class member
  is the exact #2016 regression. A stamped doc on a non-D/W/2D timeframe
  FAILs (no such emit path exists). Re-derivation count: docs classified
  would-be-suppressed via `direction` + `indicators.ibs` + `T` — the docs
  that exist only because of #2016.
- **EXPECT_LIVE legs** — when `EXPECT_LIVE=1`: window docs exist and are
  all stamped, and the suppressible count covers every recompute-expected
  suppressed member at persisted barDates.

## PASS

```
  PASS  self-test: suppressed-class LONG still emits a record
  PASS  self-test: suppressed LONG carries failing ibs + ibsVersion stamp
  ...
  ····  SPY: window 0 doc(s) — stamped 0, unstamped 0, would-be-suppressed 0 | last-bar candidates D:0e/0s W:0e/0s 2D:0e/0s
  ...
  PASS  every stamped doc carries the indicators.ibs field (null allowed — pass-through class)
  ····  corpus: 0 window doc(s) — 0 stamped, 0 unstamped, 0 would-be-suppressed (stamped only)
        0 stamped expected until emit-all deploys + nightly fires — rerun with EXPECT_LIVE=1 post-deploy

11 passed, 0 failed
```

Zero stamped docs **pre-deploy is expected** — the stamp is the deploy
boundary; pre-#2016 corpus is all unstamped and not held to the widened
contract. After `firebase deploy` and the next nightly run, re-run with
`SINCE=<deploy-date> EXPECT_LIVE=1`.

## FAIL

- `self-test: suppressed-class {LONG,SHORT} still emits a record` — the
  emit path reverted to emitted-only (the exact #2016 regression).
- `... persisted == recomputed emitted∪suppressed` — a stamped-doc group is
  missing members the recompute says existed (suppressed half dropped, or
  an extra type persisted). Detail prints both sets.
- `EXPECT_LIVE: every window doc stamped` — post-deploy code wrote a doc
  without `ibsVersion` (partial deploy or a bypass write path).
- `EXPECT_LIVE: suppressible docs cover every recompute-expected
  suppressed member` — recompute says suppressed candidates fired on
  persisted barDates but the corpus holds fewer would-be-suppressed docs
  than expected.
- `stamped doc on a timeframe the strategy never emits` — a post-deploy
  doc on a non-D/W/2D timeframe; no such emit path exists (anomaly).
- `every recomputed signal carries its bar index` — `toZoneSignal` stopped
  stamping `index`; the parity ground truth can't be built.
