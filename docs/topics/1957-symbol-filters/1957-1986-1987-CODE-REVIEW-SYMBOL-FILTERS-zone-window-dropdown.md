**Topic:** Derived List Filters  
**Topic Slug:** derived-list-filters  
**Thread:** Zone-Window Dropdown  
**Thread Slug:** zone-window-dropdown  
**Issue:** #1986  
**Thread Parent:** #1958  
**Topic Parent:** #1957  
**Task:** #1987  
**Domain:** SYMBOL-FILTERS  
**Type:** CODE-REVIEW  
**Status:** PASS  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-14  

# Code Review — #1987: FE: derived-filter vocabulary + store computed

## Scope

- `common/constants.ts` — `DERIVED_ANY` sentinel + `DerivedListFilter` type
- `common/symbol-list-filter-options.ts` — `DERIVED_FILTER_SENTINEL_OPTIONS`
- `stores/symbol-list.store.ts` — `derivedFilterOptionGroups` computed; `zw` groups removed from `filterOptionGroups`; docs updated
- `stores/symbol-list.store.spec.ts` — spec rows for the above

## AC verification

1. `derivedFilterOptionGroups` emits one group per `groupLabel` in `ZONE_WINDOW_FILTERS` order — PASS (spec-pinned, incl. pre-profile-load).
2. `filterOptionGroups` carries no `zw:*` — PASS (updated assertions + dedicated removal spec).
3. Neutral `DERIVED_ANY` option available for the flat options slot — PASS (`DERIVED_FILTER_SENTINEL_OPTIONS`, rides flat `options` like `All`; control wiring is #1992).

## Findings

None. Second-pass convergence during implementation; review re-verified against the working-tree diff.

## Foreign hunks (ship staging note)

Same-region foreign hunks from the parallel `#1780 pendingPromotions` session interleave in `symbol-list.store.{ts,spec.ts}` — hunk-level staging required at ship, same as prior tasks in this workstream.

## Full suite

`npx jest` — 361/363 suites, 24197/24199 tests pass. Two unrelated failures (foreign in-flight work):

- `option-chart-dom.spec.ts` — `ohlcDisclaimer` input missing (option-chart session)
- `iv-series.store.spec.ts` — earnings-leg timeout (#1800 session)
