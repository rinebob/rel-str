**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Multi-Day Signal Lookback  
**Thread Slug:** gallery-multi-day-signal-lookback  
**Issue:** #1971  
**Thread Parent:** #1946  
**Topic Parent:** #743  
**Domain:** GALLERY-VIEW  
**Type:** IMPL  
**Status:** Draft  
**Created:** 2026-12-16  
**Last Updated:** 2026-12-16  

# Implementation Plan — FE: Multi-Day Signal Lookback

## Architecture overview

Three seams widen the gallery from one run-day to a lookback window:

1. **Candidate set** — `st-signals` `barDate`-range read (direct, authed;
   replaces the run-scoped `stGetSymbolsWithSignals` callable for this
   surface) → distinct symbols with ≥1 firing in-window → `st-symbols`
   profiles join for card metadata.
2. **Cards** — `buildGalleryCards` collapses to one card per symbol;
   occurrences derive from each card's own `dotMarkers` payload
   (symbol-review's `computedOccurrences` pattern, extracted to a shared
   util) rather than the run-scoped history cache. A **selected
   occurrence** per card (default: newest) is what Paper/Trade/Reject
   act on — user picks via dot/row click.
3. **Actions** — `paperCard` sends the selected `SignalPick` +
   `entryAsOf: 'action-day'`; `cardMintKey`/`mintedSignalIds` key on the
   selection. Open `st-position-groups` feed blocks same-direction
   firings (symbol + direction parsed from doc id / `origin.signalId`).

## Boundary

- **Covers:** gallery facade/stores/components/utils, `signal.service`
  range read, `computedOccurrences` extraction, `gallery-ui.store`
  lookback select, `gallery-header` picker, open-PG query, action
  rewiring.
- **NOT:** the `entryAsOf` field (SHARED), mint internals (BE),
  `st-position-groups` schema (read-only consumer), position-card
  gallery (future thread).
- **Cross-area handoffs:** sends `SignalPick` + `entryAsOf:'action-day'`
  (SHARED contract) → BE mint; consumes nothing new from BE otherwise.

## Files

```
src/app/features/savant-trader/services/signal.service.ts          — modified:
   + getSignalSymbolsInRange(start, end) — st-signals barDate-range →
   distinct symbols (+ profile join)
src/app/features/savant-trader/utils/computed-occurrences.ts       — NEW (moved):
   extracted from pages/symbol-review/computed-occurrences.ts — both
   surfaces import from utils
src/app/features/savant-trader/utils/gallery-cards.util.ts         — modified:
   buildGalleryCards → symbol grain; occurrences merged across
   sides/types; selected-occurrence pick
src/app/features/savant-trader/utils/utils.ts                      — modified:
   signalsBySymbolForRun superseded by window-scoped symbol set;
   trading-day window helper (SPY bars → last N trading days)
src/app/features/savant-trader/stores/gallery.facade.ts            — modified:
   window enumeration → cards; open-group exclusion feed; lookback
   signal wiring
src/app/features/savant-trader/stores/gallery-ui.store.ts          — modified:
   lookbackDays signal (1–5, session-scoped)
src/app/features/savant-trader/stores/gallery-card-actions.service.ts — modified:
   paperCard/tradeCard/reject act on the selected occurrence;
   paperCard sends entryAsOf:'action-day'
src/app/features/savant-trader/utils/gallery-card-actions.util.ts  — modified:
   cardMintKey reads the selected occurrence (was occurrences[0])
src/app/features/savant-trader/components/gallery-card/
   gallery-card.component.{ts,html}                                 — modified:
   selected-occurrence state + pick UI (dot/row click), action targets
src/app/features/savant-trader/components/gallery-card-chart/
   gallery-card-chart.component.ts                                 — modified if the
   dot-click passthrough lands on the chart (vs occurrence-row click)
src/app/features/savant-trader/components/gallery-header/
   gallery-header.component.{ts,html}                              — modified:
   lookback select
+ spec mirrors for every touched file
```

## Modules

### 1. `signal.service.ts` — `getSignalSymbolsInRange` (new)

```ts
/** Symbols with ≥1 st-signals doc whose barDate falls in [start, end]
 *  (YYYY-MM-DD, inclusive). Direct read — the authed st-signals rule +
 *  single-field range needs nothing else. Returns distinct symbols;
 *  callers join st-symbols profiles for card metadata. */
getSignalSymbolsInRange(start: string, end: string): Observable<string[]>
```

`where('barDate','>=',start) && where('barDate','<=',end)` → dedupe
`data().symbol`. ~150–250 docs/day → ≤1.2k docs at window 5 — cheap.
Profile join reuses the existing `enabled==true` st-symbols read
intersected with the set.

### 2. Trading-day window — `utils.ts` helper (new)

```ts
/** Last `count` trading days ≤ asOfDate, from a reference bar series
 *  (SPY daily — the engine's own trading-day source). Oldest-first. */
tradingDaysWindow(bars: OhlcBar[], asOf: string, count: number): string[]
```

Fed by `LocalBarReadService.getAllDailyBars$` (the full-series read
#1827 added for the 2D fold) or an already-loaded SPY slice — whichever
is already warm on the gallery path. Window = `tradingDaysWindow(spy,
activeRun.marketDate, lookbackDays)`.

### 3. `computed-occurrences.ts` — extraction (moved)

Lift `pages/symbol-review/computed-occurrences.ts` to `utils/` verbatim
(+ import updates in symbol-review). Emitted + suppressed collection,
`SignalReviewComputedOccurrence` shape — the gallery derives its
occurrence rows from `indicatorResponse.intervals.daily.dotMarkers` per
card, filtered to `barDate ∈ window`.

### 4. `gallery-cards.util.ts` — symbol-grain cards (modified)

`buildGalleryCards` groups by symbol only. A `GalleryCard` carries
`occurrences: SignalOccurrence[]` across **all sides and types**,
newest-first; the card's action-relevant fields (side, signalType,
signalBarDate) resolve from a `selectedOccurrence` — index 0 default.
Fields that were implicitly same-side (e.g. a direction badge) read the
selection.

### 5. Selection — facade + card (new)

`selectedOccurrenceIndex` per card (map keyed by card id in the facade
or card-local signal — blueprint default: facade map so the pick
survives re-group/sort). Click sets it; actions + `cardMintKey` read
`occurrences[selected]`. Visual: selected dot/row marked; blocked
occurrences (same-direction-as-open-group) render context-only and are
unpickable.

### 6. Open-PG exclusion — facade (new)

```ts
/** Open position groups → {symbol, direction|undefined} blockers.
 *  Direction parses from origin.signalId's _LONG|_SHORT suffix; a group
 *  without a parseable signal origin (manual/program) blocks the whole
 *  symbol (conservative — an open position exists either way). */
openGroupBlocks$: Observable<Map<string, Set<Direction | '*'>>>
```

Direct query `st-position-groups where userId==uid && status=='open'`
(rules already allow list reads). Facade filters: a card renders iff ≥1
window firing remains actionable (direction not blocked); a firing whose
direction is blocked is unpickable.

### 7. Actions — `gallery-card-actions.service.ts` + util (modified)

- `paperCard` → `SignalPick` from `selectedOccurrence` +
  `entryAsOf:'action-day'`.
- `cardMintKey(card)` → `signalDedupeKey` of the selected occurrence
  (was `occurrences[0]` — semantics preserved since default == newest;
  the function signature gains the selection).
- Trade dialog seeds from the selection; Reject marks the selection.

### 8. Lookback select — `gallery-ui.store` + `gallery-header` (new)

`lookbackDays: signal<1|2|3|4|5>` (a number, not a fixed enum — future
>5 is a picker option). Header select binds it; facade re-derives the
window on change (no reload).

## Contracts

- Outbound: `GeneratePaperSignalTradesRequest.items[]` picks now carry
  `entryAsOf: 'action-day'` from the gallery (SHARED).
- Inbound reads (all existing authed-read surfaces): `st-signals`
  barDate range, `st-position-groups` user-scoped open list,
  `st-symbols` enabled set, indicator `dotMarkers` per card.

## Decisions

- Direct `st-signals` range read **over** a new callable — the records
  are already authed-readable; one query, no deploy surface.
- `computedOccurrences` lifted to `utils/` **over** cross-page import —
  the pivot is a shared seam, not symbol-review's private util.
- Symbol-grain card **over** per-side cards — PRD: "all in one place";
  side becomes a property of the selected firing.
- Selection default newest + click-pick **over** newest-only — narrow
  ST bands flip sides; the user chooses (PRD US-3).
- Unparseable-direction group blocks the whole symbol **over** blocking
  nothing — an open position means the symbol isn't a new decision.
- SPY-bar trading-day derivation **over** FE-reading the holiday docs —
  the bars are already on the data path; no new doc surface.

## Sequence / phases

- **Phase 1 — window + symbol cards:** range read, trading-day window,
  lookback select, symbol-grain `buildGalleryCards`, computed
  occurrences. Standalone.
- **Phase 2 — pick + actions:** selected-occurrence state, click-pick
  UI, action rewiring, `cardMintKey` on selection, `entryAsOf` send.
  Mint-send half blocked by SHARED+BE; the rest standalone.
- **Phase 3 — exclusion:** open-group feed, card filtering, unpickable
  blocked firings. Standalone of Phase 2 (can ship in either order).

## Prior art / regression

- `computedOccurrences` (symbol-review #1759) — the occurrence pivot.
- `signal-detail` scatter-dot passthrough — dot-click precedent if the
  chart surface is used for picking.
- `aggregateDailyPriceBarsToTwoDay` + `getAllDailyBars$` (#1826/#1827) —
  the full-series bar read pattern the window helper mirrors.
- `mintedSignalIds`/`cardMintKey`/`paperCard` (#1951/#1952) — the action
  contract being retargeted to the selection.
- `filterOptionGroups`/`timeframe`/`direction` session signals — the
  lookback select's shape.

## Verify relay

```
npx jest src/app/features/savant-trader
npx tsc --noEmit
```

## Risks / open seams

- Range-read volume: ~1.2k docs at window 5 is fine; if the window grows
  past ~10 the read should paginate/aggregate — noted for the
  unbounded-window future.
- Card chart viewport: dots older than the loaded bar window won't
  render visibly — occurrences still list; chart-range widening is a
  scoped FE concern if it bites in QA.
- Suppressed-dot pickability: occurrences include suppressed candidates
  (the computed shape carries them) — the mint supports doc-free mints
  (#1767), but whether suppressed dots are *pickable* is the parked
  product call from planning; default: pickable only if emitted
  (suppressed render context-only) pending the suppressed-docs thread.
