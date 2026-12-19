**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Signal-Type Filtering  
**Thread Slug:** signal-type-filter  
**Issue:** #1978  
**Thread Parent:** #1969  
**Topic Parent:** #1900  
**Task:** #1981  
**Domain:** BACKTEST  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-16  
**Last Updated:** 2026-12-16  

# Code Review — BE: generator type-tagging + dedupe merge + regenerate artifact (#1981)

## Scope note

IMPL-BE's emit-tagging, `dedupeSignals` `t`-union, and `assembleArtifact`
v2 shipped under #1980 (commit `400857f2`, reviewed in
`1900-1977-1980-CODE-REVIEW-BACKTEST-signal-analytics.md`). This review's diff surface is #1981's
remainder: the regenerated committed v2 asset
(`src/assets/data/signal-histogram.json`), the extended v2 verify legs
(`scripts/verify/backtest-signal-histogram-1921-generate.ts`), in-gate
repair of the two older verify scripts broken by the required-`t`
contract (1919-aggregate, 1920-universe), the verify guide
(`backtest-signal-histogram-1921.md`), and one CONTEXT.md glossary hunk
(Canonical signal-type id + Co-fire set — other hunks foreign).

## Pass sequence

```text
First pass complete — three parallel axes: Standards no hard violations
(2 minor doc nits), Spec all ACs met (1 evidence gap: specs not run),
Thermo-nuclear 2 minor (universe.union contract drift; unregistered-id
error detail) + 2 accepted nits.
Second pass complete — serial union coverage check: every finding
captured and dispositioned; in-gate fixes applied (union declared in
contract + 4 construct sites, error-detail filter, leg-1 header, version
-pin comment); no unreviewed hunks; no new findings.
Convergence: PASS — second pass clean; remaining items are accepted nits
or waived judgement calls.
```

## Standards

No hard violations. Scripts follow the established verify-script
precedent (header legs, `ok`/`fail` helpers, `ALL CHECKS PASSED`,
exit-code contract); reads-only posture preserved (no
`ALLOW_PROD_WRITES` needed — AGENTS.md "reads are unguarded"); CONTEXT
glossary entries match section style.

- Minor — `1921-generate.ts` header leg-1 description predated the v2
  checks — **fixed in-gate** (now lists t/registry/co-fire census).
- Minor — "v2 regen on 2026-12-16" vs `generatedAt 2026-12-17T01:11Z` —
  local-date convention, counts verbatim; **waived**.
- Waived judgement calls — fixture single-`t` coverage gap (aggregate
  specs pin the path), key-idiom duplication (diagnostic scope).

## Spec

Every AC met — the moved ACs are evidenced *by the artifact itself*:

- Emit `t:[signalTypeId(sig.signalType)]` — all 75,051 rows carry
  registered `D_ST_TREND_RIDER_V{1,2}` ids (#1980 + asset evidence).
- `dedupeSignals` sorted `t` union — 19,900 co-fired rows all
  `[V1,V2]` sorted; zero inversions (#1980 + asset evidence).
- `assembleArtifact` v2 + `signalTypes` — `version:2` + snapshot
  deep-equals `SIGNAL_HISTOGRAM_TYPES` (#1980 + asset evidence).
- Regen ≈ prior count — 75,051 rows (pre-dedupe 94,951), census sums
  exactly (19,900 co-fired + 30,265 V1-only + 24,886 V2-only).
- Specs green per TEST-BE — 81/81 histogram specs; TEST-BE's dedupe/
  assemble/emit cases all present (shipped in #1980).
- E2E inspect co-fired row — leg-1 census + registered-id gates added.

No scope creep; nothing implemented-but-wrong.

## Thermo-nuclear

- Minor — `universe.union` present in asset (v1 **and** v2 — drift
  predates this task) but absent from the contract type —
  **fixed in-gate**: declared `union: number` on
  `SignalHistogramArtifact.universe` + `assembleArtifact` param +
  3 fixture sites (universe spec COUNTS, 1919 fixture, store spec
  fixture). Leg-3's `resolved ≤ union` now reads a typed field.
- Minor — unregistered-id error detail printed registered ids too —
  **fixed in-gate** (filters `!registered.has(id)`).
- Nit — co-fire `length > 0` gate — real gate (catches a merge
  regression), not a tautology; accepted as-is.
- Nit — `version === 2` literal pin — deliberate guard of the constant;
  one-word comment added.
- No issues — per-row `t` assert ordering, fixture `t` honesty (1920
  leg-3 genuinely exercises union semantics).

## Test results

- Touched histogram suites: **81/81** (5 suites).
- Full suite: **24,616/24,616 tests, 365/365 suites**.
- Verify scripts post-fix: 1919-aggregate, 1920-universe, 1921-generate
  — all `ALL CHECKS PASSED` (1921 leg 2 ground-truths vs live
  `st-signals`).
- `tsc --noEmit` clean on all touched paths (residual errors exist only
  in unrelated foreign-domain verify scripts — multi-leg-spread-1890/91,
  paper-trading-1950 — pre-existing, flagged to user).

## Findings by severity

- Critical: none.
- Major: none.
- Minor: 4 — all fixed in-gate (header doc, `union` contract drift,
  error detail, version-pin comment) or waived (date wording).
- Nit: 2 — co-fire gate, pin comment; accepted.

## Verdict

**PASS**
