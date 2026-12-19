**Topic:** Derived List Filters  
**Topic Slug:** derived-list-filters  
**Thread:** Zone-Window Dropdown  
**Thread Slug:** zone-window-dropdown  
**Issue:** #1974  
**Thread Parent:** #1958  
**Topic Parent:** #1957  
**Domain:** SYMBOL-FILTERS  
**Type:** IMPL  
**Status:** Approved  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-14  

# IMPL (FE): Zone-Window Dropdown

## Architecture overview

A second `rh-select-menu` — the **derived-filter dropdown** — renders
beside the existing list dropdown on every header surface. Its options
come from a new `derivedFilterOptionGroups` computed on
`symbol-list.store` (zone-window groups today; future families append as
data rows). Each surface owns an `activeDerivedFilter` signal; the
resolved `symbolLists[derivedKey]` membership set threads into the
existing apply seams so the rendered set becomes `list ∩ derived`.

## Boundary

- FE-only. No BE/SHARED work: zw membership already derives in
  `symbolLists` from `st-symbols` profile fields.
- No persistence (session-scoped; Topic #1983 owns that concern).
- Scan sources on chart-view are not narrowed this round.

## Files

| File | Change |
|---|---|
| `common/constants.ts` | derived-filter sentinel + registry entry reuse of `ZONE_WINDOW_FILTERS` |
| `stores/symbol-list.store.ts` | `derivedFilterOptionGroups` computed; zw groups out of `filterOptionGroups` |
| `utils/utils.ts` | optional `derivedSymbols` param on `shouldShowInListFilter`, `buildFilteredCandidates`, `buildSymbolGroups`, card contexts |
| `stores/group.store.ts` | `activeDerivedFilter` + thread into candidates/groups |
| `stores/signal-review.facade.ts` | derived set into the queue seam |
| `stores/gallery.facade.ts`, `portfolio-gallery.facade.ts` | derived set into card contexts |
| `services/chart-view-viewport.service.ts` | `activeDerived` signal; `viewportSymbols` post-filter |
| `swing-analysis/symbol-nav.feature.ts` | derived intersect |
| 4 headers (`chart-view-toolbar`, `signal-review-header`, `gallery-header`, `portfolio-gallery-header`) | `derivedGroups` input + `derivedChange` output + second `rh-select-menu` |
| corresponding 4 pages | bind new input/output to surface state |
| spec twins for every touched seam | new intersect rows |

## Modules

- `DerivedFilterKey` = `zw:${tf}-${status}` strings today; a `DERIVED_ANY`/none sentinel for "no derived filter".
- `derivedFilterOptionGroups: Signal<SelectOptionGroup[]>` — grouped
  options shaped exactly like `filterOptionGroups` rows.

## Contracts

- `shouldShowInListFilter(symbol, lists, filter, exclusiveKeys, optionsEnabled, derivedSymbols?)`:
  `undefined` derived = no narrowing (no signature break for existing callers).
- Header interface: `[derivedGroups]` in, `(derivedChange)` out — mirrors `listGroups`/`listChange`.
- Neutral option value resolves to `null`/`DERIVED_ANY` → no narrowing.

## Decisions

- `Universe` (OPTIONS_ENABLED) stays in the list picker — decided, not moving.
- Single-select across the whole derived dropdown (multi-family pick deferred).
- Derived set resolves through the existing `symbolLists` zw derivation —
  no new membership pipeline.
- `willLeaveActiveList` needs no derived branch: zw membership is
  toggle-invariant (same proof as #1869's OPTIONS_ENABLED).

## Sequence / phases

1. **Vocabulary + store** — sentinel, `derivedFilterOptionGroups`, zw removal.
2. **Apply seam** — `derivedSymbols` param through utils + group.store.
3. **Surfaces** — signal-review, gallery, portfolio-gallery, chart-view viewport, symbol-nav.
4. **Headers** — second menu + bindings.

## Prior art / regression

- `OPTIONS_ENABLED` shipped end-to-end under Blueprint #1860 — same seam
  shape; spec rows imitate the NO_MEMBERSHIP/OPTIONS_ENABLED precedents.
- Regression surface: `filterOptionGroups` consumers (dropdown snapshots)
  and every `shouldShowInListFilter` caller.

## Verify relay

- Jest per touched spec twin; full suite at review.
- Live UAT: PRIMARY ∩ long-W on chart-view nav + a gallery on a day with
  real open windows; empty-intersection case.

## Risks / open seams

- Chart-view files carry interleaved foreign hunks (#1781 work) —
  hunk-level staging at ship.
- Second dropdown adds header width on narrow viewports — desktop-first,
  same assumption as today.
