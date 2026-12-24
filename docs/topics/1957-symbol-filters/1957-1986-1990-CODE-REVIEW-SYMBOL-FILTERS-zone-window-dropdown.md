**Topic:** Derived List Filters  
**Topic Slug:** derived-list-filters  
**Thread:** Zone-Window Dropdown  
**Thread Slug:** zone-window-dropdown  
**Issue:** #1986  
**Thread Parent:** #1958  
**Topic Parent:** #1957  
**Task:** #1990  
**Domain:** SYMBOL-FILTERS  
**Type:** CODE-REVIEW  
**Status:** PASS  
**Created:** 2026-12-23  
**Last Updated:** 2026-12-23  

# Code Review — #1990: FE: gallery + portfolio-gallery derived apply

## Verdict

**PASS** — all three axes clean; every finding remediated in-gate or
dispositioned with rationale. Task advances to `7_QA`.

## Pass sequence

- **First pass complete** — Standards: 1 minor + 1 nit; Spec: all ACs met
  (2 minor coverage rows); Thermo: 1 medium + 1 deferred-design flag.
- **Second pass complete** — adjudication + in-gate remediation:
  `resolveDerivedSymbols` helper extracted to `utils.ts` (triplicated
  resolver consolidated across group.store + both facades — #1991's
  chart-view viewport was about to add a fourth copy), `NO_MEMBERSHIP ∩
  derived` and window-not-list exclusion-direction spec rows added in
  both facade twins, `PositionListContext` return-type annotation added —
  re-verified green (242/242 touched specs). One finding
  deferred-with-flag (see below).
- **Convergence: PASS** — no critical/major findings survive
  disposition; the deferred item is a design-decision flag for #1992,
  not an unaddressed defect.

## Scope reviewed

Only the #1990 hunks — scoped diff at
`.devin/tmp/1990-diff-scoped.patch` (29 hunks). `gallery.facade.ts`
carries foreign uncommitted `#2082` paper-claims hunks
(`warmPaperClaims`, ~`:469,:496`) — excluded from this review; hunk-level
staging required at ship.

- `gallery-ui.store.ts` + `portfolio-gallery-ui.store.ts` —
  `derivedFilter: DerivedListFilter` state (default `DERIVED_ANY`) +
  `setDerivedFilter`; `resetForPage` → `initialState` covers entry reset.
- `gallery.facade.ts` + `portfolio-gallery.facade.ts` —
  `derivedSymbols` computed → `listContext.derivedSymbols` into the
  #1988 `filterGalleryCards` / `filterPositionCards` seams; header seam
  `activeDerivedFilter` / `derivedFilterOptionGroups` /
  `setActiveDerivedFilter` mirroring #1989's signal-review surface.
- `utils/utils.ts` — `resolveDerivedSymbols(symbolLists, pick)` —
  `DERIVED_ANY` → `undefined`; else `new Set(symbolLists[pick] ?? [])`.
- `group.store.ts` — #1989's inline resolver refactored onto the shared
  helper (same observable contract).
- All four spec twins + `utils.spec.ts` — `derived filter (#1990)`
  describes (8 facade rows each), UI-store set/reset rows, helper rows.

## Acceptance criteria — Spec axis

| AC | Verdict | Evidence |
|---|---|---|
| gallery cards show `list ∩ derived` | Met | `derivedSymbols` computed resolves `uiStore.derivedFilter()` via `resolveDerivedSymbols`, threaded into `listContext.derivedSymbols` → `filterGalleryCards`; both exclusion directions + `ALL ∩ derived` + `NO_MEMBERSHIP ∩ derived` spec rows |
| portfolio-v2 cards show `list ∩ derived` | Met | Same shape via `filterPositionCards`; `PositionListContext`-typed `listContext` |
| spec rows in both twins | Met | 8-row `derived filter (#1990)` describes + UI-store twin rows + `resetForPage` coverage |

IMPL-doc contract matches verbatim ("gallery.facade +
portfolio-gallery.facade thread the derived set into card contexts").
Header bindings remain correctly deferred to #1992 — the facade exposes
the complete seam. No producer calls `setActiveDerivedFilter` yet, so
shipped behavior is bit-identical today.

## Findings — dispositioned

### Deferred — flagged to user (for #1992)

- **[Medium] Pick-lifetime asymmetry across surfaces** —
  gallery/portfolio picks live in page-local UI stores and reset via
  `resetForPage` on entry (same as their `listFilter` picks); the
  signal-review pick lives in root-scoped `GroupStore` and **persists**
  across page visits (same as `activeListFilter`). Each surface is
  internally consistent — but re-entering signal-review keeps a `zw:*`
  pick while re-entering a gallery drops it. Decide at #1992 whether
  the two re-entry behaviors should be unified (reset everywhere vs
  persist everywhere) or documented as per-surface.
- **[Minor] `gallery.facade.ts` ~569 lines** — crosses the 400-line
  guideline (pre-existing trajectory; joins `group.store.ts` ~430 as a
  thread-debt flag — a future feature-split, not gate work).
- **[Info] Facade seam unused until #1992** — `activeDerivedFilter` /
  `derivedFilterOptionGroups` / `setActiveDerivedFilter` have no caller
  yet by design (IMPL §Files row; same shape as #1989's seam).

### Fixed in-gate

- **[Medium] Triplicated `derivedSymbols` resolver** — the
  `DERIVED_ANY → undefined / else new Set(symbolLists[key] ?? [])`
  contract existed verbatim in `group.store` (#1989) and both facades;
  with #1991 about to add a fourth copy (chart-view viewport),
  extracted `resolveDerivedSymbols(symbolLists, pick)` into
  `utils/utils.ts` beside `shouldShowInListFilter` — one documented
  owner for the `undefined`-vs-empty contract. All three call sites
  re-wired; group.store's 55-test twin stays green.
- **[Minor] Missing `NO_MEMBERSHIP ∩ derived` spec rows** (TEST doc
  §Edge Cases names the case) — added in both facade twins; proves the
  untriaged pool intersects the derived set.
- **[Minor] Missing window-not-list exclusion-direction rows** (TEST
  doc names both directions; twins had only list-member-outside-window)
  — added in both facade twins; proves a `zw:*` member outside the list
  pick drops (derived never widens the pool).
- **[Nit] `listContext` return-type annotation** — portfolio facade
  `listContext` now explicitly `PositionListContext` (matches
  gallery's `GalleryListContext`; compile-checks the context shape).

## Verified clean

- `resolveDerivedSymbols` contract preserved verbatim across all three
  call sites: `DERIVED_ANY` → `undefined` (no narrowing, no signature
  break), absent key → `new Set()` (empty surface, never pass-through).
- Intersect-before-branches order unchanged — the #1988
  `shouldShowInListFilter` seam does the intersection inside the util;
  facades only populate `derivedSymbols` on the context.
- Page-local pick placement is the right per-surface precedent —
  gallery/portfolio keep `listFilter` in their UI stores (unlike
  signal-review's root `GroupStore` pick); the derived pick sits
  beside its list sibling and inherits the same lifetime.
- `resetForPage` → `initialState` automatically resets the derived
  pick on entry — no extra reset plumbing needed; spec rows pin it.
- Specs assert observable surface (`visibleCards()` / `listContext()`),
  not internals; spec-mock `derivedFilterOptionGroups` exposure matches
  the sibling `filterOptionGroups` convention.
- `new Set` inside the computed is memoized on signal inputs — no
  spurious downstream recompute.
- Session-scoped, no persistence — matches PRD US-3 + IMPL Boundary.

## Test results

- Touched twins: **242/242** green post-remediation
  (`utils.spec.ts`, `group.store.spec.ts`, `signal-review.facade.spec.ts`,
  `gallery-ui.store.spec.ts`, `gallery.facade.spec.ts`,
  `portfolio-gallery-ui.store.spec.ts`,
  `portfolio-gallery.facade.spec.ts`).
- Full suite: **373/373 suites, 25,193/25,193** green
  (`npx jest --coverage=false`, ~250s).
