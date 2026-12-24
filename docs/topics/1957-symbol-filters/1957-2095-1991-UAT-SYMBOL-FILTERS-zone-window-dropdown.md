**Topic:** Derived List Filters  
**Topic Slug:** derived-list-filters  
**Thread:** Zone-Window Dropdown  
**Thread Slug:** zone-window-dropdown  
**Issue:** #2095  
**Thread Parent:** #1958  
**Topic Parent:** #1957  
**Task:** #1991  
**Domain:** SYMBOL-FILTERS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-24  
**Last Updated:** 2026-12-24  

# UAT — #1991: FE: chart-view-viewport + symbol-nav derived apply

## Scope

**Where this lives:** the **Chart View** page (`/trading/chart-view`).
Its left sidebar is the **nav pane** — the list of symbols you click
through, with prev/next buttons that step through it. The pane's
contents come from one dropdown pick: a watchlist name, `Not triaged`,
or `All`.

**What this task added (#1991):** the page now knows how to apply a
*second* filter — the **zone-window pick** (e.g. "only symbols in a
weekly-long zone") — on top of the list pick. Once that pick exists,
the nav pane and the prev/next stepping show only symbols that are in
**both** the picked list **and** the zone window. If nothing overlaps,
the pane is simply empty — no fallback to the full list, no error.
Scan results are never narrowed by this pick, by design.

**What you will NOT see yet:** there is no zone-window dropdown on the
page — that arrives in the next task (#1992). Until then the pick sits
at `Any`, meaning "don't narrow," so the page behaves exactly as it
did before. That makes this QA mostly mechanical: the new specs
(19 of them) prove the intersect works correctly for every list type,
and the one live check below is a regression pass confirming nothing
on the page changed.

## Prerequisites

- Dev server already running (`http://localhost:4200`); navigate
  within the app.
- `st-symbols` profiles carry `weeklyZoneWindow`/`monthlyZoneWindow`
  fields (worker-stamped) — they do on current prod data.

## Getting to the feature

- Route: **`/trading/chart-view`** (nav → Trading → Chart View) —
  the canonical chart page. Its left **symbol-nav pane** lists
  `viewportSymbols()` (the post-filtered seam) and the prev/next
  controls step through `navSequence` (the nav seam). Both #1991
  seams surface on this one page.

## Automated evidence

- `npx jest chart-view-viewport.service.spec.ts -t "derived filter (#1991)"
  --coverage=false` — **10/10** green (DERIVED_ANY default, named-list
  intersect, window-member-not-in-list drops, `ALL ∩ derived`,
  `NO_MEMBERSHIP ∩ derived`, absent `zw:*` key → empty, empty
  intersect → empty pane no fallback, `DERIVED_ANY` restore, pick
  persists across source switches, scan sources unhandled).
- `npx jest symbol-nav.feature.spec.ts -t "nav derived filter (#1991)"
  --coverage=false` — **9/9** green (same shape through the real
  `SymbolListStore` + jump-to-first + `navEnabled`/`navPosition` on
  empty + pick persists across `setNavFilter`).
- Touched specs post-review-remediation: **55/55**.
- Full suite post-remediation: **373/373 suites, 25,223/25,223** green.

## Scenarios

### S1 — chart-view surface unchanged (regression smoke)

- **Confirms:** the new state/seams alter no shipped behavior — with
  no producer, `activeDerived`/`navDerivedFilter` stay `DERIVED_ANY`
  → `resolveDerivedSymbols` returns `undefined` → no narrowing on
  either path.
- **Steps:** `/trading/chart-view` — the page loads with the
  symbol-nav pane populated; switch the list dropdown between
  `PRIMARY`, `Not triaged`, and `All`; click a symbol; use the
  prev/next nav buttons to step through the pane's symbols.
- **Expected:** identical to pre-task behavior — the pane lists the
  source pick's symbols, the list dropdown narrows/widens it as
  before, clicking loads the symbol's chart, prev/next steps through
  the listed sequence and the position label reads `N of M`. No
  `Zone window` control is expected yet (it lands with #1992).
- **Result:** ☑ PASS — user-confirmed 2026-12-24 on
  `/trading/chart-view`: pane populated, list dropdown
  narrows/widens, click-to-load and prev/next stepping with
  `N of M` all unchanged.

## Manual UI/UX refinement pass

Not applicable — no user-facing surface: the pick has no producer
until #1992's dropdown binds `derivedFilterOptionGroups`. The
regression smoke (S1) still covers the page the seams live under.

## Findings

- None expected; record any here.

## Traceability

| Acceptance criterion | Scenario(s) |
|---|---|
| nav pane shows `list ∩ derived` per source type | Automated (10 viewport + 9 nav spec rows); S1 regression confirms unchanged behavior pre-producer |
| empty intersect → empty pane, no fallback/snackbar | Automated (absent-key + empty-intersect + `navEnabled=false`/`— of 0` rows) |
| symbol-nav spec rows | Automated (9 nav rows through real `SymbolListStore`) |

## Regression / smoke

- [x] Chart-view page unchanged end-to-end (S1): list pane, source
      dropdown, click-to-load, prev/next nav + position label.
- [x] Full suite green — 25,223 at review re-run.

## Verdict

**PASS** — S1 user-confirmed unchanged; automated evidence green;
no user-facing surface (refinement pass N/A). Ship-eligible.

## Results log

- 2026-12-24 — automated evidence green (10/10 viewport, 9/9 nav,
  55/55 touched, 373/373 suite). S1 PASS (user, 2026-12-24) — page unchanged. Verdict: PASS.
