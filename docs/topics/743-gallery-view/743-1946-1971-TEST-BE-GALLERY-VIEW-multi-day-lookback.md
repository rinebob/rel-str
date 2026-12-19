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
**Last Updated:** 2026-12-18  

# Test Plan — BE: Multi-Day Signal Lookback

## Scope

`backfillSignalTrade` action-day entry basis — `SignalPick.entryAsOf`
consumption in `functions/src/paper-trading/passes/backfill-signal-trade.ts`.

## E2E User Journeys

- None at BE level — the FE UAT exercises the click → cohort at
  action-day marks end-to-end; BE coverage is unit + in-memory seam
  replay.

## Integration Tests

- In-memory store replay (existing `makeDeps` harness): a pick with
  `entryAsOf: 'action-day'` + `signalBarDate` 3 days back produces a
  trade whose entry fill carries the last stored bar's date — identical
  fields to a same-day mint except `signalBarDate` provenance.

## Unit Tests

Spec legs in `tests/functions/paper-trading/backfill-signal-trade.test.ts`:

- action-day pick, entry = last stored bar's date, `daysHeld` 0, no
  back-marks (marks map begins at entry)
- provenance pinned: `signalBarDate`, `signalId`/`signalDedupeKey`, and
  `origin.signalId` all carry the *signal's* date — only fill dates move
- staged expression tickets stay staged (no inline drain) — the
  `entryDate < marketDate` branch proves it
- weekend action day: `now()` Saturday → entry resolves to Friday's bar
- no stored bar on/before action day → `no stored bar` error (same
  failure shape as same-day)
- regression: pick without `entryAsOf` behaves byte-identical to today
  (all existing historical + same-day legs untouched and green)
- dedupe: same pick minted again → `deduped` regardless of `entryAsOf`

## Test Seams

- `backfillSignalTrade(pick, deps)` with the in-memory dep harness —
  the seam every existing leg uses; no new seams.

## Test data / fixtures

```ts
const pick: SignalPick = {
  symbol: 'AAPL',
  signalBarDate: '2026-12-09',
  signalType: 'D_ST_TREND_RIDER_V1_LONG',
  entryAsOf: 'action-day',
};
// bars: 2026-12-09 (signal bar), …, 2026-12-12 (last stored = Friday)
// now(): 2026-12-13T15:00Z (Saturday) → entry must be 2026-12-12
```

## Existing Test Coverage

`backfill-signal-trade.test.ts` pins backdated fill, same-day staging,
dedupe, doc-free `synthesizeComputedSignal` — extend the file; the new
legs mirror the same-day describe.

## Edge Cases

- Action day = signal day (`entryAsOf` on a today pick) — degenerates
  to the same-day shape.
- Suppressed/other-timeframe picks — `entryAsOf` applies to any
  mintable `signalType`; no type gating added.

## Verify relay

```
npx jest tests/functions/paper-trading/backfill-signal-trade.test.ts
cd functions && npm run test:paper-trading
```
