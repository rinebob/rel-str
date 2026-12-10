**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Historical Signal Date Histogram  
**Thread Slug:** signal-date-histogram  
**Issue:** #1926  
**Thread Parent:** #1901  
**Topic Parent:** #1900  
**Task:** #1919  
**Domain:** BACKTEST  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-09  
**Last Updated:** 2026-12-09  

# UAT — SHARED: artifact contract + aggregateSignalRows (#1919)

## Scope

The SHARED area deliverable for the Historical Signal Date Histogram: the versioned `SignalHistogramArtifact` contract (row shape `s`/`d`/`dir`, per-symbol attribute table, universe counts) plus the pure `aggregateSignalRows` function every downstream area consumes — per-date distinct-symbol longs/shorts buckets driven by sector/industry/capTier/list filters. This task has **no user-facing surface** — it is a pure shared module whose consumers are the BE generator (#1920/#1921) and FE surface (#1922–#1924).

Task acceptance criteria:
1. `shared/signal-histogram-artifact.ts` exports the contract exactly per IMPL-SHARED (version const, row shape, attr table, universe counts)
2. `aggregateSignalRows` buckets per-date counts + sorted symbol lists; dedupes same (symbol,date,dir); attr-miss → UNCLASSIFIED not dropped
3. Filter semantics: AND across dimensions, OR within a dimension and within `lists`, absent/empty set = unconstrained
4. `npx jest shared/signal-histogram-aggregate.spec.ts` green

## Prerequisites

- Repo checkout at the commit containing this task's files; Node deps installed (`npm i` at root and `functions/` if stale).
- No Firebase auth/ADC needed — the module and verify script are pure computation.
- No dev server, browser, or UI involved.

## Getting to the feature

There is no route or UI surface for this task. "Getting to the feature" = exercising the real module directly:

- Spec suite: `npx jest shared/signal-histogram-aggregate.spec.ts`
- Real-runtime verify: `cd functions && npx tsx scripts/verify/backtest-signal-histogram-1919-aggregate.ts` (full usage/fail semantics: `functions/scripts/verify/backtest-signal-histogram-1919.md`)

## Automated evidence (executed this session)

- `npx jest shared/signal-histogram-aggregate.spec.ts` — 10/10 green
- `npx jest` (full suite) — 358 suites / 23,544 tests / 0 failures
- `npx tsx functions/scripts/verify/backtest-signal-histogram-1919-aggregate.ts` — 10/10 checks, `ALL CHECKS PASSED`

## Scenarios

### S1 — Contract shape is the IMPL contract

- **Confirms:** AC1 — the artifact type surface exists and is stable: `SIGNAL_HISTOGRAM_ARTIFACT_VERSION`, `UNCLASSIFIED`, `SignalHistogramRow {s,d,dir}`, `SignalHistogramSymbolAttrs {sector, industry, marketCapTier, lists[]}`, `SignalHistogramArtifact {version, generatedAt, universe, symbols, signals}`.
- **Steps:** read `shared/signal-histogram-artifact.ts` against IMPL-SHARED §Module 1; confirm `SignalHistogramDirection` is the `ZoneSignalDirection` alias (documented deviation, canonical-type rule).
- **Expected:** every field in the IMPL contract present; version = 1; sentinel = `'unclassified'`.
- **Result:** ☑ PASS — file matches the IMPL field-for-field; alias documented in header comment — 2026-12-09

### S2 — Aggregation correctness across every filter path

- **Confirms:** AC2 + AC3 — buckets, dedupe, UNCLASSIFIED fallback, AND/OR/absent-unconstrained semantics.
- **Steps:** `npx jest shared/signal-histogram-aggregate.spec.ts` — 10 specs covering every TEST-SHARED unit case (bucket math, dedupe, dual-direction, each dimension, cross-AND, OR-within, list count-once, attr-miss and missing-field UNCLASSIFIED, excluded-everything → `[]`, empty inputs, determinism).
- **Expected:** all specs pass.
- **Result:** ☑ PASS — 10/10 green — 2026-12-09

### S3 — Real-runtime verification (not mocked)

- **Confirms:** AC2 + AC3 end-to-end through the real `shared/` module under tsx — the same runtime the BE generator will use — including the JSON round-trip of an artifact-shaped payload.
- **Steps:** `cd functions && npx tsx scripts/verify/backtest-signal-histogram-1919-aggregate.ts`
- **Expected:** every check prints `PASS`; script exits 0 with `ALL CHECKS PASSED`.
- **Result:** ☑ PASS — 10/10 checks passed, exit 0 — 2026-12-09

## Manual UI/UX refinement pass

- Not applicable — no user-facing surface (pure shared module; UI arrives with FE task #1923).

## Findings

None. Review round fixed two nits in-place (helper rename `member`→`withinOrAbsent`; `MISSING_ATTRS` hoist) — confirmed by the passing S2/S3 reruns after the fix.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 contract per IMPL | S1 |
| AC2 buckets + dedupe + UNCLASSIFIED | S2, S3 |
| AC3 AND/OR/absent-unconstrained filters | S2, S3 |
| AC4 spec green | S2 |

## Regression / smoke

- `npx jest` full suite — 358 suites / 23,544 tests / 0 failures — no cross-module breakage.
- `cd functions && npm run build` — esbuild bundle succeeds with the new `@st/` aliases (tsconfig edits are the only cross-boundary change).

## Verdict

PASS — S1–S3 green; no UI surface; zero findings.

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-09 | #1919 | devin | PASS | spec 10/10; verify 10/10; full suite 23,544 green |
