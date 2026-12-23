**Topic:** Derived List Filters  
**Topic Slug:** derived-list-filters  
**Thread:** Zone-Window Dropdown  
**Thread Slug:** zone-window-dropdown  
**Issue:** #1986  
**Thread Parent:** #1958  
**Topic Parent:** #1957  
**Task:** #1989  
**Domain:** SYMBOL-FILTERS  
**Type:** CODE-REVIEW  
**Status:** PASS  
**Created:** 2026-12-22  
**Last Updated:** 2026-12-23  

# Code Review — #1989: FE: group.store + signal-review derived apply

## Verdict

**PASS** — all three axes clean; every finding remediated in-gate or
dispositioned with rationale. Task advances to `7_QA`.

## Pass sequence

- **First pass complete** — Standards: 2 minor + 3 nit; Spec: all ACs met
  (2 minor coverage rows + 2 nit); Thermo: 2 medium + 2 low + 1 nit.
- **Second pass complete** — adjudication + in-gate remediation: 3
  doc-named spec rows added (`ALL ∩ derived`, `OPTIONS_ENABLED ∩ derived`,
  `show-all ∩ derived`), staleness-asymmetry JSDoc line, setter renamed
  for symmetry, store-header responsibilities updated — re-verified green
  (55/55 touched specs). Two findings deferred-with-flag (see below).
- **Convergence: PASS** — no critical/major findings survive disposition;
  both deferred items are design-decision flags for the user, not
  unaddressed defects.

## Scope reviewed

Only the #1989 hunks — all four touched files carry exclusively this
task's changes (verified hunk-by-hunk against `git diff`).

- `group.store.ts` — `activeDerivedFilter` state + `setActiveDerivedFilter`
  + `derivedSymbols` withComputed (`DERIVED_ANY` → `undefined`; else
  `new Set(symbolLists()[key] ?? [])`) threaded into `groups` and
  `filteredProfiles`.
- `signal-review.facade.ts` — `activeDerivedFilter` +
  `derivedFilterOptionGroups` passthroughs + `setActiveDerivedFilter`.
- Both spec twins — `activeDerivedFilter intersect` (9 rows) and
  `derived filter` (5 rows) describes.

## Acceptance criteria — Spec axis

| AC | Verdict | Evidence |
|---|---|---|
| group.store queue shows list ∩ derived | Met | `derivedSymbols` computed (`group.store.ts:255-267`) resolves `symbolLists()[key]` and threads both builders (`:284,:313`); `flatFilteredSymbols` follows `groups()` — intersect spec rows prove both exclusion directions |
| signal-review applies the intersect | Met | Facade passthroughs (`facade.ts:96-97`) + `setActiveDerivedFilter` delegation (`:271-273`); `flatSymbols` rides the narrowed queue (`:216`) |
| spec rows beside NO_MEMBERSHIP/OPTIONS_ENABLED precedent | Met | 9-row intersect describe incl. `NO_MEMBERSHIP ∩ derived` and `OPTIONS_ENABLED ∩ derived` legs; fixture matrix matches TEST doc §Test data verbatim |

IMPL-doc contract matches verbatim ("group.store: `activeDerivedFilter` +
thread into candidates/groups"; "signal-review.facade: derived set into
the queue seam"). Header bindings remain correctly deferred to the
dropdown task (#1992) — the facade exposes the complete seam.

## Findings — dispositioned

### Deferred — flagged to user

- **[Medium] Derived pick persists across page visits**
  (`signal-review.facade.ts:235-236`) — `enterPage` resets
  timeframe/direction to DAILY/LONG but neither the list pick
  (pre-existing) nor the new derived pick resets; `GroupStore` is
  root-scoped so a `zw:w-long` pick silently survives navigation while
  the other filters show defaults. The derived pick inherits the list
  pick's precedent, so this is consistent — but flagging per the earlier
  implement note: IMPL is silent on re-entry semantics. Decide whether
  picks should reset on enter (both, symmetric) or persist (as built).
- **[Minor] `group.store.ts` now 430 lines** — crosses the 400-line
  guideline bar (was ~396 pre-task). Pre-existing trajectory; a
  `group-filter.feature.ts` split (the `symbol-profiles.feature.ts`
  precedent exists in the sibling store) is a future refactor, not gate
  work.
- **[Info] Filter state spans three stores** — list pick in
  `symbol-list.store`, derived pick in `group.store`, timeframe/direction
  in `signal-review-ui.store`. IMPL prescribed group.store (the
  composition point); noted as architectural drift for the thread.

### Fixed in-gate

- **[Minor] Missing doc-named spec row `ALL ∩ derived`** (TEST doc edge
  case) — added; proves the intersect narrows the ALL sentinel pool.
- **[Minor] Missing `OPTIONS_ENABLED ∩ derived` row** (PRD US-1 names the
  set; mock signal was provided but unused) — added.
- **[Low] `showAllSymbols ∩ derived` untested** — added (non-signal
  window member joins, non-member stays out via the real
  `toggleShowAllSymbols` → `getAllSymbols` path).
- **[Medium-low] Staleness-guard asymmetry undocumented** — state-field
  JSDoc now notes zw:* keys are compile-time constants so the pick can't
  go stale against a catalog emission the way `activeListFilter` can.
- **[Nit] Facade setter naming asymmetry** — `setDerivedFilter` →
  `setActiveDerivedFilter`, symmetric with `setActiveListFilter`.
- **[Nit] Store-header responsibilities list** — derived intersect added.

## Verified clean

- Absent-key → `?? []` empty set is the right failure mode:
  `symbolLists` seeds every zw:* key unconditionally
  (`symbol-list.store.ts:116`), so `?? []` only fires for genuinely
  unknown keys where narrow-to-empty is honest.
- Intersect-before-branches order correct for every pool — the ALL-sentinel
  spec proves `ALL ∩ derived`, the NO_MEMBERSHIP spec proves
  untriaged ∩ derived.
- `withComputed` block ordering is documented @ngrx/signals semantics and
  matches this file's existing chaining (`flatFilteredSymbols` reads
  `state.groups()` across a boundary).
- `new Set` inside the computed is memoized on signal inputs — no
  spurious downstream recompute.
- Session-scoped, no persistence — matches PRD US-3 + IMPL Boundary.
- Specs assert observable surface (`groups()`/`filteredProfiles()`/
  `flatFilteredSymbols()`), not internals; the spec-mock promotion to
  writable `exclusiveListKeys`/`optionsEnabledSymbols` signals was
  required (the new rows are the first to exercise `groups()`).
- `derivedFilterOptionGroups` passthrough is the #1992 dropdown seam —
  delivered per IMPL §Files row 41, not speculative.

## Test results

- Touched twins: **55/55** green post-remediation
  (`group.store.spec.ts` 20, `signal-review.facade.spec.ts` 35).
- Full suite: **371/371 suites, 25,013/25,013** green
  (`npx jest --coverage=false`, ~273s).
