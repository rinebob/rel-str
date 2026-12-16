**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Signal-Type Filtering  
**Thread Slug:** signal-type-filter  
**Issue:** #1970  
**Thread Parent:** #1969  
**Topic Parent:** #1900  
**Domain:** BACKTEST  
**Type:** PRD  
**Status:** Approved  
**Created:** 2026-12-14  
**Last Updated:** 2026-12-14  

# PRD: Signal-Type Filtering

## Problem Statement

The signal-date histogram (Thread #1901, live at `/flex-chart-sandbox` Signals mode)
shows Trend Rider V1 and V2 daily signals merged into one indistinguishable
stream — the artifact dedupes per (symbol, date, direction) across the V1+V2
family, so the user cannot isolate which algorithm version produced a bar.
The user wants to see a histogram of "V1 only" or "V2 only".

More broadly, the histogram pipeline has no signal-type concept at all: new
signal families in the corpus (trigger bands, trend strength, future Trend
Rider variants) cannot be added without a contract rewrite. The type
dimension must be designed once so additional types become a data change,
not an artifact redesign.

## Solution

A fifth multi-select dropdown — **signal type** — joins the four existing
dimension selects (sectors, industries, market-cap tiers, lists) on the
histogram filter bar. It behaves exactly like the other multi-selects:

- OR within the selection, AND across dimensions.
- Empty selection = no type filter = today's merged view (both types).
- Picking only `Trend Rider V1` shows a histogram of days where V1 fired;
  a day where both V1 and V2 fired on the same symbol still counts as a
  V1 day (V1 did fire — there is no "V1-only/co-fire" pseudo-bucket).
- The dropdown shows friendly display names (`Trend Rider V1`,
  `Trend Rider V2`), sourced from a shared registry that maps canonical
  type ids to labels.

Under the hood the artifact gains a type tag per row so the generator can
emit which detector versions fired, and the filter composes with member
stacking — e.g. "V2 signals, stacked by sector" works like any other
combination.

## System Context

```mermaid
flowchart LR
    subgraph Nightly corpus
        DET["Zone-signal detectors<br/>V1 · V2 · (future: trigger bands,<br/>trend strength, 2D TR)"]
    end
    subgraph Generator
        GEN["signal-histogram-generate<br/>per-symbol rescan + dedupe<br/>per (s,d,dir) — collect fired type ids"]
    end
    subgraph Asset
        ART["signal-histogram.json (v2)<br/>rows: {s,d,dir,t:[typeIds]}<br/>+ signalTypes registry"]
    end
    subgraph FE
        ST["signal-histogram.store<br/>type filter + stacking"]
        CMP["signal-histogram.component<br/>5th mat-select — friendly labels"]
    end
    DET --> GEN --> ART --> ST --> CMP
```

## User Stories

### US-1 — Isolate one signal type
As an analyst, I want to select a single signal type in the filter bar, so
that the histogram shows only days where that detector version fired.

*Acceptance criteria:*
- Selecting `Trend Rider V1` alone restricts every visible bar, tooltip
  count, and count-point label to signals emitted by the V1 detector.
- Selecting `Trend Rider V2` alone does the same for V2.
- Drill-down (click a bar) lists the qualifying symbols under the same
  type restriction.

### US-2 — Compare or merge by multi-selecting
As an analyst, I want to select multiple signal types (or none), so that I
can see the merged family view I have today.

*Acceptance criteria:*
- Selecting both types, or clearing the selection entirely, reproduces
  today's merged histogram exactly (no rows lost, same totals).
- OR-within-selection semantics match the four existing dimension selects:
  a row qualifies if *any* selected type fired it.

### US-3 — Compose type filter with member filters and stacking
As an analyst, I want the type filter to compose with sectors / industries
/ cap-tiers / lists filters and member stacking, so that I can answer
"V2 signals in semiconductors, stacked by industry" style questions.

*Acceptance criteria:*
- Type selection ANDs with each of the four member dimensions.
- Member stacking (single-active-dimension priority rule) is unaffected:
  type is a filter only, never a stacking dimension.

### US-4 — Future signal types are a registry entry
As a maintainer, I want adding a new signal type (e.g. trigger bands) to
require a registry entry + generator emit, so that the artifact contract
and FE filter code don't change shape per type.

*Acceptance criteria:*
- The canonical type vocabulary lives in `shared/` as an id → display-label
  registry; the FE builds dropdown options from the artifact's own
  `signalTypes` table (no hardcoded option list in the component).
- Artifact `version` bumps to 2; a stale v1 asset against new FE code is
  rejected via the existing version guard.

## Implementation Decisions

### Artifact contract (SHARED)

- `SignalHistogramRow` gains `t: string[]` — the set of canonical type ids
  that fired on that (symbol, date, direction). Dedupe stays per (s,d,dir):
  one row per emitted daily signal, `t` records the co-fire set. Keeps the
  ~75k-row corpus ~flat and preserves "both fired" information.
- Canonical type ids are the emitted `signalType` strings minus direction —
  e.g. `D_ST_TREND_RIDER_V1`, `D_ST_TREND_RIDER_V2` — namespaced by interval
  so future `2D_*` and non-TR families can't collide. `dir` remains the
  direction carrier.
- Artifact gains `signalTypes: { id: string; label: string }[]` — the
  registry snapshot the dropdown renders (`Trend Rider V1`, …).
- `SIGNAL_HISTOGRAM_ARTIFACT_VERSION` bumps to 2.

### Generator (BE)

- For each symbol, run V1 and V2 detectors (existing loop), tag each emitted
  candidate with its type id, then dedupe per (s,d,dir) merging the type-id
  sets — this replaces the current drop-the-type merge.
- The script remains the refresh path: rerun + recommit
  `src/assets/data/signal-histogram.json`.

### Store + aggregation (FE)

- `signalTypes` select control + filter predicate: row qualifies when
  `row.t ∩ selected ≠ ∅` (empty selection ⇒ no filter). Distinct-symbol
  counting already dedupes — a co-fired symbol counts once even when both
  types are selected.
- `aggregateSignalRows`/`aggregateSignalRowsByMember` take the type filter
  as an additional predicate input — same AND/OR semantics as existing dims.

### Component (FE)

- Fifth `mat-select` (multiple) in the filter bar, options built from the
  artifact `signalTypes` table with friendly labels.
- Type is **filter-only** — it does not join the stacking-dimension
  priority list (sectors > industries > capTiers > lists stays unchanged).

## Testing Decisions

### SHARED
- Registry shape + id-strip semantics: the type id equals the emitted
  `signalType` minus the `_LONG`/`_SHORT` suffix (assert the derivation for
  TR V1/V2; future families register their ids explicitly).

### BE / generator
- Co-fire merge: a symbol where V1+V2 emit the same (d,dir) yields one row
  with `t: ['D_ST_TREND_RIDER_V1','D_ST_TREND_RIDER_V2']`.
- Single-fire rows carry `t: [one id]`; dedupe never emits `t: []`.

### FE store
- Predicate: {V1} keeps V1-only and co-fired rows, drops V2-only rows;
  both-selected and empty match today's aggregate totals.

### Component
- Dropdown renders artifact-sourced labels; selection writes the store
  filter; specs continue through `EjsChartStub` (23/23 suite pattern).

## Out of Scope

- Emitting trigger-bands, trend-strength, or 2D signals into the artifact —
  the contract admits them; generation doesn't add them.
- Any "V1-only vs co-fired" divergence view or type-based stacking.
- Per-type series in one view (e.g. V1 bars next to V2 bars side-by-side).
- Incremental/partial regeneration — the full rescan rerun stands.

## Technical Context

- Artifact regen is a full universe rescan (minutes-scale, read-only vs
  prod) — committed asset, so freshness = last generator run, same as today.
- Asset size grows by the `t` array per row (~+1 MB on the ~3.2 MB corpus);
  no new fetch path — the FE already loads the whole artifact.
- `version` guard: FE built for v2 rejects the committed v1 asset — the
  regen + recommit must ship in the same train as the FE consumer.

## Further Notes

### Existing pattern
- Emitted `signalType` strings are `{interval}_ST_TREND_RIDER_{version}_{DIR}`
  (`shared/st-signal-detect.ts`) — direction-stripping is a suffix trim for
  the TR family; other families (e.g. `TRIGGER_BANDS_LONG_PULLBACK`) embed
  direction mid-string, so the registry — not a regex — owns the mapping.
- `TRIGGER_BANDS_SIGNAL_TYPES` (flex-chart-indicator-visuals) shows the
  multi-type registry precedent.
