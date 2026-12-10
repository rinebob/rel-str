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
**Last Updated:** 2026-12-08  

# Implementation Plan — BE: st-symbols zone-window status persistence

## Architecture overview

`stProcessSymbol` (the per-symbol Cloud Task worker) already loads daily/weekly/monthly cached bars for every enabled symbol on every run. After signal persistence, a warn-only step computes the weekly and monthly zone-window statuses from those bars and merge-writes them onto `st-symbols/{symbol}`. Status semantics mirror the zone-window indicators: sign of the most recent HTF bar's zoneV2, anchored to the chart timeframe's own last bar (weekly status keyed to the last daily bar, monthly to the last weekly bar).

## Boundary

BE owns: the status computation, the `st-symbols` write (with the prod-write guard), the `StSymbol`/`StSymbolProfile` field surface, and the dashboard-callables response mapping. NOT-scope: FE derivation of list membership, any `st-symbol-lists` doc, new collections, scheduler/trigger changes, and any UI surface for monthly or neutral statuses.

## Files

```
functions/src/st-cloud-function/indicator-computation.ts — modified: ZoneWindowStatus/ZoneWindowPoint types + latestHtfWindowStatus helper
functions/src/st-cloud-function/zone-window-status.ts    — NEW: computeZoneWindowStatuses + writeZoneWindowStatuses
functions/src/st-cloud-function/worker.ts                — modified: warn-only status step after signal persistence
functions/src/common/st-collections.ts                   — modified: StSymbol/StSymbolProfile zw fields
functions/src/st-cloud-function/dashboard-callables.ts   — modified: profile response mapping
functions/src/st-cloud-function/README.md                — modified: module + doc-shape rows
tests/functions/zone-window-status.test.ts               — NEW: node:test spec (10 cases)
```

## Modules

### 1. `indicator-computation.ts` — `latestHtfWindowStatus` (new)

```ts
type ZoneWindowStatus = 'long' | 'short' | 'neutral';
latestHtfWindowStatus(htfData: ZoneWindowPoint[], asOfDate: string): ZoneWindowStatus | null
```

Most recent HTF point with finite zoneV2 at or before `asOfDate`; `>0 → 'long'`, `<0 → 'short'`, `=0 → 'neutral'`; `null` when no qualifying point. Shares the alignment logic `generateHtfWindowData` uses so the status equals the rightmost chart dot.

### 2. `zone-window-status.ts` — compute + write (new)

`computeZoneWindowStatuses(dailyBars, weeklyBars, monthlyBars)` returns the weekly status (anchored on the last daily bar), the monthly status (anchored on the last weekly bar), and the source `barDate` for each. `writeZoneWindowStatuses(db, symbol, statuses)` merge-writes the five fields; the write function calls `assertProdWritesAllowed` when its dep isn't injected (#1855 invariant — no silent prod writes through `??` defaults).

### 3. `worker.ts` — status step (modified)

After signal persistence, inside its own try/catch: compute + write; on failure log `st_worker_zone_window_failed` and continue — a status write failure never fails the job.

## Contracts

`st-symbols/{symbol}` gains (merge-write — never replaces other fields):

```ts
weeklyZoneWindow?: 'long' | 'short' | 'neutral'
monthlyZoneWindow?: 'long' | 'short' | 'neutral'
weeklyZoneWindowBarDate?: string   // 'YYYY-MM-DD' of the HTF bar that produced the status
monthlyZoneWindowBarDate?: string
zoneWindowComputedAt?: string      // ISO timestamp of the worker run
```

`StSymbolProfile` (dashboard callables + FE `mapSymbolProfile`) exposes the same optional fields.

## Decisions

- Worker step vs new scheduled job — worker won: bars are already loaded; a separate job would re-fetch ~900 symbols' bars for a 2-pass computation.
- `st-symbols` merge-write vs `st-symbol-lists` docs — st-symbols won: list docs are per-user curated; a nightly auto-writer would fight edits and need user enumeration (`optionsEnabled` precedent).
- Warn-only vs fail-the-job — warn-only: an auxiliary field must never block signal processing.
- Monthly + neutral persisted but unsurfaced — one write now, zero re-deploy when a future Thread adds options.

## Sequence / phases

Single phase → one task: module + worker wiring + type surface + tests (implemented and verified before blueprinting — see "Status" note in Risks).

## Prior art / regression

- `optionsEnabled`/`optionsEnabledSyncedAt` stamping on `st-symbols` — field-shape precedent (#1862).
- `generateHtfWindowData` — status mapping and anchoring must stay indicator-identical.
- `assertProdWritesAllowed` guard pattern — every dep-seam-reachable writer (#1855).
- `tests/functions/*.test.ts` — node:test conventions.

## Verify relay

- `cd functions && npm run build` (typecheck + esbuild)
- `cd functions && npx tsx --test ../tests/functions/zone-window-status.test.ts` — 10/10

## Risks / open seams

- Fields are empty until the first post-deploy worker run — manual `stTriggerDaily` backfills (PRD rollout).
- A symbol not processed recently carries a stale status; `*BarDate` makes staleness inspectable but nothing renders it yet.
- `zoneV2 == 0` (neutral) is rare today; still written when it occurs.
