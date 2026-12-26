**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Implement 'select and compare' for gallery view signal cards  
**Thread Slug:** select-and-compare  
**Issue:** #2103  
**Thread Parent:** #2074  
**Topic Parent:** #743  
**Task:** #2094  
**Domain:** GALLERY-VIEW  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-25  
**Last Updated:** 2026-12-26  

# UAT — #2094 FE: Selection UI (card checkbox + header panel + page wiring)

## Scope

T2 of the `select-and-compare` thread — the visible surface over T1's
session-scoped selection engine (#2093, shipped). Every signal card gets
a comparison checkbox; the header gains a three-button panel —
**Selected (n) / View all / Clear** — and the page narrows grouped,
flat, and Actioned sections in place. Dedicated empty states and the
uncheck-last-card snap back to view-all are included (review remediations).

Task acceptance criteria (IMPL-FE §§3–6):

1. `GalleryCardAction` union gains `{ type: 'select'; card }`; the card
   checkbox renders before the BUY/SELL badge, binds `[selected]`, and
   emits once per change.
2. `gallery-group` forwards `selectedKeys` to each card's `[selected]`.
3. `gallery-header` panel: `Selected (n)` / `View all` / `Clear`;
   Selected + Clear disabled at n=0; the engaged mode carries active
   styling.
4. Page wiring: `'select'` routes to `facade.toggleCardSelected(key)`;
   `[selected]`/`[selectedKeys]` bound on flat, grouped, and Actioned
   cards; header panel bound to the facade.
5. Empty states — `No cards selected — check cards to compare them.`
   and `Selected cards are hidden by the current filters or aren't in
   this run.` precede the generic filter/no-signals messages.
6. Review remediations: unchecking the last card in Selected mode snaps
   back to view-all (no stranded disabled `Selected (0)` pill).

## Prerequisites

- Dev server already running at `http://localhost:4200` — do not start
  anything; work in the already-open app.
- A gallery run with several cards (the current run on
  `/trading/gallery` has ~10+; more is better — pick cards across at
  least two groups and, if present, one Actioned card).
- Optional: a second browser tab for the navigation round-trip in S7
  (same tab works too).

## Getting to the feature

- **Route:** `/trading/gallery` — nav sidebar → **Trading → Gallery**.
- **Surface:** the signal-card gallery page — header with run date,
  filters, and (new) the selection panel between the spacer and the
  **Chart D/2D/W** toggle; cards below carry a checkbox before the
  side badge in the card header row.

## Automated evidence

- `npx jest gallery-ui.store gallery.facade gallery-card gallery-group
  gallery-header gallery-view --coverage=false` — **7/7 suites,
  211/211 tests green** (2026-12-25 QA run).
- Full suite: 376/376 suites, 25,310 tests (post-remediation run —
  no code changed since).
- `npx tsc -p tsconfig.app.json --noEmit` — clean.

## Scenarios

### S1 — Checkbox on every card

- **Confirms:** every card exposes the comparison checkbox (AC1).
- **Starting state:** `/trading/gallery`, Group = **Industry** (default).
- **Steps:**
  1. Look at any card's header row — a checkbox sits immediately left
     of the BUY/SELL badge (hover: "Select {SYMBOL} for comparison").
  2. Switch Group → **None** — the flat grid's cards show the same
     checkbox.
  3. Scroll to the **Actioned** section (if the run has settled /
     failed / rejected cards) — those cards show it too.
- **Expected:** a real checkbox, unchecked, on every card in every
  section; nothing else about the card changed.
- **Result:** ☑ PASS — user-verified 2026-12-26

### S2 — Selected (n) narrows in place

- **Confirms:** the count pill + in-place narrowing across sections
  (AC3, AC4).
- **Steps:**
  1. Back in Group = **Industry** (or any grouped mode), check
     **3 cards** across at least two different groups — the header's
     `Selected (3)` pill lights up (was disabled at 0).
  2. Click **`Selected (3)`**.
- **Expected:** the view narrows to exactly those 3 cards — each group
  shows only checked members (groups with none drop away or show 0),
  the Actioned section keeps only checked actioned cards, and the
  header card count `n / total` reflects the narrowed set. The pill
  shows active styling.
- **Result:** ☑ PASS — user-verified 2026-12-26

### S3 — View all restores with checks intact

- **Steps:** click **`View all`**.
- **Expected:** the full list repopulates — **and the 3 checkboxes stay
  checked** (the set survives; only the view changed). `View all`
  carries the active styling now.
- **Result:** ☑ PASS — user-verified 2026-12-26

### S4 — Clear empties and returns to all

- **Steps:** re-engage **`Selected (3)`** → click **`Clear`**.
- **Expected:** every checkbox unchecks, the count returns to
  `Selected (0)` (disabled), the mode snaps back to view-all with the
  full list rendered — the user is never stranded on an empty
  Selected view.
- **Result:** ☑ PASS — user-verified 2026-12-26

### S5 — Uncheck-last-card snaps back to view-all

- **Confirms:** review remediation — no stranded `Selected (0)` pill.
- **Steps:** check **1 card** → click **`Selected (1)`** → uncheck that
  card's checkbox in the narrowed view.
- **Expected:** instead of an empty grid with a disabled-but-active
  `Selected (0)`, the view snaps back to **all** — the full list
  repopulates and `View all` is the engaged pill.
- **Result:** ☑ PASS — user-verified 2026-12-26

### S6 — Selected cards hidden by filters

- **Confirms:** the dedicated `selectedAllHidden` empty state (AC5).
- **Steps:** check 1–2 **BUY** cards → click **`Selected (n)`** →
  change the direction filter pill to **Short**.
- **Expected:** the grid is empty with the message **"Selected cards
  are hidden by the current filters or aren't in this run."** — *not*
  the generic "No signals match the current filters." Flip the
  direction filter back to **All** → the checked cards return.
- **Result:** ☑ PASS — user-verified 2026-12-26

### S7 — Selection survives navigation (session-scoped)

- **Confirms:** `resetForPage` exemption — T1 contract, T2 surface.
- **Steps:** check 2 cards → engage **`Selected (2)`** → click a card's
  **Option chain** link (opens in a new tab) or navigate to
  `/options/chain?symbol=QQQ` and then **back** to `/trading/gallery`.
- **Expected:** on return, the 2 cards are still checked, still in
  `Selected (2)` mode — the narrowed view is exactly where you left it.
- **Result:** ☑ PASS — user-verified 2026-12-26

### S8 — Regression smoke

- **Confirms:** filters, toolbar, and refresh are untouched by the new
  panel.
- **Steps:** with a couple of cards checked (mode = View all):
  1. Exercise List + Window (derived) dropdowns, direction/timeframe
     pills, Group dimension, Lookback — all behave as before.
  2. Click header **Refresh** — cards reload normally.
  3. Hover a card's disabled **Paper** button (if any are disabled) —
     tooltip still explains why; **Trade**/**Reject** affordances
     unchanged.
- **Expected:** identical behavior to before this feature — the
  selection panel is purely additive.
- **Result:** ☑ PASS — user-verified 2026-12-26

## Manual UI/UX refinement pass

- ☑ Checkbox placement reads cleanly beside the symbol/name/badge — no
  crowding on narrow cards; checked state is legible at a glance.
- ☑ The `Selected (n) / View all / Clear` panel sits cleanly between the
  spacer and the Chart toggle — consistent pill styling; the active
  pill reads as engaged; disabled pills read as inactive.
- ☑ Empty-state copy is plain and correctly prioritized (selection
  messages never read as filter misses).
- ☑ Keyboard: the checkbox is tab-focusable and space-toggles.
- ☑ No layout shift when engaging/disengaging the narrowed view.
- **Result:** ☑ PASS — user-verified 2026-12-26

## Findings

- None — all scenarios + refinement pass user-verified.

## Traceability

| Criterion | Scenario |
|---|---|
| AC1 — checkbox before side badge, binds + emits | S1, S2 |
| AC2 — group `selectedKeys` → per-card `[selected]` | S2 |
| AC3 — header panel, disabled/active rules | S2, S3, S4, S5 |
| AC4 — page wiring (all three card surfaces + 'select' routing) | S1, S2, S8 |
| AC5 — dedicated empty states precede generic | S6 |
| AC6 — uncheck-last snap-to-all | S5 |
| PRD — session persistence | S7 |
| Regression — no behavior change in filters/toolbar/refresh | S8 |

Note on `selectionEmpty` ("No cards selected — check cards to compare
them."): after the snap-to-all remediation this state is unreachable
through the UI (engaging Selected requires n≥1, and unchecking the last
card snaps back to all). The branch remains defensive for the
programmatic `setSelectionMode('selected')` path — spec-verified at the
facade level; no live scenario is required.

## Regression / smoke

- ☑ S8 covered filters, grouping, lookback, refresh, and the card toolbar.
- ☑ Actioned-section structure (labeled sub-sections) unchanged — only
  narrowing applies.
- ☑ Option-chain deep link + ticket-line links unaffected.

## Verdict

☑ **PASS** — all live scenarios S1–S8 + refinement pass user-verified
2026-12-26; no findings.

## Results log

- 2026-12-26 — live UAT: S1–S8 + refinement pass user-verified. Verdict:
  PASS.
- 2026-12-25 — UAT doc written at `/proj qa`; automated evidence green
  (211/211 across 7 touched suites; full suite 25,310 post-remediation;
  tsc clean). Doc linked from QA #2103 + Topic #743 docs index. Live
  scenarios S1–S8 + refinement pass pending user execution.
