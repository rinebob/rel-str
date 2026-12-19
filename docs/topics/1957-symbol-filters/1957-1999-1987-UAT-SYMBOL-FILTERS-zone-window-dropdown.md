**Topic:** Derived List Filters  
**Topic Slug:** derived-list-filters  
**Thread:** Zone-Window Dropdown  
**Thread Slug:** zone-window-dropdown  
**Issue:** #1999  
**Thread Parent:** #1958  
**Topic Parent:** #1957  
**Task:** #1987  
**Domain:** SYMBOL-FILTERS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-14  

# UAT — #1987: FE: derived-filter vocabulary + derivedFilterOptionGroups

## Scope

This task splits the zone-window (`zw:*`) filter options out of the list
dropdown's `filterOptionGroups` into a new `derivedFilterOptionGroups`
computed, and adds the derived-filter sentinel vocabulary (`DERIVED_ANY`,
`DERIVED_FILTER_SENTINEL_OPTIONS`). The second dropdown control itself
lands in task #1992 — the only user-visible change now is that the
`Zone window (W)` group no longer appears inside the list dropdown.

## Prerequisites

- Dev server already running on `http://localhost:4210` (Angular app).
- A symbol list exists in `My lists` (or skip that group check if none).

## Getting to the feature

1. Open `http://localhost:4210/trading/chart-view` in the browser.
2. In the page header, click the list-filter dropdown (`rh-select-menu`,
   labeled like "List" / showing `All` by default) — it sits beside the
   timeframe/IBS controls.

## Automated evidence

- `symbol-list.store.spec.ts` — 60/60 tests pass:
  - `filterOptionGroups` emits `Triage` / `Universe` / `My lists` only —
    no `zw:*` values anywhere in the flat option set.
  - `derivedFilterOptionGroups` emits `Zone window (W)` →
    `[zw:w-long 'Long window open', zw:w-short 'Short window open']` in
    `ZONE_WINDOW_FILTERS` order, before profiles load.
  - `DERIVED_ANY` / `DERIVED_FILTER_SENTINEL_OPTIONS` vocabulary rows.
- Full suite: 361/363 suites pass; the 2 failures are unrelated foreign
  in-flight work (`option-chart-dom`, `iv-series` #1800).

## Scenarios

### S1 — `Zone window (W)` group absent from the list dropdown

- **Feature:** zw picks are no longer offered as list picks (#1987).
- **Start:** chart-view loaded.
- **Steps:** open the list dropdown; scan every group header.
- **Expected:** groups shown are `Triage`, `Universe`, and `My lists`
  (if lists exist); no `Zone window (W)` group, no `Long window open` /
  `Short window open` options.
- **Result:** PASS — user-confirmed (2026-12-16)

### S2 — Remaining groups render and filter correctly

- **Feature:** `filterOptionGroups` is otherwise unchanged.
- **Steps:** in the same dropdown, pick a `Triage` list (e.g. `PRIMARY`).
- **Expected:** the pane's symbol set narrows to that list's members;
  picking `All` restores the full set. No console errors (DevTools →
  Console) while opening the dropdown or changing picks.
- **Result:** PASS — user-confirmed (2026-12-16)

### S3 — Other surfaces behave the same

- **Feature:** the change is store-level — all four surfaces share it.
- **Steps:** open the list dropdown on `/trading/gallery`,
  `/signals/symbol-review`, and `/portfolio-v2`.
- **Expected:** same group set as S1; filtering still works on each.
- **Result:** PASS — user-confirmed (2026-12-16)

## Manual UI/UX refinement pass

- PASS — dropdown renders normally; only difference is the absent
  `Zone window (W)` group (user-confirmed 2026-12-16).

## Findings

- None yet.

## Traceability

| AC | Scenario |
|---|---|
| `filterOptionGroups` carries no `zw:*` | S1, S3 |
| `derivedFilterOptionGroups` emits zw groups in order | Automated evidence (store spec — control is #1992) |
| Neutral `DERIVED_ANY` option vocabulary exists | Automated evidence (store spec — control is #1992) |
| List filtering unchanged | S2, S3 |

## Regression / smoke

- List dropdown still opens and selects on all four surfaces (S2/S3).
- No console errors during dropdown interaction (S2).

## Verdict

- PASS — user-confirmed all scenarios 2026-12-16; automated evidence green at creation.

## Results log

- 2026-12-14 — UAT created; automated evidence recorded.
- 2026-12-16 — S1–S3 + refinement pass: PASS (user-confirmed). Verdict PASS.
