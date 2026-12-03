**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Two-Day Bars  
**Thread Slug:** two-day-bars  
**Issue:** #1086  
**Thread Parent:** #1086  
**Topic Parent:** #261  
**Task:** #1088  
**Domain:** BE  
**Type:** IMPL  
**Status:** Complete  
**Created:** 2026-12-02  
**Last Updated:** 2026-12-02  

# IMPL — BE: Two-day vs daily signal-count analysis script (#1088)

## What was built

**`functions/scripts/two-day-signal-count-1088.ts`** — offline analysis
comparing merged-family Trend Rider signal counts on daily vs
2-trading-day bars, per symbol, with day-shift accounting. Run:

```bash
npx tsx functions/scripts/two-day-signal-count-1088.ts          # 18-symbol default slice
SYMBOLS=SPY,QQQ,AAPL npx tsx …                                  # explicit list
ALL=1 npx tsx …                                                 # every symbol-data doc
DETAIL=1 npx tsx …                                              # per-signal match lines
```

**`shared/st-two-day-bars.ts`** (+ spec, 9 pins) — the BE mirror of the
shipped FE `aggregateDailyToTwoDay` over `OhlcLike` ({d,o,h,l,c,v?}):
series-start anchored sequential pairs, end-dated, index-anchored
(calendar-agnostic — mid-series halts bridge), trailing odd bar copied
not aliased, volume `undefined` iff both sides absent / partial sums
kept / `0+0→0`. This is the fold #1089's production path should consume
so FE/BE chunk identically.

**`indicator-computation.ts`** — `computeIndicatorInterval` exported
(was private) so the script reuses the nightly zone-composition verbatim.

## As-built deviations from the task body

- **Merged family, not uptick-only.** The task names
  `detectAllStTrendRiderSignals`, but the post-IBS nightly path composes
  `detectZoneUptickCandidates + detectZoneZeroCrossCandidates →
  partitionByIbs` inside `generateZoneSignals`. The script uses
  `generateZoneSignals` — the actual production emission composition —
  so counts match what surfaces show (crosses are ~half the candidate
  set; counting upticks alone would understate the noise problem).
- **2D series uses timeframe `'D'`** — the signals are still the
  daily-grain family for naming/partition; real `2D_*` types are #1089's
  decision.
- **Sample = 18-symbol slice** (liquid ETFs + names) — `ALL=1` exists
  for a full-universe sweep. Symbols need ≥90 daily bars (≥45 2D) for
  honest zone warmup; cache-miss symbols skip loudly.

## Results — 2026-12-02, 15 symbols (default slice)

| Metric | V1 | V2 | Total |
|---|---|---|---|
| Daily emitted | 2,358 | 2,072 | 4,430 |
| 2D emitted | 1,124 | 941 | 2,065 |
| **Count delta** | −52% | −55% | **−53%** |

Match accounting (same version+direction, 2D fire within +7 cal-days of
the daily fire): **1,340 matched / 3,090 dropped / 725 new** — i.e. 2D
stops firing ~70% of daily signals but ~35% of its own fires are
pair-boundary artifacts with no daily counterpart.

**Sensitivity check** (`BACK_DAYS=4`, symmetric match window — a 2D fire
can legitimately precede its daily counterpart on path-dependent zones):
**1,450 matched / 2,980 dropped / 615 new**. ~110 of the forward-window
"new" signals were actually backward-shifted counterparts, so the truer
artifact rate is ~30% (615/2,065), not 35%. The −53% headline count is
window-independent and unaffected.

**Timing cost:** matched signals lag **median +1 calendar day, mean
+1.9d** (forward-only run: +2.3 mean / +1 med — the symmetric window
pulls backward-proximate matches in, lowering the mean) — consistent
with pair end-dating (day-1 fires surface on the pair's 2nd day;
Fri–Mon pairs show +3).

Skipped: DIA, SMH, TLT — no `symbol-data` docs (not in the cached
universe); skips print their reason.

## Read for the #1089 decision

The hypothesis holds quantitatively: **~53% fewer signals at ~1-day
median lag**. Caveats worth the promotion discussion:

- The ~30% "new on 2D" artifact rate is the cost side of fold phasing —
  paired bars synthesize zone transitions no daily bar had.
- Start-anchored phasing means a history backfill re-phases every pair
  (binding note #2 on #1089 — consider end-anchoring at promotion).
- Weekly comparison for context: this report doesn't run W (already a
  shipped interval); the D-vs-2D gap is the decision-relevant number.
- The IBS partition runs at threshold 0.5 with wall-clock `now` on both
  series — results on today's developing bar vary marginally by run
  time; whether 0.5 is the right *regime* for 2-day bars is itself a
  #1089 question.
- BE pairing anchors at `symbol-data` series start, FE at chart-store
  series start — if the histories differ in length parity, pair phase
  inverts between surfaces. Doesn't affect this script; matters for
  #1089 promotion.

## Verified

- `npx jest st-two-day-bars` — 11/11 green (review remediations added:
  empty-input, real Monday-holiday fixture, barStatus-from-second-bar
  pin).
- `tsc --noEmit` (functions) — clean.
- Live runs: forward +7d window (primary) and `BACK_DAYS=4` symmetric
  (sensitivity), 15/18 default-slice symbols against prod `symbol-data`
  (3 cache misses, loud skips); report output above.

## Review remediation notes (261-1086-1088 CODE-REVIEW)

- `@st/two-day-bars` alias registered (root tsconfig + functions
  tsconfig + jest moduleNameMapper) — the #1089 convergence seam is
  wired per the shared-module convention.
- `foldBars` spreads the SECOND bar (`{...b}`) for merged pairs — an
  end-dated bar takes `barStatus`/extra fields from the day it's dated
  to (was `{...a}`: a day-2 bar could carry day-1's interim flag;
  pinned in spec). The FE fold builds explicit fields and cannot leak.
- Match window widened to symmetric (`BACK_DAYS` env); DETAIL output now
  prints the counted pairs/additions (was a divergent re-`find`).
- True median (averaged middle pair on even counts); static
  `getFirestore` import; dead `version` field/param, redundant casts,
  and the `OhlcBar` import removed; skip reasons print; `PROJECT`/
  `BACK_DAYS` documented in usage.
