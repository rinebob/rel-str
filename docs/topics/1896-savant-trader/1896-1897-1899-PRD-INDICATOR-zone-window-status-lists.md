**Topic:** Zone window status tracker  
**Topic Slug:** zone-window-status  
**Thread:** Persisted zw status + dropdown lists  
**Thread Slug:** zw-status-lists  
**Issue:** #1899  
**Thread Parent:** #1897  
**Topic Parent:** #1896  
**Domain:** SAVANT-TRADER  
**Type:** PRD  
**Status:** Approved  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# PRD: Weekly zone-window status as selectable symbol lists

## Problem Statement

The zone-window indicators tell a trader whether a symbol's higher-timeframe "long window" or "short window" is open — but only one symbol at a time, on a chart. There is no way to answer "which symbols in my tracked universe currently have the weekly zone window open long?" The status exists only as an on-demand chart computation and is never persisted, so it can't feed any list, filter, or screen.

For a trader reviewing a nightly universe of ~900 symbols, this forces symbol-by-symbol chart inspection to find regime-aligned setups.

## Solution

Persist each symbol's latest weekly (and monthly) zone-window status onto its `st-symbols` document during the nightly worker run, then surface it in the shared list-picker dropdown as two derived, non-exclusive lists:

- **Zone window (W) → Long window open** (`zw:w-long`)
- **Zone window (W) → Short window open** (`zw:w-short`)

Because the lists are derived — computed from the same per-symbol fields the app already reads — they appear on every surface that uses the shared list-picker (chart-view, signal-review, galleries, symbol-nav) with no per-surface wiring, and they never interfere with triage lists.

Monthly and neutral statuses are persisted on the symbol document (cheap, future-proof) but get no dropdown options in this Thread.

## System Context

```mermaid
flowchart LR
    SDS[SDS nightly sequence] --> NC[st-nightly consumer]
    NC --> W[stProcessSymbol worker]
    BARS[(symbol-data bars)] --> W
    W -->|"merge-write weeklyZoneWindow / monthlyZoneWindow (+barDate, computedAt)"| SS[(st-symbols)]
    SS -->|"getAllSymbols → mapSymbolProfile"| SLP[SymbolListStore profiles]
    SLP -->|"derive zw:* membership"| FOG[filterOptionGroups]
    FOG --> LP[rh-select-menu list picker]
    LP --> SURF[chart-view · signal-review · galleries · symbol-nav]
```

## User Stories

### US-1 — Filter universe by weekly long window

As a trader screening for HTF-aligned long setups, I want to filter the symbol list to only symbols whose weekly zone window is open long, so that I can focus review time on regime-aligned candidates.

*Acceptance criteria:*
- The list-picker shows a "Zone window (W)" group containing "Long window open".
- Selecting it restricts the visible symbols to those whose `weeklyZoneWindow` is `long`.
- The same option appears on every surface using the shared list-picker.

### US-2 — Filter universe by weekly short window

As a trader screening for short setups, I want the equivalent filter for symbols whose weekly zone window is open short.

*Acceptance criteria:*
- "Zone window (W) → Short window open" restricts to symbols whose `weeklyZoneWindow` is `short`.

### US-3 — Status refreshes with each worker run

As a trader, I want the status to reflect the most recent ST worker run — nightly, plus an immediate manual run after deploy — so the lists stay current without a separate sync job.

*Acceptance criteria:*
- Each `stProcessSymbol` run recomputes and merge-writes the status fields, including on no-signal nights.
- A manual `stTriggerDaily` run backfills all enabled symbols without waiting for the scheduled run.

### US-4 — Non-exclusive membership

As a trader, I want zone-window membership to be orthogonal to my triage lists, so that a symbol can be in PRIMARY *and* in a zone-window list, and zone-window membership never rescues a symbol from "Not triaged".

*Acceptance criteria:*
- `zw:*` keys never appear in exclusive-list math; `NO_MEMBERSHIP` semantics are unchanged.
- A symbol can simultaneously belong to any real list and a `zw:*` list.

### US-5 — Symbols without a status are simply absent

As a trader, when a symbol has no computed status yet (not yet processed, or no finite zoneV2), I want it to appear in neither zone-window list rather than in a misleading bucket.

*Acceptance criteria:*
- Symbols with absent or uncomputed status fields match neither `zw:w-long` nor `zw:w-short`.
- Before the first post-deploy worker run, both lists are empty — no errors, no fake "neutral" bucket.

### US-6 — Saved zw filters never silently reset

As a trader, if I leave a zone-window list selected and come back later, I want that selection to survive — the derived lists can't be deleted like a user list, so the filter must never fall back to "show everything".

*Acceptance criteria:*
- A persisted `zw:*` filter value passes the live-list check on every subsequent session.

## Implementation Decisions

### Architecture

- Status is computed inside the existing per-symbol worker (`stProcessSymbol`) — the D/W/M cached bars are already loaded for the strategy, so persistence costs two `computeStZoneV2` passes and one merge-write per symbol per run.
- Status semantics mirror the zone-window indicators exactly: sign of the most recent HTF bar's zoneV2, anchored to the chart timeframe's own last bar — weekly status keyed to the last daily bar, monthly to the last weekly bar. A status failure is warn-only (`st_worker_zone_window_failed` log) and never fails the job.

### Firestore Persistence

- Fields merge-written onto `st-symbols/{symbol}`: `weeklyZoneWindow`, `monthlyZoneWindow` (`'long' | 'short' | 'neutral'`), `weeklyZoneWindowBarDate`, `monthlyZoneWindowBarDate`, `zoneWindowComputedAt`.
- Same pattern as the `optionsEnabled` field; the write function carries the `assertProdWritesAllowed` guard (#1855).
- Rejected: writing `st-symbol-lists` docs — those are per-user curated lists; a nightly auto-writer would fight user edits and require enumerating users.

### Frontend derivation

- Filter keys use a `zw:` prefix — a colon can never collide with user list slugs (same trick as `scan:{recipeId}` keys, #1232/#1256).
- Membership is derived in the store's `symbolLists` computed from session-cached symbol profiles — no new fetch, no persisted list docs. `loadSymbolLists` kicks the existing one-shot profiles load.
- The store emits a "Zone window (W)" option group appended after Triage/My lists; option specs live in a single `ZONE_WINDOW_FILTERS` constant that drives both membership and grouping.
- `zw:*` keys are always "live" for stored-filter validation, and the chart-view 'ALL' union excludes them so statused-but-unlisted symbols don't leak in.

### Rollout

- Deploy `functions`, then a manual `stTriggerDaily` run backfills all enabled symbols; the nightly worker keeps the fields fresh each run.
- Frontend is safe to ship in either order — before the backfill, both lists render and simply contain no symbols.

## Testing Decisions

### Backend

- `tests/functions/zone-window-status.test.ts` (node:test, prior art: other `tests/functions/*.test.ts` files) — covers status mapping (long/short/neutral, missing/degenerate zoneV2), timeframe anchoring, merge-write payload shape, and the prod-write guard rejecting an unguarded environment. Write deps are injected stubs — the test never touches Firestore.

### Frontend

- `symbol-list.store.spec.ts` — derived membership correctness, option-group composition, non-exclusivity (`untriagedSymbols` unaffected), stored-filter survival.
- `chart-view-viewport.service.spec.ts` — 'ALL' union excludes `zw:*` keys; a `zw:*` source resolves without being masked to ALL.
- Tests assert external behavior (memberships, option groups, filter values) — not internals.

## Out of Scope

- **Monthly and neutral dropdown options** — the statuses are persisted on `st-symbols` but deliberately unsurfaced; adding options later is a constant change, not a schema change.
- Per-symbol zone-window badges/columns (signal-review, galleries), scan-recipe inputs, or any other surface beyond the list-picker.
- Intraday status freshness — the status is always "as of the last worker run".
- Persisted `st-symbol-lists` docs for the zw lists — they are derived, not curated.

## Technical Context

- Status freshness is bounded by the last ST worker run (nightly schedule; manual runs on demand). A symbol whose last processed run predates a regime change carries the older status until its next run.
- The feature requires a `functions` deploy before any status fields exist; until the first post-deploy run completes, both lists are empty.
- `barDate` fields are recorded so staleness is inspectable in the console, but nothing in the UI renders them yet.

## Further Notes

### Existing patterns reused

- `scan:{recipeId}` virtual filter keys (#1232/#1256) — precedent for non-registry keys in the shared filter space.
- `optionsEnabled` on `st-symbols` — precedent for a backend-synced per-symbol flag the FE reads via `getAllSymbols` → `mapSymbolProfile`.
- `generateHtfWindowData` in the indicator computation — the status mapping (`zoneV2 > 0 → long`, `< 0 → short`, `= 0 → neutral`) and anchoring semantics are intentionally identical so the list matches the rightmost indicator dot.
