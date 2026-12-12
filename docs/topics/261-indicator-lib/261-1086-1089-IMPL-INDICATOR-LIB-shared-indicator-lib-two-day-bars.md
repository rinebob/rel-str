**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Two-Day Bars  
**Thread Slug:** two-day-bars  
**Issue:** #1089  
**Thread Parent:** #1086  
**Topic Parent:** #261  
**Domain:** INDICATOR-LIB  
**Type:** IMPL  
**Status:** Approved  
**Created:** 2026-12-03  
**Last Updated:** 2026-12-03  

# Implementation Plan — SHARED: 2D contracts, fold conformance, Pine mirror

## Architecture overview

Promote 2-trading-day bars from sandbox experiment to a real interval.
The fold is **in-memory everywhere**: `aggregateDailyToTwoDay`
(`@st/two-day-bars`, shipped in #1088) is the single fold both FE and BE
call on the daily series they already hold — no `two-day` collection, no
new write path. Signals are emitted per surface by the existing
merged-family path (`generateZoneSignals` composition); 2D just becomes
a third valid timeframe alongside D/W.

**Binding contract — same-series anchoring:** every consumer folds the
FULL series from its first bar. A consumer that folds a truncated slice
can land one day out of phase with every other surface — bars and dots
disagree. This is the load-bearing invariant; it's pinned in the
parity audit, not just documented.

## Boundary

Covers: signal-type/timeframe contract widening, the interval-key type
decision (`ProdIntervalKey`), the fold conformance check, and the Pine
mirror + parity audit.

Does **not** cover: BE emission wiring (BE area), FE surface rendering
(FE area), the sandbox (already shipped), or whether the IBS threshold
of 0.5 is well-calibrated for 2-day bars (recorded as a calibration
follow-up, not a gate).

## Files

```
shared/st-types.ts                  — modified: StSignalType += 2D_*;
                                      timeframe 'D'|'W'|'M' → + '2D'
shared/st-two-day-bars.ts           — contract doc: same-series anchor
                                      invariant (no code change expected)
shared/st-two-day-bars.spec.ts      — unchanged (contract already pinned)
rb-ps/rb-ta/ind/rb-st-zones.pine    — modified: 2D pair-fold + detector
                                      path (uptick + zero-cross)
functions/scripts/verify/indicator-lib-*-pine-parity.ts — modified:
                                      2D parity legs + same-series
                                      conformance check (FE vs BE fold
                                      on real series)
```

## Contracts

```ts
// shared/st-types.ts (or wherever StSignalType lives — verify at impl)
type StSignalType =
  | 'D_ST_TREND_RIDER_V1_LONG' | 'D_ST_TREND_RIDER_V1_SHORT'
  | 'D_ST_TREND_RIDER_V2_LONG' | 'D_ST_TREND_RIDER_V2_SHORT'
  | '2D_ST_TREND_RIDER_V1_LONG' | '2D_ST_TREND_RIDER_V1_SHORT'
  | '2D_ST_TREND_RIDER_V2_LONG' | '2D_ST_TREND_RIDER_V2_SHORT'
  | /* W_* family … */

type StTimeframe = 'D' | '2D' | 'W' | 'M';  // StSignalEntry.timeframe
```

**`ProdIntervalKey` decision:** introduce a prod-interval key union that
includes `TWO_DAY` (or widen `BarsInterval`) and delete the dead
`sandbox`-only tax in prod Records — the #1087 review deferred this
here. Chosen: **widen for real** — `ChartIntervalKey.TWO_DAY` stops
being a dead key and prod Records carry '2D' honestly.

## Decisions

| Decision | Answer | Evidence |
|---|---|---|
| Storage | In-memory fold, no collection | ~ms pairwise merge; loader already holds daily; drift risk of a second store eliminated |
| Anchoring | Start-anchored (shipped fold) + full-series contract | End-anchoring re-phases daily → emitted records vs displayed bars disagree; rejected. Conformance pinned by audit |
| Scope | Full path — compute + records + paper ingest + all FE surfaces | User directive 2026-12-03 |
| Pine | Mirror + parity audit (convention) | Signal-family user directive 2026-11-24 |
| IBS regime | 0.5 ships unchanged; calibration follow-up if live results prove over/under-filtered | #1088 analysis used prod threshold |
| Artifact rate accepted | ~30% of 2D fires are pair-boundary artifacts | #1088: 4,430→2,065 (−53%) at med +1d |

## Sequence / phases

1. Contract widening (`st-types` + interval keys) — blocks everything.
2. Fold conformance check inside the parity-audit script (compare
   FE-loaded series vs symbol-data first-bar + pair dates on 3+ symbols).
3. Pine 2D mirror + parity legs.

## Verify relay

- Spec additions beside `st-types` where signal-type lists are pinned
  (search existing `StSignalType` spec coverage first).
- Parity audit new legs live-verified on SPY/QQQ.
- The fold itself needs no new tests — contract already pinned 11×.

## Risks / open seams

- **Series-start divergence:** if FE chart-store ever loads a sliced
  history, phase inverts — the conformance leg must be run on the real
  chart-store series, not a fixture.
- **'2D' in `timeframe`:** grep for exhaustive switch/Record maps over
  `'D'|'W'|'M'` — every exhaustive site becomes a compile error or a
  silent miss (see FE IMPL for the surface list).
- **IBS calibration:** unmeasured on 2-day bars; recorded, not gated.
