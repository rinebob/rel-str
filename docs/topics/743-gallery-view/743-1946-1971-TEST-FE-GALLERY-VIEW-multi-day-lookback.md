**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Multi-Day Signal Lookback  
**Thread Slug:** gallery-multi-day-signal-lookback  
**Issue:** #1971  
**Thread Parent:** #1946  
**Topic Parent:** #743  
**Domain:** GALLERY-VIEW  
**Type:** TEST  
**Status:** Draft  
**Created:** 2026-12-16  
**Last Updated:** 2026-12-16  

# Test Plan — FE: Multi-Day Signal Lookback

## Scope

Window enumeration, symbol-grain cards, computed occurrences + pick,
open-PG exclusion, lookback select, action rewiring — the three FE
phases of the lookback.

## E2E User Journeys

- Load `/trading/gallery`, set lookback 5 → grid shows symbols whose
  only firing was 2–5 days ago; AAPL with Mon-V1L/Wed-V2L/Fri-V1S shows
  ONE card with 3 occurrences.
- Click an older dot/row → Paper → cohort mints entered at action-day
  marks, snackbar reflects the pick.
- Symbol held LONG (open group) + only LONG firings → no card; mixed
  firings → card shows, LONG firings unpickable.

## Integration Tests

- `signal.service.getSignalSymbolsInRange` against stubbed Firestore
  collectionData/getDocs — range where + distinct-symbol mapping.
- Facade: range enumeration + window + group blocks → card list (store
  spec with fixture caches, mirrors existing facade specs).
- `gallery-card` component: occurrences input → selected state → action
  outputs carry the selected signal (spy on emitted args).
- `gallery-card-actions.service.paperCard` → stubbed
  `generatePaperSignalTrades$` receives `{symbol, signalType,
  signalBarDate, entryAsOf:'action-day'}` of the selected occurrence.

## Unit Tests

- `tradingDaysWindow` — boundary days, weekend/holiday gaps, asOf =
  run's marketDate, count > available days.
- `buildGalleryCards` symbol grain — multi-day/multi-side/multi-type
  merge, newest-first ordering, one card per symbol.
- Selection — default = occurrences[0]; click retargets; `cardMintKey`
  follows the selection.
- `openGroupBlocks` — signalId suffix parse; unparseable origin → `*`
  block; closed group ignored.
- Facade filter — all-blocked-directions → card absent; partially
  blocked → present with unpickable firings.

## Test Seams

- Util-level pure functions first (window, grouping, blocks); component
  specs via the existing mock-component pattern; service specs via
  stubbed callable/Firestore — same seams as #1951/#1952.

## Test data / fixtures

```ts
// Window: run marketDate 2026-12-12 (Fri); lookback 3 →
// [2026-12-10, 2026-12-11, 2026-12-12] trading days (Sat/Sun skip)
// AAPL occurrences: Mon V1_LONG, Wed V2_LONG, Fri V1_SHORT
// Open group: 'AAPL-251201-grp-01' origin.signalId 'AAPL_2026-12-01_D_ST_TREND_RIDER_V1_LONG'
//   → blocks LONG; SHORT firing stays actionable
```

## Existing Test Coverage

`gallery-cards.util.spec.ts`, `gallery.facade.spec.ts`,
`gallery-card.component.spec.ts`, `gallery-card-actions.service.spec.ts`
(#1951/#1952 shapes) — extend each; `computed-occurrences` specs move
with the extraction.

## Edge Cases

- Empty window result → empty grid, no crash.
- Window with a no-signal day → contributes nothing.
- Lookback=1 with today's data → matches today's grid modulo the
  symbol-grain merge.
- All firings blocked → card absent; group closes mid-session → next
  recompute unblocks.
- `st-position-groups` read failure → fail-open (show cards) with warn,
  or fail-closed? — decide at implement: warn + unfiltered is the
  friendlier default for a review surface (pin in spec).

## Verify relay

```
npx jest src/app/features/savant-trader
npx tsc --noEmit
```
