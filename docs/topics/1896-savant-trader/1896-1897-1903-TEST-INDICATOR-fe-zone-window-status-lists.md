**Topic:** Zone window status tracker  
**Topic Slug:** zone-window-status  
**Thread:** Persisted zw status + dropdown lists  
**Thread Slug:** zw-status-lists  
**Issue:** #1903  
**Thread Parent:** #1897  
**Topic Parent:** #1896  
**Domain:** SAVANT-TRADER  
**Type:** TEST  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-11  

# Test Plan — FE: derived zw:* lists in the list-picker

## Scope

`ZONE_WINDOW_FILTERS` specs + helpers, `symbolLists` derived membership, `filterOptionGroups` option group, `loadProfiles` kick, live-filter recognition, and the chart-view 'ALL'-union exclusion — one task under the FE Blueprint.

## E2E User Journeys

- Open any list-picker (chart-view / signal-review / gallery / symbol-nav) → "Zone window (W)" group shows "Long window open" / "Short window open" → selecting one filters the symbol list to matching statuses (manual, post-backfill).
- Select `zw:w-long`, reload the app → selection survives (derived keys are always live).

## Integration Tests

- `symbol-list.store.spec.ts` — store + service seam: mocked `SignalService.getAllSymbols` emits profiles; `loadSymbolLists` triggers the fetch; `symbolLists` carries correct `zw:*` membership alongside real list defs.
- `chart-view-viewport.service.spec.ts` — service + store seam: `zw:*` source resolves the derived list; 'ALL' union excludes derived keys.

## Unit Tests

- `isZoneWindowFilter` / `zoneWindowFilterSpec` — `zw:` prefix matching; non-zw keys (incl. `scan:`) unaffected.
- `isLiveListFilter` — `zw:*` values always live; deleted user-list keys still fall back.
- `mapSymbolProfile` — optional zw fields map through; absent fields stay absent.

## Test Seams

- Highest seam: store computed signals (`symbolLists`, `filterOptionGroups`) driven by injected profile fixtures — no HTTP, no Firestore.
- Service seam: `SignalService.getAllSymbols` mocked with `of(profiles)`.

## Test data / fixtures

```ts
const profiles: StSymbolProfile[] = [
  { symbol: 'AAPL', enabled: true, createdAt: '', weeklyZoneWindow: 'long',  monthlyZoneWindow: 'short'   },
  { symbol: 'MSFT', enabled: true, createdAt: '', weeklyZoneWindow: 'long',  monthlyZoneWindow: 'neutral' },
  { symbol: 'TSLA', enabled: true, createdAt: '', weeklyZoneWindow: 'short' },
  { symbol: 'NVDA', enabled: true, createdAt: '' },
];
```

→ `zw:w-long` = `['AAPL','MSFT']`, `zw:w-short` = `['TSLA']`, NVDA in neither; no `zw:m-*` or `*-neutral` keys exist.

## Existing Test Coverage

- `filterOptionGroups` Triage/My-lists grouping — pre-existing specs extended to expect the zw group.
- `untriagedSymbols` / exclusive math — regression-pinned: a `zw:*` membership must not rescue a symbol from `NO_MEMBERSHIP`.
- `LatestRunStore` `scan:` keys — analogous always-live precedent already covered.

## Edge Cases

- Profiles not yet loaded → `zw:*` lists exist but are empty
- Symbol with absent `weeklyZoneWindow` → in neither list
- Persisted `zw:*` filter value across sessions → stays selected (never resets to 'ALL')
- `symbolLists` entries with mixed real + derived keys → consumers using keyed lookup unaffected

## Verify relay

- `npx jest src/app/features/savant-trader/stores/symbol-list.store.spec.ts src/app/features/savant-trader/services/chart-view-viewport.service.spec.ts --coverage=false` — 59/59
- `npx tsc --noEmit -p tsconfig.app.json`
