**Topic:** Derived List Filters  
**Topic Slug:** derived-list-filters  
**Thread:** Zone-Window Dropdown  
**Thread Slug:** zone-window-dropdown  
**Issue:** #2068  
**Thread Parent:** #1958  
**Topic Parent:** #1957  
**Task:** #1989  
**Domain:** SYMBOL-FILTERS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-22  
**Last Updated:** 2026-12-23  

# UAT — #1989: FE: group.store + signal-review derived apply

## Scope

`GroupStore` gains `activeDerivedFilter` (default `DERIVED_ANY`) +
`setActiveDerivedFilter` + a `derivedSymbols` computed that resolves the
picked `zw:*` key through `symbolLists` and intersects it with the list
pick in both queue builders (`groups`, `filteredProfiles` — so the
review queue, header counts, and `flatFilteredSymbols` nav all narrow).
`SignalReviewFacade` exposes `activeDerivedFilter` /
`derivedFilterOptionGroups` / `setActiveDerivedFilter`.

**No user-facing producer exists yet** — nothing in the app calls
`setActiveDerivedFilter` until the dropdown task (#1992) binds a second
`rh-select-menu`. Shipped behavior is therefore bit-identical today;
this UAT covers the seam's automated contract plus a regression smoke.
The end-to-end live intersect (pick → queue narrows) becomes
user-reachable at #1992 and is verified there.

## Prerequisites

- Dev server already running; navigate within the app.
- The `st-symbols` profiles must carry `weeklyZoneWindow` fields
  (worker-stamped) — they do on current prod data.

## Getting to the feature

- Route: **`/trading/signal-review`** (nav → Trading → Signal Review,
  or from chart-view's review link). The grouped symbol queue is the
  surface the derived pick will narrow.

## Automated evidence

- `npx jest group.store.spec.ts signal-review.facade.spec.ts
  --coverage=false` — **55/55** green including the
  `activeDerivedFilter intersect (#1989)` describe (9 rows: neutral
  default, `zw:w-long` both exclusion directions, empty → empty, neutral
  restore, `NO_MEMBERSHIP ∩ derived`, `ALL ∩ derived`,
  `OPTIONS_ENABLED ∩ derived`, show-all ∩ derived, absent key → empty)
  and the `derived filter (#1989)` facade describe (5 rows).
- Full suite at review: **371/371 suites, 25,013/25,013** green.

## Scenarios

### S1 — signal-review queue unchanged (regression smoke)

- **Confirms:** the new state/seam alters no shipped behavior — with no
  producer, `activeDerivedFilter` stays `DERIVED_ANY` → `derivedSymbols`
  is `undefined` → no narrowing.
- **Steps:** `/trading/signal-review` — the grouped queue loads for the
  latest completed run; switch the list dropdown between `PRIMARY`,
  `Not triaged`, and `All`; expand a group; step symbols with prev/next.
- **Expected:** identical to pre-task behavior — groups populate,
  `Not triaged` shows untriaged only, `All` shows the full pool,
  counts/nav unaffected. No `Zone window` control is expected yet
  (it lands with #1992).
- **Result:** ☑ PASS — user-confirmed 2026-12-22: queue, list dropdown,
  group expand, and prev/next all behave as before.

### S2 — seam reachability (spec-level, standing in for the pick)

- **Confirms:** `list ∩ derived` actually narrows the queue through the
  real store path — in lieu of a UI pick (arrives at #1992).
- **Steps:** `npx jest group.store.spec.ts
  -t "activeDerivedFilter intersect" --coverage=false`.
- **Expected:** 9/9 intersect rows green — `zw:w-long` narrows
  `PRIMARY` to its window members, empties on `zw:w-short`
  (no membership), restores on `DERIVED_ANY`, composes with
  `NO_MEMBERSHIP`/`ALL`/`OPTIONS_ENABLED`/show-all, and an absent key
  narrows to empty rather than pass-through.
- **Result:** ☑ PASS — `npx jest group.store.spec.ts -t
  "activeDerivedFilter intersect" --coverage=false` → 9/9 green
  (2026-12-22): `zw:w-long` narrows `PRIMARY` to window members,
  `zw:w-short` empties the surface, `DERIVED_ANY` restores, all four
  list-branch compositions intersect, absent key → empty.

## Manual UI/UX refinement pass

Not applicable — no user-facing surface changed; the pick has no
control until #1992. (The CODE-REVIEW flags one UX-semantics question
for you, not a visual check: the pick persists across page visits the
same way `activeListFilter` does.)

## Findings

- Deferred-from-review, non-blocking: pick persists across page
  enter/leave (mirrors `activeListFilter`); decide at the dropdown task
  whether picks reset on `enterPage`.

## Traceability

| AC | Scenario |
|---|---|
| group.store queue shows list ∩ derived | S2 (spec rows) |
| signal-review applies the intersect | S2 (facade delegation + `flatSymbols` pin) |
| spec rows beside NO_MEMBERSHIP/OPTIONS_ENABLED precedent | S2 |
| Shipped behavior unchanged (no producer yet) | S1 |

## Regression / smoke

- [x] Signal-review grouped queue + list dropdown + group expand +
  prev/next nav — unchanged (S1)
- [x] Full suite — green at review (25,013)

## Verdict

**PASS** — the seam narrows the queue exactly as spec'd (9/9 intersect
rows through the real store path), shipped behavior is unchanged with
no producer, and the signal-review regression smoke is clean.

## Results log

| Date | Executor | Result | Notes |
|---|---|---|---|
| 2026-12-22 | agent | Doc created | Automated evidence recorded; S1 smoke pending user |
| 2026-12-22 | user + agent | **PASS** | S1 user-confirmed on `/trading/signal-review`; S2 9/9 intersect rows green |
