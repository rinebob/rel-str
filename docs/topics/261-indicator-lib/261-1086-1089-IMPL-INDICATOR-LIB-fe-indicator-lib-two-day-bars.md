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

# Implementation Plan — FE: 2D as a production interval

## Architecture overview

`ChartIntervalKey.TWO_DAY` already exists and the fold is shipped —
sandbox-only. Promotion makes 2D selectable on production surfaces:
the interval pickers on chart-view / signal-detail / quick-charts /
gallery cards gain a `2D` option; each surface folds its fully-loaded
daily series via the shared `aggregateDailyToTwoDay` (FE entry point may
adopt `@st/two-day-bars` or keep the sandbox module as the FE import —
one fold, decided at impl; the contract is the same), renders pair bars,
and joins BE `dotMarkers`/records by pair-bar date.

**The binding rule (from the SHARED contract):** surfaces fold the FULL
loaded series — never a viewport slice. If a surface's data flow only
holds a window, it fetches the full cached series before folding; this
is the pin that keeps FE/BE phase identical.

## Boundary

Covers: interval key wiring (`ProdIntervalKey`/`BarsInterval` widening
per SHARED IMPL), interval picker/menu entries, the per-surface 2D data
path (fold + series build + dot join), and the dead-key cleanup from
#1087 (sandbox key becomes live).

Does **not** cover: fold logic (shipped + spec'd), BE emission (BE area),
contracts (SHARED), sandbox (unchanged — it remains the experiment).

## Files

```
src/app/features/shared/components/flex-chart/…
  interval types / ChartIntervalKey usage sites
src/app/features/savant-trader/utils/chart-indicators/…
  extras-signals D/W mappings → +2D arms
signal-detail / quick-charts / gallery-card surfaces —
  interval selector + per-interval data mapping
chart-toolbar / indicator menu interval lists
```

(Exact files enumerated at impl — grep `BarsInterval.DAILY`, `'W'|'M'`
exhaustive maps, `ChartIntervalKey` switch sites.)

## Contracts

- `BarsInterval`/`ProdIntervalKey` includes '2D'/TWO_DAY — one prod key,
  dead `ChartIntervalKey.TWO_DAY` sandbox-only status ends.
- Dot join: BE `dotMarkers`/`st-signals` dates equal the pair bar's
  END date — the join is by date string, same mechanism as D/W.
- Emitted + suppressed families both render (merged-family convention
  from #1726 — 2D shows the full dot set incl. ghosts).

## Decisions

- FE adopts the **shared** `@st/two-day-bars` fold (not the sandbox
  module) — one contract, one implementation. The sandbox's local copy
  stays as the sandbox's (it was the prototype; prod surfaces consume
  the shared alias).
- Interval UI: '2D' appears wherever D appears (selectors, menus) —
  placement detail is a per-surface micro-decision at impl.
- Data path: fold the already-loaded daily series; no new fetches.

## Sequence / phases

1. Interval-key widening + picker/menu entries (compiles → exhaustive
   errors enumerate every surface needing an arm).
2. signal-detail 2D path (the reference surface).
3. quick-charts + gallery cards.
4. Dead-key cleanup + Records honesty (dotClick/barSnap/pagingState
   payloads stamp '2D' correctly — the #1087 comment fix anticipated
   this widening).

## Verify relay

- Spec pins: each surface's 2D arm (fold applied, dot join on pair
  dates, suppressed families render).
- UAT legs: 2D selectable + candles pair correctly on SPY; emitted and
  suppressed dots land on pair bars; regression D/W unchanged.
- Cross-check vs BE: same symbol 2D dots on FE == 2D `st-signals`
  records (date set equality — the parity audit's visual twin).

## Risks / open seams

- Surfaces that only hold a viewport slice — must fetch full series
  before folding or the phase inverts. Enumerate at impl; the
  conformance audit is the backstop.
- Interval pickers may hardcode D/W/M option lists (labels, icons) —
  grep-driven enumeration, not typed errors.
- localStorage persisted interval prefs: existing users' saved D/W
  selections must not break on the widened union (sanitize/migration
  check like the markerVisibility precedent).
