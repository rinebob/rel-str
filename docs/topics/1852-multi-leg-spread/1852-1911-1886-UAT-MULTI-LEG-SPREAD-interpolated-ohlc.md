**Topic:** Interpolated OHLC Options  
**Topic Slug:** interpolated-ohlc  
**Thread:** Spread Candles  
**Thread Slug:** spread-candles  
**Issue:** #1911  
**Thread Parent:** #1853  
**Topic Parent:** #1852  
**Task:** #1886  
**Domain:** MULTI-LEG-SPREAD  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# UAT — Task #1886: SHARED spread-definition.utils

## Scope

`shared/spread-definition.utils.ts` — five pure helpers consumed by the upcoming BE callable (#1887/#1888) and FE integration (#1890–#1892): `positionLegsToSpread` (PositionLeg[] → SpreadDefinition or named reject), `classifySpreadType` (SA-mirrored truth table), `spreadRecordKey` (deterministic leg-set signature), `spreadLabel` (interim chip label), `spreadResultToPlottedData` (SA batch item → PlottedSeriesResponse). No user-facing surface.

## Prerequisites

Repo checkout on `prod`; no credentials, no services, no dev server needed. All evidence is command-line.

## Getting to the feature

No route — SHARED module only. All verification is command-line from the repo root (`c:\aa\projects\rel-str`).

## Automated evidence

```powershell
npx jest shared/spread-definition.utils.spec.ts --coverage=false   # S1
npx tsx scripts/verify/multi-leg-spread-1886-utils.ts              # S2
npx tsc --noEmit                                                    # S3 (FE)
cd functions; npx tsc --noEmit                                      # S3 (BE)
npx jest --coverage=false                                          # S4
```

## Scenarios

### S1 — Spec truth table green

- **Confirms:** every AC's unit coverage — classify truth table (4 shapes + direction/count/expiration rejects + permutations), `positionLegsToSpread` mapping + named rejects, key determinism, label degrade, normalization (negative/zero/absent/leakage).
- **Steps:** run the jest command above.
- **Expected:** `Tests: 27 passed`.
- **Result:** PASS — 27/27 green.

### S2 — Verify script green

- **Confirms:** the same behaviors live-run outside jest via the permanent verify artifact (21 checks, incl. SA-table conformance legs + named-reject legs + normalization legs).
- **Steps:** `npx tsx scripts/verify/multi-leg-spread-1886-utils.ts`.
- **Expected:** every leg `OK`, ends `ALL CHECKS OK`, exit 0.
- **Result:** PASS — 21/21 OK.

### S3 — Cross-side typecheck + alias resolution

- **Confirms:** `@spread/definition-utils` resolves in both tsconfigs and the module typechecks from FE and functions sides (the consumers' compile surface).
- **Steps:** `npx tsc --noEmit` (repo root), then `cd functions && npx tsc --noEmit`.
- **Expected:** no new errors (pre-existing unrelated errors in `scripts/portfolio-dashboard`/`bulk-swing-sweep` specs are documented exclusions).
- **Result:** PASS — both clean.

### S4 — Full regression suite

- **Confirms:** no existing suite broke.
- **Steps:** `npx jest --coverage=false`.
- **Expected:** all suites pass.
- **Result:** PASS — 357/357 suites, 23,391 tests.

### S5 — SA validation-table conformance (doc cross-check)

- **Confirms:** `classifySpreadType` mirrors SA's deployed rules, not invented ones — AC #1's "per SA's validation rules."
- **Steps:** compare `av-proxy-api/docs/partner/options-data/spread-time-series-discovery.md` §Validation Rules table (lines ~193–196) against the classify branches in `shared/spread-definition.utils.ts` and the spec's named cases.
- **Expected:** vertical = same type+exp, diff strikes, one long+one short; straddle = call+put same strike+exp same direction; strangle = same minus same strike; iron_condor = 4 legs same exp, 2C+2P, 2L+2S, 4 distinct strikes. Everything else → `null`.
- **Result:** PASS — implementation mirrors the table verbatim (direction constraints included); spec names each SA rule it mirrors.

## Manual UI/UX refinement pass

Not applicable — no user-facing surface. SHARED types/utils only (same shape as #1895).

## Findings

None.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| classifySpreadType per SA rules, else null | S1, S2, S5 |
| positionLegsToSpread verbatim + named rejects | S1, S2 |
| spreadRecordKey order-independent + field-sensitive | S1, S2 |
| spreadLabel `{date} {templateId}` | S1, S2 |
| spreadResultToPlottedData → PlottedSeriesResponse | S1, S2 |
| Dense spec coverage | S1 |
| Cross-side alias/typecheck + suite regression | S3, S4 |

## Regression / smoke

- `shared/` sibling specs untouched — full suite (S4) covers them.
- `jest.config.js` carries a foreign-session hunk (`.agents/` ignore) staged separately — noted for ship.

## Verdict

**PASS** — all five scenarios green; no findings; ship-eligible.

## Results log

| Date | Run | Result |
|---|---|---|
| 2026-12-08 | S1–S5 executed fresh during `/proj qa` | PASS |
