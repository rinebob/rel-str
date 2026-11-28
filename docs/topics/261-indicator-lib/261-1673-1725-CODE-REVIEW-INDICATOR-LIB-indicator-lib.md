**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Intraday Bar Strength (IBS)  
**Thread Slug:** intraday-bar-strength  
**Issue:** #1673  
**Thread Parent:** #1665  
**Topic Parent:** #261  
**Task:** #1725  
**Domain:** INDICATOR-LIB  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-28  
**Last Updated:** 2026-11-28  

# Code Review — BE: zero-cross partition contract + specs

**Verdict: PASS** — three axes converged on one real contract gap and one dead spec, both remediated in-gate; second pass clean.

## Pass log

```text
First pass complete — Standards: no hard violations; 1 major-class judgement finding (EPSILON spec dead — cannot detect guard regression), 2 minors, 3 nits. Spec: all bullets + ACs MET except literal pass-through matrix (V1/D only — mirrors actual uptick suite shape, accepted); 1 doc wording nit. Thermo: 1 major (emit-after-suppress ordering unpinned), 1 minor (duplicate undefined-IBS spec), 3 nits.
Second pass complete — majors/minors remediated in-gate and re-verified (81/81 node suite, 22,244/22,244 jest); re-read of final diff surfaced no new findings.
Convergence: PASS — second pass clean; remaining items are accepted nits.
```

## Scope

Spec+doc-only task. Diff: `tests/functions/indicator-marker-path-ibs-1728.test.ts`
(new `zero-cross contract (#1725)` describe — candidate contract pin,
long/short bound matrix ×V1/V2 ×D/W, EPSILON bound pin, no-re-fire pin,
emit-after-suppress pin) + `docs/topics/261-indicator-lib/
261-1665-1670-IMPL-INDICATOR-LIB-be-indicator-lib-intraday-bar-strength.md`
(new "As-built notes (#1725)" section) + `shared/st-signal-filter.ts`
(one-line comment correction, in-gate).

## Findings and dispositions

### Critical
None.

### Major
1. **EPSILON spec dead as written** (Standards) — original spec used T=0.15,
   but `1 − 0.15 === 0.85` as identical IEEE-754 doubles, so ibs 0.85 emits
   with or without `+Number.EPSILON`; the spec could not detect removal of
   the guard it names. Verified empirically (`1-0.15` and `0.85` are the same
   double; `1-0.9 = 0.09999999999999998` is a genuine ulp below literal
   0.1). **Remediated:** spec rewritten as T=0.9 / ibs=0.1 — verified to
   suppress without EPSILON and emit with it.
2. **Emit-after-suppress ordering unpinned** (Thermo) — the describe pinned
   "suppressed cross never emits" but not the complement: a later genuine
   flip must still emit (the uptick suite carries the mirror spec). A future
   stateful partition that latched on suppression would pass. **Remediated:**
   added `points([-1,-1,2,-1,2])` / `bars([0.5,0.5,0.2,0.4,0.9])` →
   `emitted=[3,4]`, `suppressed=[2]`.

### Minor
1. **Duplicate undefined-IBS spec** (Standards + Thermo) — new spec was a
   near-verbatim repeat of the pre-existing non-finite-OHLC spec, which also
   asserts `index`. **Remediated:** duplicate removed.
2. **Factually-wrong source comment** (Standards) — `st-signal-filter.ts`
   cited "T=0.15 → 0.8499999999999999" as the EPSILON example; the actual
   double equals literal 0.85. **Remediated:** comment example corrected to
   T=0.9 → 0.09999999999999998.
3. Spec file ~355 lines, over the 300-line guideline target — spec files
   conventionally exempt. Accepted.

### Nit
1. IMPL doc named `detectAllZoneZeroCrossSignals` as the marker-path input —
   `generateZoneSignals` actually consumes `detectZoneZeroCrossCandidates`
   directly; the record wrapper is consumed only by tests + verify scripts.
   **Remediated** (also noted the FE sandbox emitter consumes the shared
   detector).
2. IMPL doc "`ZoneSignalCandidate` carries exactly `{index, direction}` plus
   naming fields" — `reason`/`indicators` aren't naming fields.
   **Remediated.**
3. IMPL doc `Last Updated` not bumped for the new section. **Remediated.**
4. Empty-candidate early return unpinned — optional; candidate-absence is
   already exercised by every `emitted.length === 0` assertion. Accepted.
5. `#319` citation for "documented intent" — consistent with the closed
   #319 (BE: detection + dot markers) design. Accepted.

## Spec accounting

- Zero-cross candidates carry `{index, direction}` — **MET** (pinned against
  the real `detectZoneZeroCrossCandidates`).
- Partition cases (long ≥T / short ≤1−T+EPS / undefined pass) × V1/V2 ×
  D/W — **MET** (8-cell bound matrix + EPSILON pin; undefined pass-through
  is V1/D only, mirroring the actual uptick suite's shape — accepted as
  "mirroring").
- No re-fire hazard verified — **MET** (detector is a stateless scan; pin
  proves no second candidate + new emit-after-suppress complement).
- IMPL note: no st-signals record path — **MET** (verified: strategy calls
  `detectLastBarSignals` → `detectAllStTrendRiderSignals` uptick-only).
- AC1 identical partition semantics — **MET by construction** (both families
  merge into one candidate list through the same `partitionByIbs`; the
  pre-existing parity describe pins marker-path emitted == strategy-path
  emitted for both families ×4 on the same bars).
- AC2 suite covering both families — **MET.** AC3 IMPL note — **MET.**

## Test results

- `npm run test:signal-detection` (node:test): **81/81** — incl. the new
  12-spec zero-cross contract describe.
- `npx jest --coverage=false` full suite: **344/344 suites, 22,244/22,244**.
- EPSILON pin verified against real IEEE-754 semantics: T=0.9 bound is a
  genuine ulp below literal 0.1; spec suppresses without `+Number.EPSILON`,
  emits with it.
