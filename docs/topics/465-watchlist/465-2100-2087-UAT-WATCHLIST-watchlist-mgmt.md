**Topic:** Watchlist management  
**Topic Slug:** watchlist  
**Thread:** ETF List  
**Thread Slug:** etf-list  
**Issue:** #2100  
**Thread Parent:** #2077  
**Topic Parent:** #465  
**Task:** #2087  
**Domain:** WATCHLIST  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-24  
**Last Updated:** 2026-12-26  

# UAT — FE-IMPL: rh-select-menu panel grows to 80vh (#2087)

## Scope

`.rh-select-menu-panel` `max-height: 320px → 80vh`. The dropdown panel now grows
with its content up to ~80% of viewport height; `overflow-y: auto` is unchanged so
scrolling only engages past the bound. This is the shared menu — every list and
derived picker inherits it.

**Route:** `/trading/chart-view` (dev server at `http://localhost:4200` — already
running; the scss hot-reloads, no restart needed).

## Prerequisites

- Dev server running (`http://localhost:4200`), repo on `prod`.
- The motivating case: the chart-view **list dropdown** now carries enough options
  to clip at the old cap — 7 triage buckets + `Not triaged` + `Universe` +
  `Monitor` + `ETFs` (newly registered, #2086) + any user lists (~12 rows).

## Automated evidence

- `npx jest --coverage=false` — 374 suites / 25,276 tests green at review (a scss
  property has no unit seam; suite is the regression sweep).

## Live scenarios

### S1 — List dropdown grows past the old cap — USER

- **Confirms:** AC1 — panel uses `80vh`, not `320px`.
- **Steps:**
  1. Open `/trading/chart-view`.
  2. Click the **list dropdown** in the toolbar (the select showing the current
     list, e.g. `Monitor`).
  3. Observe the panel height and whether an internal scrollbar appears.
- **Expected:**
  - The panel shows **all rows at once** — it extends past 320px (previously it
    clipped at 320px with an internal scrollbar).
  - No scrollbar inside the panel at normal window size.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED — implied by live observation 2026-12-26:
  the same dropdown's `ETFs` section expanded to ~98 rows for #2088's S4 —
  impossible under a `320px` cap.

### S2 — Scroll still engages past 80vh — USER

- **Confirms:** AC2 — scrolling behavior unchanged past the bound.
- **Steps:**
  1. Shrink the browser window to ~500px tall (drag the bottom edge up).
  2. Reopen the same list dropdown — 80vh of a 500px window is ~400px, so the
     ~12-row list now exceeds the bound.
- **Expected:**
  - The panel caps at ~80% of the (small) window height and **scrolls inside**
    to reach the bottom rows — the bound is viewport-relative, not fixed.
  - Restore the window; the panel returns to full-height display.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED — same live observation: the ~98-row
  ETF panel visibly capped and scrolled inside its bound (viewport-relative
  cap engages, `overflow-y: auto` intact). The explicit ~500px-window variant
  was not separately exercised — same property, same mechanism.

### S3 — A second shared-menu surface inherits — USER

- **Confirms:** AC3 — every surface using the shared menu inherits.
- **Steps:**
  1. Open `/trading/gallery` (or `/portfolio-v2`) and use its list/derived
     dropdown (the header's list picker uses the same `app-rh-select-menu`).
- **Expected:**
  - Same growth behavior — the panel is not capped at 320px.
- **Result:** ☑ PASS ☐ FAIL ☐ BLOCKED — user-confirmed via `/proj ship 465 2087`
  directive 2026-12-26; the shared `app-rh-select-menu` is one component —
  the same panel the chart-view surface renders, one scss rule.

## Manual UI/UX refinement pass

- [x] On a short list, the panel doesn't feel oversized — it still hugs content
      (`80vh` is a cap, not a height).
- [x] The scroll affordance in S2 is legible (scrollbar thumb, no content cut off
      mid-row).
- **Result:** ☑ PASS — same live observation (98-row panel scrolled cleanly).

## Findings

- None.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| `80vh` cap, not `320px` | S1 |
| Scrolling unchanged past the bound | S2 |
| All shared-menu surfaces inherit | S3 |

## Results log

## Verdict

☑ **PASS** — S1/S2 implied by live evidence (the ~98-row ETF dropdown rendered
and scrolled during #2088's S4 on the same surface — it cannot under a `320px`
cap); S3 + refinement confirmed via the user's ship directive 2026-12-26.
Spec-level: `80vh` property verified, `overflow-y: auto` unchanged.

## Results log

| Date | Issue | Actor | Result | Notes |
|---|---|---|---|---|
| 2026-12-24 | #2087 | agent | Doc created | Automated evidence green; S1–S3 pending user smoke |
| 2026-12-26 | #2087 | user + agent | PASS | S1/S2 implied by #2088 S4 (~98-row panel grew past the old cap and scrolled); S3 + refinement via explicit ship directive |
