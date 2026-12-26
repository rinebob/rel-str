**Topic:** Watchlist management  
**Topic Slug:** watchlist  
**Thread:** ETF List  
**Thread Slug:** etf-list  
**Issue:** #2084  
**Thread Parent:** #2077  
**Topic Parent:** #465  
**Task:** #2087  
**Domain:** WATCHLIST  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-24  
**Last Updated:** 2026-12-24  

# Code Review — FE-IMPL: rh-select-menu panel grows to 80vh (#2087)

## Changeset

| File | Change |
|---|---|
| `src/app/features/savant-trader/components/rh-select-menu/rh-select-menu.component.scss` | `.rh-select-menu-panel` `max-height: 320px → 80vh` + 2-line comment; `overflow-y: auto` unchanged |

One file, one property — the smallest diff this thread produced.

## Axes

### Standards — clean

- The change is a single property swap inside the shared component's own stylesheet; `overflow-y: auto` is preserved so scrolling only engages past the bound — the exact semantics the task specified.
- The added comment documents the non-obvious viewport bound, matching the repo's explanatory-comment convention in stylesheets.
- No duplication, no dead code, no type surface at all.

### Spec — all criteria met

- [x] `.rh-select-menu-panel` uses `80vh`, not `320px` — line 64.
- [x] Scrolling behavior unchanged — `overflow-y: auto` retained on the same rule.
- [x] Applies to every surface using the shared menu — 6 consumers (`chart-view-toolbar`, `gallery-header`, `portfolio-gallery-header`, `signal-review-header`, `observation-tool-form`, `ds-elements`) all mount `app-rh-select-menu`; they inherit the rule by construction.
- TEST plan declares this visual-only with no unit seam — consistent; no spec asserts the old cap (verified at implementation).

### Thermo-nuclear — minimal seam

There is no smaller change that satisfies the criterion. The only judgment call — `80vh` vs a computed `min(content, remaining-space)` — is the spec's own choice; a measured-remaining-height approach would need positioning logic the component deliberately lacks.

**Advisory nit:** the menu has no flip/edge detection — a trigger pinned to the viewport bottom could still let an 80vh panel overhang the fold. Theoretical only: every consumer is a top-of-viewport header/toolbar, and the spec explicitly requested `80vh`. Noted for awareness if the menu is ever mounted low in a layout.

## Test results

- `npx jest --coverage=false` — **374 suites / 25,276 tests, all green** (one worker-teardown warning, pre-existing).

## Passes

- **First pass** — 1 nit (no flip/edge logic — theoretical overhang on bottom-pinned triggers; spec-mandated `80vh`, all consumers top-of-viewport); 0 critical/major.
- **Second pass** — coverage verified: single-property diff fully covered by all three axes; no spec asserts the old value; no new findings.
- **Convergence:** PASS — verdict issuable on a clean second pass.

## Verdict

**PASS**
