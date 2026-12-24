**Topic:** Watchlist management  
**Topic Slug:** watchlist-mgmt  
**Thread:** ETF List  
**Thread Slug:** etf-list  
**Issue:** #2079  
**Thread Parent:** #2077  
**Topic Parent:** #465  
**Domain:** WATCHLIST  
**Type:** TEST  
**Status:** Complete  
**Created:** 2026-12-23  
**Last Updated:** 2026-12-24  

# Test Plan — FE: ETF List

## Scope

FE slice of Thread #2077 — `ETFS` def registration, `excludeFromActions` chip suppression, and the `rh-select-menu` 80vh height change. Covers the single FE phase.

## E2E User Journeys

- Seed doc exists → open `trading/chart-view` (or `trading/gallery`) → list dropdown shows 'ETFs' under 'My lists' after Monitor → select it → the symbol pane shows only ETFS members.
- Open any surface's list dropdown → the panel grows past 320px to fit its groups without an internal scrollbar (content < 80vh); 'ETFs' reachable without scrolling.
- Open a symbol row / signal detail for a symbol in ETFS → the chip row shows the usual system chips and **no** ETF chip.
- Seed doc absent → 'ETFs' does not appear in the dropdown (registry-driven, nothing hardcoded).

## Integration Tests

- `SymbolListStore.filterOptionGroups` with a catalog containing the ETFS def: 'My lists' group contains `{ value: 'ETFS', label: 'ETFs' }` ordered after MONITOR and before user lists; exclusive/triage group untouched; `NO_MEMBERSHIP` still tails 'Triage'.
- `symbolLists` computed: ETFS membership participates in the nonexclusive record (symbols appear under the 'ETFS' key) and does **not** affect `untriagedSymbols`.

## Unit Tests

- `symbol-list-defs`: `SYSTEM_LIST_KEYS.ETFS === 'ETFS'`; `systemListDef('ETFS')` returns `{ key:'ETFS', label:'ETFs', order:6, role:'nonexclusive', hidden:false, excludeFromActions:true }`; `ETFS` absent from `ALL_LEGACY_LIST_IDS`.
- `SymbolListActionsComponent.systemActionLists`: a def carrying `excludeFromActions: true` is excluded; MONITOR/PRIMARY etc. still included; a `hidden` def still excluded (existing behavior).
- `iconName` fallback untouched (ETFS never reaches the icon map — no `SYSTEM_LIST_ICONS` entry required).

## Test Seams

- Highest seam: store `filterOptionGroups` computed fed a synthetic `listCatalog` — no Firestore needed.
- Component seam: `SymbolListActionsComponent` with `listCatalog` input fixtures.
- The scss change is visual — manual verification only, no unit seam.

## Test data / fixtures

- ETFS def fixture: `{ key:'ETFS', label:'ETFs', order:6, role:'nonexclusive', hidden:false, excludeFromActions:true, symbols:['SPY','QQQ','XLK'], userId:'u1' }`.
- A MONITOR def and one user-list def (`order: 100`) for group-order assertions.

## Existing Test Coverage

- `symbol-list-actions.component.spec.ts` — chip-row filtering specs to extend.
- `symbol-list.store.spec.ts` — catalog/group specs (zone-window and option-group composition prior art).
- `shared/st-collections.spec.ts` — constant-pinning precedent if defs get a pinned-keys spec.

## Edge Cases

- ETFS def `hidden: true` → option disappears but membership still computes (same semantics as hidden user lists).
- Empty ETFS doc (`symbols: []`) → option renders, filters to empty view — consistent with other lists.
- `meta` absent on the doc → readers unaffected (optional field).
- Dropdown content exceeding 80vh → internal scroll engages (accepted overflow path).

## Verify relay

- `npx jest symbol-list-actions symbol-list.store --coverage=false`
- `npm start` → manual: dropdown height + 'ETFs' option after the BE seed runs.
