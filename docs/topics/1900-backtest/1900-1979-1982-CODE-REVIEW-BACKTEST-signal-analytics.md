**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Signal-Type Filtering  
**Thread Slug:** signal-type-filter  
**Issue:** #1979  
**Thread Parent:** #1969  
**Topic Parent:** #1900  
**Task:** #1982  
**Domain:** BACKTEST  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-19  
**Last Updated:** 2026-12-19  

# Code Review — FE: signalTypes filter + fifth mat-select (#1982)

## Verdict: PASS

Three axes run in parallel over the task diff
(`.devin/tmp/review-1982.diff` — 4 files, ~230 lines), then a serial second
pass over their union. No critical or major findings. All Spec minors were
fixed in-gate; Standards nits dispositioned.

## Pass sequence

```text
First pass complete — 3 parallel axes: Standards clean (3 nits); Spec all PRD US + ACs met (3 minors: missing type×dim AND spec, unregistered-id filtering unproven, V1-only narrowing unspec'd; 3 informational); Thermo-nuclear clean (all 7 adversarial questions answered, 3 informational nits).
Second pass complete — serial union check: every finding captured + dispositioned; in-gate fixes applied (comment, 2 new specs, 1 spec extension, literal v1 fidelity); each diff hunk attributable to ≥1 axis; no new findings.
Convergence: PASS — second pass clean.
```

## Standards axis

Clean — no critical/major/minor. Nits:

- **Fixed in-gate:** `filterOptions` block comment claimed all options
  derive from the attr table; `signalTypes` derives from the registry
  snapshot + row.t scan — comment amended (store.ts:120-127).
- **Accepted:** `signalTypes` preserves registry declaration order while
  other dims sort alphabetically — registry order is curated
  (`SIGNAL_HISTOGRAM_TYPES`); sort-by-label only if the registry grows.
- **Accepted:** the signal-type wiring spec near-duplicates the sectors
  wiring spec — justified: it pins the id-vs-label binding direction
  (`[value]=o.id`, `{{o.label}}`) the generic-dim spec can't cover.

Confirmed: `{id,label}[]` option-shape asymmetry is coherent — ids flow
through `[value]`/`selectedFilters`/`onFilterSelect` end-to-end; no
`UNCLASSIFIED` sentinel needed (`row.t` is contractually ≥1); `FilterDim =
keyof SignalHistogramFilter` already admitted `'signalTypes'`; no
type-erasure anywhere.

## Spec axis

All PRD user stories and task ACs **met**:

- US-1 (isolate): `typePasses` gates both aggregates; V2 narrowing +
  drill-down specs green. In-gate: added the symmetric V1-only narrowing
  spec.
- US-2 (merge/compare): OR-within-selection + empty-selection specs assert
  hand-counted merged literals identical to the unfiltered baseline.
- US-3 (compose): type-only filter → `stacking() === null` (compile-time +
  spec). In-gate: added the missing type×dim AND spec
  (`V2 ∩ TECHNOLOGY` → MSFT-only buckets).
- US-4 (registry): `filterOptions().signalTypes` built from
  `artifact.signalTypes` — no hardcoded component option list; version
  guard unchanged.
- Task ACs: option source ✓, setFilter flow into both aggregates ✓, fifth
  mat-select same pattern ✓, filter-only stacking ✓, drill-down ✓,
  empty = merged ✓, specs green on v2 fixture ✓.

Minor findings → all fixed in-gate:

1. No FE spec ANDed `signalTypes` with a member dim → added literal spec.
2. Unregistered-id fallback spec asserted options only → extended to prove
   `{D_FUTURE_TYPE_X}` selection actually filters to its rows.
3. V1-only narrowing unspec'd → added.

Informational (dispositioned):

- Integration chain (select → re-aggregate → reduced `addSeries`) is proven
  by composition of three spec levels — the same precedent the four
  existing dims follow (the stub store can't re-aggregate); accepted.
- Stale-v1 rejection was exercised via `version: 999` → changed to literal
  `1` (same `!==` path, better fidelity to the TEST-FE edge case).
- TEST-FE's spec counts (23/18) are stale — cosmetic; next doc touch.

## Thermo-nuclear axis

Clean — zero critical/major. All seven adversarial questions answered with
evidence: `filterOptions` memoizes per artifact load (the 75k-row t-scan
runs once, not per read); fallback only maps `!registered` ids so labels
can't fork; `track o.id` is id-stable; specs are hand-verified literals
(thermo re-counted the V2 fixture independently); unregistered+selected
ids still match via `typePasses` (registry is display metadata); type+dim
stacking picks the dim and `segments()` applies `typePasses` before member
mapping; computeds stay pure (local Sets only, no patchState/mutation).

Informational nits (accepted, consistent with existing trust posture):

- Malformed-but-version-matched rows lacking `t` would throw inside a
  computed — same trust the code already gives `s`/`d`/`dir`.
- No store-level `segments()` spec under a type+dim combo — covered at the
  shared layer (`aggregateSignalRowsByMember` typePasses specs).

## Test results

- `jest signal-histogram` (store + component): **51/51** green
  (44 baseline + 7 task specs).
- Full suite (pre-fix): **24,819/24,819, 366/366** — foreign-session churn
  observed mid-run earlier resolved before this review.
- `tsc --noEmit`: clean on touched paths (residual errors are foreign
  in-flight sessions: `bulk-swing-sweep`, `portfolio-dashboard` spec,
  `options-replay-contract-list-table`).

## Files under review

- `src/app/features/savant-trader/stores/signal-histogram.store.ts` —
  `filterOptions.signalTypes` (registry entries + unregistered fallback);
  comment fix in-gate.
- `src/app/features/savant-trader/stores/signal-histogram.store.spec.ts` —
  v2 fixture already carried `t`/`signalTypes`; +5 specs (options source,
  fallback+filtering, V1/V2 narrowing, type×dim AND, stacking-null) +
  version-1 literal.
- `src/app/features/savant-trader/components/signal-histogram/signal-histogram.component.html` —
  fifth `mat-select multiple`, identical pattern.
- `src/app/features/savant-trader/components/signal-histogram/signal-histogram.component.spec.ts` —
  `FILTER_OPTIONS.signalTypes` entries + 2 specs (labels, wiring).
