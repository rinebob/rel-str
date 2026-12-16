**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Signal-Type Filtering  
**Thread Slug:** signal-type-filter  
**Issue:** #1972  
**Thread Parent:** #1969  
**Topic Parent:** #1900  
**Domain:** BACKTEST  
**Type:** IMPL  
**Status:** Complete  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-16  

# Implementation Plan — SHARED: Signal-Type Filtering

## Architecture overview

Artifact v2 adds a signal-type dimension end-to-end. `SignalHistogramRow`
gains `t: string[]` — the canonical type ids that co-fired on that row's
(symbol, date, direction). The artifact gains a `signalTypes` registry
table (`{id, label}[]`) so consumers render friendly names without their
own vocabulary. `SignalHistogramFilter` gains `signalTypes` — a row-level
predicate (`row.t ∩ selected ≠ ∅`) applied before the symbol-attr lookup
in both aggregates. Version bumps to 2; the FE's existing version guard
rejects the committed v1 asset until the BE regen ships.

## Boundary

- **Covers:** `shared/signal-histogram-artifact.ts` (contract v2: row `t`
  field, `signalTypes` table, registry const, version bump),
  `shared/signal-histogram-aggregate.ts` (`signalTypes` filter dim in
  `SignalHistogramFilter` + `passes`), plus their specs.
- **NOT:** generator changes (BE area), store/component changes (FE area),
  deriving type ids from emitted `signalType` strings (BE does that at
  emit time — shared only defines the id *vocabulary*), artifact
  regeneration (BE).
- **Cross-area handoffs:** BE consumes `SIGNAL_HISTOGRAM_TYPES` +
  `signalTypeId()` + `SignalHistogramTypeId`; FE consumes
  `artifact.signalTypes` + the widened `SignalHistogramFilter`.

## Files

```
shared/signal-histogram-artifact.ts       — modified: v2 contract — row.t,
                                            signalTypes table, id registry,
                                            version 2
shared/signal-histogram-artifact.spec.ts  — NEW: registry/id-derivation specs
shared/signal-histogram-aggregate.ts      — modified: SignalHistogramFilter.signalTypes
                                            + passes() row-level clause
shared/signal-histogram-aggregate.spec.ts — modified: type-filter specs
```

## Modules

### 1. `shared/signal-histogram-artifact.ts` — `SignalHistogramRow` + registry (modified)

```ts
export const SIGNAL_HISTOGRAM_ARTIFACT_VERSION = 2;

/** Canonical type ids — the emitted signalType minus direction. */
export type SignalHistogramTypeId = string;

/** Registry entry — id is contract, label is display. */
export interface SignalHistogramTypeEntry {
  id: string;
  label: string;
}

/** Registered types — the generator snapshots this into the artifact;
 *  new families append entries (trigger bands, trend strength, 2D_*). */
export const SIGNAL_HISTOGRAM_TYPES: SignalHistogramTypeEntry[] = [
  { id: 'D_ST_TREND_RIDER_V1', label: 'Trend Rider V1' },
  { id: 'D_ST_TREND_RIDER_V2', label: 'Trend Rider V2' },
];

export interface SignalHistogramRow {
  s: string;
  d: string;
  dir: SignalHistogramDirection;
  /** sorted type ids that fired this (s,d,dir) — ≥1 entry */
  t: string[];
}

export interface SignalHistogramArtifact {
  version: number;
  generatedAt: string;
  universe: { ... };
  /** registry snapshot the FE dropdown renders */
  signalTypes: SignalHistogramTypeEntry[];
  symbols: Record<string, SignalHistogramSymbolAttrs>;
  signals: SignalHistogramRow[];
}
```

### 2. `shared/signal-histogram-artifact.ts` — `signalTypeId()` (new)

```ts
/** Canonical id for an emitted signalType — strips the direction suffix
 *  the row's `dir` field already carries (TR family emits `..._{LONG|SHORT}`). */
export function signalTypeId(signalType: string): string;
```

Strips a trailing `_LONG`/`_SHORT` only. Non-TR families that embed
direction mid-string (e.g. `TRIGGER_BANDS_LONG_PULLBACK`) must register
explicit ids rather than rely on the strip — documented in the const
comment; the helper is the TR-family default, not a universal parser.

### 3. `shared/signal-histogram-aggregate.ts` — `SignalHistogramFilter` + `passes` (modified)

```ts
export interface SignalHistogramFilter {
  sectors?: ReadonlySet<string>;
  industries?: ReadonlySet<string>;
  marketCapTiers?: ReadonlySet<string>;
  lists?: ReadonlySet<string>;
  /** matches when row.t contains ANY member (OR-within-selection);
   *  undefined/empty = no type filter */
  signalTypes?: ReadonlySet<string>;
}
```

`passes` gains a row-level clause — `filter.signalTypes` non-empty ⇒
`row.t.some(id => filter.signalTypes.has(id))`. The check runs **before**
`attrsFor` (row field lookup is cheaper than the symbol-attr resolve) —
signature changes to `passes(row, attrs, filter)` or the row check
inlines in each aggregate loop before the `passes` call; pick whichever
keeps the existing structure cleanest. Applies identically in
`aggregateSignalRows` and `aggregateSignalRowsByMember`.

## Contracts

- **Artifact v2** (`SignalHistogramArtifact`): new `signalTypes` table,
  `version: 2`, rows carry `t`. BE writes it; FE validates `version === 2`
  through the existing guard. Old v1 assets are rejected — no back-compat.
- **`SignalHistogramFilter.signalTypes`**: widened contract — existing
  callers pass the same object plus the optional key; undefined is a no-op.

## Decisions

- Merged row + `t: string[]` **over** per-type rows — keeps ~75k rows,
  preserves "one emitted daily signal per (s,d,dir)", co-fire survives.
- `t` as id array **over** bitmask — unlimited future types, JSON-native,
  readable; the array costs ~8 bytes/row vs a packed int's opacity.
- Registry snapshot inside the artifact **over** FE importing the shared
  const — the dropdown renders what the *data* declares; a stale asset can
  never show options its rows don't contain.
- `signalTypeId` strips a **suffix only** — direction is a row field, not
  part of the type key; mid-string-direction families register explicitly.
- Type is **not** added to `SignalHistogramStackDim` — filter-only per PRD.

## Sequence / phases

- Phase 1: v2 contract + registry + `signalTypeId` + version bump.
- Phase 2: `SignalHistogramFilter.signalTypes` + `passes` + both aggregates.
- No cross-area blockers inside SHARED; BE and FE both block on this task.

## Prior art / regression

- `SignalHistogramFilter`/`passes` pattern already implements
  OR-within/AND-across — the new dim must behave identically (undefined =
  no-op).
- `UNCLASSIFIED` does **not** apply — every row has `t` by construction;
  no "untyped" bucket.
- `aggregateSignalRowsByMember` multi-valued-attr semantics for `lists`
  must stay unchanged — type affects row eligibility, not member mapping.
- Spec style: existing `signal-histogram-aggregate.spec.ts` table-driven
  cases; extend don't rewrite.

## Verify relay

```
npx jest shared/signal-histogram-artifact.spec.ts shared/signal-histogram-aggregate.spec.ts
npx tsc --noEmit
```

## Risks / open seams

- v1→v2 has no migration: the committed asset is rebuilt wholesale by the
  BE task; if FE ships before regen, the sandbox shows the version-guard
  error — ship order is SHARED → BE(+asset) → FE in one train.
- `t` naming is terse for asset size, consistent with `s`/`d`/`dir`.
