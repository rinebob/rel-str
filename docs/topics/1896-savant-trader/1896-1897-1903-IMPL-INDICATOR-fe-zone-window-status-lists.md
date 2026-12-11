**Topic:** Zone window status tracker  
**Topic Slug:** zone-window-status  
**Thread:** Persisted zw status + dropdown lists  
**Thread Slug:** zw-status-lists  
**Issue:** #1903  
**Thread Parent:** #1897  
**Topic Parent:** #1896  
**Domain:** SAVANT-TRADER  
**Type:** IMPL  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-11  

# Implementation Plan — FE: derived zw:* lists in the list-picker

## Architecture overview

`SymbolListStore` already session-caches all `st-symbols` profiles (`loadProfiles`). Two derived filter specs — `zw:w-long`, `zw:w-short` — turn the `weeklyZoneWindow` profile field into list memberships inside the existing `symbolLists` computed, and the shared `filterOptionGroups` appends a "Zone window (W)" option group. Every surface using the shared list-picker gets the options for free; no new fetch, no persisted list docs.

## Boundary

FE owns: the profile type + mapper fields, the `zw:*` spec constant + helpers, membership derivation, the option group, live-filter recognition, and the 'ALL'-union exclusion on chart-view. NOT-scope: backend persistence, monthly/neutral options (persisted but unsurfaced), per-symbol badges/columns, scan-recipe inputs, new fetches, `st-symbol-lists` writes.

## Files

```
src/app/features/savant-trader/services/types.ts                       — modified: ZoneWindowStatus + profile fields
src/app/features/savant-trader/utils/utils.ts                          — modified: getOptionalZoneWindow + mapSymbolProfile fields
src/app/features/savant-trader/common/constants.ts                     — modified: ZONE_WINDOW_PREFIX, ZoneWindowFilterSpec, ZONE_WINDOW_FILTERS, isZoneWindowFilter, zoneWindowFilterSpec; isLiveListFilter recognizes zw keys
src/app/features/savant-trader/stores/symbol-list.store.ts             — modified: zw membership in symbolLists, zw groups in filterOptionGroups, loadSymbolLists kicks loadProfiles
src/app/features/savant-trader/services/chart-view-viewport.service.ts — modified: 'ALL' union excludes zw:* keys
src/app/features/savant-trader/stores/symbol-list.store.spec.ts        — modified: zw coverage
src/app/features/savant-trader/services/chart-view-viewport.service.spec.ts — modified: zw coverage
```

## Modules

### 1. `constants.ts` — `ZONE_WINDOW_FILTERS` (new)

```ts
interface ZoneWindowFilterSpec {
  key: string;                                        // 'zw:{tf}-{status}'
  profileField: 'weeklyZoneWindow' | 'monthlyZoneWindow';
  status: ZoneWindowStatus;
  label: string;
  groupLabel: string;
}
```

Two specs: `zw:w-long` / `zw:w-short`, both under group `Zone window (W)`. `isZoneWindowFilter`/`zoneWindowFilterSpec` mirror the `scan:` helpers; `isLiveListFilter` treats `zw:*` keys as always-live (derived keys can't be deleted).

### 2. `symbol-list.store.ts` — derived membership + option groups (modified)

`symbolLists` computed seeds empty `zw:*` arrays from `ZONE_WINDOW_FILTERS`, then pushes each profile's symbol into the matching spec's array. `filterOptionGroups` emits one option group per distinct `groupLabel`. `loadSymbolLists` fires `void state.loadProfiles()` so the lists populate anywhere lists load.

### 3. `chart-view-viewport.service.ts` — 'ALL' union guard (modified)

The 'ALL' union iterates real catalog defs only — `zw:*` keys are skipped so statused-but-unlisted symbols never leak into the union.

## Contracts

- Filter key grammar: `zw:{w|m}-{long|short|neutral}`; only `zw:w-long` and `zw:w-short` exist as specs. A `:` can never appear in a user list slug — no collision with real keys.
- Membership = non-exclusive by construction: `zw:*` keys never enter `exclusiveListKeys`, so triage/untriaged math is untouched.
- A `zw:*` filter value passes `isLiveListFilter` forever — stored selections never fall back to 'ALL'.

## Decisions

- Derived `symbolLists` entries vs per-surface branching — derivation won: one seam serves every `shouldShowInListFilter` consumer (chart-view, signal-review, galleries, symbol-nav).
- `zw:` prefix vs reserved list keys — prefix won: zero registry footprint, collision-proof (`scan:` precedent).
- Weekly long/short only — scope trimmed during planning; monthly + neutral remain persisted on `st-symbols` for a future Thread.
- 'ALL' union excludes derived keys — 'ALL' means "members of real lists", not "any symbol with any status".

## Sequence / phases

Single phase → one task: types + mapper + constants + store + viewport + specs (implemented and verified before blueprinting). Soft contract dependency on BE field names — FE degrades to empty lists until BE fields exist.

## Prior art / regression

- `scan:{recipeId}` keys (#1232/#1256) — virtual source keys in the shared filter space.
- `OPTIONS_ENABLED` pseudo-filter — attribute-of-the-universe surfaced as a filter, not a Symbol List.
- `symbolLists`/`filterOptionGroups`/`shouldShowInListFilter` consumers must keep working — `untriagedSymbols` and exclusive math are regression-pinned by spec.

## Verify relay

- `npx jest src/app/features/savant-trader/stores/symbol-list.store.spec.ts src/app/features/savant-trader/services/chart-view-viewport.service.spec.ts --coverage=false` — 59/59
- `npx tsc --noEmit -p tsconfig.app.json`

## Risks / open seams

- Lists are empty until the BE deploy + first worker run populate `weeklyZoneWindow` — safe ordering either way.
- Profiles are session-cached; a symbol's status mid-session reflects the cached snapshot (accepted — nightly granularity).
- Adding monthly/neutral options later is a `ZONE_WINDOW_FILTERS` constant change only.
