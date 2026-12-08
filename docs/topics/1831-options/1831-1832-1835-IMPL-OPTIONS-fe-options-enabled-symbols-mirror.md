**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1835  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Domain:** OPTIONS  
**Type:** IMPL  
**Status:** Draft  
**Created:** 2026-12-07  
**Last Updated:** 2026-12-07  

# Implementation Plan — FE: SA Options-Enabled Mirror

## Architecture overview

`SymbolListStore` gains an `optionsEnabledSymbols` slice backed by a live `docSnapshots` watch on the `st-config/optionsEnabledSymbols` singleton (opened through `SymbolListService`, behind a lazy dedupe guard mirroring `loadTrackedSymbols`). A new `OPTIONS_ENABLED` pseudo-filter constant beside `NO_MEMBERSHIP` appears in every list-filter dropdown via a new `Universe` group in `filterOptionGroups`, and each filter-apply path gains a set-membership branch — the exact `NO_MEMBERSHIP` precedent.

## Boundary

- Covers: `OPTIONS_ENABLED` constant + `isLiveListFilter`, `SymbolListService.watchOptionsEnabledSymbols$`, the store slice + watch method, the `Universe` filter group, and the membership branch in each of the five apply paths.
- NOT scope: Firestore writes (BE script), the shared doc-id constant + doc type (SHARED — imported, not redefined), `firestore.rules` (BE), any per-symbol badge/indicator UI (PRD out-of-scope), IV-rank rescoping (PRD out-of-scope).
- Cross-area handoffs: imports `ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC` + `StOptionsEnabledSymbolsDoc` from `@st/collections` (SHARED); runtime reads depend on the BE rules change.

## Files

```
src/app/features/savant-trader/common/constants.ts                  — modified: OPTIONS_ENABLED const + isLiveListFilter
src/app/features/savant-trader/services/symbol-list.service.ts      — modified: watchOptionsEnabledSymbols$()
src/app/features/savant-trader/stores/symbol-list.store.ts          — modified: slice + watch + Universe group
src/app/features/savant-trader/utils/utils.ts                       — modified: shouldShowInListFilter branch + signature
src/app/features/savant-trader/pages/chart-view/chart-view.component.ts        — modified: apply branch
src/app/features/savant-trader/services/chart-view-viewport.service.ts         — modified: apply branch
src/app/features/savant-trader/stores/signal-review.facade.ts        — modified: apply branch
src/app/features/savant-trader/swing-analysis/symbol-nav.feature.ts  — modified: apply branch
+ the spec twins of every file above (existing suites extended per NO_MEMBERSHIP precedent)
```

## Modules

### 1. `common/constants.ts` — `OPTIONS_ENABLED` + `isLiveListFilter` (modified)

```ts
/** Filter value for the "Options enabled" pseudo-filter — symbols in the
 *  st-config/optionsEnabledSymbols mirror (SA optionsEnabled=true ∩
 *  onboarded). Always a valid selection, like 'ALL' and NO_MEMBERSHIP. */
export const OPTIONS_ENABLED = 'OPTIONS_ENABLED';
```

`isLiveListFilter` gains `|| filter === OPTIONS_ENABLED`. `SymbolListFilter`'s open union already admits it — no type change needed. A stale persisted `OPTIONS_ENABLED` selection must never flush to `'ALL'` (US-4).

### 2. `services/symbol-list.service.ts` — `watchOptionsEnabledSymbols$` (new)

```ts
watchOptionsEnabledSymbols$(): Observable<string[]> {
  const ref = doc(this.firestore, stConfigDocPath(ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC));
  return docSnapshots(ref).pipe(
    map((snap) => (snap.exists() ? (snap.data() as StOptionsEnabledSymbolsDoc).symbols ?? [] : [])),
  );
}
```

Missing doc → empty array (never-synced mirror is a legitimate empty set, not an error). Imports `ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC`, `stConfigDocPath`, `StOptionsEnabledSymbolsDoc` from `@st/collections`, `docSnapshots` from `@angular/fire/firestore`.

### 3. `stores/symbol-list.store.ts` — slice + watch (modified)

State: `optionsEnabledSymbols: string[]` (default `[]`), `optionsEnabledStatus: 'idle' | 'loading' | 'ready' | 'error'` (mirrors `trackedStatus`). Method `loadOptionsEnabledSymbols(): void` — `listsWatched`-style boolean guard + `takeUntilDestroyed(destroyRef)`; on emission patches slice + `'ready'`; on error resets guard, patches `'error'`, snackbars once. Called by the surfaces that resolve list filters — piggyback inside `loadSymbolLists()` (every surface already calls it; one call site, no consumer drift).

`filterOptionGroups` gains a third group between `Triage` and `My lists`:

```ts
{ label: 'Universe', options: [{ value: OPTIONS_ENABLED, label: 'Options enabled' }] }
```

Always present regardless of mirror contents (US-4: empty mirror yields an empty view, not a missing option).

### 4. `utils/utils.ts` — `shouldShowInListFilter` (modified)

Add a trailing param and the branch:

```ts
export function shouldShowInListFilter(
  symbol: string,
  lists: Record<string, string[]>,
  filter: SymbolListFilter,
  exclusiveKeys: readonly string[],
  optionsEnabledSymbols: ReadonlySet<string>,   // NEW — callers pass store slice as Set
): boolean {
  if (filter === 'ALL') return true;
  if (filter === OPTIONS_ENABLED) return optionsEnabledSymbols.has(symbol.toUpperCase());
  if (filter === NO_MEMBERSHIP) return isUntriaged(symbol, lists, exclusiveKeys);
  const list = lists[filter] ?? [];
  return list.includes(symbol.toUpperCase());
}
```

Required (not optional) so every call site is forced to thread the set — update all callers (scanner path, gallery path).

### 5. Apply branches — one per consumer (modified)

| File | Site | Change |
|---|---|---|
| `chart-view.component.ts` (~:359) | `NO_MEMBERSHIP` branch | `filter === OPTIONS_ENABLED →` membership check against store slice |
| `chart-view-viewport.service.ts` (~:75) | source→symbols resolution | same branch; viewport set = enabled ∩ tracked |
| `signal-review.facade.ts` (~:178) | `listName === NO_MEMBERSHIP` branch | `listName === OPTIONS_ENABLED →` symbols = store slice (named-list short-circuit must not eat it — check the `named` lookup order) |
| `symbol-nav.feature.ts` (~:67) | `filter === NO_MEMBERSHIP` branch | `filter === OPTIONS_ENABLED → return new Set(optionsEnabled)` |
| `utils.ts` `shouldShowInListFilter` | per above | scanner + gallery ride this path |

Each consumer reads `store.optionsEnabledSymbols()` — a `computed` returning `new Set(...)` is acceptable where the branch runs per-symbol in a loop (build the Set once per apply, not per row).

## Contracts

- Reads `st-config/optionsEnabledSymbols` per SHARED IMPL; writes nothing.
- `OPTIONS_ENABLED` is a pseudo-filter key, never a `st-symbol-lists` doc key — `isLiveListFilter` whitelists it so a persisted selection survives.

## Decisions

- Live `docSnapshots` watch rather than a one-shot `getDoc` — US-5 requires mirror updates to propagate without reload; cost is one doc listener per session.
- Watch opened inside `loadSymbolLists()` rather than a per-surface opt-in — rejected a dedicated public guard each consumer must remember to call (same pattern as `loadTrackedSymbols` but zero new call sites).
- Membership delivered to apply paths as `ReadonlySet<string>` — O(1) checks in row loops; rejected passing the raw array (`includes` is O(n) per row).
- `Universe` group between `Triage` and `My lists` in `filterOptionGroups` — single group source means every dropdown gets it with no per-surface wiring (PRD §Implementation Decisions).

## Sequence / phases

1. **Phase 1 — filter vocabulary**: `OPTIONS_ENABLED` const + `isLiveListFilter` + `filterOptionGroups` group (option renders; selection resolves to empty set until Phase 2 lands). Includes service method + store slice.
2. **Phase 2 — apply paths**: `shouldShowInListFilter` signature + branch, then the four per-surface branches.

Depends on SHARED (constant/type) and BE Phase 1 (rules) before the watch can read real data — Phase 1 compiles and renders against an absent doc (empty set) without it.

## Prior art / regression

- `NO_MEMBERSHIP` end-to-end: `constants.ts:22`, `isLiveListFilter:30-35`, `filterOptionGroups:126-141`, `symbol-list.store.ts` slice patterns, and each apply branch cited above — mirror them exactly, including the spec precedent in each `.spec.ts` twin.
- `loadTrackedSymbols` (`symbol-list.store.ts:316-357`) — status-flag + dedupe pattern.
- `collectionSnapshots` usage in `symbol-list.service.ts:73-81` — `docSnapshots` is the doc-level equivalent.
- Regression: `shouldShowInListFilter` signature change touches every caller — compiler finds them all; no silent fallbacks.

## Verify relay

- `npx jest` on the touched spec twins — store slice (watch → set, error → status), `filterOptionGroups` emits `Universe` group, `isLiveListFilter` accepts `OPTIONS_ENABLED`, `shouldShowInListFilter` membership + absent-flag cases, one apply-branch spec per surface.
- Manual: `npm start` → open scanner list-filter → "Options enabled" under `Universe`; hand-write `st-config/optionsEnabledSymbols` in the console → rows update without reload (US-5).

## Risks / open seams

- **Empty-mirror UX** — option always renders; an un-synced mirror yields an empty view (PRD-accepted, but confirm no surface treats empty-row-count as an error state).
- **`signal-review.facade` named-list short-circuit** (:168-171) — verify the `OPTIONS_ENABLED` branch is evaluated before/named-lookup doesn't shadow it.
- **Watch opened on first `loadSymbolLists`** — any future surface that filters but never calls `loadSymbolLists` would see `idle`/empty; acceptable now, flag if a new surface appears.
- **Persisted filter rehydration** — surfaces that persist `activeListFilter` must accept `OPTIONS_ENABLED` on rehydrate; `isLiveListFilter` handles the validation but each rehydrate path should be spec-checked.
