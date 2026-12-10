**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1860  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Task:** #1866  
**Domain:** OPTIONS  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-09  
**Last Updated:** 2026-12-09  

# CODE REVIEW — FE: watchOptionsEnabledSymbols$ + optionsEnabledSymbols slice (#1866)

## Summary

Adds the live mirror read: `SymbolListService.watchOptionsEnabledSymbols$`
(`docSnapshots` on the `st-config/optionsEnabledSymbols` singleton, missing
doc → `[]`) plus the `SymbolListStore` slice — `optionsEnabledSymbols:
string[]` + `optionsEnabledStatus` (`idle|loading|ready|error`) — opened
from `loadSymbolLists()` behind an `optionsEnabledWatched` dedupe guard.
This turns the #1864 `OPTIONS_ENABLED` pseudo-filter from "always empty"
into "mirrors the seeded 130-symbol set" once #1868 wires membership.

Axes were run in-context (sub-agents unavailable this session) —
Standards, Spec, and Thermo-nuclear against the task's hunks in 4 files
(2 source + 2 spec; the store files remain interleaved with foreign
`zw:`/#1780 work — hunk boundaries verified).

## Standards axis — clean

- `watchOptionsEnabledSymbols$` mirrors the `spread-run.service.ts`
  `docSnapshots` precedent exactly: `runInInjectionContext` around
  `doc`+`docSnapshots`, teardown function returning `sub.unsubscribe()`.
  No `requireUserId` — correct: the path carries no uid; the rules
  allow-list handles authz ambiently.
- Missing doc → `[]`, existing doc without `symbols` → `[]` — matches the
  AC's "never-synced mirror is a legitimate empty set" and IMPL's
  verbatim snippet (`?? []` on a required-typed field is deliberate
  tolerance for schema drift).
- Store: `optionsEnabledWatched` guard, `takeUntilDestroyed(destroyRef)`,
  `'loading'`→`'ready'`/`'error'` transitions, snackbar once on error —
  byte-for-byte the `listsWatched`/`trackedStatus` precedents.
- `openOptionsEnabledWatch` as a hoisted closure + public
  `loadOptionsEnabledSymbols()` wrapper is the right way to piggyback a
  same-block method (siblings aren't on `state` — the exact constraint
  that forced the foreign `symbolProfilesMethods` early `withMethods`
  block).

## Spec axis — all 4 ACs met

1. `watchOptionsEnabledSymbols$` emits `symbols`; missing doc → `[]` —
   service spec: 5 cases (path, emit, missing, absent-field, error
   propagation) all green.
2. State gains `optionsEnabledSymbols` + `optionsEnabledStatus` with the
   `trackedStatus` enum — pinned by the idle-default and lifecycle cases.
3. `loadSymbolLists()` opens the watch once (`watchOptionsEnabledSymbols$`
   called once across repeated calls); emission patches slice + `'ready'`;
   stream error → `'error'` + snackbar + guard reset; retry via
   `loadOptionsEnabledSymbols()` re-subscribes — all covered.
4. Specs per the `loadTrackedSymbols` precedent, Firestore stubbed at the
   `@angular/fire` boundary — matches AGENTS.md.

## Thermo-nuclear axis — clean

- Read-only watch; the rules allow-list (#1863) is already deployed, so
  live reads are authorized — verified by the seeded singleton earlier
  this thread.
- Independent stream: a `watchLists$` error retrying `loadSymbolLists`
  does not re-open or kill the mirror watch — correct separation.
- `subscribe(subscriber)` forwards next/error/complete to the outer
  Observable; inner `sub` is assigned synchronously inside
  `runInInjectionContext` — no unsubscribe-before-assign race.
- `'loading'` persists if the stream hangs pre-first-emission — mirrors
  `trackedStatus` semantics deliberately; the snackbar-once error path is
  bounded.
- No findings.

## Test results

- `npx jest symbol-list.service.spec.ts symbol-list.store.spec.ts` — **84/84 PASS** (5 new service cases + 5 new store cases; foreign `zw:`/`pendingPromotions` cases unaffected)
- Full jest suite — **359 suites / 23,636 tests**: 8 failures on first run, all `watchOptionsEnabledSymbols$ is not a function` in `symbol-nav.feature.spec.ts` — a spec-mock surface gap, not a code defect (the store now calls the new method inside `loadSymbolLists`, which every list-loading spec path exercises). Fixed by adding the `of([])` mock to the two remaining `SymbolListService` spec mocks (`symbol-nav.feature.spec.ts`, `symbol-profiles.feature.spec.ts` — the latter same-shape, pre-empted). Re-run: **25/25 green** in both suites; the remaining 23,628 tests passed on the first run — **suite green end-to-end**.

## Pass sequence

```text
First pass complete — 0 critical/major/minor, 0 nits; all 4 ACs met; precedents mirrored exactly
Second pass complete — no new findings; error paths (stream error → guard reset → retry re-open) verified; foreign-hunk boundaries clean
Convergence: PASS — additive read-path change, mirror lifecycle correct
```
