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

# Test Plan — SHARED: 2D contracts, fold conformance, Pine mirror

## Scope

Contract widening (`2D_*` signal types, `timeframe: '2D'`), the
same-series fold conformance check, and the Pine 2D mirror + parity
audit. The fold's own contract is already pinned (11 specs, #1088).

## E2E User Journeys

None — no user-facing surface in this area. The conformance leg's
output IS the journey: run the parity audit, read PASS/FAIL lines.

## Integration Tests

- **Same-series conformance** (in the parity-audit script, live):
  for SPY/QQQ/MSFT, fold the FE-side loaded daily series and the
  `symbol-data` series — assert identical first-bar dates, pair count,
  and every pair's end date. A parity-mismatched history must FAIL loud.
- **Pine parity legs** (existing audit scripts): 2D detector output
  Pine-vs-TS on real series — emitted index/date sets equal, the
  convention for every signal family.

## Unit Tests

- `StSignalType`/`StTimeframe` union pins — wherever sibling signal-type
  lists are asserted today, add the four `2D_*` literals + `'2D'`.
- No new fold specs — contract fully pinned by
  `shared/st-two-day-bars.spec.ts` (11 pins incl. barStatus provenance,
  holiday fixture, empty input, volume semantics).

## Test Seams

- Parity-audit script fixtures (real `symbol-data` + FE-side series).
- The signalType builder — assert `'2D'` produces
  `2D_ST_TREND_RIDER_V1_LONG` etc. (not `D_…`).

## Test data / fixtures

- Real prod `symbol-data` for SPY/QQQ/MSFT (conformance + parity legs).
- Existing fold spec fixtures cover synthetic edge cases already.

## Existing Test Coverage

- `shared/st-two-day-bars.spec.ts` — 11 pins, the fold contract.
- Parity-audit scripts exist for D/W families — this adds '2D' legs.

## Edge Cases

- Holiday-shortened weeks (Fri+Tue pairing), mid-series gaps,
  trailing odd bar, volume-absent pairs — all already pinned; the
  conformance leg re-verifies on real data.
- Series whose length parity differs between surfaces — the explicit
  failure mode the conformance leg exists to catch.

## Verify relay

- `npx jest` on touched spec files.
- Parity-audit script run on prod data — PASS lines for 2D legs +
  conformance check.
