**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Implement 'select and compare' for gallery view signal cards  
**Thread Slug:** select-and-compare  
**Issue:** #2080  
**Thread Parent:** #2074  
**Topic Parent:** #743  
**Domain:** GALLERY-VIEW  
**Type:** IMPL  
**Status:** Approved  
**Created:** 2026-12-23  
**Last Updated:** 2026-12-23  

# Implementation Plan — FE: signal card select and compare

## Architecture overview

A session-scoped card-selection set plus a view mode, owned by `GalleryUiStore`, applied as a subtract-only predicate inside the facade's existing `visibleCards` derivation. Every downstream surface (flat grid, grouped expandos, Actioned section, `cardCount`) inherits the narrowing for free — no per-section plumbing. The card emits a new `select` member through the existing `GalleryCardAction` union (the single forwarded channel), the page's `onCardAction` switch routes it to the store, and the header gains a three-button mode panel.

```mermaid
flowchart LR
    subgraph ui [GalleryUiStore]
        sel[selectedCards<br/>Record key→true]
        mode[selectionMode<br/>all | selected]
    end
    card[gallery-card checkbox] -->|union 'select'| grp[gallery-group re-emit]
    grp --> page[gallery-view onCardAction]
    page --> ui
    ui --> vc[_visibleCards linkedSignal<br/>mode==='selected' → filter c∈sel]
    vc --> out[flat / groups / actioned / cardCount]
    hdr[gallery-header panel<br/>Selected n · View all · Clear] --> ui
```

## Boundary

FE only — no `shared/` types, no Cloud Functions, no Firestore. Two surfaces touched:

- **State + derivation:** `gallery-ui.store.ts`, `gallery.facade.ts`
- **UI:** `gallery-card`, `gallery-group`, `gallery-header`, `gallery-view` (+ specs)

NOT scope: `GalleryCardActionsService` (selection is not a card *action* — the union member routes to the facade/UI store, not the actions service); persistence of any kind; the Actioned section's structure (selection applies to it transparently via `visibleCards`).

**Overlap notice:** `gallery-ui.store.ts`, `gallery.facade.ts`, and `gallery-card.component.html` have uncommitted foreign work in this tree (#1990 derived filter, #2082 paper-claims warm). Implement alongside it — do not revert foreign hunks; expect hunk-aware staging at ship.

## Files

```
src/app/features/savant-trader/stores/gallery-ui.store.ts          — modified: +selectedCards, +selectionMode, +3 methods, resetForPage exemption
src/app/features/savant-trader/stores/gallery-ui.store.spec.ts     — specs for state methods + reset exemption
src/app/features/savant-trader/stores/gallery.facade.ts            — modified: predicate in _visibleCards + selection computeds + toggle passthrough
src/app/features/savant-trader/stores/gallery.facade.spec.ts       — specs for predicate/empty-state computeds
src/app/features/savant-trader/components/gallery-card/gallery-card.component.ts   — +selected input, union +{type:'select'}
src/app/features/savant-trader/components/gallery-card/gallery-card.component.html — checkbox before .side-badge
src/app/features/savant-trader/components/gallery-card/gallery-card.component.scss — checkbox styling
src/app/features/savant-trader/components/gallery-card/gallery-card.component.spec.ts — checkbox render/bind/emit
src/app/features/savant-trader/components/gallery-group/gallery-group.component.ts   — +selectedKeys input
src/app/features/savant-trader/components/gallery-group/gallery-group.component.html — forward [selected] per card
src/app/features/savant-trader/components/gallery-header/gallery-header.component.ts  — +selectionCount/selectionMode inputs, +2 outputs
src/app/features/savant-trader/components/gallery-header/gallery-header.component.html — 3-button panel
src/app/features/savant-trader/components/gallery-header/gallery-header.component.scss — panel styling (reuse pill styles)
src/app/features/savant-trader/components/gallery-header/gallery-header.component.spec.ts — panel behavior specs
src/app/features/savant-trader/pages/gallery-view/gallery-view.component.ts   — 'select' case + selectedKeys binding
src/app/features/savant-trader/pages/gallery-view/gallery-view.component.html — input/output wiring + dedicated empty states
src/app/features/savant-trader/pages/gallery-view/gallery-view.component.spec.ts — wiring + empty-state specs
```

## Modules

### 1. `gallery-ui.store.ts` — `GalleryUiState` (modified)

```ts
selectedCards: Partial<Record<string, boolean>>;  // key present+true = selected; keyed by card.key (symbol)
selectionMode: 'all' | 'selected';                // default 'all'
```

- `toggleCardSelected(key)` — flips membership; uncheck **deletes** the key (sparse record, no `false` values).
- `setSelectionMode(mode)` — sets the mode.
- `clearSelection()` — `{ selectedCards: {}, selectionMode: 'all' }` (clear snaps back to view-all, per PRD).
- `resetForPage()` — patches `initialState` **minus** the two selection fields; everything else keeps resetting.

### 2. `gallery.facade.ts` — `GalleryFacade` (modified)

- `_visibleCards` linkedSignal source gains the predicate:
  `mode === 'selected' ? filtered.filter(c => sel[c.key]) : filtered` where `sel = uiStore.selectedCards()`, `mode = uiStore.selectionMode()`. `retainGalleryCards` still guards identity.
- New publics:
  - `selectionMode` / `selectedCards` (record passthrough for header + card binding)
  - `selectedKeys` — `computed(() => new Set(keys))` mirroring `busyKeys`/`mintedKeys` Set-input convention for group/card binding
  - `selectedCount` — `computed` over the record (count of `true` keys)
  - `selectionEmpty` — `mode==='selected' && selectedCount===0`
  - `selectedAllHidden` — `mode==='selected' && selectedCount>0 && visibleCards().length===0 && cards().length>0`
- `toggleCardSelected(key)` — passthrough to the UI store (the page's `onCardAction` calls it; the facade stays the read/write seam the page talks to).

### 3. `gallery-card` — (modified)

- `selected = input(false, { transform: booleanAttribute })` — mirrors `actionBusy`/`papered`.
- `GalleryCardAction` union gains `| { type: 'select'; card: GalleryCard }`.
- Template: `<input type="checkbox" class="card-select" [checked]="selected()" (change)="action.emit({ type: 'select', card: card() })" aria-label="Select {symbol} for comparison">` placed immediately before `.side-badge` in `.card-header`.

### 4. `gallery-group` — (modified)

- `selectedKeys = input<ReadonlySet<string>>(new Set())` — mirrors `busyKeys`.
- Per-card binding: `[selected]="selectedKeys().has(card.key)"`.

### 5. `gallery-header` — (modified)

- Inputs: `selectionCount: number`, `selectionMode: 'all' | 'selected'`.
- Outputs: `selectionModeChange` (`'all' | 'selected'`), `selectionClear` (void).
- Panel before the Chart toggle: `Selected ({{ n }})` / `View all` / `Clear`. `Selected` + `Clear` disabled at `n===0`; engaged mode gets the pill `active` class.

### 6. `gallery-view` page — (modified)

- Header bindings: `[selectionCount]="facade.selectedCount()"`, `[selectionMode]="facade.selectionMode()"`, `(selectionModeChange)="facade.setSelectionMode($event)"`, `(selectionClear)="facade.clearSelection()"`.
- `onCardAction` gains `case 'select': this.facade.toggleCardSelected(action.card.key); break;`.
- `[selectedKeys]="facade.selectedKeys()"` on `app-gallery-group` and per-card `[selected]` on both `app-gallery-card` usages (flat grid + actioned).
- Empty-state branch order in the `@else if (visibleCards().length === 0)` block: `selectionEmpty` → "No cards selected — check cards to compare them."; `selectedAllHidden` → "Selected cards are hidden by the current filters."; then the existing `dataPending` / `allFilteredOut` / `No signals for this run` chain. (Selection messages precede `allFilteredOut` — a selection-empty view must not read as a filter miss.)

## Contracts

None — self-contained FE. `GalleryCardAction` widens by one member; all switch sites are in this codebase's page handler.

## Decisions

- **Record over `Set`** — `Partial<Record<string, boolean>>` mirrors `expandedGroups`; plain state values in the signalStore.
- **Predicate inside `_visibleCards`**, not a downstream computed — every section (groups/flat/actioned/cardCount) inherits the subtraction with zero extra plumbing; identity retention still applies.
- **Union member over dedicated output** — the union exists so card-level actions don't need a parallel forwarding chain through `gallery-group`.
- **`resetForPage` exemption** — session-scoped selection per PRD; the store is root-provided so values already survive navigation, only the reset would wipe them.
- **Uncheck deletes the key** — sparse record; `selectedCount` is trivially `Object.keys` count where `=== true`.

## Sequence / phases

Single phase, two tasks (sequential — T2 consumes T1's store/facade API):

1. **T1 — selection state engine:** `gallery-ui.store` fields/methods + `gallery.facade` predicate/computeds + specs.
2. **T2 — selection UI:** `GalleryCardAction` union + card checkbox + group `selectedKeys` + header panel + page wiring incl. dedicated empty states + specs.

## Prior art / regression

- `expandedGroups` — keyed-record state precedent.
- `busyKeys`/`mintedKeys` — Set-valued inputs forwarded through `gallery-group` to cards.
- `gh-chart-pills` — active-button styling for the mode panel.
- `retainGalleryCards` — the predicate must run post-filter inside the linkedSignal source so retained identities survive mode toggles.
- `allFilteredOut` semantics unchanged in `'all'` mode; selection-specific empties are siblings, checked first.
- **Regression watch:** `resetForPage` must still reset every other field — the exemption carves out exactly two keys.

## Verify relay

- `npx jest gallery-ui.store gallery.facade gallery-card gallery-group gallery-header gallery-view --coverage=false`
- `npx tsc -p tsconfig.app.json --noEmit`
- Manual: `npm start` → `/trading/gallery` → check a few cards → `Selected (n)` narrows both sections in place → `View all` restores with checks intact → `Clear` empties + returns → navigate to `/options/chain` and back → selections persist.

## Risks / open seams

- **Foreign uncommitted work in the same files** (#1990 `derivedFilter` in `gallery-ui.store`/`gallery.facade`; #2082 paper-claims in `gallery.facade`/`gallery-card.component.html`) — additive edits should merge cleanly, but ship-time staging must be hunk-aware.
- **`clearSelection` while `selectionMode==='selected'`** — spec'd to snap to `'all'`; an implementer forgetting the mode reset strands the user on an empty view (pinned by spec).
- **Empty-state precedence** — selection messages must be checked before `allFilteredOut`, or the dedicated copy never renders (pinned by spec).
