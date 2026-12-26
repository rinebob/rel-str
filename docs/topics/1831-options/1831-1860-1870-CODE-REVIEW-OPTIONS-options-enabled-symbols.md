**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1860  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Task:** #1870  
**Domain:** OPTIONS  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-25  
**Last Updated:** 2026-12-26  

# CODE REVIEW — FE: signal-review + symbol-nav OPTIONS_ENABLED apply branches (#1870)

## Summary

Wires the last two `OPTIONS_ENABLED` apply paths the blueprint scoped:

- `symbol-nav.feature.ts` — `navSequence` gains `OPTIONS_ENABLED → enabled
  ∩ tracked` (pane order = tracked order; untracked enabled symbols have
  no bars to nav to — same semantic as the #1869 chart-view viewport
  branch). `SymbolNavListsInput` gains `optionsEnabledSymbols(): string[]`;
  `swing-analysis.store` already passes `symbolListStore` directly, so no
  wiring was needed.
- `signal-review.facade.ts` — `exportSelectedList` resolves the pick to the
  mirror set with the `'Options enabled'` label; the named-doc lookup is
  excluded for pseudo-filters (`named = pseudo ? null : …`) so the `?? []`
  fallback can no longer shadow `OPTIONS_ENABLED` into a false "is empty";
  `loadOptionsEnabledSymbols()` is invoked as the watch-ensure.
- Specs: 3 nav rows (enabled ∩ tracked + untracked drop; empty mirror →
  empty sequence; `OPTIONS_ENABLED ∩ derived` composition — added in-gate,
  #1991 had deferred it) + 2 facade rows — the first `exportSelectedList`
  specs in the repo (jsdom needed Blob parts / anchor.click shims).

## Files changed

| File | Change |
|---|---|
| `swing-analysis/symbol-nav.feature.ts` | `enabled ∩ tracked` branch + `SymbolNavListsInput.optionsEnabledSymbols` |
| `swing-analysis/symbol-nav.feature.spec.ts` | `enabled` fixture param + `watchOptionsEnabledSymbols$` mock + 3 rows |
| `stores/signal-review.facade.ts` | `OPTIONS_ENABLED` export resolution + label + pseudo-filter named-lookup exclusion |
| `stores/signal-review.facade.spec.ts` | store-mock members (`symbolLists`/`unlistedSymbols`/`optionsEnabledSymbols`/`loadOptionsEnabledSymbols`/`activeListFilter`) + first `exportSelectedList` describe |

## Findings

**Minor (non-blocking)**

- `signal-review.facade.ts` — `loadOptionsEnabledSymbols()` is a sync void
  call read immediately after: it can't populate this export (watch
  emissions are async). Kept as the watch-ensure for surfaces where the
  catalog never loaded — cheap and deduped — but the empty-mirror → "is
  empty" path is the honest first-emit race outcome. Consistent with
  `NO_MEMBERSHIP`'s ensure-load intent; the mirror has no awaitable.
- `signal-review.facade.ts` is 643 lines — over the 400-line smell line.
  **Pre-existing** (~620 before this task's ~25-line change); flagged, not
  a gate item.

**Nits**

- facade spec `mockImplementation(() => blobRecord) as never` — type-erased
  cast on the jsdom Blob shim (jsdom `Blob` lacks `.text()`); contained
  and commented.
- facade spec's `createElement` spy returns one anchor for all tags —
  safe only because export's anchor creation happens inside a single
  await; a future multi-element path would need per-tag handling.

## Standards axis

- Interface extension is additive — `SymbolNavListsInput` is satisfied by
  the real `SymbolListStore` (slice exists since #1866); the store passes
  it directly, so the member lands with zero wiring.
- `enabled ?` sentinel matches the `derived ?` style two lines below (the
  `enabled!` non-null assertion was replaced in implementation pass 2).
- Enabled Set hoisted once per apply + uppercased once — matches the
  #1991 in-gate remediation convention (no per-element `new Set`).
- Lazy evaluation: `lists.optionsEnabledSymbols()` only invoked under
  `OPTIONS_ENABLED` — page-level mocks lacking the member stay green
  (proved by the 1,211-test neighbor relay).
- Facade generalization (`named = pseudo ? null : …`) slots future
  pseudo-filters without another shadow bug — the `?? []` trap is
  documented in the code comment.
- `ST-OPTIONS_ENABLED.txt` filename + `'Options enabled'` snackbar label
  consistent with the named-list export contract.

## Spec axis — acceptance criteria

1. signal-review: `OPTIONS_ENABLED` resolves the mirror set — ✅
   `symbols = named ?? optionsEnabledSymbols()`; pseudo-filters excluded
   from the named-doc lookup; spec'd via the Blob-parts shim
2. symbol-nav: returns the enabled set "for nav scoping" — ✅ implemented
   as `enabled ∩ tracked` (interpretation: the nav scope is
   tracked-bounded — untracked enabled symbols can't be browsed; mirrors
   the #1869 viewport precedent and the TEST doc's NO_MEMBERSHIP analogy,
   where `unlistedSymbols` is itself tracked-bounded)
3. Specs per the `NO_MEMBERSHIP` precedent — ✅ 3 nav rows + 2 facade rows
   (incl. empty-mirror pin + the `∩ derived` composition row added in-gate)

## Test results

- `npx jest` spec twins — **68/68** (31 nav + 37 facade)
- Neighbor relay (swing-analysis | stores | signal-review |
  signal-review-header) — **1,211/1,211** across 41 suites
- `npx jest --coverage=false` full suite — **25,144/25,144** tests green;
  7 suites fail to *compile* on foreign in-flight #2036 work
  (`OptionLegDraft.quote` errors in `spread-resolution.service.ts` /
  `spread-params-form` / `spread-ticket-staging` — the
  `option-spreads-942` session's mid-implementation state; zero failures
  in or adjacent to this task's files)
- `npx tsc --noEmit` — clean on all touched files

## Pass sequence

```text
First pass complete — 0 critical/major, 2 minor (unawaited watch-ensure call; pre-existing 643-line facade), 2 nits (spec shim casts); all 3 ACs met; named-lookup shadow verified gone from the diff
Second pass complete — re-checked the diff for uncovered surfaces: found the OPTIONS_ENABLED ∩ derived composition row #1991 explicitly deferred → added in-gate (1 spec, impl already correct); foreign-hunk boundaries clean (4 touched files carry only #1870 hunks)
Convergence: PASS — findings are minor/nit-level with documented rationale; scope discipline says stop rather than armor the first-emit race further
```

## Verdict

**PASS** — task advances to `7_QA`.
