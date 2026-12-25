**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Implement 'select and compare' for gallery view signal cards  
**Thread Slug:** select-and-compare  
**Issue:** #2092  
**Thread Parent:** #2074  
**Topic Parent:** #743  
**Task:** #2093  
**Domain:** GALLERY-VIEW  
**Type:** CODE-REVIEW  
**Status:** PASS  
**Created:** 2026-12-24  
**Last Updated:** 2026-12-24  

# Code Review — T1: Selection state engine (#2093)

Scope: `GalleryUiStore` selection fields/methods + `resetForPage` exemption;
`GalleryFacade` `_visibleCards` subtract predicate, selection computeds,
and passthroughs; both spec files. Foreign uncommitted hunks in
`gallery.facade.ts`/`.spec.ts` (#2082 warmPaperClaims, derived-filter work)
were explicitly excluded from review — ship staging must stay hunk-aware.

## Standards

**Pass — no documented-standard breaches.** `Partial<Record>` mirrors the
`expandedGroups` precedent; `selectedKeys` Set mirrors `busyKeys`/`mintedKeys`;
facade passthroughs match existing delegation style; specs follow house
conventions. Judgement calls noted: dual record/Set exposure (justified —
two binding shapes), `SelectionMode` homed in the store file (defensible —
store-local concept), facade file size ~620 lines (pre-existing drift,
flagged for future decomposition, not this task's cause).

## Spec

**Faithful — every T1 criterion met, no scope creep.** IMPL §§1–2 verified
line-for-line: sparse delete-on-uncheck, `clearSelection` snaps mode to
`'all'`, `resetForPage` carves out exactly the two selection fields,
predicate runs post-`filterGalleryCards` inside the linkedSignal source
(groups/flat/actioned/cardCount inherit), all six computeds + three
passthroughs present. PRD ledger: US-2/US-3/US-4/US-5/US-6 met at engine
level; US-1/US-7 (checkbox, header panel, message copy) deferred to T2
per the two-task split.

## Thermo-nuclear

**No blockers.** The single predicate inside `_visibleCards` was judged
the correct "code judo" placement — every downstream surface inherits
the subtraction for free, and post-filter ordering guarantees
subtract-only semantics. `resetForPage` exemption verified field-exact.
Spec quality good — external-signal assertions, no type-erased fixtures,
edge cases covered (dead keys, identity retention, session persistence
across `enterGallery`).

### Findings

- **minor** — `selectedAllHidden` over-fires on dead keys: a checked key
  whose symbol has no card in the run reports "hidden by filters."
  **Fixed in-gate** — computed doc now states the exact semantics ("no
  selected card is visible — filtered OR dead") so T2's copy doesn't
  misattribute (gallery.facade.ts).
- **minor** — `allFilteredOut` also fires under selection-driven empties;
  precedence lived only in a spec comment. **Fixed in-gate** — its doc
  now states the selection states take precedence in the page's
  empty-state chain.
- **nit** — `selectedCards` record passthrough may be surplus once
  `selectedKeys` exists. Accepted — both binding shapes exist
  (page record-map vs group Set input), consistent with house style.
- **nit** — pure one-line wrapper computeds (`selectionMode`,
  `selectedCards`). Accepted — matches `timeframe`/`direction` precedent.
- **drift flag (no action)** — `portfolio-gallery` store/facade twins
  carry no selection seam; if the feature ever ports, the seam is
  copy-shaped.

## Test results

- Touched suites: `gallery-ui.store.spec.ts` + `gallery.facade.spec.ts` —
  144/144 green (16 new specs: 5 store + 11 facade).
- Full suite: **374/374 suites, 25,252/25,252 tests green.**
- `npx tsc -p tsconfig.app.json --noEmit` — clean.

## Pass protocol

```text
First pass complete — 3 axes: Standards no violations; Spec faithful (all T1 criteria met, T2 items deferred); Thermo no blockers, 2 minor + 2 nit findings; minors remediated in-gate (doc precision on selectedAllHidden dead-key semantics + allFilteredOut precedence)
Second pass complete — task acceptance checklist verified end-to-end against the diff (7/7 boxes); findings all captured; foreign hunks confirmed excluded; no coverage gaps or unexamined error paths
Convergence: PASS — no critical/major findings; in-gate remediation green
```

## Verdict

**PASS** — advance to `7_QA`.
