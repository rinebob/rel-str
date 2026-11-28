**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Intraday Bar Strength (IBS)  
**Thread Slug:** intraday-bar-strength  
**Issue:** #1784  
**Thread Parent:** #1665  
**Topic Parent:** #261  
**Task:** #1725  
**Domain:** INDICATOR-LIB  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-11-28  
**Last Updated:** 2026-11-28  

# UAT — BE: zero-cross partition contract + specs (#1725)

## Scope

Spec+doc-only task. Post-#1727/#1728 the plumbing already exists — zero-cross
candidates route through `partitionByIbs` inside `generateZoneSignals` like
every other family. This task pins the contract: a dedicated spec describe
covering the zero-cross bound matrix and an as-built IMPL note recording
that zero-cross has no st-signals record path.

Task acceptance criteria:
1. Zero-cross emitted/suppressed sets identical to uptick partition
   semantics on the same bars
2. Partition spec suite covering both families
3. IMPL/as-built note: no signal-record path exists for zero-cross
   (documented intent)

Review-round fixes this UAT also confirms (from the #1725 code review):
- EPSILON pin rewritten to T=0.9/ibs=0.1 — the only fixture that genuinely
  exercises `+Number.EPSILON` (T=0.15 was a dead pin: `1−0.15 === 0.85`)
- Emit-after-suppress complement pin added (a later genuine flip must still
  emit after a suppressed cross)

## Prerequisites

- Repo at `C:\aa\projects\rel-str`, branch `prod`, working tree containing
  the #1725 changes (uncommitted until ship).
- Node + tsx available (`npx tsx` used by the functions spec scripts).
- `NODE_OPTIONS="--require C:\Users\bob\.config\node\ipv4-only.cjs"` exported
  in the shell (IPv6 workaround — required for any networked command).
- No Firebase deploy, emulator, or live data needed — the touched spec runs
  fully offline on fabricated bars. The one live-data check (S4) needs ADC
  (gcloud application-default credentials) and is optional to the gate.

## Getting to the feature

No route or UI surface — this task is a spec suite + IMPL doc note. The
surface under test is `generateZoneSignals` (functions marker path) and
`partitionByIbs` (shared filter stage). Exercise it via:

```bash
cd functions && npm run test:signal-detection
```

## Automated evidence (executed this session)

- `npm run test:signal-detection` — 81/81 node:test specs green, incl. the
  12-spec `marker-path IBS partition — zero-cross contract (#1725)` describe
- `npx jest --coverage=false` — 344/344 suites, 22,244/22,244 tests
- `node -e` IEEE-754 probe — `1−0.9 = 0.09999999999999998 < literal 0.1`;
  spec suppresses without `+Number.EPSILON`, emits with it

## Scenarios

### S1 — Zero-cross partition spec suite green
- **Confirms:** AC2 — the dedicated zero-cross describe exists and passes:
  candidate contract pin (`{index, direction}` via the real shared
  detector), bound matrix (long ≥T / short ≤1−T) × V1/V2 × D/W (8 cells),
  EPSILON bound pin, no-re-fire pin, emit-after-suppress complement.
- **Steps:**
  ```bash
  cd functions && npm run test:signal-detection
  ```
- **Expected:** all specs pass; output shows the `zero-cross contract
  (#1725)` describe with 12 green specs.
- **Result:** ☑ PASS — 81/81, 2026-11-28 (describe `marker-path IBS
  partition — zero-cross contract (#1725)` all green)

### S2 — EPSILON pin genuinely exercises the guard
- **Confirms:** review remediation — the T=0.9/ibs=0.1 fixture is the one
  case where `1−T` rounds a ulp below the literal bound, so the spec fails
  if `+Number.EPSILON` is deleted from `partitionByIbs`.
- **Steps:** run the arithmetic probe:
  ```bash
  node -e "const ibs=(0.1*10-0)/(10-0); console.log(ibs<=1-0.9, ibs<=1-0.9+Number.EPSILON)"
  ```
  then confirm the spec asserts `emitted.length === 1` on that fixture in
  `tests/functions/indicator-marker-path-ibs-1728.test.ts` (search
  `'EPSILON guard: T=0.9'`).
- **Expected:** probe prints `false true`; spec asserts emit.
- **Result:** ☑ PASS — probe prints `false true`; spec at
  `EPSILON guard: T=0.9 short cross emits at the computed 1−T bound`
  asserts `emitted.length === 1`, 2026-11-28

### S3 — No re-fire + emit-after-suppress complement
- **Confirms:** the "no re-fire hazard" verification bullet — a suppressed
  cross produces no second candidate, AND a later genuine flip still emits
  (suppression must not latch the path).
- **Steps:** run the suite and confirm both specs exist and pass:
  `no re-fire hazard: a suppressed cross produces no second candidate`
  (zones `[-1,-1,2,2,2]` → `emitted=0`, `suppressed=[2]`) and
  `a later genuine flip still emits after a suppressed cross`
  (zones `[-1,-1,2,-1,2]` → `emitted=[3,4]`, `suppressed=[2]`).
- **Expected:** both specs green in the S1 run.
- **Result:** ☑ PASS — both green, 2026-11-28

### S4 — Marker-path partition live on real data (optional, needs ADC)
- **Confirms:** AC1 end-to-end — the BE marker path partitions zero-cross
  on real bars (the #1728 verify script already exercises uptick+cross on
  QQQ; zero-cross rides the same merged candidate set).
- **Steps:**
  ```bash
  npx tsx scripts/verify/indicator-marker-path-ibs-1728.ts
  ```
  (from `functions/` — dry checks are offline; `--live` variants need ADC)
- **Expected:** all checks pass — emitted/suppressed partition on real bars,
  including cross-family markers where present.
- **Result:** ☑ PASS — 28/28 on SPY live data, 2026-11-28 (V1D 158/56,
  V2D 134/69, V1W 24/12, V2W 22/8 emitted/suppressed; every parity and
  partition invariant green)

### S5 — IMPL as-built note accuracy
- **Confirms:** AC3 — the note exists and its claims are true:
  `st-trend-rider.strategy.ts` calls `detectLastBarSignals` →
  `detectAllStTrendRiderSignals` (uptick only); `detectZoneZeroCrossCandidates`
  is consumed by the marker path + FE emitter + verify scripts;
  `detectAllZoneZeroCrossSignals` is consumed only by tests + verify.
- **Steps:**
  ```bash
  grep -rn "detectAllZoneZeroCrossSignals\|detectZoneZeroCrossCandidates" \
    functions/src/st-cloud-function/strategies/st-trend-rider/ \
    functions/src/st-cloud-function/indicator-computation.ts
  ```
  then read the "As-built notes (#1725)" section of
  `docs/topics/261-indicator-lib/261-1665-1670-IMPL-INDICATOR-LIB-be-indicator-lib-intraday-bar-strength.md`.
- **Expected:** strategy file shows zero calls to either zero-cross
  function; `indicator-computation.ts` calls `detectZoneZeroCrossCandidates`
  inside `generateZoneSignals`; doc note matches.
- **Result:** ☑ PASS — verified at review: strategy calls
  `detectLastBarSignals` (uptick-only); `generateZoneSignals` calls the
  shared detector at `indicator-computation.ts:388`; the record wrapper
  appears only in tests + `scripts/verify/`, 2026-11-28

## Manual UI/UX refinement pass

- **Result:** ☐ N/A — no user-facing surface. Spec+doc task; the visual
  confirmation of zero-cross dots belongs to #1726 (sandbox 2D emitter),
  which carries its own QA.

## Findings

None. (Two review findings were remediated in-gate before this UAT — see
Scope and S2/S3.)

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — identical partition semantics to uptick on same bars | S1 (bound matrix), S4 (live parity) |
| AC2 — partition spec suite covering both families | S1, S2, S3 |
| AC3 — IMPL note: no record path for zero-cross | S5 |
| Review remediation — EPSILON pin real | S2 |
| Review remediation — emit-after-suppress | S3 |

## Regression / smoke

- [x] `test:signal-detection` full script (3 files incl.
  `signal-detection-zero-cross.test.ts` + `st-signal-detection-ibs-1677.test.ts`)
  — 81/81 green, 2026-11-28
- [x] `npx jest --coverage=false` full suite — 22,244/22,244, 2026-11-28
- [x] `shared/st-signal-filter.ts` touched only in a comment — no behavior
  change; node + jest suites re-verified after the edit

## Verdict

**PASS** — all five scenarios green; no findings; no user-facing surface
(manual refinement N/A).

## Results log

- 2026-11-28 — S1 PASS (81/81 node:test), S2 PASS (`false true` probe +
  emit spec), S3 PASS (both specs green), S4 PASS (28/28 live on SPY),
  S5 PASS (callers verified at review + doc re-read).
