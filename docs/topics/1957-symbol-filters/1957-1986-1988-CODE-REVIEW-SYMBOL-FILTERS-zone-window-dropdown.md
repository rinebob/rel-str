**Topic:** Derived List Filters  
**Topic Slug:** derived-list-filters  
**Thread:** Zone-Window Dropdown  
**Thread Slug:** zone-window-dropdown  
**Issue:** #1986  
**Thread Parent:** #1958  
**Topic Parent:** #1957  
**Task:** #1988  
**Domain:** SYMBOL-FILTERS  
**Type:** CODE-REVIEW  
**Status:** PASS  
**Created:** 2026-12-19  
**Last Updated:** 2026-12-19  

# Code Review — #1988: FE: shouldShowInListFilter + builders derivedSymbols param

## Verdict

**PASS** — all three axes clean; every finding remediated in-gate or
dispositioned with rationale. Task advances to `7_QA`.

## Pass sequence

- **First pass complete** — Standards: 2 minor + 3 nit; Spec: all ACs met
  (1 low, 1 nit); Thermo: 1 medium + 4 low.
- **Second pass complete** — adjudication + in-gate remediation: 5 lows/nits
  fixed and re-verified green (394/394 touched specs); the shared param-train
  finding (Standards-minor / Thermo-medium) dispositioned as *deferred with
  flag* — pre-existing smell continued per the IMPL doc's verbatim signature,
  not a gate blocker; flagged to the user below.
- **Convergence: PASS** — no critical/major findings survive disposition; the
  one medium is an as-designed structure question explicitly kicked to the
  user, not an unaddressed defect.

## Scope reviewed

Only the #1988 hunks — the shared working tree carries foreign hunks in the
same files (`utils.ts`/`gallery-cards.util.ts` #2006 window work,
`contract-list-emit.*`/`plotted-pairs.util.ts` #2045).

- `utils.ts` — `shouldShowInListFilter` 6th optional param + derived gate;
  `derivedSymbols?` on `BuildFilteredCandidatesInput` + `BuildSymbolGroupsInput`;
  `buildFilteredCandidates`/`buildSymbolGroups` threading.
- `gallery-cards.util.ts` — `GalleryListContext.derivedSymbols?` +
  `filterGalleryCards` pass-through.
- `position-cards.util.ts` — `PositionListContext.derivedSymbols?` +
  `filterPositionCards` pass-through.
- Specs — intersect describes in all three spec files.

## Acceptance criteria — Spec axis

| AC | Verdict | Evidence |
|---|---|---|
| Intersect, both exclusion directions | Met | Gate before ALL early-return (`utils.ts:233`); member-not-derived + derived-not-member specs (`utils.spec.ts` `derivedSymbols intersect`) — the derived-not-member spec catches a union-override regression |
| `undefined` → pool unchanged, no signature break | Met | Trailing optional param; explicit-`undefined` + 5-arg-call specs; card-level `derivedSymbols: undefined` legs |
| Empty intersect → empty, no fallback | Met | No fallback path exists; empty-set specs at utils + both card levels + `buildSymbolGroups` → `[]` |

IMPL-doc contract matches verbatim (trailing param, `undefined` = neutral,
resolved-`Set` callers, no new membership pipeline). Store/facade wiring is
correctly deferred — no `activeDerivedFilter` state exists yet (dropdown
task ~#1992); every future consumer has a reachable channel via the input/
context types.

## Findings — dispositioned

### Deferred — flagged to user

- **[Medium] `shouldShowInListFilter` parameter train** (`utils.ts:223`) —
  six positional params; `lists`+`exclusiveKeys`+`optionsEnabledSymbols`+
  `derivedSymbols` are one filter-context clump the codebase already models
  as objects (`BuildFilteredCandidatesInput`, `GalleryListContext`).
  Standards called it minor/pre-existing (#1868 added param 5 the same way);
  Thermo rated it medium and recommends collapsing to `(symbol, filter, ctx)`
  *before* the surface tasks multiply callsites. **Deferred** — the IMPL doc
  prescribes the positional signature verbatim and the refactor touches ~20
  spec callsites; raised for the user to decide whether a signature refactor
  belongs in this thread or a separate task.
- **[Info] `utils.ts` 826 lines** — over the 400-line bar; pre-existing,
  out of scope.

### Fixed in-gate

- **[Low] Uppercase-membership contract undocumented** (`utils.ts:229`) —
  predicate JSDoc now states the set carries uppercase symbols (same
  convention as `lists` values / `optionsEnabledSymbols`); a set-side
  casing pin spec added (lowercase set → empty intersect).
- **[Low] `symbol.toUpperCase()` evaluated up to 3×** (`utils.ts:233-238`) —
  hoisted to `const sym` once at the top.
- **[Nit] Stale JSDoc** — `filterPositionCards` doc now mentions the derived
  intersect; the predicate doc's param line states intersect-before-branch,
  `undefined` = no narrowing, empty = empty pool.
- **[Nit] Duplicated `baseInput` fixture** (`utils.spec.ts`) — new
  `buildSymbolGroups` specs moved inside the existing describe; duplicate
  helper deleted.
- **[Nit] Stray double blank lines** at spec insertion points — cleaned.

## Verified clean

- Gate placement before `ALL` is required and cheapest; intersect-first is
  correct for every branch including `OPTIONS_ENABLED`/`NO_MEMBERSHIP`.
- `undefined` ≠ empty-set distinction is meaningful and spec'd (`DERIVED_ANY`
  neutral → `undefined`; active pick w/ empty membership → empty result).
- `ReadonlySet` mirrors the #1868 contract; producer casing verified
  (`symbolLists` zw derivation uppercases, `symbol-list.store.ts:119`).
- `filterGalleryCards` ordering unchanged — list/derived drops whole cards,
  occurrence trimming unaffected; `rejected`/`allRejected` semantics intact.
- Stale `zw:*` in the list slot degrades to correct named-list membership —
  no aliasing hazard.
- Specs test external behavior — no type-erased fixtures, no no-assert legs.
- No missed callsites: `shouldShowInListFilter` direct callers are exactly
  the three in scope; `group.store`/`facades` reach the field via the input
  types when the pick state lands.
- Param is not speculative generality — #1992 (the dropdown task) supplies
  the first producer.
- Comment style matches house convention (#-cited, contract-bearing).

## Test results

- Touched slices (utils / gallery-cards / position-cards + dependents):
  **394/394** green post-remediation.
- Full suite: **366/366 suites, 24,838/24,838** green (`npx jest
  --coverage=false`, 137s). The two foreign in-flight failures seen during
  the #1987 review are gone (those sessions shipped).
