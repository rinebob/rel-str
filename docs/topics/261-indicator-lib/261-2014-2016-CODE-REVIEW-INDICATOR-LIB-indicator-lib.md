**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Persist All Signal Candidates  
**Thread Slug:** emit-all-signal-candidates  
**Issue:** #2014  
**Thread Parent:** #1996  
**Topic Parent:** #261  
**Task:** #2016  
**Domain:** BE  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-18  
**Last Updated:** 2026-12-18  

# Code Review — Task #2016: BE emit all candidates + ibsVersion stamp

**Verdict: PASS** — converged on pass 2. One **major** finding dispositioned
as PRD-accepted risk, flagged for user reconsideration (see F-1).

## Scope reviewed

- `functions/src/st-cloud-function/strategies/signal-detection.ts` —
  `emitZoneSignals` maps `emitted ∪ suppressed` (index-sorted) through
  `toZoneSignal`; `toZoneSignal` stamps `indicators.ibsVersion =
  IBS_ALGO_VERSION` (@st/ibs); docblocks rewritten for the new contract.
- `tests/functions/st-signal-detection-ibs-1677.test.ts` — 13 suppression
  legs flipped to persistence assertions + `ibsVersion` pins + shape/order legs.
- `tests/functions/indicator-marker-path-ibs-1728.test.ts` — parity invariant
  re-anchored: `emitted ∪ suppressed` markers == strategy-path docs.
- `tests/functions/st-cloud-function/st-trend-rider-two-day-1823.test.ts` —
  folded-series suppression leg flipped to persistence.
- In-gate comment fixes: `signal-detection.ts`, `shared/st-signal-filter.ts`,
  `shared/st-signal-detect.ts` — suppression described as display-only
  classification (stale "emission-only" / "the only emit path" wording).

## Findings

### Major

- **F-1 — Suppression verdict unrecoverable from the doc (flagged, PRD-accepted).**
  Docs carry `ibs` + `ibsVersion` but **not** the run's `ibsThreshold` — a
  non-default-threshold run's verdict can't be re-derived. `stAutoPaperIngest`
  (`auto-paper-ingest-pass.ts:155`) trades on signalType+barDate only; if
  `st-config/autoPaper.enabled` ever flips on, suppressed signals fill with
  zero discriminability. PRD explicitly rejected a verdict field; the cheaper
  `ibsThreshold` provenance stamp wasn't priced. **Disposition:** accepted per
  PRD US-3 / user directive — surfaced to the user for reconsideration before
  ship; adding it is a one-line stamp but changes the persisted contract
  ("no other field changes" in IMPL §Contracts), so it needs sign-off, not
  an in-gate fix.

### Minor — fixed in-gate

- Stale contract wording: `signal-detection.ts` header + `detectAllStTrendRiderSignals`
  doc said "the only emit path" / "filtered by"; `shared/st-signal-filter.ts` and
  `shared/st-signal-detect.ts` headers described suppression as emission-only.
  All rewritten: classification is display-only on the records path since #2016.
- Vacuous bound legs: five legs asserting `length === 1` proved nothing after
  emit-all (every candidate persists). Reframed as persistence legs asserting
  the doc's `indicators.ibs`, with comments cross-referencing where
  classification verdicts ARE pinned (`shared/st-signal-filter.spec.ts` +
  marker-path spec, incl. the T=0.9 EPSILON leg).
- TEST doc wording: `null` on "zero-range bar" corrected (zero-range computes
  0.5; null requires missing/non-finite OHLC or pre-activation).

### Nits — accepted

- `ibsVersion` stamped when `ibs` is null — deliberate; docstring now states
  the stamp is unconditional and versions the evaluation incl. null-semantics.
- `{emitted, suppressed}` destructure is cosmetic at the emit seam — kept for
  readability; the partition call is still the shared contract (attaches `ibs`).
- Same-index sort ties: candidates can't span halves at one index (each is in
  exactly one) and current detectors never emit long+short same-index; JS sort
  is stable regardless. Non-issue.
- Doc-id uniqueness asserted via `index`+`signalType` at the ZoneSignal level;
  literal doc ids derive downstream in `persistSymbolSignals`. Adequate.

### Spec axis — every AC accounted for

- US-1 N candidates → N docs, identical shape, no verdict field: **MET**
  (emitZoneSignals both halves; shape-equality leg ibs-1677:89–101).
- US-2 dotMarkers `{emitted,suppressed}` unchanged, selector/ghost/Pine parity:
  **MET by non-change** (indicator-computation.ts untouched; marker spec intact).
- US-3 `ibs` + `ibsVersion` on every doc, forward-only: **MET**
  (unconditional stamp; legs :70, 79, 122, 283, 296, 305).
- TEST bullets all covered; deviation (marker-path parity re-anchor) judged
  faithful — recorded in IMPL §Decisions.
- replay-pass.test.ts audit: clean (wiring pin only, no suppression assertions).

## Test results

- `tsx --test` targeted: **113/113 pass** (ibs-1677, marker-path-1728,
  st-cloud-function suite incl. two-day-1823 + zero-cross). `test:signal-detection`
  script: 86/86. Consumers (auto-paper-ingest, paper-stats, backtest, rs-cache):
  84/84.
- `npx jest` full suite: **365 suites / 24,636 tests green**.
- `npm run build` (functions): clean.
- **Pre-existing failures (not this task):** `replay-pass.test.ts` legs 134/168
  expect tradeId `V2L`/`V2S`; `sideTag` emits `D_V2L` since commit `1af5833e`
  (#1820). Unrelated to this diff — flagged for its owning session.

## Pass protocol

- **Pass 1** — 3 axes in parallel sub-agents: 2 major, 3 minor, 5 nits/info.
- **Pass 2** — post-fix re-verification: all in-gate fixes green (113/113),
  diff re-audited (42 lines, no collateral), residual = F-1 accepted-risk only.
- **Convergence:** clean on pass 2 — no further passes needed.
