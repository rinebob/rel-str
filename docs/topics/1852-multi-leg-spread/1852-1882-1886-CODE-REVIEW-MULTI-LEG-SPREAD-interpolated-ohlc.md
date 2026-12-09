**Topic:** Interpolated OHLC Options  
**Topic Slug:** interpolated-ohlc  
**Thread:** Spread Candles  
**Thread Slug:** spread-candles  
**Issue:** #1882  
**Thread Parent:** #1853  
**Topic Parent:** #1852  
**Task:** #1886  
**Domain:** MULTI-LEG-SPREAD  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# Code Review — Task #1886: SHARED spread-definition.utils

## Verdict: PASS

Zero critical, zero major, zero minor. Three nits. All acceptance criteria met; two deliberate deviations from the draft plan documented and amended on the doc + issue (same convention as the #1885 SA-wire amendment).

## Scope of this review

`shared/spread-definition.utils.ts` (new, ~185 lines) + `shared/spread-definition.utils.spec.ts` (new, 27 tests) + `scripts/verify/multi-leg-spread-1886-utils.ts` + `.md` + `scripts/verify/README.md` row + `run-all.ts` registration + `@spread/definition-utils` alias in `tsconfig.json`, `functions/tsconfig.json`, `jest.config.js`.

## Pass sequence

1. **First pass** — three axes over the task diff: no critical/major/minor; nits N1–N3 below.
2. **Second pass** — coverage sweep over the whole diff: every hunk attributed to an axis; SA validation table re-checked line-for-line against `av-proxy-api` `spread-time-series-discovery.md` §Validation Rules; error paths (all three reject reasons) exercised by spec + verify. No new findings.
3. **Convergence:** PASS — axes agree, ACs met or deliberately amended, pure-function module fully exercised by deterministic specs + offline verify legs.

## Standards axis — clean

- File sizes, single responsibility, no duplication or dead code; shared-module conventions followed (header docstring, sibling relative imports, `import type` discipline, `import { X, type Y }` grouping).
- Spec follows the shared-spec convention (relative imports — fixed during second pass of implementation).
- Verify-script convention matches #1885's established pattern: numbered legs, `check()` helper, FAIL-loud, exit code, no credentials, permanent committed artifact + task guide + README row + run-all registration.
- Alias registration follows the `@{domain}/{file}` convention in all three configs (root tsconfig, functions tsconfig, jest moduleNameMapper).

## Spec axis — all ACs met

| AC | Status |
|---|---|
| `classifySpreadType` truth table per SA rules, else `null` | Met — mirrors SA's table verbatim incl. direction constraints (vertical = one long + one short; straddle/strangle = same direction; iron_condor = 2 long + 2 short + 4 distinct strikes); spec covers each shape + each reject class + permutations |
| `positionLegsToSpread` verbatim mapping + named rejects | Met — `optionType` from OCC contractId parse (authoritative), `strike`/`expiration` verbatim, `side`→`direction`; **deviation**: input widened `PositionOptionLeg[]`→`PositionLeg[]` and third reason `contains-stock-leg` added — a stock leg can't be rejected by name if the signature can't receive it; IMPL §3 + issue amended |
| `spreadRecordKey` order-independent + field-sensitive | Met — canonical sort join; spec pins reversal + per-field mutation |
| `spreadLabel` `{date} {templateId}` | Met — degrades to whichever part exists |
| `spreadResultToPlottedData` → `PlottedSeriesResponse` | Met — **deviation**: AC said `price`→`mark` number→string conversion, but the verified SA wire emits string `mark` (TEST doc was already corrected); impl passes strings through and excludes legacy `price`. Issue AC amended |
| Dense spec coverage | Met — 27 tests; truth table + permutations + rejects + negative/zero + absent-preservation + no-leakage + assignability |

## Thermo-nuclear axis — clean

- Deep-module verdict: five small pure functions forming one seam (legs → definition/key/label/normalized-data) — exactly the surface BE (#1887/#1888) and FE (#1890–#1892) both need.
- `classifySpreadType` mirrors SA's validation table literally rather than going table-driven — the right call: the SA-mirror mapping stays legible, and adding a descriptor DSL for four shapes would obscure the rule correspondence.
- Absent-preservation via conditional spreads is correct and pinned (`open`/`high`/`low`/`bid`/`ask` never synthesize `undefined`-keys that JSON would emit).
- `direction: l.side === TradeSide.LONG ? 'long' : 'short'` — honest enum→literal mapping (string-enum members aren't literal-assignable).
- No NgRx/Firebase/Angular surface — Dr. Reed lens N/A.

## Findings

| Sev | Finding | Disposition |
|---|---|---|
| nit | `debitOrCredit: 'debit' as SpreadBatchItemSuccess['debitOrCredit']` in spec + verify — `DebitOrCredit.DEBIT` is the enum member; the assert is a literal-coerce, not type-erasure | Cosmetic; leave |
| nit | `jest.config.js` diff also carries a foreign hunk (`testPathIgnorePatterns += <rootDir>/.agents/` — another session's change) | Stage hunk-level at ship; leave in tree |
| nit | `spreadLabel` returns `''` when both args absent | Documented + spec-pinned; fine for an interim label |

## Test results

- `shared/spread-definition.utils.spec.ts` — **27/27 green** (red-first: module-missing TS2307 → green)
- `scripts/verify/multi-leg-spread-1886-utils.ts` — **21/21 OK**, no credentials
- Full jest suite — **357/357 suites, 23,391 tests green**
- `npx tsc --noEmit` clean FE + BE (pre-existing unrelated errors in portfolio-dashboard/bulk-swing-sweep specs excluded)

## Notes for QA

- No user-facing surface — SHARED types/utils only; QA scenarios are spec/verify/typecheck + downstream-consumer spot checks, same shape as #1885's UAT.
- `entryDate` on `SpreadDefinition` is FE-side only — flagged in the type; callers must strip before POSTing (BE task #1888 owns that boundary).
