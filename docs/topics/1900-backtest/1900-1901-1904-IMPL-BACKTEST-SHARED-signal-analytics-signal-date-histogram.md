**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Historical Signal Date Histogram  
**Thread Slug:** signal-date-histogram  
**Issue:** #1904  
**Thread Parent:** #1901  
**Topic Parent:** #1900  
**Domain:** BACKTEST  
**Type:** IMPL  
**Status:** Complete  
**Created:** 2026-12-09  
**Last Updated:** 2026-12-09  

# Implementation Plan — SHARED: Signal Date Histogram

## Architecture overview

The artifact contract and the pure aggregation logic. Two modules in root `shared/`:

1. **`signal-histogram-artifact`** — the TypeScript contract for the committed JSON asset the BE generator writes and the FE store reads. Versioned so a stale asset can't silently mis-parse.
2. **`signal-histogram-aggregate`** — pure, framework-free re-aggregation: `(signal rows, symbol attrs, filter set) → per-date {longs, shorts, symbolsByDir}` buckets. Lives here rather than in the FE store so it is jest-testable without Angular and cannot drift from the contract it consumes.

## Boundary

Covers: the artifact type shape, filter types, the aggregation function, and its unit spec.

NOT-scope: no Firestore access (BE's job), no rendering (FE's job), no Angular imports — `shared/` must stay compilable from both `functions/` (tsx, node) and `src/` (Angular). Cross-area handoffs: BE writes objects satisfying `SignalHistogramArtifact`; FE store calls `aggregateSignalRows`.

## Files

```
shared/signal-histogram-artifact.ts        — NEW: contract types + version const + UNCLASSIFIED sentinel
shared/signal-histogram-aggregate.ts       — NEW: pure filter + per-date aggregation
shared/signal-histogram-aggregate.spec.ts  — NEW: spec coverage
```

## Modules

### 1. `shared/signal-histogram-artifact.ts` — artifact contract (new)

```ts
export const SIGNAL_HISTOGRAM_ARTIFACT_VERSION = 1;
export const UNCLASSIFIED = 'unclassified';

export type SignalHistogramDirection = 'long' | 'short';

/** One emitted daily signal — deduped per (symbol, date, direction)
 *  across the merged V1+V2 family. */
export interface SignalHistogramRow {
  /** symbol */
  s: string;
  /** barDate YYYY-MM-DD */
  d: string;
  dir: SignalHistogramDirection;
}

/** Per-symbol attribute table — the filter dimensions. */
export interface SignalHistogramSymbolAttrs {
  sector: string;          // UNCLASSIFIED when absent
  industry: string;        // UNCLASSIFIED when absent
  marketCapTier: string;   // UNCLASSIFIED when absent (most ETFs)
  lists: string[];         // e.g. ['PRIMARY'], ['SECONDARY'], [] — universe membership tags
}

export interface SignalHistogramArtifact {
  version: number;                        // SIGNAL_HISTOGRAM_ARTIFACT_VERSION
  generatedAt: string;                    // ISO timestamp of the generator run
  universe: {
    primary: number;                      // PRIMARY list size at generation
    secondary: number;
    optionsEnabled: number;
    resolved: number;                     // symbols actually scanned (post ∩ symbol-data)
  };
  symbols: Record<string, SignalHistogramSymbolAttrs>;
  signals: SignalHistogramRow[];          // sorted by (d, s)
}
```

Field names `s`/`d` are deliberately short — ~25–30k rows × shorter keys keeps the committed asset near ~1 MB.

### 2. `shared/signal-histogram-aggregate.ts` — re-aggregation (new)

```ts
export interface SignalHistogramFilter {
  sectors?: ReadonlySet<string>;        // absent/empty = no constraint
  industries?: ReadonlySet<string>;
  marketCapTiers?: ReadonlySet<string>;
  lists?: ReadonlySet<string>;          // matches ANY of symbol's membership tags
}

export interface SignalHistogramBucket {
  date: string;
  longs: number;
  shorts: number;
  longSymbols: string[];   // sorted, for drill-down
  shortSymbols: string[];
}

export function aggregateSignalRows(
  signals: readonly SignalHistogramRow[],
  symbols: Readonly<Record<string, SignalHistogramSymbolAttrs>>,
  filter: SignalHistogramFilter,
): SignalHistogramBucket[]
```

- Distinct-symbol semantics are enforced by BE dedupe; aggregation still dedupes defensively per (date, dir, symbol) — a symbol counted twice would corrupt every US.
- Buckets emitted only for dates with ≥1 qualifying signal; the FE derives the full category axis itself.
- Unknown symbol in `signals` (attr table miss) → bucketed under `UNCLASSIFIED` attrs, not dropped.

## Contracts

This IS the contract — the entire BE↔FE seam. The BE generator's output must `satisfies SignalHistogramArtifact` at write time; the FE store validates `version === SIGNAL_HISTOGRAM_ARTIFACT_VERSION` on load and refuses mismatched assets with a visible error (prevents silent mis-reads of a stale committed file).

## Decisions

- **Rows + attr table, not precomputed buckets** — filters are interactive; any dimension combination must re-aggregate client-side (rejected: per-bucket precompute — rigid, combinatorial blowup on cross-filters).
- **Aggregation in shared, not the FE store** — pure function, jestable without TestBed; store becomes a thin signal wrapper (rejected: aggregation inside the store — untestable without Angular scaffolding).
- **Short row keys `s`/`d`/`dir`** — asset size (rejected: long names — ~200KB fatter for zero readability gain in a machine-written file).

## Sequence / phases

- Phase 1 (single task): contract types + `aggregateSignalRows` + spec. No dependencies; BE and FE both consume this — **blocks both areas**.

## Prior art / regression

- `shared/st-signal-detect.ts` — `ZoneSignalDirection` type the row `dir` mirrors.
- `shared/analysis-dataset-contracts.ts` — precedent for a shared data-contract module consumed by both sides.
- `shared/analysis-csv.spec.ts` — spec style for pure shared utils.

## Verify relay

```powershell
npx jest shared/signal-histogram-aggregate.spec.ts
```

## Risks / open seams

- Attr table keyed by symbol assumes sector/industry/capTier are stable per generation — true; they're joined at generation time, so filter changes never need a backend round-trip.
- `lists[]` tags are the generator's universe-resolution output, not live list membership — documented in the contract so FE never promises "current PRIMARY" semantics after lists change.
