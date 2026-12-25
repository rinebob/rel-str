**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Implement 'select and compare' for gallery view signal cards  
**Thread Slug:** select-and-compare  
**Issue:** #2080  
**Thread Parent:** #2074  
**Topic Parent:** #743  
**Domain:** GALLERY-VIEW  
**Type:** TEST  
**Status:** Approved  
**Created:** 2026-12-23  
**Last Updated:** 2026-12-23  

# Test Plan — FE: signal card select and compare

## Scope

FE area, Thread `select-and-compare`, tasks T1 (state engine) + T2 (UI). Covers the `GalleryUiStore` selection fields/methods, the facade's selection predicate + derived computeds, the card checkbox, the header panel, and the page wiring including dedicated empty states.

## E2E User Journeys

- Check 2–3 cards across the flat grid → `Selected (3)` → only those cards render, Actioned section included → `View all` → full list back, checks intact → `Clear` → all unchecked, full list, mode back to all. (Manual/dev-server journey — see UAT at QA.)
- Check a card → navigate to `/options/chain?symbol=…` → back to `/trading/gallery` → card still checked, count preserved.

## Integration Tests

- **Store + facade (TestBed):** real `GalleryUiStore` + `GalleryFacade` with mocked domain stores (existing facade spec mocks — `groupStore`/`signalService`/`symbolListStore`/`symbolHistoryStore`/`actionsService`): toggle a card, set mode `selected` → `visibleCards` narrows; `actionedCards` narrows too; `cardCount` reflects the narrowed set.
- **Page + facade + header (TestBed):** existing `gallery-view.component.spec.ts` mock-facade pattern — assert the new inputs/outputs wire (header emits → facade methods called; card `select` action → `toggleCardSelected`).

## Unit Tests

- **`gallery-ui.store`:** toggle adds/deletes key; `clearSelection` empties the record AND resets mode to `'all'`; `resetForPage` preserves `selectedCards`/`selectionMode` while resetting everything else (set a filter + a selection, reset, assert filter reverted + selection kept); `setSelectionMode` round-trips.
- **`gallery.facade`:** mode `'selected'` intersects `visibleCards`; actioned cards subtract too; a selected card filtered out by `listFilter` stays hidden (subtract-only — selection never resurrects a filtered card); a dead key (symbol with no card) is harmless; `selectionEmpty`/`selectedAllHidden` truth tables; mode `'all'` ignores the record entirely.
- **`gallery-card`:** checkbox renders left of `.side-badge`; `[selected]` binds checked state; `change` emits `{ type: 'select', card }` once.
- **`gallery-group`:** `selectedKeys` Set drives per-card `[selected]` binding.
- **`gallery-header`:** `Selected (n)` label; `Selected`/`Clear` disabled at 0; `View all` always enabled; engaged mode carries `active` class; outputs emit correct payloads.
- **`gallery-view` page:** `select` case calls `facade.toggleCardSelected(card.key)`; empty-state precedence — `selectionEmpty` and `selectedAllHidden` messages render instead of "No signals match" / "No signals for this run".

## Test Seams

- **Highest seam:** TestBed integration — real store + facade over mocked domain stores (existing `gallery.facade.spec.ts` seam), and the page spec's mock-facade seam for wiring.
- **Lower seams:** pure signalStore method tests; template-level component specs for card/header.

## Test data / fixtures

- Reuse `gallery.facade.spec.ts` fixtures: `primeWindow`, `primeHistory`, `stItem`, `makeProfile`, two symbols (e.g. AAPL/TSLA) with window firings.
- Selection set: toggle `AAPL` → expect `['AAPL']`; toggle `GHOST` (no card) → harmless.

## Existing Test Coverage

- `gallery-ui.store.spec.ts` — store method + `resetForPage` tests to extend.
- `gallery.facade.spec.ts` — filter/group/actioned derivations to extend (new `describe` for selection).
- `gallery-card`, `gallery-group`, `gallery-header`, `gallery-view` specs — component render/emit patterns to imitate.
- Gap filled: no selection/visibility narrowing by user pick exists today — this is the first non-filter subtract.

## Edge Cases

- Selected card filtered out by list/timeframe/direction/lookback → stays hidden in selected mode, keeps its check.
- Selected key with no card in the run (narrowed lookback, different run) → harmless, reappears checked.
- Uncheck while in selected mode → card disappears immediately.
- `Clear` while in selected mode → mode snaps to `'all'` (not stranded on empty grid).
- `Selected (0)` → disabled; selected mode with 0 selected → "No cards selected — check cards to compare them."
- Selected mode + all selected cards filtered out → "Selected cards are hidden by the current filters." (precedence over the generic empty states)
- Checkbox on actioned cards (settled/failed/rejected) — same input works.
- Navigate away + back → selection + mode survive (resetForPage exemption).
- Full reload → selection gone (manual/UAT observation).

## Verify relay

- `npx jest gallery-ui.store gallery.facade gallery-card gallery-group gallery-header gallery-view --coverage=false`
- `npx tsc -p tsconfig.app.json --noEmit`
