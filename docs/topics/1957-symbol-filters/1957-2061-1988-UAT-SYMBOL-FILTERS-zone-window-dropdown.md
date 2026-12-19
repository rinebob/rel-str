**Topic:** Derived List Filters  
**Topic Slug:** derived-list-filters  
**Thread:** Zone-Window Dropdown  
**Thread Slug:** zone-window-dropdown  
**Issue:** #2061  
**Thread Parent:** #1958  
**Topic Parent:** #1957  
**Task:** #1988  
**Domain:** SYMBOL-FILTERS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-19  
**Last Updated:** 2026-12-19  

# UAT — #1988: FE: shouldShowInListFilter + builders derivedSymbols param

## Scope

Task #1988 threads an optional `derivedSymbols?: ReadonlySet<string>` param
through `shouldShowInListFilter`, `buildFilteredCandidates`,
`buildSymbolGroups`, and both card contexts (`GalleryListContext`,
`PositionListContext`). Semantics: `list ∩ derived` intersect —
`undefined` = no narrowing (the neutral `DERIVED_ANY` pick), an empty set
empties every pool with no fallback.

**This task is seam-only.** No caller passes a derived set yet — every
existing surface runs the `undefined` path, so shipped behavior is
bit-identical to before. The first producer is the dropdown task (#1992).
Acceptance therefore = contract correctness (automated) + regression smoke
on the list-filter surfaces (manual).

## Prerequisites

- Dev server already running (`http://localhost:4210`) — do not restart.
- No seed data, flags, or credentials required.
- Automated: `npx jest` from the repo root.

## Getting to the feature

- Route: `/trading/chart-view` (nav → Trading → Chart View). The list
  dropdown sits in the filter bar above the symbol list.
- Companion surfaces for the regression smoke: `/trading/gallery`
  (list filter in the header), `/portfolio-v2` (list filter in the
  gallery header).

## Automated evidence

| Check | Command | Result |
|---|---|---|
| Derived-intersect contract specs (both exclusion directions, undefined, empty, casing, ALL/OPTIONS_ENABLED/NO_MEMBERSHIP interplay) | `npx jest utils.spec --coverage=false` | 18/18 suites, 394/394 tests |
| Card-context threading specs (`filterGalleryCards`, `filterPositionCards`) | `npx jest gallery-cards.util.spec position-cards.util.spec --coverage=false` | included above |
| Full suite regression | `npx jest --coverage=false` | 366/366 suites, 24,838/24,838 |

## Scenarios

### S1 — List filter still narrows the pane (regression)

- **Feature:** the list picker's existing behavior is unchanged — every
  render runs `shouldShowInListFilter` through the `undefined` path.
- **Starting state:** `/trading/chart-view` loaded with signals present.
- **Steps:** open the list dropdown → pick `PRIMARY`.
- **Expected:** pane narrows to PRIMARY members (the usual suspects —
  e.g. AAPL/MSFT-class names you have triaged). Groups still read
  `Triage` / `Universe` / `My lists`; no `Zone window` group (that moved
  in #1987).
- **Cleanup:** pick `All` — the full pane returns.
- **Result/evidence:** PASS — user-verified live 2026-12-19

### S2 — No-list filter still works (regression)

- **Feature:** `NO_MEMBERSHIP` ("Not triaged") path — shares the same
  touched predicate.
- **Steps:** list dropdown → `Universe` group → `Not triaged`.
- **Expected:** only symbols in zero exclusive lists show. No empty-pane
  freeze, no console errors.
- **Result/evidence:** PASS — user-verified live 2026-12-19

### S3 — Gallery + portfolio list picks (regression)

- **Feature:** `filterGalleryCards` / `filterPositionCards` — the two
  card-context threading sites.
- **Steps:** `/trading/gallery` → list dropdown → pick `PRIMARY` → card
  grid narrows; `All` restores. Repeat on `/portfolio-v2` if positions
  exist (grid narrows by list membership).
- **Expected:** identical narrowing behavior to before; no console errors.
- **Result/evidence:** PASS — user-verified live 2026-12-19

## Manual UI/UX refinement pass

No user-facing change — seam threading only, all callers pass `undefined`.
Refinement = the S1–S3 regression smoke above (list dropdown groups,
options, and narrowing must look and behave exactly as before).

## Findings

None yet.

## Traceability

| AC | Scenario |
|---|---|
| Intersect semantics, both exclusion directions | Automated — `utils.spec.ts` `derivedSymbols intersect` describe (member-not-derived + derived-not-member legs) |
| `undefined` → pool unchanged, no signature break | Automated specs + S1–S3 (every live surface runs the undefined path) |
| Empty intersect → empty result, no fallback | Automated — empty-set legs in all three spec files + `buildSymbolGroups` → `[]` |

## Regression / smoke

- [x] Chart-view list picker narrows + restores (S1)
- [x] Not-triaged pick works (S2)
- [x] Gallery + portfolio-v2 list picks unchanged (S3)
- [x] No console errors on any surface

## Verdict

**PASS** — S1–S3 regression smoke user-verified live 2026-12-19; automated contract evidence green; no findings.

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-19 | #1988 | automated (jest) | 394/394 touched specs; 24,838/24,838 full suite | derived-intersect contract + card threading + full regression |
| 2026-12-19 | #1988 | user (live UI) | S1–S3 + smoke PASS | all surfaces behaved identically — seam `undefined` path confirmed |
