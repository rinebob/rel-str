**Topic:** Derived List Filters  
**Topic Slug:** derived-list-filters  
**Thread:** Zone-Window Dropdown  
**Thread Slug:** zone-window-dropdown  
**Issue:** #1986  
**Thread Parent:** #1958  
**Topic Parent:** #1957  
**Task:** #1991  
**Domain:** SYMBOL-FILTERS  
**Type:** CODE-REVIEW  
**Status:** PASS  
**Created:** 2026-12-24  
**Last Updated:** 2026-12-24  

# Code Review — #1991: FE: chart-view-viewport + symbol-nav derived apply

## Scope reviewed

Two surfaces gain the derived pick ahead of #1992's dropdown bindings:

- `chart-view-viewport.service.ts` — root-scoped `activeDerived` signal
  (`DerivedListFilter`, default `DERIVED_ANY`, persists across page visits
  like `activeSource`), `derivedFilterOptionGroups` passthrough, and a
  `viewportSymbols` refactor: source resolution moved into a named
  `resolveSourceSymbols()` inner function with a shared derived
  post-filter tail via `resolveDerivedSymbols`. Scan sources return early,
  intentionally un-narrowed per IMPL.
- `symbol-nav.feature.ts` + `swing-analysis.store.ts` — `navDerivedFilter`
  state fragment beside `navFilter`, `navSequence` post-filters the
  resolved sequence (`list ∩ derived`), `setNavDerivedFilter` mirrors
  `setNavFilter` via the extracted `jumpToSeqStart`, and
  `derivedFilterOptionGroups` widened onto `SymbolNavListsInput` +
  computed-block passthrough for #1992.
- Specs: 10 viewport rows + 9 nav rows in `…(#1991)` describes.

**Shared-tree caveat:** `chart-view-viewport.service.ts` and its spec
carry uncommitted foreign `#1869` OPTIONS_ENABLED hunks (owner:
`sess-20261207-48bf`, parked in QA). The diff hunks interleave — the
post-filter wraps their branch. Foreign hunks were excluded from review
and must be excluded at ship (hand-split staging patch; session notes
carry the hunk map).

## Pass sequence

```text
First pass complete — Standards: 3 nits (activeDerived naming, duplicated
  intersect predicate, dead emitLists); Spec: 1 minor (OPTIONS_ENABLED ∩
  derived untested — deferred to #1869), 2 nits; Thermo: 1 MAJOR
  (per-element new Set(tracked) in navSequence), 2 minors (type-erased
  mock, pick-persistence coverage gap), 1 nit (IIFE readability)
Second pass complete — in-gate remediation applied: trackedSet hoisted
  (major), IIFE → named resolveSourceSymbols, mock typed
  RhSelectOptionGroup<DerivedListFilter>, emitLists removed, +2
  pick-persistence rows; re-verified diff — no new findings
Convergence: PASS — major resolved, remaining items are nits or explicit
  deferrals with owners
```

## Standards axis

Verdict: clean. File sizes fine (service 142, feature 179 lines;
swing-analysis.store ~785 is pre-existing — nav logic correctly stays in
the extracted feature file). Canonical contracts imported from single
owners (`DerivedListFilter`, `DERIVED_ANY`, `resolveDerivedSymbols`,
`RhSelectOptionGroup`) — no redefinition. No dead code post-remediation.
Minimal-view interfaces extended, not bypassed. Specs use signal-backed
mocks matching the real store contract; async rows are deterministic.

| Severity | Finding | Disposition |
|---|---|---|
| nit | `activeDerived` vs sibling `activeDerivedFilter` convention | Not a defect — IMPL doc §task table explicitly names `activeDerived` for this service (mirrors `activeSource`); setter `setActiveDerivedFilter` matches the cross-surface seam. Left as spec'd. |
| nit | Intersect predicate duplicated across viewport + nav (2 lines) | Defensible inline — shared owner `resolveDerivedSymbols` holds the contract; a second helper would earn little. |
| nit | `setupDerived` returned unused `emitLists` | **Fixed in-gate** — return narrowed to `{ store }`. |

## Spec axis

All three ACs met:

- **nav pane shows `list ∩ derived` per source type** — viewport post-filter
  covers ALL / NO_MEMBERSHIP / named lists (rows exercise each);
  `navSequence` identical through the real `SymbolListStore`. Scan sources
  intentionally unhandled per IMPL boundary.
- **empty intersect → empty pane, no fallback/snackbar** — absent `zw:*`
  key → empty Set via `resolveDerivedSymbols`; nav row asserts
  `navEnabled() === false` and `navPosition() === '— of 0'`.
- **symbol-nav spec rows** — 8→9 rows driven end-to-end: `StSymbolProfile`
  fixtures (`weeklyZoneWindow: 'long'`) flow through the real
  `SymbolListStore` zw:* derivation, verified at `symbol-list.store.ts:109-123`.

| Severity | Finding | Disposition |
|---|---|---|
| minor | `OPTIONS_ENABLED ∩ derived` untested at commit time | **Deferred to #1869** — the source branch is uncommitted foreign work; the post-filter applies uniformly to `resolved` so behavior can't diverge. Follow-up: #1869's spec should add the intersect + empty-pane rows when its branch commits. |
| nit | Per-element `new Set(tracked)` | Same finding as Thermo major — **fixed**. |
| nit | Type-erased `derivedFilterOptionGroups` mock | **Fixed** — `signal<RhSelectOptionGroup<DerivedListFilter>[]>`. |

## Thermo-nuclear axis

Architecture endorsed: shared `resolveDerivedSymbols` seam, post-filter
tail, derived state beside the source pick on each surface, root-scoped
persistence consistent with `activeSource`. Case-normalization
(`derived.has(s.toUpperCase())`) verified safe both directions — zw
lists push uppercased symbols; mirrors `shouldShowInListFilter`.
`jumpToSeqStart` on empty sequence leaves stale symbol + `— of 0` +
`navEnabled` false — designed, tested, not a footgun.

| Severity | Finding | Disposition |
|---|---|---|
| **major** | `new Set(tracked)` rebuilt per element inside the named-list `.filter` — O(list × tracked) allocation regression smuggled in by the ternary reflow | **Fixed in-gate** — `trackedSet` hoisted above the ternary. |
| minor | Type-erased mock field | **Fixed** (as above). |
| minor | Pick-persistence untested: derived pick survives `setActiveSource`/`setNavFilter`, jump lands on narrowed seq[0] | **Fixed** — added `the pick persists across source switches` (viewport) and `the pick persists across a navFilter switch` (nav). |
| nit | IIFE reads as machinery | **Fixed** — named `resolveSourceSymbols()` with the post-filter tail intact. |

## Test results

- Touched specs post-remediation: **55/55** (viewport 10 `#1991` rows, nav
  9 `#1991` rows).
- Full suite: see Status block — ran on the post-remediation diff.

## Verdict

**PASS** — no remaining critical/major findings. Deferred item with
owner: #1869 adds the `OPTIONS_ENABLED ∩ derived` spec rows when its
branch commits.

## Ship caution

`chart-view-viewport.service.ts` + `.spec.ts` interleave foreign `#1869`
hunks with #1991's. Staging must hand-split: keep `DERIVED_ANY`/derived
imports, `activeDerived`, `derivedFilterOptionGroups`,
`resolveSourceSymbols` + post-filter, `setActiveDerivedFilter`, the typed
mock, and the `derived filter (#1991)` describe; drop `OPTIONS_ENABLED`
import/branch/`setActiveSource` clause/`enabled` param/
`optionsEnabledSymbols` mock/`#1869` spec rows.
