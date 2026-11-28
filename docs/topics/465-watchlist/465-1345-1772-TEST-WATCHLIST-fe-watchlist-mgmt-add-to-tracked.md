**Topic:** Watchlist management  
**Topic Slug:** watchlist-mgmt  
**Thread:** Add to Tracked  
**Thread Slug:** add-to-tracked  
**Issue:** #1772  
**Thread Parent:** #1345  
**Topic Parent:** #465  
**Domain:** WATCHLIST  
**Type:** TEST  
**Status:** Draft  
**Created:** 2026-11-28  
**Last Updated:** 2026-11-28  

# Test Plan — FE: Add to Tracked

## Scope

FE Blueprint: `toggleSymbolInList` enrollment sidecar + `promoteToTracked$` service method + session pending marker + "tracking" badge state + chart-view chip unhide + stub removal. Two tasks (store sidecar + badge, chart-view surface).

## E2E User Journeys

- Scanner → row menu → file untracked symbol to PRIMARY → chip activates immediately; row badge reads "tracking" in-session; no snackbar; re-filing does not re-call.
- Chart-view on an untracked symbol (scanner click-through or `?symbol=` deep-link) → filing chips visible → file to SECONDARY → enrollment fires identically; "Add to tracked" button gone.
- Filing to NEUTRAL/AVOID/HIDE → chip only, no enrollment, no badge change.

## Integration Tests

- **Page → store:** scanner `listPick` → `toggleSymbolInList` → `moveToList` + conditional `promoteToTracked$` (existing routing specs extended — `scanner.component.spec.ts`, `symbol-nav.feature.spec.ts`).
- **Store → service:** `promoteToTracked$` invoked with the uppercase-normalized symbol; response drives marker add/remove + snackbar (mock `RelStrDbV2Service`).
- **Component → computed:** row badge three-state via `scanRunRows` options (trackedNorm + pending set inputs).

## Unit Tests

**Sidecar gate matrix** (`symbol-list.store.spec.ts` — the core deliverable):

| Filing | Tracked? | Pending? | `promoteToTracked$` called? |
|---|---|---|---|
| add → PRIMARY | no | no | yes |
| add → SECONDARY | no | no | yes |
| add → NEUTRAL/AVOID/HIDE/NEW/MONITOR/user | no | no | no |
| add → PRIMARY | yes (universe) | — | no |
| add → PRIMARY | no | yes | no |
| re-pick current (un-assign) | no | — | no |
| un-assign then re-file | no | rejected-dropped | yes (retry) |

- **Ordering:** enroll fires only after `moveToList` resolves — a failing list write (moveToList throws) never calls the callable.
- **Marker lifecycle:** `accepted`/`already-pending`/`already-tracked` → marker retained; `rejected`/`error` → marker dropped + snackbar.
- **Badge computed:** `tracked` wins over `tracking` (pending∩tracked subtracts — SA finished mid-session); `tracking` wins over `new`.
- **Chart-view:** chips render when `activeSymbol` is untracked (inverted #318 spec); stub button absent from DOM.
- **`promoteToTracked$` service spec:** callable name pin (`promoteToTracked`), request `{symbol}`, response passthrough + error tap.

## Test Seams

- Highest: `toggleSymbolInList` on the real `SymbolListStore` with `SymbolListService`/`RelStrDbV2Service` mocked — the gate matrix runs against the store's public API (existing spec-file convention: `listService.moveToList: jest.Mock`).
- Service at `httpsCallable` mock (existing `rel-str-db-v2` spec convention).
- Components at mocked-store boundary (existing `symbolListsMock` pattern).

## Test data / fixtures

- Symbols: `AAPL`/`MSFT` (tracked universe fixture, `['AAPL','MSFT']` per existing specs), `ZZZT` (untracked promote target).
- Lists: the six system keys + `WISHLIST-42` user list (existing spec's unknown/nonexclusive fixture).

## Existing Test Coverage

- `symbol-list.store.spec.ts` — exclusive/nonexclusive routing, serialized queue, unknown-key refusal — extended, not rewritten.
- `scanner.component.spec.ts` / `scanner.component.filter.spec.ts` — pick routing + universe filter.
- `chart-view.component.spec.ts` — `trackedSymbols` mocked store + chips assertions (line ~318 invert).
- `symbol-nav.feature.spec.ts` — second-surface chip routing.

## Edge Cases

- Tracked-universe `status:'error'` → `trackedSymbols` empty → filings look untracked → enroll would fire for genuinely-tracked symbols: SA-side idempotency absorbs it; spec the behavior as "enroll fires (defensible)" so it's pinned, not accidental.
- Rapid same-symbol filings (queue serialization) → one enroll call.
- `promoteToTracked$` unresolved on unmount → `takeUntilDestroyed` consistency with existing callable pipes.

## Verify relay

- `npx jest src/app/features/savant-trader/stores/symbol-list.store.spec.ts`
- `npx jest src/app/features/savant-trader/pages/scanner`
- `npx jest src/app/features/savant-trader/pages/chart-view`
- `npx tsc` scoped
