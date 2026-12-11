**Topic:** Zone window status tracker  
**Topic Slug:** zone-window-status  
**Thread:** Persisted zw status + dropdown lists  
**Thread Slug:** zw-status-lists  
**Issue:** #1908  
**Thread Parent:** #1897  
**Topic Parent:** #1896  
**Task:** #1910  
**Domain:** SAVANT-TRADER  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-10  
**Last Updated:** 2026-12-10  

# Code Review — FE: zw:* derived filter lists in the list-picker

**Verdict: PASS** — 0 critical, 0 major, 1 minor, 3 nits.

## Scope

Derived `zw:w-long` / `zw:w-short` list options in the shared list-picker, membership computed from worker-stamped `weeklyZoneWindow` on `st-symbols` profiles. Reviewed files (zw hunks only — the tree is shared; `optionsEnabled`/`pendingPromotions` hunks in the same files belong to other sessions):

- `services/types.ts` — `ZoneWindowStatus` + 4 profile fields
- `utils/utils.ts` — `getOptionalZoneWindow` + mapper fields
- `common/constants.ts` — `ZONE_WINDOW_PREFIX`, `ZoneWindowFilterSpec`, `ZONE_WINDOW_FILTERS`, `isZoneWindowFilter`, `zoneWindowFilterSpec`, `isLiveListFilter` zw arm
- `stores/symbol-list.store.ts` — `symbolLists` zw seeding/derivation, `zwGroups` in `filterOptionGroups`, `loadSymbolLists` → `loadProfiles`, `withMethods` reorder
- `services/chart-view-viewport.service.ts` — 'ALL' union iterates real `catalog()` defs
- Specs: `symbol-list.store.spec.ts`, `chart-view-viewport.service.spec.ts`, `utils/utils.spec.ts`

Note: the three review axes ran inline (sub-agents unavailable — `no API providers`).

## Standards axis

Patterns mirror the established `scan:` virtual-key and `OPTIONS_ENABLED` pseudo-filter precedents — prefix-keyed derived keys, always-live resolution, non-exclusive membership. `getOptionalZoneWindow` matches the `getOptionalSource`/`getOptionalMarketCapTier` guard style. `withMethods` reorder is commented and required by signal-store scoping. Specs use jest conventions (`jest.fn`, `setTimeout(r,0)` microtask flush per AGENTS.md).

- nit — `constants.ts:45` — `isLiveListFilter` references `isZoneWindowFilter` defined ~60 lines later; function hoisting makes it correct, style only.
- nit — `constants.ts:113` — `zoneWindowFilterSpec` is exported with no current consumer; the task's acceptance criteria name it, so it stays as deliberate API surface (also covers the group-label lookup future surfaces will need).

## Spec axis

All six acceptance criteria MET (task #1910):

| # | Criterion | Evidence |
|---|-----------|----------|
| 1 | Profile carries zw fields + mapper | `types.ts:58,85-88`; `utils.ts:68-70,96-99` (+ barDates added this pass) |
| 2 | `ZONE_WINDOW_FILTERS` + helpers + `isLiveListFilter` | `constants.ts:74-114`, `constants.ts:45` |
| 3 | `symbolLists` derives membership; `filterOptionGroups` group; `loadSymbolLists` kicks `loadProfiles` | `symbol-list.store.ts:112-122,153-170,359-360` |
| 4 | 'ALL' union excludes zw:* | `chart-view-viewport.service.ts:65-75` |
| 5 | zw never counts toward triage | spec-pinned: `symbol-list.store.spec.ts` "zw keys stay out of exclusiveListKeys" |
| 6 | Specs + tsc | 100/100 focused; full suite 359/359 suites, 23,656/23,656; `tsc --noEmit -p tsconfig.app.json` clean |

Test-plan coverage: unit targets (helpers, `mapSymbolProfile`) — direct helper specs were **missing on first pass**; added `describe('zone-window filter helpers')` (3 cases: prefix matching incl. `scan:` non-match, spec lookup, always-live incl. the by-design `zw:garbage` case). Integration seams (store + service, service + store) and all four edge cases (profiles-unloaded → empty lists, absent field → neither list, persisted zw selection stays live, mixed real+derived keys) are covered.

## Thermo-nuclear axis

- **minor** — `constants.ts:108` — `isZoneWindowFilter` is a pure prefix match, so *any* `zw:*` string is "live" — including undefined specs (`zw:m-long`, typos). A stored unknown zw key resolves to an empty pane instead of masking to 'ALL'. Judgement call: prefix semantics are forward-compatible (a stored `zw:m-*` selection becomes live the day that spec ships); narrowing to `zoneWindowFilterSpec(key) != null` would silently flush stored future keys to 'ALL' today. Left as-is; recorded for the monthly/neutral thread.
- Leak-path check: `zw:*` keys can't reach `exclusiveListKeys` (derived from catalog roles only), the triage write path (picker is a read-only filter; list-management surfaces iterate `catalog`, not `symbolLists`), or the backend. `symbolLists` keyed lookups of absent specs return `undefined` → treated as empty everywhere they're consumed.
- Degradation: `loadProfiles` failure resolves `[]` with `profilesLoaded` unset → zw lists stay empty, surfaces degrade rather than block. `p.symbol.toUpperCase()` matches universe-normalization convention.
- nit — `symbol-list.store.ts:118` — `toUpperCase()` is defensive duplication (profiles arrive uppercase); harmless one-liner, kept for safety against mixed-case fixture data.

## Test results

- `npx jest symbol-list.store.spec.ts chart-view-viewport.service.spec.ts utils.spec.ts --coverage=false` — **100/100 PASS**
- Full suite `npx jest --coverage=false` — **359 suites / 23,656 tests, all PASS**
- `npx tsc --noEmit -p tsconfig.app.json` — clean

## Pass sequence

```text
First pass complete — Standards clean (2 nits); Spec 6/6 ACs met, added missing direct helper unit coverage (3 cases); Thermo-nuclear 1 minor (zw:* prefix-match liveness — forward-compat judgement call) + 1 nit.
Second pass complete — union coverage re-checked: no leak paths to exclusive keys/write path/backend, failure degradation correct, 'ALL'-union equivalence verified (OPTIONS_ENABLED resolves on its own slice, unaffected). No new findings.
Convergence: PASS — converged at minor/nit; no third pass needed.
```
