**Topic:** Derived List Filters  
**Topic Slug:** derived-list-filters  
**Thread:** Zone-Window Dropdown  
**Thread Slug:** zone-window-dropdown  
**Issue:** #2102  
**Thread Parent:** #1958  
**Topic Parent:** #1957  
**Task:** #1992  
**Domain:** SYMBOL-FILTERS  
**Type:** AS-BUILT  
**Status:** Complete  
**Created:** 2026-12-26  
**Last Updated:** 2026-12-26  

# As-Built — Derived List Filters (Zone-Window Dropdown)

## What shipped

A **second dropdown** on every list-driven surface: beside the existing
List picker, a **Window** menu of *derived* filters — named, computed
membership sets that intersect the user's list pick. v1 ships exactly one
derived family, **Zone window (W)** (`Long window open` / `Short window
open`), with `Any window` (`DERIVED_ANY`) as the neutral sentinel. The
pipeline is `list ∩ derived` end-to-end: the derived pick never
replaces, merges, or falls back — an empty intersection empties the
surface.

### FE (Blueprint #1986 — six tasks)

- **#1987 — Derived-filter vocabulary.** `DerivedListFilter` key type
  (`zw:${tf}-${status}` today), `DERIVED_ANY` sentinel +
  `DERIVED_FILTER_SENTINEL_OPTIONS`, `derivedFilterOptionGroups` on
  `SymbolListStore` (grouped options shaped exactly like
  `filterOptionGroups`), zw-family options removed from the list menu
  registry.
- **#1988 — Apply seam.** `shouldShowInListFilter` and the symbol
  builders (`buildFilteredCandidates`, `buildSymbolGroups`, card
  contexts) take an optional `derivedSymbols` set — `undefined` = no
  narrowing, so no signature break for existing callers.
- **#1989 — group.store + signal-review.** `activeDerivedFilter` state +
  `setActiveDerivedFilter` threaded into candidates/groups;
  `signal-review.facade` passes the derived set into the review queue.
- **#1990 — gallery + portfolio-gallery.** `derivedFilter` on
  `gallery-ui.store` / `portfolio-gallery-ui.store`, facade passthroughs
  (`derivedFilterOptionGroups`, `activeDerivedFilter`,
  `setActiveDerivedFilter`), derived set into card contexts.
- **#1991 — chart-view-viewport + symbol-nav.** `activeDerived` +
  `derivedFilterOptionGroups` passthrough on
  `chart-view-viewport.service`; `viewportSymbols` post-filter.
  `symbol-nav.feature`: `navDerivedFilter` state + `navSequence`
  post-filter.
- **#1992 — four headers + page bindings.** `derivedGroups` /
  `derivedFilter` inputs + `derivedChange` output +
  `derivedSentinelOptions` on `chart-view-toolbar`,
  `signal-review-header`, `gallery-header`, and
  `portfolio-gallery-header`; the `Window` `rh-select-menu` renders
  beside the List menu; each page binds to its surface's derived seam.

## Runtime mechanics

- **Derived set resolution:** keys resolve through the existing
  `symbolLists` zw derivation — no new membership pipeline.
- **Pick lifetime mirrors each surface's list-pick lifetime**
  (deliberate): `gallery-ui.store` / `portfolio-gallery-ui.store` reset
  `derivedFilter → DERIVED_ANY` in `resetForPage` on page enter;
  group.store (signal-review), chart-view-viewport, and nav persist
  session-wide. Unification is an open product decision recorded in the
  #1992 code-review open items.
- **`willLeaveActiveList` needs no derived branch** — zw membership is
  toggle-invariant (same proof as #1869's OPTIONS_ENABLED).
- **OPTIONS_ENABLED stays in the list picker** — a universe, not a
  derived filter (decided at design time).
- **Single-select** across the derived dropdown; multi-family pick
  deferred.

## Deviations from design

- **Nav Window select descoped during #1992 QA** (user direction — the
  filter does not apply to swing-analysis). The `<select>` was removed
  from `symbol-nav.component.ts` (file restored to pre-#1992 shape);
  the #1991 store seam (`navDerivedFilter`, `navSequence` post-filter,
  `derivedFilterOptionGroups` passthrough) ships dormant at
  `DERIVED_ANY`.
- **`chart-view.component` `derivedGroups` binds the viewport-service
  passthrough** (in-gate review remediation) rather than the store
  directly — the reason #1991 built the passthrough.

## Tests

- `#1992` spec rows on all four header twins (two new spec files —
  signal-review-header, portfolio-gallery-header) + page-binding rows;
  197/197 touched-suite tests green post-remediation; full suite
  376/376 / 25,289 at review.
- UAT `1957-2102-1992` — S1–S6 + refinement pass user-verified PASS
  (narrowing, `Any window` restore, gallery/portfolio reset-on-enter,
  signal-review persistence, empty intersection, lifetime split).
