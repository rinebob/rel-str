**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Implement 'select and compare' for gallery view signal cards  
**Thread Slug:** select-and-compare  
**Issue:** #2075  
**Thread Parent:** #2074  
**Topic Parent:** #743  
**Domain:** GALLERY-VIEW  
**Type:** PRD  
**Status:** Approved  
**Created:** 2026-12-23  
**Last Updated:** 2026-12-23  

# PRD: Signal Card Select and Compare

## Problem Statement

When reviewing the gallery, a user wants to cherry-pick a handful of cards and compare just those side by side. Today the only narrowing tools are the global filters (timeframe / direction / list / lookback) — they slice the whole run by attribute, but there is no way to say "these five cards, nothing else." The user ends up scrolling and mentally tracking which cards they cared about.

## Solution

A card-level "select and compare" capability:

1. **Per-card checkbox** — every rendered card carries a checkbox immediately left of the BUY/SELL badge in the card header. Checking it adds the card's key (the symbol) to a session-scoped selection set; unchecking removes it.
2. **Header button panel** — three controls in the gallery header:
   - `Selected (n)` — engages selected mode: only checked cards render. `n` is the live selection count.
   - `View all` — disengages selected mode: the full filtered list renders again. Checks are kept.
   - `Clear` — empties the selection set and snaps back to view-all mode.
3. **Subtract-only semantics** — selection is a final predicate applied *after* all existing filters, over every rendered card: the flat grid, grouped expandos, and the Actioned section. Selecting never moves or reorders cards; view-selected simply removes unchecked cards in place.

## System Context

```mermaid
flowchart LR
    subgraph state [GalleryUiStore]
        sel[selectedCardKeys<br/>Set of card keys]
        mode[selectionMode<br/>all | selected]
    end

    run[Viewed run signals] --> filt[Existing filters<br/>list / timeframe / direction / lookback window]
    filt --> visible[visibleCards]
    mode --> pred{selected mode?}
    sel --> pred
    visible --> pred
    pred -->|all| grid[Actionable grid<br/>flat or grouped expandos]
    pred -->|all| act[Actioned section<br/>failed / settled / rejected]
    pred -->|selected: keep checked only| grid
    pred -->|selected: keep checked only| act
    card[Card checkbox toggle] --> sel
    panel[Header panel<br/>Selected n / View all / Clear] --> mode
    panel --> sel
```

## User Stories

### US-1 — Check cards to build a compare set

As a gallery user, I want a checkbox on each card so that I can accumulate a hand-picked set while I scroll and evaluate.

*Acceptance criteria:*
- Every card in the actionable grid (flat and grouped) and the Actioned section renders a checkbox immediately left of the BUY/SELL badge.
- Checking adds the card key to the selection set; unchecking removes it. The header count updates live.
- The checkbox reflects current membership — a checked card renders checked everywhere it appears.

### US-2 — View only selected cards

As a gallery user, I want a `Selected` button so that I can collapse the view to just my picks.

*Acceptance criteria:*
- Clicking `Selected (n)` engages selected mode: only cards whose key is in the selection set render — in both the actionable grid and the Actioned section.
- Existing filters still apply: a selected card that is filtered out does not render even in selected mode.
- Cards do not move or regroup — unchecked cards are simply removed in place; group expandos and ordering are unchanged.

### US-3 — Return to the full view without losing picks

As a gallery user, I want `View all` so that I can go back to the complete filtered list while keeping my checks.

*Acceptance criteria:*
- Clicking `View all` shows the full filtered card list with all checkboxes still reflecting the selection set.

### US-4 — Clear the selection

As a gallery user, I want `Clear` so that I can start a fresh compare set in one click.

*Acceptance criteria:*
- Clicking `Clear` empties the selection set, all checkboxes uncheck, and the view returns to view-all mode.

### US-5 — Selection survives in-session navigation

As a gallery user, I want my picks kept when I navigate away and back (e.g., option chain, order page) so that an accidental nav doesn't lose my compare set.

*Acceptance criteria:*
- Navigating away from the gallery and re-entering preserves the selection set and the current mode.
- A full page reload drops the selection (session-scoped only, nothing persisted).

### US-6 — Invisible and dead selections are retained

As a gallery user, I want cards I checked to stay checked even when they temporarily disappear (tightened filters, narrower lookback, a different run) so that they reappear checked when they re-enter the list.

*Acceptance criteria:*
- A selected card filtered out by list/timeframe/direction/lookback keeps its selection invisibly.
- A selected key whose symbol has no card at all stays in the set; if the card reappears it renders checked. Only `Clear` purges.

### US-7 — Honest edges: instant removal and empty states

As a gallery user, I want predictable behavior when my view goes empty or I uncheck inside selected mode.

*Acceptance criteria:*
- Unchecking a visible card while in selected mode removes the card from view immediately.
- Selected mode with an empty selection shows "No cards selected — check cards to compare them."
- Selected mode where every selected card is filtered out shows "Selected cards are hidden by the current filters."

## Implementation Decisions

### State

- Selection lives in `GalleryUiStore` (the dedicated gallery signal store — never component-local signals, per the feature-state convention): `selectedCardKeys` (a `Set`/record keyed by card key = symbol) and `selectionMode` (`'all' | 'selected'`).
- Both fields are **exempt from `resetForPage()`** — every other control resets on gallery enter; selection deliberately survives in-session navigation.
- Store methods: `toggleCardSelected(key)`, `setSelectionMode(mode)`, `clearSelection()` (empties the set AND sets mode `'all'`).

### Filtering

- The facade applies the selection predicate to `visibleCards` upstream of the actionable/actioned split — the Actioned section (`actionedCards` derives from `visibleCards`) subtracts automatically, no special-casing.
- Selected mode with an empty set yields zero cards — the dedicated empty states render.

### UI

- `gallery-card`: a checkbox input placed immediately before `.side-badge` in `.card-header`; bound to selection membership via a new input, emits a toggle through the existing `action`/event path (or a dedicated output — implementer's choice, keep to card conventions).
- `gallery-header`: a button panel — `Selected (n)`, `View all`, `Clear`. `Selected` and `Clear` disabled at 0 selections; `View all` always enabled; the engaged mode carries the active-pill styling used by the Chart D/2D/W pills.

## Testing Decisions

- **Store unit tests** (`gallery-ui.store.spec.ts`): toggle adds/removes keys; `clearSelection` empties and resets mode; `resetForPage` preserves `selectedCardKeys`/`selectionMode`.
- **Facade tests** (`gallery.facade.spec.ts`): selected mode intersects `visibleCards`; applies to both actionable and `actionedCards`; filtered-out selected cards stay hidden; dead keys are harmless.
- **Component specs**: card renders/binds/emits the checkbox; header shows count, disabled states, active styling; page shows the two dedicated empty states.
- Prior-art specs to imitate: existing `gallery-ui.store`, `gallery.facade`, `gallery-header`, `gallery-card` specs.

## Out of Scope

- **Persistence beyond the session** — no localStorage, no Firestore. Selection dies on full reload.
- **Occurrence-level selection** — the card (symbol) is the grain; individual firing rows inside a card are not selectable.
- **Compare/diff visualization** — selected mode only narrows visibility; no side-by-side metric comparison pane.
- **Bulk selection** — no "select all" or "select visible" controls.
- **Selection on other surfaces** — signal-review, flex-chart, etc. are untouched.

## Technical Context

- Card grain: `GalleryCard.key === symbol` — one card per symbol regardless of how many sides/types/lookback-days fired (#2006).
- `GalleryUiStore` is root-provided; `resetForPage()` re-applies page defaults on every `enterGallery()` — selection fields must be carved out of it.
- The Actioned section is a labeled `<section>` (never an expando) with per-status sub-headers (failed → settled → rejected); `actionedCards` derives from `visibleCards`, so a predicate applied at `visibleCards` covers both sections for free.
- Rejected cards are session-ephemeral (#1017) — the same lifetime class this selection shares.

## Further Notes

### Radar — rejected signals and the Actioned section

The user flagged a follow-up (not this Thread): "use the actioned section for rejected signals — that would clean up the list better." Note: rejected cards *already* park in the Actioned section's `Rejected` bucket today — the future thread should sharpen what's missing (e.g., fully removing rejected cards from the primary view or a dedicated rejected surface). Remind the user when that thread opens.

### Existing patterns to reuse

- `GalleryUiStore` signal-store methods + `patchState` — house pattern.
- Chart D/2D/W pills in `gallery-header` — active-state styling precedent for the mode buttons.
- `.gallery-empty` slot — the empty-state messages slot into the existing render branch.
