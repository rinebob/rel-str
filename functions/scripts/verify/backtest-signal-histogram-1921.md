# Verification — #1921 BE histogram generator + committed artifact

Task #1921 (Topic #1900 / Blueprint #1917 / Thread #1901): the offline
generator `scripts/analysis/signal-histogram-generate.ts` — resolves the
universe via `resolveUniverse`, recomputes every daily V1+V2 zone signal
per symbol (`getCachedBarsFromSymbolData` → ≥90-bar gate →
`computeIndicatorInterval` → `generateZoneSignals(...).emitted`), joins
`st-symbols` attrs, dedupes (symbol,date,direction), and writes the
committed asset `src/assets/data/signal-histogram.json`.

The pure halves are unit-pinned by
`scripts/analysis/signal-histogram-universe.spec.ts` (stub `db`, no env).
The script below proves the **real committed artifact** — contract shape,
sort/dedupe invariants, universe counts — and ground-truths generated
dates against live `st-signals` emission records.

## `backtest-signal-histogram-1921-generate.ts`

```powershell
cd functions
npx tsx scripts/verify/backtest-signal-histogram-1921-generate.ts
```

**Env:** needs ADC (prod reads only — no writes, no `ALLOW_PROD_WRITES`).
`ART=<path>` overrides the artifact path; `SYMBOLS=SPY,QQQ` overrides the
spot-check symbol list.

**Legs:**

1. **Artifact shape** — parses as `SignalHistogramArtifact`; version,
   `generatedAt`, `signalTypes`, `universe`, `symbols`, `signals` all
   well-formed; every row's symbol is keyed in the attr table; rows
   sorted by `(d, s)` and fully deduped on `(s, d, dir)`. Per-row `t`
   is a non-empty sorted `string[]` of registered type ids
   (`signalTypeId`); `signalTypes` deep-equals the code registry
   (`SIGNAL_HISTOGRAM_TYPES`); the co-fire census (`t.length > 1`)
   is counted and every `t` id resolves against the registry.
2. **Ground truth vs `st-signals`** — per spot symbol, each real
   `CONFIRMED` doc (symbol, timeframe `D`, signalType contains
   `ST_TREND_RIDER`) must sit within **±5 calendar days** of a
   same-direction generated row. Per-symbol gate ≥40% of CONFIRMED keys
   covered (symbols with ≥3), plus an overall ≥50% floor. Exact equality
   is deliberately *not* the contract — see "Why coverage, not equality"
   below. INTERIM-key misses and generated-only rows are INFO.
3. **Universe counts sanity** — `resolved ≤ union`; attr table size ≥
   resolved.

**PASS:** `ALL CHECKS PASSED`, exit 0.
**FAIL:** the offending check prints `FAIL` + detail, exit 1.

## Why coverage, not equality (IMPL-BE §Verification deviation)

The AC's "dates should match the real emission record" cannot be literal:
the two sets are computed differently by design.

- **Partial-bar evaluation.** Prod's `st-signals` writer runs
  `detectLastBarSignals` once per run on the run-day bar *as it existed
  intraday* (pre-market/partial). The artifact recomputes over completed
  bars. Signals that fired on a developing bar (INTERIM docs) routinely
  land on a different date — or not at all — when recomputed on the
  final bar.
- **Bar revisions.** `symbol-data` bars are re-synced and adjusted
  (dividends, splits, repairs); a signal recorded in Oct 2026 was
  computed on October bars as they existed then.
- **Detector scope.** Prod records only `detectZoneUptickCandidates`
  results; the artifact emits the union of uptick + zero-cross
  candidates (`generateZoneSignals(...).emitted` per IMPL-BE §Module 2)
  — so generated-only rows are expected.

Observed on 2026-12-10 (SPY+QQQ): CONFIRMED coverage 93% (13/14 keys)
within ±5d — SPY 7/7 exact, QQQ 5 exact + 1 near + 1 six-day miss
(`2026-10-29|short`). Wider sampling (7 symbols) ran ~27–100% exact on
CONFIRMED keys; JPM/MSFT mid-Oct clusters sit at the 50% per-symbol
floor. The gates catch a *broken* recompute (≈0% overlap) while
tolerating structural drift.

Reference numbers as of the v2 regen on 2026-12-16 (drift expected —
counts are sanity bounds, not pinned): 344 processed / 5 skipped,
75,051 deduped rows (94,951 pre-dedupe → 19,900 co-fired rows
carrying `t.length > 1`; V1-only 30,265, V2-only 24,886),
349 attr-table symbols, date range 2019-08-19 → 2026-12-16,
artifact ≈5.5 MB.
