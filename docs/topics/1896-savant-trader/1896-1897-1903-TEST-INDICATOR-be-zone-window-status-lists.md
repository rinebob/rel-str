**Topic:** Zone window status tracker  
**Topic Slug:** zone-window-status  
**Thread:** Persisted zw status + dropdown lists  
**Thread Slug:** zw-status-lists  
**Issue:** #1903  
**Thread Parent:** #1897  
**Topic Parent:** #1896  
**Domain:** SAVANT-TRADER  
**Type:** TEST  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# Test Plan — BE: st-symbols zone-window status persistence

## Scope

The status computation (`latestHtfWindowStatus`, `computeZoneWindowStatuses`), the `st-symbols` merge-write (`writeZoneWindowStatuses`), and the worker's warn-only wiring — one task under the BE Blueprint.

## E2E User Journeys

- Nightly run completes → every enabled symbol's `st-symbols` doc carries `weeklyZoneWindow`/`monthlyZoneWindow` + barDates — verified via console inspection post-deploy, not automation.
- Manual `stTriggerDaily` run post-deploy → same fields populate immediately (backfill journey).

## Integration Tests

None — the write seam is a stubbed dep; real Firestore integration is covered by the nightly run itself plus the prod-write guard.

## Unit Tests

`tests/functions/zone-window-status.test.ts` (node:test — 10 cases, all implemented and passing):

- `latestHtfWindowStatus` — positive/negative/zero zoneV2 → long/short/neutral; non-finite and missing zoneV2 skipped; null on empty input; picks the most recent point at or before `asOfDate` (never a later one)
- `computeZoneWindowStatuses` — weekly status anchored to last daily bar's date; monthly anchored to last weekly bar's date; absent statuses when a series lacks qualifying points
- `writeZoneWindowStatuses` — merge-write payload carries the five contract fields with `merge: true`
- Guard — write with no injected dep outside Cloud Run/emulator throws via `assertProdWritesAllowed`

## Test Seams

- Highest seam: `computeZoneWindowStatuses` — pure function over bar arrays; no Firebase.
- Write seam: injected `writeStatus` dep stubbed in tests — the guard is the backstop, the stub keeps prod writes impossible under test.

## Test data / fixtures

Literal `OhlcBar[]`/`ZoneWindowPoint[]` fixtures with explicit `zoneV2` values and dates — e.g., weekly bars `2026-11-30 zoneV2: 4` vs `2026-12-07 zoneV2: -2` to exercise "most recent wins" anchoring.

## Existing Test Coverage

- `generateHtfWindowData` alignment logic — already exercised by indicator-computation tests; the status helper shares it.
- `optionsEnabled` stamping — covered by `options-enabled-sync` tests; same write-field precedent.

## Edge Cases

- Empty HTF series → status null/absent, no field written for it
- zoneV2 `NaN`/`undefined` mid-series → skipped, earlier finite point wins
- No daily bars → weekly status absent; monthly still computed from weekly bars
- Write failure inside worker → warn-only log, job still succeeds

## Verify relay

- `cd functions && npm run build`
- `cd functions && npx tsx --test ../tests/functions/zone-window-status.test.ts` — 10/10
