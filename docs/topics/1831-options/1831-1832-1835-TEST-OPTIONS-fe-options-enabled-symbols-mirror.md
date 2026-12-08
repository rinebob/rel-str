**Topic:** Options-Enabled Symbols  
**Topic Slug:** options-enabled-symbols  
**Thread:** SA Options-Enabled Mirror  
**Thread Slug:** sa-options-enabled-mirror  
**Issue:** #1835  
**Thread Parent:** #1832  
**Topic Parent:** #1831  
**Domain:** OPTIONS  
**Type:** TEST  
**Status:** Draft  
**Created:** 2026-12-07  
**Last Updated:** 2026-12-07  

# Test Plan — FE: SA Options-Enabled Mirror

## Scope

The `OPTIONS_ENABLED` pseudo-filter end-to-end: constant + `isLiveListFilter`, `SymbolListService.watchOptionsEnabledSymbols$`, the store slice + live watch + `Universe` group in `filterOptionGroups`, and the membership branch in each of the five apply paths (utils, chart-view, chart-view-viewport, signal-review, symbol-nav).

## E2E User Journeys

- `npm start` → scanner page → open the list-filter dropdown → `Universe` group shows **"Options enabled"** between `Triage` and `My lists` → select it → only mirrored symbols' rows remain.
- With `st-config/optionsEnabledSymbols` hand-edited in the Firestore console while the page is open → the filtered view updates on the next snapshot, no reload (US-5).
- Select "Options enabled" before any sync run exists → empty view, no error, no loading hang (US-4/US-5).
- Repeat the dropdown check on: chart-view toolbar, gallery header, signal-review header, swing-analysis symbol-nav — one click each, same option present.

## Integration Tests

- **Store + service**: `loadSymbolLists()` opens the watch → a `docSnapshots` emission patches `optionsEnabledSymbols` + `optionsEnabledStatus: 'ready'`; missing doc → `[]` (not error); stream error → `'error'` + guard reset so a retry re-opens.
- **Store computed**: `filterOptionGroups` emits the `Universe` group containing `{value: OPTIONS_ENABLED, label: 'Options enabled'}` positioned after `Triage`, before `My lists` — with an empty mirror and with a populated one.
- **signal-review facade**: `listName === OPTIONS_ENABLED` resolves the mirrored set, not a named-list lookup (verify branch ordering vs the `named` short-circuit at ~:168-171).

## Unit Tests

- `isLiveListFilter('OPTIONS_ENABLED', hasListKey)` → `true` even when `hasListKey` returns false (survives a persisted selection with no list of that key).
- `shouldShowInListFilter(sym, lists, OPTIONS_ENABLED, exclusiveKeys, enabledSet)` → `enabledSet.has(sym)`; absent-flag symbol → excluded; case-insensitive (`'aapl'` vs `'AAPL'`).
- `shouldShowInListFilter` unchanged for `'ALL'`/`NO_MEMBERSHIP`/list-key cases — regression rows for the new signature.
- `symbol-nav.feature`: `filter === OPTIONS_ENABLED` returns the enabled set (mirrors the `NO_MEMBERSHIP → unlistedSymbols` spec rows at :205-213).
- `chart-view-viewport.service`: source `OPTIONS_ENABLED` resolves enabled ∩ tracked.
- `chart-view.component`: the `NO_MEMBERSHIP` apply site gains an `OPTIONS_ENABLED` branch — spec alongside the existing :433 rows.

## Test Seams

- Highest: `shouldShowInListFilter` (the shared apply seam all scanner/gallery surfaces ride) + `filterOptionGroups` computed — two specs cover the bulk of user-visible behavior.
- Store watch seam: stub `SymbolListService.watchOptionsEnabledSymbols$` with a `Subject` — drive emissions/errors without Firestore (mirrors how the existing spec stubs `watchLists$`/`getTrackedSymbols$`).
- Per-surface branches: extend each existing `NO_MEMBERSHIP` spec precedent rather than new harnesses.

## Test data / fixtures

```ts
const optionsEnabled = ['AAPL', 'MSFT', 'QQQ'];
const singletonDoc = { symbols: optionsEnabled, updatedAt: '2026-12-07T00:00:00Z', source: 'sa-reconcile' };
// untriaged/enabled overlap cases:
//  'AAPL' enabled + in PRIMARY → shown under OPTIONS_ENABLED (list membership irrelevant)
//  'MSFT' enabled + untriaged  → shown under both OPTIONS_ENABLED and NO_MEMBERSHIP
//  'TSLA' tracked, not enabled → hidden under OPTIONS_ENABLED, shown under 'ALL'
```

## Existing Test Coverage

- `symbol-list.store.spec.ts:611` + the `trackedStatus`/`loadTrackedSymbols` specs (:147-205, :568-623) — slice/watch precedent to imitate.
- `utils.spec.ts:332-335` — `NO_MEMBERSHIP` filter rows (extend).
- `chart-view.component.spec.ts:48,433`, `chart-view-viewport.service.spec.ts:23-132`, `symbol-nav.feature.spec.ts:205-213`, `signal-review.facade` + `gallery.facade.spec.ts:293-297`, `scanner.component.filter.spec.ts` — per-surface precedent rows.
- Firebase tokens in specs: provide `{ provide: Firestore, useValue: {} }` stubs per AGENTS.md; `fakeAsync`/`tick` cannot flush native awaits — use the documented `setTimeout(0)` drain for async paths.

## Edge Cases

- Mirror doc absent (never synced) → `optionsEnabledSymbols = []`, `OPTIONS_ENABLED` filter yields empty view — no error, no `'ALL'` fallback.
- Mirror doc present but `symbols` missing/empty → same as absent.
- Persisted `activeListFilter: 'OPTIONS_ENABLED'` rehydrated while mirror empty → selection survives `isLiveListFilter` (never flushed to `'ALL'`).
- Symbol enabled but not tracked → can't appear (apply paths operate on tracked universe anyway) — assert via viewport spec if reachable.
- Emission mid-filter — new symbols enter the view without re-selecting the filter (watch push).

## Verify relay

- `npx jest` on each touched spec twin — all green; then a targeted `npx jest src/app/features/savant-trader` for collateral.
- Manual dropdown check per the E2E journeys on `npm start`.
