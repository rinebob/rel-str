**Topic:** Derived List Filters  
**Topic Slug:** derived-list-filters  
**Thread:** Zone-Window Dropdown  
**Thread Slug:** zone-window-dropdown  
**Issue:** #2102  
**Thread Parent:** #1958  
**Topic Parent:** #1957  
**Task:** #1992  
**Domain:** SYMBOL-FILTERS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-25  
**Last Updated:** 2026-12-26  

# UAT — #1992: FE: four headers second dropdown + page bindings

## Scope

**What this task added (#1992):** every symbol-browsing surface now has a
second dropdown labeled **Window** sitting beside the existing **List**
dropdown. It is the user-facing control for the zone-window filter the
previous tasks (#1987–#1991) wired underneath: picking a window narrows
the surface to symbols that are in **both** the picked list **and** the
zone window (e.g. "PRIMARY ∩ weekly-long"). `Any window` is the neutral
sentinel — "don't narrow."

The Window menu shows one group, **Zone window (W)**, with two options
built from live profile data:

- **Long window open** (`zw:w-long`) — symbols whose
  `weeklyZoneWindow` is `long`
- **Short window open** (`zw:w-short`) — symbols whose
  `weeklyZoneWindow` is `short`

Four surfaces got the control:

| Surface | Route | Control |
|---|---|---|
| Chart View | `/trading/chart-view` | `rh-select-menu` in the toolbar |
| Signal Review | `/signals/review` | `rh-select-menu` in the header |
| Gallery | `/trading/gallery` | `rh-select-menu` in the header |
| Portfolio Gallery v2 | `/portfolio-v2` | `rh-select-menu` in the header |

**Descoped during QA (2026-12-25):** the swing-analysis nav row select —
the Window filter doesn't apply to that surface (user direction). The
control was removed; the underlying `navDerivedFilter` seam shipped in
#1991 stays dormant (`DERIVED_ANY` → no narrowing).

**Pick lifetime is deliberately per-surface** (review-documented
divergence, not a bug): the pick **resets to `Any window` when you enter
the Gallery or Portfolio Gallery pages** (mirroring those pages'
list-pick lifetime), while it **persists across navigation** on Chart
View and Signal Review (session-wide, like their list picks).

Task acceptance criteria:
1. Second menu renders derived groups on all four surfaces
2. `derivedChange` emits key or sentinel; pick updates the apply seam
3. Header spec rows

## Prerequisites

- Dev server already running (`http://localhost:4200`); navigate within
  the app.
- `st-symbols` profiles carry worker-stamped `weeklyZoneWindow` fields —
  they do on current prod data, so the **Zone window (W)** group appears
  populated. If the group renders empty, no profile currently qualifies
  (skip to S6's empty-path expectation).

## Getting to the feature

- Routes above. Every surface already renders a **List** dropdown —
  the new **Window** control sits immediately beside it (same control
  style, `rh-select-menu` on the four pages; a second native `<select>`
  in the swing-analysis nav row next to the existing list select).

## Automated evidence (executed this session)

- `npx jest --coverage=false -t "(#1992)"` across the 4 header twins —
  **8/8** green (per header: menu renders sentinel + groups bound to
  `derivedFilter`; pick emits `derivedChange` key-or-sentinel).
- Touched suites post-review-remediation: **197/197** green across 9
  spec files.
- Full suite at review: **376/376 suites, 25,289/25,289** green.

## Scenarios

### S1 — Chart View Window menu narrows the nav pane

- **Confirms:** AC1 + AC2 on `/trading/chart-view` — the menu renders
  the zw group and the pick reaches the viewport apply seam (#1991).
- **Steps:**
  1. Open **`/trading/chart-view`**. In the toolbar, note the **List**
     dropdown; the **Window** dropdown sits beside it showing
     **Any window**.
  2. Set List to **PRIMARY** (or any watchlist with several members).
     Note the symbol count in the left nav pane.
  3. Open **Window** → expand the **Zone window (W)** group → pick
     **Long window open**.
- **Expected:** the nav pane shrinks to PRIMARY ∩ weekly-long members
  only — every remaining symbol's profile has a weekly-long zone. Pick
  **Any window** again → the full PRIMARY list returns. Switching the
  Window pick to **Short window open** narrows to the short-window
  members instead (possibly a different count — possibly empty, S5).
- **Result:** ☑ PASS — user-verified 2026-12-26

### S2 — Signal Review Window menu

- **Confirms:** AC1 + AC2 on `/signals/review` via the group.store
  apply seam.
- **Steps:** open **`/signals/review`**; set List to a non-`All` pick;
  open the **Window** menu beside it → **Zone window (W)** →
  **Long window open**; then back to **Any window**.
- **Expected:** the review symbol set narrows to list ∩ window and
  restores on `Any window`. The pick **persists** if you navigate away
  and back (session-wide, same lifetime as this page's list pick).
- **Result:** ☑ PASS — user-verified 2026-12-26

### S3 — Gallery Window menu (reset-on-enter lifetime)

- **Confirms:** AC1 + AC2 on `/trading/gallery` plus the documented
  page-local pick lifetime.
- **Steps:** open **`/trading/gallery`**; pick **Window → Long window
  open** — cards narrow to the intersection. Then navigate to a
  different page and return to `/trading/gallery`.
- **Expected:** narrowing works while on the page; **on re-entering the
  page the pick is back at `Any window`** (deliberate — the pick
  lifetime mirrors the page's list pick, which also resets on enter).
- **Result:** ☑ PASS — user-verified 2026-12-26

### S4 — Portfolio Gallery Window menu

- **Confirms:** AC1 + AC2 on `/portfolio-v2` (same reset-on-enter
  lifetime as S3).
- **Steps:** open **`/portfolio-v2`**; the header now shows **three**
  menus (group-dimension menu + List + **Window**). Pick **Window →
  Short window open**.
- **Expected:** the portfolio gallery narrows to the intersection;
  `Any window` restores; re-entering the page resets to `Any window`.
- **Result:** ☑ PASS — user-verified 2026-12-26

### S5 — Empty intersection → empty, no fallback

- **Confirms:** a list/window pair with no overlapping members yields an
  empty surface — no error, no fallback to the full list.
- **Steps:** on `/trading/chart-view`, set List to a small watchlist and
  Window to whichever of **Long/Short window open** holds none of its
  members (if unsure: pick `Long window open`, note the pane's symbols,
  then switch to `Short window open` — if that pane is empty, the
  watchlist's members are all weekly-long).
- **Expected:** the nav pane / surface is **empty** — position label
  reads `— of 0` where shown, no snackbar, no fallback. Picking
  `Any window` (or a list that does overlap) restores content.
- **Result:** ☑ PASS — user-verified 2026-12-26

### S6 — Persistence divergence is per-surface

- **Confirms:** the documented lifetime split is the real behavior —
  reset-on-enter for gallery/portfolio, session-persist for
  chart-view/signal-review.
- **Steps:** pick **Long window open** on `/trading/chart-view`, then
  visit `/trading/gallery` (pick `Short window open` there), then return
  to `/trading/chart-view`.
- **Expected:** chart-view still shows **Long window open** picked
  (persisted); the gallery pick did not leak across surfaces (each
  surface owns its own pick — they are independent controls).
- **Result:** ☑ PASS — user-verified 2026-12-26

## Manual UI/UX refinement pass

- Window menu sits beside List on all four headers without crowding or
  wrapping at the page's normal width; label reads **Window** and the
  sentinel reads **Any window**.
- The `Zone window (W)` group header renders inside the menu on all four
  `rh-select-menu` surfaces; option labels read `Long window open` /
  `Short window open`.
- Picked vs sentinel trigger states are visually distinct; re-pick swaps
  the label without flicker.
- The swing-analysis nav row is unchanged — **no** second select renders
  there (descoped; see Scope).
- **Result:** ☑ PASS — user-verified 2026-12-26

## Findings

- None — all scenarios + refinement pass user-verified.

## Traceability

| Acceptance criterion | Scenario(s) |
|---|---|
| second menu renders derived groups on all four surfaces | S1–S4 (menu + Zone window (W) group visible) |
| derivedChange emits key or sentinel; pick updates the apply seam | S1–S4 (narrowing), S5 (empty intersect), S6 (independent picks) |
| header spec rows | Automated — 8/8 `(#1992)` rows green |

## Regression / smoke

- [x] List dropdown behavior unchanged on all four pages (S1–S4 exercise
      it alongside the Window pick).
- [x] Nav row on `/analysis/swings` unchanged — single list select, no
      Window control (descope regression check).
- [x] Full suite green at review — 25,289; nav-select removal verified
      82/82 on `swing-analysis-page.component.spec.ts`.

## Verdict

☑ **PASS** — all live scenarios S1–S6 + refinement pass user-verified
2026-12-26; no findings.

## Results log

- 2026-12-26 — live UAT: S1–S6 + refinement pass user-verified.
  Verdict: PASS.

- 2026-12-25 — **descoped during QA**: swing-analysis nav Window select
  removed (doesn't apply to that surface — user direction); dormant
  #1991 `navDerivedFilter` seam kept. Spec reverted; 82/82 green on
  `swing-analysis-page.component.spec.ts`. Scenarios renumbered S1–S6.
- 2026-12-25 — automated evidence green (8/8 `#1992` rows after descope,
  197/197 touched suites, full suite 25,289 at review). Live scenarios
  pending user execution.
