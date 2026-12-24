**Topic:** Watchlist management  
**Topic Slug:** watchlist-mgmt  
**Thread:** ETF List  
**Thread Slug:** etf-list  
**Issue:** #2079  
**Thread Parent:** #2077  
**Topic Parent:** #465  
**Domain:** WATCHLIST  
**Type:** IMPL  
**Status:** Complete  
**Created:** 2026-12-23  
**Last Updated:** 2026-12-24  

# Implementation Plan — FE: ETF List

## Architecture overview

`ETFS` is a registry-modeled system symbol list — no store or service code paths change. The FE work is three small edits: (1) register the def (`SYSTEM_LIST_KEYS.ETFS` + `SYSTEM_LIST_DEFS`) so the seed-materialized doc carries canonical metadata and `filterOptionGroups` renders 'ETFs' under 'My lists' after MONITOR; (2) add `excludeFromActions`/`meta` optional fields to `SymbolListDef` and honor the flag in the chip-row filter; (3) swap the shared `rh-select-menu` panel's fixed `320px` cap for a viewport-bound `80vh` so dropdowns grow with content.

## Boundary

Covers: `symbol-list-defs.ts`, `symbol-list-actions.component.ts` (+ spec), `rh-select-menu.component.scss`, and any spec asserting `filterOptionGroups` group composition.

NOT scope: the seed script or doc write (BE area); any store/service logic — `watchLists$`, `catalog`, `byRole`, membership/untriaged math all work unchanged; a tag grouping/filter UI; a leveraged/inverse list; list-management CRUD; a chip icon for ETFS (suppressed — never reaches `SYSTEM_LIST_ICONS`).

## Files

```
src/app/features/savant-trader/common/symbol-list-defs.ts                 — modified: SymbolListDef gains excludeFromActions + meta; SYSTEM_LIST_KEYS.ETFS; SYSTEM_LIST_DEFS entry
src/app/features/savant-trader/components/symbol-list-actions/symbol-list-actions.component.ts — modified: systemActionLists filters excludeFromActions
src/app/features/savant-trader/components/rh-select-menu/rh-select-menu.component.scss — modified: 320px → 80vh cap
src/app/features/savant-trader/components/symbol-list-actions/symbol-list-actions.component.spec.ts — spec: ETFS def suppressed, others intact
src/app/features/savant-trader/stores/symbol-list.store.spec.ts           — spec: ETFS def renders under 'My lists' after MONITOR (if catalog specs exist for group order)
```

## Modules

### 1. `src/app/features/savant-trader/common/symbol-list-defs.ts` — modified

- `SymbolListDef` gains `excludeFromActions?: boolean` — suppresses the system-set toggle chip; independent of `hidden` (dropdown visibility only).
- `SymbolListDef` gains `meta?: Record<string, { tags: string[] }>` — per-symbol tag map; declared for the writer's typecheck, consumed by no FE reader today.
- `SYSTEM_LIST_KEYS` gains `ETFS: 'ETFS'`.
- `SYSTEM_LIST_DEFS` gains `{ key: SYSTEM_LIST_KEYS.ETFS, label: 'ETFs', order: 6, role: 'nonexclusive', hidden: false, excludeFromActions: true }` — note the current `Pick<>` type on SYSTEM_LIST_DEFS must include `excludeFromActions`.
- `ALL_LEGACY_LIST_IDS` unchanged (ETFS has no legacy name).

### 2. `src/app/features/savant-trader/components/symbol-list-actions/symbol-list-actions.component.ts` — modified

`systemActionLists` filter gains `&& !list.excludeFromActions` alongside the existing `order < USER_LIST_ORDER_START && !list.hidden`. One-line change.

### 3. `src/app/features/savant-trader/components/rh-select-menu/rh-select-menu.component.scss` — modified

`.rh-select-menu-panel`: `max-height: 320px` → `max-height: 80vh`. `overflow-y: auto` stays — it only engages when content exceeds 80% of viewport height.

## Contracts

The doc the BE seed writes (shared surface between areas):

```ts
// st-symbol-lists/{userId}_ETFS
{
  key: 'ETFS',
  label: 'ETFs',
  order: 6,
  role: 'nonexclusive',
  hidden: false,
  excludeFromActions: true,
  symbols: string[],            // normalized (trim + uppercase, deduped)
  meta: { [SYM: string]: { tags: string[] } },  // [groupTag, ...specificTags]
  userId: string,
  createdAt: Timestamp,
  updatedAt: Timestamp,
}
```

`role: 'nonexclusive'` is the load-bearing field — it places the option under 'My lists', exempts it from exclusiveListKeys/untriaged math, and means `moveToList` never strips it.

## Decisions

- Registry system list over a `st-config` singleton (the OPTIONS_ENABLED shape) — rejected early: the user wants a real list (membership semantics), just minus the maintenance UI.
- `excludeFromActions` flag over `hidden` — `hidden` also removes the option from filter dropdowns, which is the opposite of the goal.
- `80vh` bound over unbounded — keeps the panel on-screen when user lists grow; scroll only engages past the viewport bound.
- No store edits — the catalog is fully registry-driven; a doc + registered def is sufficient.

## Sequence / phases

- **P1** (single phase — all independent, trivially small): defs registration → chip filter → scss cap → specs.

No cross-area blockers. The BE seed can run before or after FE ships — the option only renders once the doc exists; the def registration alone is inert without the doc.

## Prior art / regression

- `SYSTEM_LIST_DEFS` MONITOR entry — the nonexclusive system-list precedent.
- `symbol-list-actions.component.spec.ts` — existing chip-row specs to extend.
- `symbol-list.store.spec.ts` — catalog/`filterOptionGroups` specs.
- Regression: every existing system chip must still render; dropdown behavior on other surfaces unchanged apart from the height cap.

## Verify relay

- `npx jest symbol-list-actions symbol-list.store --coverage=false`
- Manual: `npm start` → any list dropdown → panel grows past 320px without scroll (if content exceeds 320px but fits 80vh); 'ETFs' appears under 'My lists' once the seed doc exists.

## Risks / open seams

- `meta` is dead weight until the grouping UI ships — accepted (user decision, prevents a backfill).
- An 80vh panel anchored near the viewport bottom can still clip downward (same failure mode as today's 320px) — acceptable; a flip-up placement is out of scope.
- Spec coverage for `filterOptionGroups` ordering depends on existing store spec scaffolding — if none asserts group order, add one focused spec rather than rebuilding.
