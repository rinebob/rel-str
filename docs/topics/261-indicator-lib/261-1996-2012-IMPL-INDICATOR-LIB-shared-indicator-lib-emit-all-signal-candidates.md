**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Persist All Signal Candidates  
**Thread Slug:** emit-all-signal-candidates  
**Issue:** #2012  
**Thread Parent:** #1996  
**Topic Parent:** #261  
**Domain:** SHARED  
**Type:** IMPL  
**Status:** Complete  
**Created:** 2026-12-16  
**Last Updated:** 2026-12-16  

# Implementation Plan — SHARED: IBS algorithm-version constant

## Architecture overview
Adds a single exported constant to `shared/st-ibs.ts` — `IBS_ALGO_VERSION` — the
version the BE stamps on every `st-signals` doc next to `indicators.ibs`. The
constant lives beside `computeIbs` because it versions *the IBS algorithm*, not
the doc schema: when the IBS computation changes, bumping this one export marks
new docs so downstream readers can tell which `ibs` values are comparable.
`partitionByIbs` is untouched — suppression stays a display classification.

## Boundary
Covers `shared/st-ibs.ts` + its spec only. NOT-scope: `emitZoneSignals` /
`toZoneSignal` / record emission (BE area); `generateZoneSignals` and the
`dotMarkers` payload (unchanged); `StSignal` doc-shape in `shared/st-signals.ts`
(no field needed — `indicators` is already an open `Record`); FE (untouched).

## Files

```
shared/st-ibs.ts       — modified: export IBS_ALGO_VERSION = 1 with doc comment
shared/st-ibs.spec.ts  — modified: pin the constant (exists, === 1, integer)
```

## Modules

### 1. `shared/st-ibs.ts` — `IBS_ALGO_VERSION` (new export)
```ts
/** Version of the IBS computation stamped on persisted signal docs as
 * `indicators.ibsVersion`. Bump when computeIbs semantics change so a doc's
 * `indicators.ibs` stays interpretable against the algorithm that produced it. */
export const IBS_ALGO_VERSION = 1;
```

## Contracts
- `st-signals/{id}.indicators.ibsVersion: number` — written by the BE area; this
  area only provides the exported value. `indicators.ibs` already lands today.
- No `StSignal` interface change — `indicators` is `Record<string, number | string | null>`.

## Decisions
- Constant in `st-ibs.ts` (algorithm home) over `st-signals.ts` (doc shape) —
  it versions the algorithm, not the schema; rejected st-signals because the
  schema is unchanged.
- Value lives inside the `indicators` map, not a top-level doc field — `ibs`
  itself is already folded into `indicators`; a sibling key keeps provenance
  co-located. Rejected a top-level `ibsVersion` field as redundant schema churn.

## Sequence / phases
Single task — no phases. BE area depends on this export landing first (it
imports `IBS_ALGO_VERSION` from `@st/ibs`).

## Prior art / regression
- `shared/st-ibs.ts` header/docs conventions; `shared/st-ibs.spec.ts` spec style
  (imports through the `@st/ibs` alias).
- Regression: `computeIbs`, availability semantics, `partitionByIbs` partition
  output — all byte-identical; nothing else changes.

## Verify relay
- `npx jest shared/st-ibs.spec.ts`

## Risks / open seams
- None — a constant export with a spec pin.
