**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Persist All Signal Candidates  
**Thread Slug:** emit-all-signal-candidates  
**Issue:** #2053  
**Thread Parent:** #1996  
**Topic Parent:** #261  
**Domain:** INDICATOR-LIB  
**Type:** AS-BUILT  
**Status:** Complete  
**Created:** 2026-12-19  
**Last Updated:** 2026-12-19  

# AS-BUILT — Thread #1996: Persist All Signal Candidates

## 1. What it is

Before this thread, `emitZoneSignals` persisted **only the emitted
half** of the zone-signal partition — IBS-suppressed candidates were
detected, drawn as ghost dots, and then thrown away. The `st-signals`
corpus therefore recorded what the filter *passed*, not what the
detector *found*: suppressed candidates could never be audited,
backtested, or re-classified after the fact, and a doc's `ibs` reading
was uninterpretable if `computeIbs` semantics ever changed.

The thread changed persistence to **emit all signal candidates**:
`emitted ∪ suppressed` is written to `st-signals`, index-sorted, with
`indicators.ibs` + a new `indicators.ibsVersion` provenance stamp on
every doc. Suppression was *deferred as a mechanism, not moved* — it
becomes a display-time classification (dotMarkers still carry the
`{emitted,suppressed}` partition, ghost dots unchanged, FE/Pine parity
intact), so downstream consumers that must keep detection-scope
behavior read the same docs and re-derive suppression from
`direction` + `ibs` + the threshold.

Three tasks: **#2015** (SHARED `IBS_ALGO_VERSION`), **#2016** (BE emit
all + stamp), **#2017** (BE post-deploy census verify script). All
shipped; Thread #1996 closed `8_LIVE`.

## 2. Decisions (from PRD #1997 — user-grilled)

- **No verdict field on the doc.** Whether a persisted candidate would
  have been suppressed is re-derivable (`direction` + `indicators.ibs`
  vs the threshold) — stamping a precomputed verdict duplicates state
  that can drift. Suppressed docs carry their *failing* `ibs` reading;
  that plus `ibsVersion` is the whole provenance contract.
- **`ibsVersion` stamps the algorithm version**, not the threshold
  value — a doc's `ibs` stays interpretable after `computeIbs`
  semantics change (bump rule documented on the export).
- **Forward-only.** The historical corpus stays emitted-only; the
  deploy stamp (`ibsVersion` presence) is the boundary the census uses
  to tell old-shape docs from new-shape docs.
- **dotMarkers partition unchanged.** The `{emitted,suppressed}`
  split stays a pipeline stage in `shared/st-signal-filter.ts`
  (`partitionByIbs`) — display surfaces keep their toggle pills and
  ghost dots; Pine parity is untouched and free.
- Flagged-and-accepted at blueprint: dormant auto-paper
  (`enabled:false` in prod) inherits widened docs when re-enabled —
  by design; signal-review volume growth — accepted per PRD.

## 3. The pieces

| Piece | Task | What it does |
|---|---|---|
| `shared/st-ibs.ts` | #2015 | `IBS_ALGO_VERSION = 1` export + bump rule — the scalar stamped on every doc as `indicators.ibsVersion`; spec pin (=== 1, positive integer, via `@st/ibs`) |
| `functions/.../strategies/signal-detection.ts` | #2016 | `emitZoneSignals` persists `emitted ∪ suppressed` index-sorted (was emitted-only); `toZoneSignal` stamps `indicators.ibsVersion` unconditionally; callers widen automatically — `detectAllStTrendRiderSignals`, `detectAllZoneZeroCrossSignals`, `detectLastBarSignals` → strategy + replay paths |
| `functions/scripts/verify/indicator-lib-2015-ibs-algo-version.ts` | #2015 | 5-check pin: alias resolution under functions tsconfig, value contract, `computeIbs` smoke |
| `functions/scripts/verify/indicator-lib-2017-emit-all-candidates.ts` | #2017 | Post-deploy census — offline self-test (suppressed-class LONG/SHORT fixtures still emit stamped records, FAIL-loud on revert + `StSignalDirection` enum boundary pin) + per-symbol recompute (D/W/2D, same normalize/fold/detect + `ibsFilterFromConfig` ctx as nightly `execute()`) + `st-signals` census (`SINCE` marketDate window PT-dated, TR-family filter, per-`(tf,barDate)` persisted==emitted∪suppressed parity on stamped groups, mutable last-bar deferral, stamp audit, would-be-suppressed count). `EXPECT_LIVE=1` = post-deploy assertion mode |

## 4. Key implementation details

- **Doc order = candidate order**: partition → concat halves →
  index-sort → map; suppressed and emitted docs interleave by bar
  index exactly as candidates were detected.
- **Suppression is re-derivation, not a field**: census computes
  would-be-suppressed via `direction` + `ibs` + T — cross-checked
  doc-side against canonical `partitionByIbs` in the self-test.
- **Deploy boundary detection**: a group is parity-checked only when
  it contains a stamped (`ibsVersion`) doc — pre-deploy groups are
  reported but never gated.
- **Two direction domains, both pinned**: `ZoneSignal.action` is the
  uppercase `StSignalDirection` enum (recompute side); persisted
  `direction` is lowercase `TradeSide` (writer normalizes via
  `normalizeStSignalDirection`). The census normalizes inside the
  predicate; the self-test's enum-boundary leg fails if either side
  drifts.

## 5. Deviations from the original design

- **Marker-path parity invariant moved to the superset** — the TEST
  doc said the parity check stays `emitted==docs`; the helper calls
  the widened emit fns so the invariant became
  `emitted∪suppressed == strategy docs` (logged at implement,
  dispositioned at review).
- **Review in-gate fixes (#2017)**: critical direction-case mismatch
  (vacuous suppressible census) + PT-dated `SINCE`, TR-family parity
  filter, mutable-bar deferral, stamped non-D/W/2D→FAIL, tightened
  `EXPECT_LIVE` bound — all fixed before the gate passed.
- **#2016 in-gate**: stale emission-only comments corrected; bound
  legs reframed as persistence+ibsVersion asserts.

## 6. Verification

- jest 366/366 suites (24,791) at ship; spec flips: 13 suppression
  legs → persistence assertions + ibsVersion pins; 2D leg; replay.
- Verify scripts: `indicator-lib-2015-ibs-algo-version` 5/5;
  `indicator-lib-2017-emit-all-candidates` 15/15 (default +
  widened-SINCE; EXPECT_LIVE pre-deploy FAIL-loud proven).
- UAT: QA #2019 / #2040 / #2053 all PASS.

## 7. Open items

- **Post-deploy residual** — emit-all goes live on the next
  `firebase deploy --only functions`; re-run the census with
  `EXPECT_LIVE=1` after the following nightly for the live acceptance
  (recorded on QA #2053).
- **F-1 — `ibsThreshold` doc stamp** — docs stamp `ibs` + `ibsVersion`
  but not the threshold; verdict recovery needs the historical T.
  PRD-accepted; still an open user call (recorded on QA #2040 +
  commit body).
- **Dormant auto-paper** — when re-enabled it inherits widened docs;
  mint-side handling is a that-thread decision, not this one's.
