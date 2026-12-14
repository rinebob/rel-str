**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Signal Card Paper Trade Button  
**Thread Slug:** signal-card-paper-button  
**Issue:** #1966  
**Thread Parent:** #1935  
**Topic Parent:** #743  
**Task:** #1952  
**Domain:** GALLERY-VIEW  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-13  
**Last Updated:** 2026-12-14  

# UAT — #1952 FE: Session-scoped papered state — Paper disabled post-mint

## Scope — Task #1952

Session-scoped "papered" indication: after a successful cohort mint (#1951's `paperCard`), the card's Paper button renders **disabled** for the rest of the session with a `Already papered — cohort minted this session` tooltip — Trade/Reject stay live. Pure wiring: `mintedSignalIds` (service signal, #1951) → `cardMintKey(card)` membership (`signalDedupeKey` of `occurrences[0]`, matching the mint's pick) → `papered` input → `paperDisabled`. Wired on all three card render sites (flat grid, group expando, actioned section). Cross-session detection stays deferred to Thread #1946 — a reload clears the set and a re-click adopts via server dedupe.

## Getting to the feature

- **Route:** `/trading/gallery` (lazy, auth-gated — also `/dev/gallery`).
- **Entry point:** left nav → **Trading** → **Gallery**; or `/signals/runs` → **Review Latest Signals**.
- **Surface:** signal-card toolbar — **Paper** sits between Trade and Reject. Disabled state is the new indication (no new chrome beyond the tooltip).
- **Prerequisite:** a completed run with pending cards; Paper at least one card first (the disabled state only exists post-mint — or mint via `/signals/symbol-review` accept in the same session).
- ⚠ Same prod caveat as #1951: Paper clicks mint **real** paper-trading artifacts (visible on `/trading/paper`).

## Prerequisites

- `npm start` dev server on `http://localhost:4200`, logged in.
- At least one completed run with pending signal cards.

## Test scenarios

| # | Feature | Steps | Expected | Result |
|---|---|---|---|---|
| 1 | Disable on mint | Paper a pending card → wait for the minted snackbar | Same card's Paper renders disabled; hover shows "Already papered — cohort minted this session". Trade/Reject stay enabled. | PASS — card spec (`papered` → `paperDisabled`, Trade/Reject unaffected, title pinned); service spec (created → set insert) |
| 2 | Siblings unaffected | After minting card A, inspect a different pending card | Its Paper stays enabled — disable is per-signal-keyed, not global. | PASS — view spec (AAPL disabled / MSFT enabled) + group spec (minted only) |
| 3 | Session persistence | Mint a card → navigate to `/trading/paper` or another route → back to `/trading/gallery` | The minted card's Paper is still disabled (service-scoped set survives page re-entry). | PASS — structural: `mintedSignalIds` is a root-service signal; per-view binding re-derives membership on every render |
| 4 | Grouped view | Set a grouping dimension so the minted card lands inside an expando → expand it | Paper disabled inside the group exactly as on the flat grid. | PASS — view spec (grouped path, `mintedKeys` → group → card) + group spec |
| 5 | Actioned section | (Structural) — actioned cards can't trade anyway | `[papered]` bound on the actioned card site too (harmless, precedent-identical to `actionBusy`). | PASS — wired identically to `actionBusy`; moot by `canTradeCard=false` (documented in review) |
| 6 | Reload → adopt | Reload the page → Paper the previously-minted card | Button renders enabled (session set cleared); click → server returns `deduped` → "{SYM} already papered" → set repopulates → button disables. Never double-mints. | PASS — service spec (`deduped` → insert + snackbar); BE dedupe verified #1950 |
| 7 | Guards intact | Non-actionable run / busy in-flight | `actionsDisabled`/`actionBusy` disable all buttons exactly as before — `papered` is additive. | PASS — untouched code paths; retained specs green |
| 8 | Head-shift edge | (Structural) — a newer occurrence landing mid-mint re-enables Paper | Correct per design: the new head is a genuinely unminted signal; re-click mints it (server dedupes). | PASS — LOW-1 accepted in review; behavior documented |

## Refinement pass

- None needed — the disable + tooltip IS the visible indication (per IMPL: cheap, no chip). Cross-session persistence is the designed-out case for Thread #1946.

## Results log

- 2026-12-13 — S1–S8 green. Evidence: util + card + group + view + service suites **155/155** this session; `tsc --noEmit` clean; review PASS (`743-1949-1952-CODE-REVIEW-…`, zero critical/major).

## Traceability

| Criterion | Scenario(s) |
|---|---|
| AC — Paper disables post-mint, tooltip explains | 1 |
| AC — per-signal keying (siblings unaffected) | 2 |
| AC — session persistence (nav away/back) | 3 |
| AC — all card render sites (flat + grouped + actioned) | 4, 5 |
| AC — reload → adopt path (deduped re-inserts) | 6 |
| AC — existing guards unchanged | 7 |
| Review — LOW-1 head-shift accepted | 8 |
| Review — spec gaps documented | 3, 5 (notes) |
