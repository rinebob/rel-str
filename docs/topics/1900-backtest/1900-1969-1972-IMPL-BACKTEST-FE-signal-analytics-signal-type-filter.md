**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Signal-Type Filtering  
**Thread Slug:** signal-type-filter  
**Issue:** #1972  
**Thread Parent:** #1969  
**Topic Parent:** #1900  
**Domain:** BACKTEST  
**Type:** IMPL  
**Status:** Approved  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-16  

# Implementation Plan — FE: Signal-Type Filtering

## Architecture overview

The store's `filters` signal is already typed `SignalHistogramFilter` — the
SHARED `signalTypes` key flows through automatically once the option source
and patch path exist. `filterOptions` gains a `signalTypes` entry built
from `artifact.signalTypes` (id for the value, label for display). The
component adds a fifth multi `mat-select` wired identically to the four
dimension selects. Drill-down inherits the filter for free — detail rows
come from the same filtered aggregate path.

## Boundary

- **Covers:** `signal-histogram.store.ts` (`filterOptions.signalTypes`,
  `setFilter` accepts the key), `signal-histogram.component.ts` + `.html`
  (fifth select), specs for both.
- **NOT:** artifact/aggregate changes (SHARED), generator/asset (BE),
  stacking-dimension changes (type is filter-only per PRD).
- **Cross-area handoffs:** consumes SHARED's widened `SignalHistogramFilter`
  + `artifact.signalTypes`; requires the BE-regenerated v2 asset to run
  live (specs use a v2 fixture).

## Files

```
src/app/features/savant-trader/stores/signal-histogram.store.ts            — modified:
                                                                           filterOptions.signalTypes
src/app/features/savant-trader/stores/signal-histogram.store.spec.ts       — modified:
                                                                           type-filter specs
src/app/features/savant-trader/components/signal-histogram/
  signal-histogram.component.ts                                          — modified: type select def
  signal-histogram.component.html                                        — modified: 5th mat-select
  signal-histogram.component.spec.ts                                     — modified: select wiring + v2 fixture
```

## Modules

### 1. `signal-histogram.store.ts` — `filterOptions` (modified)

Add `signalTypes: a.signalTypes.map(t => t.id)` (or keep entries
`{id,label}` if the component renders labels directly — pick the shape the
component binds; options stay id-valued). Buckets/segments/selectedDateDetail
need no changes — `filters()` already feeds `aggregateSignalRows` /
`aggregateSignalRowsByMember` whole, so the new key flows through. The
`stacking` computed stays the four member dims — type never joins the
priority list.

### 2. `signal-histogram.component.ts` — select definition (modified)

A `signalTypes` select alongside `sectors | industries | marketCapTiers |
lists`, options resolved from `store.filterOptions().signalTypes` paired
with `artifact.signalTypes` labels. Same `[multiple]` mat-select,
`(selectionChange)` → `store.setFilter('signalTypes', ids)`.

### 3. `signal-histogram.component.html` — filter bar (modified)

Fifth `<mat-select multiple>` in the existing filter row, positioned
after the four dimension selects, before/around the overlay select —
same markup pattern as the dimension selects (label + options from
filterOptions).

## Contracts

- `filters().signalTypes` is `string[]` of type ids (store holds arrays;
  aggregates consume `ReadonlySet` — the store wraps in a `Set` at the
  call site or `SignalHistogramFilter` accepts `ReadonlySet`, matching
  how the existing dims are passed — check current conversion and follow it).

## Decisions

- Options sourced from `artifact.signalTypes` **over** a component const —
  dropdown can never offer a type the loaded data doesn't declare.
- `signalTypes` in `filterOptions` **not** in the stacking-dim priority —
  PRD §US-3.
- Friendly labels from the artifact table **over** deriving display text
  in the component — label registry is the contract.

## Sequence / phases

- Phase 1: store `filterOptions.signalTypes` + filter flow specs.
- Phase 2: component select + template + specs (v2 fixture artifact in spec).
- Blocked by: SHARED task (filter contract); live verification additionally
  needs the BE-regenerated v2 asset — spec-level work can proceed on a
  fixture but the task can't QA without the real asset.

## Prior art / regression

- Select markup + `setFilter` dispatch must mirror the four existing dim
  selects exactly (mat-select multiple, same classes) — copy don't invent.
- `EjsChartStub` + `flushAxisWrite` spec conventions stay — no new stub.
- Empty selection ⇒ `signalTypes: []` ⇒ `passes` no-op ⇒ merged view
  regression-identical to today.
- Chart mode / drill-down / overlay behavior untouched.

## Verify relay

```
npx jest src/app/features/savant-trader
npx tsc --noEmit
npm start → /flex-chart-sandbox → Signals: pick Trend Rider V1, verify
  counts drop vs merged; drill-down lists only V1-fired symbols
```

## Risks / open seams

- Spec fixtures must use a v2-shaped artifact (rows with `t`, `signalTypes`
  table) — an un-updated fixture will fail the version guard.
- Label fallback if a row's `t` id isn't in `signalTypes`: render the raw
  id (registry table is authoritative; mismatch = data bug, but don't
  crash the dropdown).
