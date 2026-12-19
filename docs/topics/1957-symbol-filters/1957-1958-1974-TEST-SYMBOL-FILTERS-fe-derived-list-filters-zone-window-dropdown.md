**Topic:** Derived List Filters  
**Topic Slug:** derived-list-filters  
**Thread:** Zone-Window Dropdown  
**Thread Slug:** zone-window-dropdown  
**Issue:** #1974  
**Thread Parent:** #1958  
**Topic Parent:** #1957  
**Domain:** SYMBOL-FILTERS  
**Type:** TEST  
**Status:** Approved  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-14  

# TEST (FE): Zone-Window Dropdown

## Scope

FE unit specs for the derived-filter vocabulary, the intersect seam, all
five surface apply paths, and the four headers' second menu. Live UAT on
chart-view + one gallery surface.

## E2E User Journeys

- US-1: list pick + derived pick → `list ∩ derived` rendered on all four surfaces.
- US-2: derived = none → unchanged pool; dropdowns work independently.
- US-3: per-surface state; reload resets.

## Integration Tests

- `symbol-list.store.spec.ts`: `derivedFilterOptionGroups` emits zw groups;
  `filterOptionGroups` no longer contains them.
- `group.store.spec.ts` + `signal-review.facade.spec.ts`: `activeDerivedFilter`
  narrows candidates/queue both directions; empty → empty.
- `gallery.facade.spec.ts` / `portfolio-gallery.facade.spec.ts`: card sets intersect.
- `chart-view-viewport.service.spec.ts`: `viewportSymbols` post-filters
  per source (ALL / NO_MEMBERSHIP / named list); empty → empty, no fallback.
- `symbol-nav.feature.spec.ts`: nav set intersects.

## Unit Tests

- `utils.spec.ts`: `shouldShowInListFilter` + builders with `derivedSymbols`
  (both exclusion directions; `undefined` = pool).
- Header spec twins: second menu renders groups, `derivedChange` emits key/sentinel.

## Test Seams

- Mock `SymbolListStore` with `symbolLists`/`listCatalog` signals carrying
  a `zw:w-long` set (same mock pattern as the #1869 spec work).
- Real `ChartViewViewportService` against mocked store (existing twin).

## Test data / fixtures

- Symbols: two in-list+in-window, one in-list-not-window, one window-not-list.
- Named list + `zw:w-long`/`zw:w-short` keys from `ZONE_WINDOW_FILTERS`.

## Existing Test Coverage

- NO_MEMBERSHIP / OPTIONS_ENABLED rows in each spec twin — the templates
  this plan extends.

## Edge Cases

- Empty intersection → empty surface, no fallback, no snackbar.
- Derived pick while list = 'ALL' → tracked ∩ derived.
- List pick = `NO_MEMBERSHIP` → untriaged ∩ derived.
- Neutral option → pool unchanged.

## Verify relay

- `npx jest` on each touched spec twin; full suite at review.
- UAT doc per task at QA; route `/trading/chart-view` primary.
