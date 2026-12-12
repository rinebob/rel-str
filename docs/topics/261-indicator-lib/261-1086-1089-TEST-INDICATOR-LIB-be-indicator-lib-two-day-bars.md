**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Two-Day Bars  
**Thread Slug:** two-day-bars  
**Issue:** #1089  
**Thread Parent:** #1086  
**Topic Parent:** #261  
**Domain:** INDICATOR-LIB  
**Type:** TEST  
**Status:** Approved  
**Created:** 2026-12-03  
**Last Updated:** 2026-12-03  

# Test Plan — BE: 2D signal computation, emission, ingest

## Scope

'2D' through `computeIndicatorInterval`/`generateZoneSignals`/
`generateZoneDotMarkers`, nightly `st-trend-rider.strategy` emission
writing `2D_*` `st-signals` records, `generateSymbolSignals` twoDay
response block, `auto-paper-ingest-pass` whitelist.

## E2E User Journeys

- Deployed nightly run emits `2D_*` `st-signals` records for a tracked
  symbol; record dates land on expected pair end-dates; paper-ingest
  picks them up (whitelist verified on the wire).

## Integration Tests

- node:test suites beside the emission path (indicator-marker-path
  convention): fixture bars → fold → `generateZoneSignals('2D')` →
  emitted set has `2D_*` signalTypes + `timeframe:'2D'`.
- Response-shape leg: `generateSymbolSignals` output carries the
  `twoDay` series block + 2D dotMarkers.

## Unit Tests

- SignalType builder: `'2D'` → `2D_ST_TREND_RIDER_{V1,V2}_{LONG,SHORT}`.
- Whitelist contains all four `2D_*` literals.
- Gate arithmetic: ≥90 daily → fold → ≥45 2D bars precondition.

## Test Seams

- The emitters' records-write boundary (stub Firestore like existing
  tests) — assert written docs' `signalType`/`timeframe` fields.
- `generateSymbolSignals` response object shape.

## Test data / fixtures

- Synthetic OhlcBar fixtures (existing test conventions).
- Live leg: SPY `symbol-data` — fold, emit, read back on the wire.

## Existing Test Coverage

- `generateZoneSignals`/'D' path fully covered by IBS partition
  contract suites (#1725/#1728) — '2D' is a new timeframe arm on the
  same seams.

## Edge Cases

- Last developing pair (IBS availability gating the end-dated bar).
- <90-daily-bar symbols (2D path must skip, not emit half-warmed zones).
- Trailing odd bar emitting a signal (allowed — mirrors D developing
  bar; pin the intent).

## Verify relay

- `npm run test:sds`-adjacent node:test suites green.
- Post-deploy live leg: 2D records present, dated correctly, ingested.
