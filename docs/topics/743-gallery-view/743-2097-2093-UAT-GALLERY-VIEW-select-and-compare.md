**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Implement 'select and compare' for gallery view signal cards  
**Thread Slug:** select-and-compare  
**Issue:** #2097  
**Thread Parent:** #2074  
**Topic Parent:** #743  
**Task:** #2093  
**Domain:** GALLERY-VIEW  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-24  
**Last Updated:** 2026-12-24  

# UAT — T1: Selection state engine (#2093)

## Scope

The invisible half of 'select and compare': a session-scoped card
selection set (`selectedCards`) plus a view mode (`selectionMode`) in
`GalleryUiStore`, three mutators (`toggleCardSelected`,
`setSelectionMode`, `clearSelection`), the `resetForPage` exemption
that makes selection session-scoped, and the facade's subtract-only
predicate inside `_visibleCards` — so `groups`, `flatCards`,
`actionedCards`, `actionedGroups`, and `cardCount` all narrow for free —
plus the empty-state computeds (`selectionEmpty`, `selectedAllHidden`)
and passthroughs T2 binds.

**Nothing renders yet.** There is no checkbox and no header panel —
those are task #2094 (T2). With `selectionMode === 'all'` (the
default), the selection record is ignored entirely, so shipped
behavior must be **bit-identical** to before. That makes this QA
mechanical: 16 new specs prove the engine, and the live check is a
regression pass confirming the gallery page is unchanged.

## Prerequisites

- Dev server already running; navigate within the app.
- A run with gallery cards exists (the usual `/trading/gallery`
  corpus).

## Getting to the feature

- Route: **`/trading/gallery`** (nav → Trading → Gallery).
- There is no new control — the engine is reachable only through the
  state surface. Live verification = the regression smoke below.

## Automated evidence

- `npx jest gallery-ui.store.spec.ts gallery.facade.spec.ts
  --coverage=false` — **144/144 green**, including 16 new specs:
  - Store (5): defaults `{}/'all'`; toggle adds/deletes sparse key;
    `setSelectionMode` round-trip; `clearSelection` empties + snaps to
    `'all'`; `resetForPage` preserves selection while reverting every
    other field.
  - Facade (11): mode `'all'` ignores the record; selected mode
    subtracts from every surface incl. `cardCount`; Actioned section
    subtracts (checked actioned stays, unchecked hides); subtract-only
    (selected-but-list-filtered stays hidden, reappears on loosen);
    dead key harmless + counts; uncheck-in-selected removes instantly;
    `clearSelection` repopulates; `selectedKeys` Set shape; empty-state
    truth table; identity retention across mode round-trip;
    `enterGallery` preserves selection across page entry.
- `npx jest gallery-ui.store gallery.facade gallery-card gallery-group
  gallery-header gallery-view --coverage=false` — **393/393 green**
  (full verify relay from TEST-FE).
- `npx jest --coverage=false` — **374/374 suites, 25,252/25,252**.
- `npx tsc -p tsconfig.app.json --noEmit` — clean.

## Scenarios

### S1 — Gallery page unchanged (regression smoke)

- **Confirms:** the engine alters no shipped behavior — default
  `selectionMode = 'all'` means the predicate is a pass-through.
- **Steps:**
  1. Open `/trading/gallery` and let the run's cards load.
  2. Switch the list filter (`PRIMARY` ↔ `ALL` ↔ `Not triaged`) and
     the Group dropdown (None ↔ a dimension).
  3. Scroll to the Actioned section (if any cards are settled/failed/
     rejected).
  4. Click the header Refresh icon once.
- **Expected:** identical to pre-task behavior — cards render and
  filter as before; grouping + Actioned section work; refresh
  re-enumerates. **No checkbox appears on cards and no Selected/
  View-all/Clear panel appears in the header** — those are T2's.
- **Result:** ☑ PASS — user-confirmed on `http://localhost:4200/trading/gallery`
  (2026-12-24): cards load, filters/group/Actioned/refresh behave,
  no selection UI present.

### S2 — Session persistence through in-session navigation

- **Confirms:** `enterGallery`'s `resetForPage` preserves the
  selection — the session-scoped contract (spec-level; no live
  producer exists until T2 binds the checkbox).
- **Steps:** covered by the facade spec `enterGallery preserves the
  selection — session-scoped across page entry` — toggles AAPL, sets
  mode `'selected'`, calls `enterGallery`, asserts the record + mode
  survive while `timeframe`/`listFilter` revert, then that the
  re-enumerated window narrows to AAPL.
- **Expected:** spec green; no live check possible (nothing writes
  the selection until T2).
- **Result:** PASS — automated (144/144, spec at
  `gallery.facade.spec.ts` 'selection — select and compare'
  describe).

### S3 — Empty-state computeds form the precedence chain

- **Confirms:** the three flags the page's T2 message chain reads —
  `selectionEmpty` (mode selected + 0 checked),
  `selectedAllHidden` (checked>0 + none visible, incl. dead keys),
  `allFilteredOut` (co-fires under selection empties — page reads
  selection states first, per the CR'd doc lines).
- **Steps:** covered by the truth-table spec row.
- **Expected:** spec green.
- **Result:** PASS — automated.

## Manual UI/UX refinement pass

Not applicable — no user-facing surface. The regression smoke (S1)
confirms the untouched UI; the visual pass lands with T2's checkbox +
header panel.

## Findings

- None. (Review-stage minors were remediated in-gate before this
  gate: `selectedAllHidden` dead-key semantics + `allFilteredOut`
  precedence docs — see the CODE-REVIEW doc.)

## Traceability

| Acceptance criterion | Scenario(s) |
|---|---|
| selectedCards record + selectionMode + 3 mutators in GalleryUiStore | Automated (5 store specs) |
| resetForPage exempts exactly the two selection fields | S2 + store spec |
| _visibleCards subtract predicate → all surfaces inherit | S2 + facade specs (11) |
| selectionEmpty / selectedAllHidden computeds | S3 |
| Dead keys persist invisibly | Facade dead-key spec |
| Shipped behavior unchanged | S1 (live) |

## Regression / smoke

- [x] Gallery page loads, filters, groups, Actioned, refresh — S1
- [x] Full suite green — 25,252 at review re-run
- [x] Foreign #2082 hunks untouched — ship staging stays hunk-aware

## Verdict

**PASS** — engine verified by specs (144/144 touched, 393/393 relay,
25,252 full) + S1 live regression smoke user-confirmed on
`/trading/gallery`. Ship-eligible.

## Results log

- 2026-12-24 — automated evidence green (144/144 touched, 393/393
  relay, 374/374 suites). S2/S3 spec-verified. S1 regression smoke
  PASS — user-confirmed on `/trading/gallery`. Verdict: PASS.
