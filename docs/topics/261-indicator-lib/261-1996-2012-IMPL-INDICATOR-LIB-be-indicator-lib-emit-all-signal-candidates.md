**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Persist All Signal Candidates  
**Thread Slug:** emit-all-signal-candidates  
**Issue:** #2012  
**Thread Parent:** #1996  
**Topic Parent:** #261  
**Domain:** BE  
**Type:** IMPL  
**Status:** Complete  
**Created:** 2026-12-16  
**Last Updated:** 2026-12-18  

# Implementation Plan — BE: emit all signal candidates + ibsVersion stamp

## Architecture overview
Two surgical edits in `functions/src/st-cloud-function/strategies/signal-detection.ts`:

1. `emitZoneSignals` (~line 145) currently maps `partitioned.emitted` only — the
   `suppressed` half is silently dropped at persistence. Change to map
   `emitted ∪ suppressed` (concatenate both halves, preserving candidate order)
   so every `SignalCandidate` becomes an `st-signals` doc.
2. `toZoneSignal` (~line 37) folds `ibs` into `indicators`; add
   `indicators.ibsVersion` stamped from `IBS_ALGO_VERSION` (`@st/ibs`, SHARED area).

Every caller of the emit path widens automatically:
`detectAllStTrendRiderSignals`, `detectAllZoneZeroCrossSignals`, and
`detectLastBarSignals` (used by `st-trend-rider.strategy.ts:204` and
`paper-trading/analysis/replay.ts`) now return the complete candidate set.
The `dotMarkers` / `generateZoneSignals` marker path in
`indicator-computation.ts` is **unchanged** — partition stays populated for the
UI toggle pills and ghost dots.

## Boundary
Covers `signal-detection.ts`, its specs under `tests/functions/`, and the
post-deploy census verify script (script + README/run-all registration).
NOT-scope: `partitionByIbs` / `st-signal-filter.ts` (unchanged — display
classification), `generateZoneSignals` marker path (unchanged), FE (untouched —
identical visual output keeps Pine parity), auto-paper ingest (dormant —
`st-config/autoPaper.enabled: false` in prod; flagging note only), backfill
(forward-only — no migration of historical docs).

## Files

```
functions/src/st-cloud-function/strategies/signal-detection.ts
    — modified: emitZoneSignals maps both halves; toZoneSignal stamps ibsVersion
tests/functions/st-signal-detection-ibs-1677.test.ts
    — modified: suppression legs now assert docs are emitted for suppressed candidates
tests/functions/signal-detection-zero-cross.test.ts
    — modified: any emitted-only assertions updated to full-corpus expectations
tests/functions/paper-trading/replay-pass.test.ts
    — audit: replay sees complete set; update assertions if they pinned suppression
functions/scripts/verify/indicator-lib-{task}-emit-all-candidates.{ts,md}
    — NEW: post-deploy census — sample st-signals docs, assert ibsVersion present,
      count formerly-suppressible docs now persisted
functions/scripts/verify/run-all.ts     — modified: register census script
functions/scripts/verify/README.md      — modified: registration row
```

## Modules

### 1. `signal-detection.ts` — `emitZoneSignals` (modified)
Map `partitioned.emitted.concat(partitioned.suppressed)` through `toZoneSignal`
instead of `partitioned.emitted` alone. (Re-sort by index after concat if the
two arrays interleave — partition preserves per-half order, so concat is
index-ordered per half but not globally; match existing emit ordering.)

### 2. `signal-detection.ts` — `toZoneSignal` (modified)
```ts
indicators: { ...c.indicators, ibs: c.ibs, ibsVersion: IBS_ALGO_VERSION },
```
Import `IBS_ALGO_VERSION` from `@st/ibs`.

## Contracts
- `st-signals/{id}` — gains `indicators.ibsVersion: number` (1) on all new docs;
  `indicators.ibs` already present. No other field changes; no verdict/suppression flag.
- `dotMarkers` payload — unchanged (`emitted` + `suppressed` still populated).
- Corpus width — docs per run increase by the suppressed share; signal-review
  queue volume grows correspondingly (accepted consequence per PRD).

## Decisions
- Concat both halves over removing the partition — the partition stays for the
  display path (toggle pills, ghost dots); rejected collapsing `ZoneSignalSets`
  as gratuitous marker-path churn with no user-visible gain.
- No suppression verdict on the doc — per user directive, the mechanism is too
  immature to record permanently; `ibs` + `ibsVersion` preserve re-derivation
  for a future revisit. Rejected per-algo verdict map as premature schema.
- Verify script as its own task — matches prior convention (verify scripts get
  their own task + QA leg rather than riding inside the impl task).
- Marker-path parity invariant re-anchored (impl-time correction of the TEST
  doc's "unchanged" claim): the spec's parity legs call the widened emit
  functions, so `emitted markers == strategy docs` became unsatisfiable by
  construction. The parity legs now assert `emitted ∪ suppressed markers ==
  strategy docs` — the same candidate universe on both paths; the marker
  partition itself is untouched.

## Sequence / phases
1. BE task A — emit both halves + `ibsVersion` stamp + spec updates.
   Blocked by: SHARED task (imports `IBS_ALGO_VERSION`).
2. BE task B — post-deploy census verify script + run-all/README registration.
   Not blocked; can proceed in parallel but deploys after task A.

## Prior art / regression
- Spec style: `tests/functions/st-signal-detection-ibs-1677.test.ts`,
  `signal-detection-zero-cross.test.ts`, `replay-pass.test.ts` — update
  emitted-only expectations to full-corpus; add legs asserting suppressed
  candidates produce docs with `ibs` + `ibsVersion`.
- Regression that MUST hold: doc shape/fields for emitted candidates are
  byte-compatible except the added `ibsVersion` key; marker payload identical;
  `detectLastBarSignals` still picks the last-bar candidate (now from the full
  set — intended widening).
- Verify-script prior art: `indicator-lib-1823-twoday-emission.{ts,md}`.

## Verify relay
- `npx jest tests/functions/st-signal-detection-ibs-1677.test.ts tests/functions/signal-detection-zero-cross.test.ts tests/functions/paper-trading/replay-pass.test.ts`
- `cd functions && npm run build`
- Post-deploy: `npx tsx functions/scripts/verify/indicator-lib-{task}-emit-all-candidates.ts`

## Risks / open seams
- **Dormant auto-paper coupling** — `stAutoPaperIngest` reads `st-signals`;
  `enabled: false` in prod today, but if re-enabled it will trade the widened
  corpus including formerly-suppressed signals. Documented in PRD §Flagged
  couplings; accepted.
- **Signal-review volume** — queue grows by the suppressed share; watch first
  run's counts.
- **Historical corpus** — stays emitted-only (forward-only, no backfill);
  longitudinal analysis must note the regime boundary at ship date.
