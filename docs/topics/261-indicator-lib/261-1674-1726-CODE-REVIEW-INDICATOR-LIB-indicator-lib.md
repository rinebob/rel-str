**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Intraday Bar Strength (IBS)  
**Thread Slug:** intraday-bar-strength  
**Issue:** #1674  
**Thread Parent:** #1665  
**Topic Parent:** #261  
**Task:** #1726  
**Domain:** INDICATOR-LIB  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-11-28  
**Last Updated:** 2026-11-29  

# Code Review — FE: sandbox zero-cross dots via shared detector

**Verdict: PASS** — three axes converged on one dead-path finding, remediated
in-gate; second pass clean. The in-gate fix made FE↔BE parity *structural*:
one merged composition, identical on both sides.

## Pass log

```text
First pass complete — Standards: no hard violations; 1 systemic naming
finding + 1 dead-export finding, 3 minors. Spec: all bullets + ACs MET;
"mirroring" AC PARTIAL (3 missing mirror specs); 1 comment nit. Thermo:
1 major (dead production path + speculative family param), 3 minors, 1 nit.
Second pass complete — dead path deleted (single merged emitter), spec
repointed, 4 minors remediated; 135/135 touched-suite tests, full suite
22,318/22,318 jest; re-read of final diff surfaced no new findings.
Convergence: PASS — second pass clean; remaining items are accepted nits.
```

## Scope

`src/app/features/shared/components/flex-chart/indicators/
st-trend-rider-dots.indicator.ts` (merged-family emitter
`detectZoneSignalDots`; post-remediation the only detector entry point) +
`st-trend-rider-dots.indicator.spec.ts` (new #1726 merged-family describe,
#1679 suite repointed, #1727 parity spec recomposed against the merged BE
path) + `indicator-registry.ts` (re-export) + `flex-chart-sandbox.component.ts`
(TWO_DAY computeds feeding emitted+suppressed into `addChartExtras`) +
`flex-chart-sandbox.component.spec.ts` (jest.mock seam + ghost-visibility
spec) + `base-indicators.ts` (ChartExtras doc note, in-gate).

## Findings and dispositions

### Critical
None.

### Major
1. **`detectZoneUptickDots` dead production code; `family` param speculative
   generality** (Thermo — converged by Standards and Spec) — after the merge,
   the only runtime caller used `detectZoneSignalDots`; the uptick-only
   export survived solely as a spec seam, creating a second composition BE
   deliberately doesn't have (`generateZoneSignals` has exactly one merged
   path) — a divergence surface that could rot silently. **Remediated:**
   deleted `detectZoneUptickDots` + the `family` param entirely;
   `detectZoneSignalDots` is now the single merged emitter. The #1679
   describe repointed at it — every fixture is cross-free
   (`[2,2,2,3]`, `[-2,-2,-2,-3]`, `[2,2,3,3,4]` have no sign flips) so all
   assertions pass unchanged. Parity is now structural, not conventional.

### Minor
1. **Module header documented uptick-only** (all three axes) — header titled
   the module "Uptick Dots" and described only the uptick rules.
   **Remediated:** retitled "Signal Dots"; both families documented.
2. **Sort spec asserted ordering, not identity** (Thermo) — the
   `expect(xs).toEqual([...xs].sort())` form passes on missing/dup/
   contaminating dots. **Remediated:** exact timestamp sets asserted for
   both emitted and suppressed — which surfaced that the fixture's short
   crosses suppress at ibs 0.8 (correct behavior, now pinned).
3. **`detectMock.mockReturnValue` leaked across the file** (Thermo) — the
   module-level `jest.fn` was never cleared. **Remediated:** `beforeEach`
   `mockClear` + `mockImplementation` restore of the real function.
4. **"Mirroring" AC partial** (Spec) — the zero-cross describe was missing
   the uptick suite's IBS==0.5 inclusive bound, threshold-override, and
   developing-bar (pre-activation) specs. **Remediated:** all three added.
5. **#1727 parity spec compared against the wrong BE composition** (found in
   second pass) — the fixture's +2→−1 sign flip at index 6 produces a short
   cross that the merged FE emits but the uptick-only st-signals composition
   (`detectAllStTrendRiderSignals`, #319) doesn't model. **Remediated:**
   BE side recomposed as the merged set — the honest parity target for FE
   dots is `generateZoneSignals` (dotMarkers path), not the records path;
   expectations updated to emitted [2,6] / suppressed [4,7].

### Nit
1. **`uptick*` naming debt** (Standards + Thermo) — `uptickDotsV{1,2}`,
   `UptickDotResult`, `UptickDotsIbsFilter`, option ids
   `st-zone-v*-uptick-dots` all now carry merged sets. Renaming ripples
   across five consumer files and the ids are persisted localStorage keys.
   **Accepted** — documented the merged-set semantics on
   `ChartExtras.uptickDotsV*`; a tracked rename remains possible later.
2. Eight positional params triplicated across the detector call sites —
   pre-existing convention, unchanged in spirit; the refactor *removed*
   duplication. Accepted.
3. `#1679` suite retained its name under the new entry point — historical
   task tag, acceptable as spec-suite naming convention.

## Verified correct (no findings needed)

- **Collision impossibility** — uptick and zero-cross candidates at the
  same index require mutually exclusive `(prevZone, delta)` constraints;
  the merge sort is ordering-only and mirrors BE `:386-389` exactly.
- **Fixture honesty** — `[-2,-2,-2,2]` yields exactly one long cross (flat
  lead-in fires nothing); `[1,1,2,-2]` one short cross; `[-1,-1,-2,3,3,4]`
  proves the cross doesn't consume the uptick latch.
- **Parity spec** composes literally identical calls and pins exact index
  sets on both sides — honest.
- **Contract check** — `detectZoneZeroCrossCandidates(zoneNums, version,
  'D')` and `partitionByIbs(candidates, zoneBars, 'D', ibs)` match the
  shared signatures; `'D'` availability semantics documented in-code.
- **AGENTS.md signal-algorithm rule** — candidates → `partitionByIbs` →
  dots; no bypass; FE↔BE visual identity preserved.

## Evidence

- `npx jest --coverage=false st-trend-rider-dots flex-chart-sandbox
  base-indicators zone-marker-visibility` — 156/156 green post-remediation
  (135/135 on the two primary suites).
- `npx jest --coverage=false` (full) — 344/344 suites, 22,318/22,318.
- `npx tsc --noEmit` — no errors in touched files.
