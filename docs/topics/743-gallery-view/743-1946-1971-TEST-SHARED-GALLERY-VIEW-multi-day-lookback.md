**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Multi-Day Signal Lookback  
**Thread Slug:** gallery-multi-day-signal-lookback  
**Issue:** #1971  
**Thread Parent:** #1946  
**Topic Parent:** #743  
**Domain:** GALLERY-VIEW  
**Type:** TEST  
**Status:** Complete  
**Created:** 2026-12-16  
**Last Updated:** 2026-12-16  

# Test Plan — SHARED: Multi-Day Signal Lookback

## Scope

`SignalPick.entryAsOf` contract addition in
`shared/paper-trading-contracts.ts`. One task's surface — no behavior
lives here, only the shared vocabulary both areas consume.

## E2E User Journeys

- None — contract-only change; behavior coverage lives in the BE/FE plans.

## Integration Tests

- Type-level only: `npx tsc --noEmit` proves both consumers compile
  against the widened interface (an absent `entryAsOf` must remain a
  valid `SignalPick` — the back-compat pin).

## Unit Tests

- If `shared/paper-trading-contracts.spec.ts` exists: a pick literal
  without `entryAsOf` still type-checks/constructs; a pick with
  `'action-day'` constructs; a bogus value is unrepresentable
  (compile-time union — no runtime validator needed unless the file
  already ships one).
- If no contract spec exists: no new spec file for a type widening —
  the BE mint specs pin the behavioral contract.

## Test Seams

- Compile boundary (`tsc`) + the BE mint specs that consume the field —
  no runtime seam in shared.

## Test data / fixtures

```ts
const pickBackdated: SignalPick = { symbol: 'AAPL', signalBarDate: '2026-12-10', signalType: 'D_ST_TREND_RIDER_V2_LONG' };
const pickActionDay: SignalPick = { ...pickBackdated, entryAsOf: 'action-day' };
```

## Existing Test Coverage

`paper-trading-ids.spec.ts` covers id/desc derivations; contract shape
pins live where they exist today — extend, don't create a new file for a
single optional field.

## Edge Cases

- `entryAsOf: undefined` ≡ `'signal-bar'` — the default branch in BE.
- A same-day pick with `entryAsOf: 'action-day'` — degenerates to
  today's same-day-staged behavior (BE pins this).

## Verify relay

```
npx jest shared/
npx tsc --noEmit
```
