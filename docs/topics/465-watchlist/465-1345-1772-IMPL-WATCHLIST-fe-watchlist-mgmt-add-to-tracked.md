**Topic:** Watchlist management  
**Topic Slug:** watchlist-mgmt  
**Thread:** Add to Tracked  
**Thread Slug:** add-to-tracked  
**Issue:** #1772  
**Thread Parent:** #1345  
**Topic Parent:** #465  
**Domain:** WATCHLIST  
**Type:** IMPL  
**Status:** Draft  
**Created:** 2026-11-28  
**Last Updated:** 2026-11-28  

# Implementation Plan — FE: Add to Tracked

## Architecture overview

Three pieces of FE work:

1. **Enrollment sidecar in `SymbolListStore.toggleSymbolInList`** — the single seam every filing surface routes through. On an exclusive-list *add* (target non-null) to `PRIMARY`/`SECONDARY` for a symbol outside the tracked universe and not already pending, fire `relStrDbV2.promoteToTracked$(symbol)` after the membership write resolves successfully. `moveToList` returns `Observable<void>` so the write can't report success — map it to a `true` sentinel (the `deleteList` precedent) so the sidecar only fires on a real success. Failure paths: callable error or `{status:'rejected'}` → `DsToastService` snackbar (already injected); `accepted`/`already-pending`/`already-tracked` → silent + session marker.

2. **Session pending marker + "tracking" affordance** — `pendingPromotions: string[]` in store state; symbols promoted this session show a "tracking" state where the `new` badge would render (scanner row badge, chart-view NEW chip) instead of stale "new" while the universe cache catches up. Session-only by design — durable dedup/audit lives in the BE pending doc.

3. **Chart-view surface** — remove the `isTrackedSymbol` gate that hides `app-symbol-list-actions` for untracked symbols (chips render with zero memberships → the file-and-track gesture exists on chart-view), and delete the "Add to tracked" stub button + its snackbar handler + spec.

## Boundary

**This area covers:** `SymbolListStore` state + sidecar, the `CallableName` + `promoteToTracked$` service method, the pending-session marker and its badge affordance on scanner rows / chart-view pane rows, the chart-view chip-gate flip and stub removal, and the associated jest specs.

**NOT scope:** the callable itself + SA transport + pending doc + consumer gate (BE Blueprint); any change to `trackedSymbols` loading/freshness; badge derivation from the universe (unchanged); AVOID/HIDE scan suppression (explicitly deferred — chips are informative only); demote/undo; bulk enrollment.

**Cross-area handoff:** consumes the BE callable contract (`{symbol}` → `{status: 'accepted'|'already-pending'|'already-tracked'|'rejected', reason?}`). The `promotion` Firestore doc is not read by the FE — the session marker is the display truth in-session; the durable doc serves cross-session dedup on the BE side.

## Files

```
src/app/core/common/constants.ts                              — modified: CallableName += PROMOTE_TO_TRACKED
src/app/features/services/rel-str-db-v2.service.ts            — modified: promoteToTracked$ method
src/app/features/savant-trader/stores/symbol-list.store.ts    — modified: pendingPromotions state + sidecar in toggleSymbolInList + trackingSymbols computed
src/app/features/savant-trader/pages/chart-view/chart-view.component.ts   — modified: isTrackedSymbol gate flip + stub removal
src/app/features/savant-trader/pages/chart-view/chart-view.component.html — modified: stub button removed
src/app/features/savant-trader/components/chart-view-toolbar/chart-view-toolbar.component.html — modified: chips render for untracked
src/app/features/savant-trader/utils/scanner-rows.util.ts     — modified: row badge 'tracking' state for pending symbols
src/app/features/savant-trader/pages/scanner/scanner.component.ts — modified: pass pending set to row/badge pipeline
src/app/features/savant-trader/stores/symbol-list.store.spec.ts — modified: sidecar gate matrix specs
src/app/features/savant-trader/pages/scanner/scanner.component.spec.ts — modified: pending badge + sidecar routing specs
src/app/features/savant-trader/pages/chart-view/chart-view.component.spec.ts — modified: inverted chip-gate spec + stub cleanup
```

## Modules

### 1. `symbol-list.store.ts` — sidecar + pending state (modified)

```ts
// state += pendingPromotions: string[]
// in toggleSymbolInList (exclusive branch):
const target = inList ? null : listKey;
const shouldEnroll =
  target !== null &&
  (target === 'PRIMARY' || target === 'SECONDARY') &&
  !state.trackedSymbols().includes(symbol.toUpperCase()) &&
  !state.pendingPromotions().includes(symbol.toUpperCase());
enqueueWrite(
  () => listService.moveToList(symbol, target, state.exclusiveListKeys()).pipe(map(() => true)),
  `Failed to save ${symbol} to ${listKey}`,
).then((ok) => { if (ok && shouldEnroll) enroll(symbol); });
```

`enroll(symbol)`: patch pending list → `relStrDbV2.promoteToTracked$(symbol)` → on `accepted`/`already-pending`/`already-tracked` stay silent (marker stands); on `rejected` → drop marker + snackbar with reason; on transport error → drop marker + snackbar (`Failed to track {SYM}`). The marker removal on failure keeps a retry honest: the user can re-file.

`trackingSymbols` computed — `new Set(pendingPromotions)` for consumer badge use.

### 2. `rel-str-db-v2.service.ts` — `promoteToTracked$` (modified)

`httpsCallable<{symbol:string}, PromoteResult>(this.functions, CallableName.PROMOTE_TO_TRACKED)` — same wrapper shape as `getTrackedSymbols$` (Observable, error tap log). `PromoteResult = {status:'accepted'|'already-pending'|'already-tracked'|'rejected', reason?: string}` — FE-local type (thin contract, no shared module).

### 3. `chart-view.component.ts/.html` + `chart-view-toolbar` — chip unhide + stub removal (modified)

- `isTrackedSymbol` computed → chips shown for any loaded symbol (an untracked symbol just has no active chip state). The `[chips]`/`app-symbol-list-actions` binding gate flips to "symbol present".
- Delete `onAddToTracked` stub + the toolbar button + "coming soon" snackbar (lines ~295–298) and their spec entries.

### 4. `scanner-rows.util.ts` / `scanner.component.ts` — 'tracking' badge (modified)

Row badge becomes three-state: `tracked` (universe) → `tracking` (pending set, session) → `new`. The pending set flows from the store into `scanRunRows`'s options alongside `trackedNorm`. Chart-view pane rows render the pending marker instead of the NEW chip analogously.

## Contracts

- **`promoteToTracked` callable** (BE-owned; FE consumer): `{symbol:string}` → `{status:'accepted'|'already-pending'|'already-tracked'|'rejected', reason?:string}`.
- **`pendingPromotions`** — `string[]` uppercase-normalized symbols; session-scoped store state; `trackingSymbols` computed exposes `Set` for lookups.

## Decisions

- **Sidecar in `toggleSymbolInList`, not in each surface** — one seam covers scanner menu, chart-view chips, and every future surface; per ADR-011's deferred "list + track" store-method upgrade.
- **Sentinel-map for success detection** — `moveToList` is `Observable<void>`; `map(() => true)` distinguishes success from `enqueueWrite`'s undefined-on-failure (the `deleteList` precedent).
- **Session marker, not Firestore read** — the pending doc is BE-owned dedup; FE avoids a new read path for a ~1–2 min window. Accepted: badge stays stale-"new" across sessions until the universe refreshes.
- **Silent success** — the chip activation is already the visual feedback; snackbars only on failure (rapid triage shouldn't toast per row).

## Sequence / phases

- **Phase 1 (one task):** `CallableName` + `promoteToTracked$` + store sidecar + pending marker + "tracking" badge wiring + specs.
- **Phase 2 (one task):** chart-view chip unhide + stub removal + spec inversion.

No blocking edge on the BE Blueprint beyond the pinned callable contract — the FE ships against the documented response shape; live behavior activates when the callable deploys (unavailable → failure snackbar, no crash).

## Prior art / regression

- `symbol-list.store.spec.ts` — moveToList/exclusive-toggle spec patterns, serialized-write queue specs; extend with the gate matrix.
- `symbol-nav.feature.spec.ts` — chip→toggle routing specs on a second surface.
- `chart-view.component.spec.ts` line ~318 — the "untracked symbols show no filing chips" spec gets inverted.
- `scanner.component.spec.ts` — `toggleSymbolInList` routing specs (menu pick → store call); add pending-badge cases.
- **Regression floor:** tracked-symbol filing must remain byte-identical — no enroll call, no marker, same write path.

## Verify relay

- `npx jest src/app/features/savant-trader/stores/symbol-list.store.spec.ts`
- `npx jest src/app/features/savant-trader/pages/scanner`
- `npx jest src/app/features/savant-trader/pages/chart-view`
- `npx tsc` on touched files

## Risks / open seams

- **Session marker on a stale universe** — if SA finishes inside the session, the row still shows "tracking" (session set never re-reads the universe). Harmless; next load shows `tracked`. Optionally subtract pending∩tracked in the badge computed — cheap, include it.
- **Callable absent pre-deploy** — every filing of an untracked symbol would snackbar "Failed to track". Deploy order: callable first (inert until SA ships? — no: callable exists but SA endpoint may not — sync reject path handles 'endpoint unavailable' via PartnerHttpError mapping; snackbar copy stays honest).
- **Re-pick semantics** — toggling *off* a pending symbol's list then back on re-fires enroll only if the marker was cleared (accepted keeps marker → dedupes; rejected drops → retries) — spec both.
