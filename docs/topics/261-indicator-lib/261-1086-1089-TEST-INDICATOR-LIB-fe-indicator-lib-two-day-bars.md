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

# Test Plan — FE: 2D as a production interval

## Scope

`2D` option on production interval surfaces (signal-detail,
quick-charts, gallery cards), the widened interval-key union, per-surface
fold + dot join, dead-key cleanup, persisted-pref migration safety.

## E2E User Journeys

- On chart-view / signal-detail with a liquid symbol (SPY): select `2D`
  → candles render as Mon-Tue/Wed-Thu/Fri-Mon pairs; Trend Rider dots
  (emitted + suppressed ghosts) land on pair bars; D/W selection still
  works identically (regression).

## Integration Tests

- Per-surface: feeding the loaded daily series produces the 2D bar
  series (fold applied) and the dot join places markers on pair
  end-dates — spec'd like the sandbox's existing 2D pins
  (twoDayZoneDots precedent).

## Unit Tests

- Interval-key union widened; picker option lists include '2D'.
- Persisted-pref sanitizer: stored 'D'/'W' prefs survive; a stored
  '2D' resolves; unknown values fall back as before.
- Each surface's data-map arm has a spec (exhaustive-map coverage).

## Test Seams

- Component-level fixture data (jest-preset-angular conventions);
  fold itself is already spec'd — surfaces get *wiring* pins, not
  re-tests of the fold.

## Test data / fixtures

- `twoDayZoneDots` fixture style from flex-chart-sandbox specs.
- Real-mode SPY for the UAT journey.

## Existing Test Coverage

- Sandbox 2D pins (#1087) cover fold + render on the experiment
  surface; production surfaces need their own arm pins.

## Edge Cases

- Surface holding only a viewport slice — spec/assert the full-series
  fold rule (or the fetch-full-series path).
- Suppressed-dot family on 2D (ghosts must render, merged-family
  convention).
- Interval pref persisted as '2D' then surface opened where 2D is
  unavailable → sanitize to a valid fallback.

## Verify relay

- `npx jest` touched suites green; tsc clean.
- UAT doc legs at `/proj qa` — real-mode visual + regression.
