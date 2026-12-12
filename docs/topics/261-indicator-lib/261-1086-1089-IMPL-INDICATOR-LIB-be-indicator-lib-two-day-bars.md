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

# Implementation Plan — BE: 2D signal computation, emission, ingest

## Architecture overview

The BE already has every piece except the wiring: `computeIndicatorInterval`
(exported in #1088) computes zone data on any `OhlcBar[]`, `generateZoneSignals`
emits the merged family (uptick + zero-cross → IBS partition) for a given
timeframe string, and `aggregateDailyToTwoDay` folds the loaded daily series.
Promotion adds '2D' as a third computable timeframe through the two existing
paths — the nightly `st-trend-rider.strategy` emission (writes `st-signals`
records) and `generateSymbolSignals` (chart response series + dotMarkers).

**Bars never cross the wire.** Both paths load daily bars, fold in memory,
compute, emit — records and response carry signal data dated to the 2D
pair bars. The fold contract (SHARED IMPL): always fold the full loaded
series from its first bar — the `symbol-data` series is the canonical
full history.

## Boundary

Covers: nightly emission path, chart-response path (`generateSymbolSignals`
2D block + dotMarkers), `st-signals` `2D_*` record writes, and the
`auto-paper-ingest-pass` whitelist. Also `computeIbs` availability wiring —
verify '2D' behaves (availability is date-keyed; last end-dated bar must
gate like D's last bar).

Does **not** cover: contract types (SHARED), FE rendering (FE), new
collections (none — in-memory decision), sandbox behavior (shipped).

## Files

```
functions/src/st-cloud-function/indicator-computation.ts
  — modified: twoDay block beside daily/weekly in generateSymbolSignals;
    generateZoneDotMarkers/'D'-literal paths take '2D'
functions/src/st-cloud-function/…st-trend-rider.strategy (nightly)
  — modified: fold daily → compute 2D → write 2D_* st-signals records
functions/src/paper-trading/auto-paper-ingest-pass (or wherever the
  signal-type whitelist lives) — modified: whitelist += 2D_* types
tests/functions/…                              — spec additions
```

## Contracts

- `generateZoneSignals(data, bars, version, '2D')` — timeframe literal;
  signalType strings derive `2D_ST_TREND_RIDER_{version}_{dir}` from the
  SHARED contract (verify the signalType builder parameterizes timeframe
  — it did for 'D'/'W').
- `st-signals` records: `timeframe: '2D'`, `signalType: 2D_*` —
  same doc shape as D_* records.
- Paper ingest whitelist: append the four `2D_*` literals to the
  existing `D_*` allowlist.
- Prod gate parity: nightly emission's ≥45-daily/≥30-weekly preconditions
  apply to the daily series; the 2D path additionally needs ≥45 folded
  bars (≈90 daily) for honest zones — mirror the #1088 gate.

## Decisions

- IBS partition unchanged (`partitionByIbs`, threshold 0.5, wall-clock
  availability) — same contract on the folded series; calibration is a
  recorded follow-up, not a gate.
- Response shape: `twoDay` series block beside `daily`/`weekly` — FE
  reads it the same way.
- Emission on the developing last pair is allowed (matches D behavior:
  detectors scan all bars; IBS availability governs the last bar's
  pass-through).

## Sequence / phases

1. Plumbing: '2D' through `computeIndicatorInterval`/`generateZoneSignals`/
   `generateZoneDotMarkers` call sites (verify each literal site).
2. Nightly emission → `st-signals` 2D records.
3. `generateSymbolSignals` twoDay response block + dotMarkers.
4. `auto-paper-ingest-pass` whitelist.

## Verify relay

- node:test suites beside the emission path (indicator-marker-path
  conventions) + a fixture proving records carry `timeframe:'2D'` +
  `2D_*` types.
- Verify script leg on real Firestore post-deploy: emitted 2D records
  exist for a tracked symbol with dates landing on expected pair dates.
- Spot-check one symbol's 2D record dates against a manual fold
  (the conformance story FE will mirror).

## Risks / open seams

- Exhaustive timeframe maps (`'D'|'W'|'M'` literals) scattered through
  the emission path — tsc will surface the typed ones; string-literal
  maps need grep (`'D_` / `'W_` / timeframe switches).
- Paper ingest pulls 2D signals into real paper trades once whitelisted —
  that's the accepted scope (full path), but flag at QA: first live
  ingest should be eyeballed before it compounds.
