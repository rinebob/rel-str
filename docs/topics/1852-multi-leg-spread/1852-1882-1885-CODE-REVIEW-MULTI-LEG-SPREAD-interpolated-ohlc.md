**Topic:** Interpolated OHLC Options  
**Topic Slug:** interpolated-ohlc  
**Thread:** Spread Candles  
**Thread Slug:** spread-candles  
**Issue:** #1882  
**Thread Parent:** #1853  
**Topic Parent:** #1852  
**Task:** #1885  
**Domain:** MULTI-LEG-SPREAD  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# Code Review — SHARED: PlottedEntry union + PlottedSeriesResponse + spread-contracts batch/OHLC types

## Scope

Shared contract widening for spread-candles plotting: `shared/spread-contracts.ts` rewritten to SA-verified wire shapes; `shared/options-contract-contracts.ts` `PlottedEntry` → `PlottedContractEntry | PlottedSpreadEntry` union + `isSpreadEntry` + `PlottedSeriesResponse`; `PlottedContract.id` record key; union-narrowing guards across the emit utils, load services, store feature, and page component; spec + verify script. 13 tracked files + `shared/spread-contracts.spec.ts`, `scripts/verify/multi-leg-spread-1885-contracts.ts` + `.md`.

## Standards

- **No file-size violations** — largest changed file ~300 lines (`spread-contracts.ts` 239, spec 176, verify script 147); all under the 300-line target.
- **Dead-code rule (guideline §3)** — `@deprecated` legacy types (`Spread`, `SpreadStatus`, run/job enums, `SpreadListDoc`, `SpreadType.CUSTOM`, `price?`) retained deliberately: living readers (condemned spread-chart page + run infra) still compile against them; staged deletion tracked in tasks #1889/#1893 and the amended issue AC.
- **Contract baseline** — SA wire shapes verified field-for-field against `av-proxy-api/functions/src/v2/partner/spread-request.types.ts` + `spread-time-series-batch-partner.ts`: `mark`/`bid`/`ask`/greeks as strings, all-or-nothing OHLC, `SpreadBatchResponse` envelope (`{ok,total,succeeded,failed,results[]}`), no `legs` in batch success items, `SpreadErrorCode` values, no `entryDate` on `SpreadRequest` (ours is documented FE-side-only). Mock-free task (pure types); `scripts/verify/` script is the standing contract check.
- **Nit** — three `as PlottedContractEntry` casts in `option-chart.component.spec.ts` (541, 555, 589). Union-narrowing cast, not a contract-masking assertion; the chips under test are contract entries by construction. Acceptable; an `isSpreadEntry` guard would assert the same thing more verbosely.
- **Nit (suppressed)** — wire-shape pins overlap between the jest spec and the tsx verify script. Justified: different runners (suite vs. run-all); the verify script is the project's standing convention.

## Spec

Acceptance criteria accounting (issue #1885, as amended):

| AC | Verdict |
|---|---|
| `PlottedEntry` discriminated union + `isSpreadEntry` | **Met** — exact IMPL §1 shape; spread arm has no `contractId`, `label` top-level |
| `PlottedSeriesResponse` + V2 assignability | **Met** — pinned in spec + verify script |
| `SpreadObservation` OHLC + response envelope | **Met** — envelope required (not `?`) via `SpreadOhlcEnvelope`; stronger than AC, matches SA's always-emitted envelope |
| Batch types per SA wire shape | **Met** — named `SpreadBatch*` after SA's own file names (AC's `SpreadTimeSeriesBatch*` names were pre-verification guesses; issue amended) |
| Dead types deleted | **Deferred** — readers still live; issue body amended to stage deletion into #1889/#1893 |
| `tsc --noEmit` clean | **Met** — FE + BE clean; only pre-existing unrelated errors (portfolio-dashboard specs, bulk-swing-sweep) |

IMPL §1–2: all shapes as specified; `SpreadBatchErrorResponse` + `SpreadBatchItemSuccess`/`Failure` splits are additive wire accuracy. TEST-SHARED targets for this task's scope all land (type-compat check, `isSpreadEntry` both arms, wire pins); utils truth tables are #1886's scope. The TEST doc's fixture + normalize bullet were stale (old `price`/numeric-greeks assumption vs. verified `mark`/string wire) — corrected during this review.

Covered additions: `PlottedContract.id` (record key — union made `entry.contractId` unsafe as identity), FE narrowing guards (required by the tsc-clean AC), `SpreadDefinition.entryDate?` flagged FE-side-only in a field comment.

## Thermo-nuclear

- **Minor** — `PlottedContract.id` duplicates `entry.contractId` for contract entries until #1891 produces spread records. Two identity sources transiently; the alternative (deriving the key per consumer site) scatters the signature rule — the explicit field is the honest seam.
- **Minor** — `PlottedContract.parsed` stays `ParsedOccContractId` (contract-arm shape). Spread records will need a widened `parsed`/record in #1891 — honest today since only contract records are constructible.
- **Nit** — textarea rewrite emits `{date},{label}` for spread entries — doesn't re-parse (round-trip deferred per PRD; comment marks it interim).
- **Code-judo check** — the union-now/guards-later split is the right cut: each guard site is semantically correct (`spread.symbol` drives `dominantUnderlying`/`retargetUnderlying`; the `loadPlotted` skip is the #1891 fetch-branch seam). No simpler reframe found that preserves the IMPL's "contract callers can't silently see a spread record" guarantee.
- `git diff --check` clean.

## Test results

- Full suite: **356/356 suites, 23,058 tests green** (post-refactor run).
- `shared/spread-contracts.spec.ts`: 7 tests — wire shapes, union narrowing, V2→`PlottedSeriesResponse` assignability.
- `scripts/verify/multi-leg-spread-1885-contracts.ts`: 16 checks OK; registered in `run-all.ts` + README + guide.
- `tsc --noEmit` clean on `src` + `functions`.

## Pass sequence

```text
First pass complete — 0 critical/major; 3 minor, 3 nit (spec casts, label round-trip gap, transient id duplication); TEST doc stale fixture found and fixed.
Second pass complete — full diff re-scanned for uncovered hunks/error paths; no new findings; AC accounting verified against amended issue body.
Convergence: PASS — axes agree; all ACs met or deliberately staged; remaining items are task-sequenced (#1886 utils, #1891 fetch branch, #1889/#1893 deletions).
```

## Findings by severity

- **Critical:** none
- **Major:** none
- **Minor:** `PlottedContract.id`/`entry.contractId` transient dual identity (resolves in #1891); `PlottedContract.parsed` contract-only shape (widen in #1891)
- **Nit:** `as PlottedContractEntry` spec casts ×3; spread-entry textarea lines don't round-trip (deferred per PRD); spec/verify wire-pin overlap (conventional)

## Verdict

**PASS** — all acceptance criteria met or deliberately staged with issue-body amendments; no critical or major findings. Remaining work is explicitly task-sequenced (utils #1886, emit/load branches #1890/#1891, decommission #1889/#1893).
