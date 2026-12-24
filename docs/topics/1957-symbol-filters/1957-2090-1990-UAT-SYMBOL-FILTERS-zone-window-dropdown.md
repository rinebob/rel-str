**Topic:** Derived List Filters  
**Topic Slug:** derived-list-filters  
**Thread:** Zone-Window Dropdown  
**Thread Slug:** zone-window-dropdown  
**Issue:** #2090  
**Thread Parent:** #1958  
**Topic Parent:** #1957  
**Task:** #1990  
**Domain:** SYMBOL-FILTERS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-23  
**Last Updated:** 2026-12-23  

# UAT — #1990: FE: gallery + portfolio-gallery derived apply

## Scope

`GalleryUiStore` and `PortfolioGalleryUiStore` each gain `derivedFilter`
(default `DERIVED_ANY`) + `setDerivedFilter`, reset by `resetForPage` on
page entry. `GalleryFacade` and `PortfolioGalleryFacade` each gain a
`derivedSymbols` computed that resolves the pick through `symbolLists`
via the shared `resolveDerivedSymbols` helper (`DERIVED_ANY` →
`undefined` no narrowing; absent `zw:*` key → empty set, never
pass-through) and threads it into `listContext` → `filterGalleryCards` /
`filterPositionCards`. Both facades expose the header seam
`activeDerivedFilter` / `derivedFilterOptionGroups` /
`setActiveDerivedFilter` for #1992's dropdown binding. `group.store`'s
#1989 inline resolver was refactored onto the shared helper (same
contract).

**No user-facing producer exists yet** — nothing calls
`setActiveDerivedFilter` until the dropdown task (#1992) binds a second
`rh-select-menu` in each surface's header. Shipped behavior is therefore
bit-identical today; this UAT covers the seam's automated contract plus
a regression smoke on both card surfaces. The end-to-end live intersect
(pick → cards narrow) becomes user-reachable at #1992 and is verified
there.

## Prerequisites

- Dev server already running (`http://localhost:4200`); navigate within
  the app.
- The `st-symbols` profiles must carry `weeklyZoneWindow` fields
  (worker-stamped) — they do on current prod data.

## Getting to the feature

- Route 1: **`/trading/gallery`** (nav → Trading → Signal Gallery) —
  the grouped signal-card surface the derived pick will narrow.
- Route 2: **`/portfolio-v2`** (nav → Portfolio → Portfolio (v2)) —
  the grouped position-card surface the derived pick will narrow.

## Automated evidence

- `npx jest gallery.facade.spec.ts portfolio-gallery.facade.spec.ts
  -t "derived filter" --coverage=false` — **16/16** green (8 rows each:
  neutral default, `zw:w-long` narrows list pick, window-member-not-in-
  list drops, `ALL ∩ derived`, `NO_MEMBERSHIP ∩ derived`, absent key →
  empty, `DERIVED_ANY` restore, option-groups passthrough).
- `npx jest utils.spec.ts -t "resolveDerivedSymbols" --coverage=false`
  — **3/3** green (`DERIVED_ANY` → undefined; real key → membership
  set; absent key → empty set).
- `npx jest gallery-ui.store.spec.ts
  portfolio-gallery-ui.store.spec.ts -t "derivedFilter"
  --coverage=false` — **3/3** green (default sentinel, set + reset via
  `resetForPage`).
- `npx jest group.store.spec.ts -t "activeDerivedFilter"
  --coverage=false` — **9/9** green (refactored helper preserves the
  #1989 contract).
- Full suite at review: **373/373 suites, 25,193/25,193** green.

## Scenarios

### S1 — signal gallery surface unchanged (regression smoke)

- **Confirms:** the new state/seam alters no shipped behavior — with no
  producer, `derivedFilter` stays `DERIVED_ANY` → `derivedSymbols` is
  `undefined` → no narrowing.
- **Steps:** `/trading/gallery` — the grouped card surface loads;
  switch the list dropdown between `PRIMARY`, `Not triaged`, and `All`;
  expand a group; open a card.
- **Expected:** identical to pre-task behavior — cards populate per
  list pick, `Not triaged` shows untriaged only, `All` shows the full
  pool, group expand and card open unaffected. No `Zone window` control
  is expected yet (it lands with #1992).
- **Result:** ☑ PASS — user-confirmed 2026-12-23 on `/trading/gallery`:
  cards load, list dropdown and group expand unchanged.

### S2 — portfolio-v2 surface unchanged (regression smoke)

- **Confirms:** same invariant on the position-card surface — no
  producer, so cards render exactly as before.
- **Steps:** `/portfolio-v2` — the grouped position-card surface loads;
  switch the list dropdown between `PRIMARY`, `Not triaged`, and `All`;
  expand a group.
- **Expected:** identical to pre-task behavior — position cards
  populate per list pick, grouping/expand unaffected. No `Zone window`
  control expected yet.
- **Result:** ☑ PASS — user-confirmed 2026-12-23 on `/portfolio-v2`:
  position cards load, list dropdown and group expand unchanged.

### S3 — seam reachability (spec-level, standing in for the pick)

- **Confirms:** `list ∩ derived` actually narrows both card surfaces
  through the real facade → listContext → filter-util path — in lieu of
  a UI pick (arrives at #1992).
- **Steps:** `npx jest gallery.facade.spec.ts
  portfolio-gallery.facade.spec.ts -t "derived filter"
  --coverage=false`.
- **Expected:** 16/16 rows green — `zw:w-long` narrows `PRIMARY` to its
  window members on both surfaces, a window member outside the list
  drops, `NO_MEMBERSHIP`/`ALL` pools intersect, absent key → empty,
  `DERIVED_ANY` restores.
- **Result:** ☑ PASS — 16/16 green (2026-12-23, agent): both facades
  intersect both directions, both pool sentinels narrow, absent key →
  empty, neutral pick restores, option-groups passthrough resolves.

### S4 — pick resets on page entry (spec-level)

- **Confirms:** each surface's pick is page-local and resets via
  `resetForPage` — the galleries' lifetime contract (differs from
  signal-review's persistent root-store pick; see Findings).
- **Steps:** `npx jest gallery-ui.store.spec.ts
  portfolio-gallery-ui.store.spec.ts -t "derivedFilter"
  --coverage=false`.
- **Expected:** 3/3 rows green — default `DERIVED_ANY`, `setDerivedFilter`
  sets, `resetForPage` restores the sentinel on both stores.
- **Result:** ☑ PASS — 3/3 green (2026-12-23, agent).

## Manual UI/UX refinement pass

Not applicable — no user-facing surface changed; the pick has no
control until #1992. (The CODE-REVIEW carries one UX-semantics flag —
pick-lifetime asymmetry across surfaces — recorded under Findings for
#1992, not a visual check.)

## Findings

- Deferred-from-review, non-blocking: gallery/portfolio picks reset on
  page enter (page-local UI stores) while signal-review's pick persists
  (root-scoped `GroupStore`). Decide at #1992 whether the two re-entry
  behaviors should be unified; QA checklist on #2090 carries the check.

## Traceability

| AC | Scenario |
|---|---|
| gallery cards show `list ∩ derived` | S3 (facade spec rows), S1 (no-regression) |
| portfolio-v2 cards show `list ∩ derived` | S3 (facade spec rows), S2 (no-regression) |
| spec rows in both twins | S3 |
| pick resets on page entry | S4 |
| Shipped behavior unchanged (no producer yet) | S1, S2 |

## Regression / smoke

- [x] Signal gallery + list dropdown + group expand + card open —
  unchanged (S1)
- [x] Portfolio-v2 + list dropdown + group expand — unchanged (S2)
- [x] group.store twin green after helper refactor (9/9)
- [x] Full suite — green at review (25,193)

## Verdict

**PASS** — the seam narrows both card surfaces exactly as spec'd
(16/16 facade rows through the real facade → listContext → filter-util
path), the shared `resolveDerivedSymbols` contract is pinned (3/3),
both UI stores own and reset the pick (3/3), the refactored group.store
twin stays green (9/9), and shipped behavior is unchanged with no
producer (S1/S2 user-confirmed on `/trading/gallery` and
`/portfolio-v2`).

## Results log

| Date | Executor | Result | Notes |
|---|---|---|---|
| 2026-12-23 | agent | Doc created | Automated evidence recorded — 16/16 facade rows, 3/3 helper, 3/3 UI stores, 9/9 group.store; S1/S2 pending user smoke |
| 2026-12-23 | user + agent | **PASS** | S1 user-confirmed on `/trading/gallery`; S2 user-confirmed on `/portfolio-v2`; S3 16/16 + S4 3/3 spec rows green |
