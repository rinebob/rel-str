**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Persist All Signal Candidates  
**Thread Slug:** emit-all-signal-candidates  
**Issue:** #2019  
**Thread Parent:** #1996  
**Topic Parent:** #261  
**Task:** #2015  
**Domain:** INDICATOR-LIB  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-16  
**Last Updated:** 2026-12-16  

# UAT — SHARED: IBS_ALGO_VERSION export (#2015)

## Scope
`IBS_ALGO_VERSION` exported from `shared/st-ibs.ts` — the provenance scalar the
BE emit path (#2016) stamps on `st-signals` docs as `indicators.ibsVersion`.
This task delivers the export + spec pin + verify script only; no doc fields are
written yet (that is #2016), so acceptance is entirely command-line.

Task acceptance criteria:
1. `IBS_ALGO_VERSION` exported from `shared/st-ibs.ts`, documented (bump rule)
2. `shared/st-ibs.spec.ts` pins the constant (=== 1, positive integer) via `@st/ibs`
3. `partitionByIbs` / `computeIbs` / availability byte-identical
4. `npx jest shared/st-ibs.spec.ts` green

## Prerequisites
- Repo at `C:\aa\projects\rel-str`, branch `prod`, working tree containing this
  task's diff (uncommitted until `/proj ship`).
- Node + npm deps installed. No dev server, no ADC, no Firestore — this task
  has no user-facing or prod-read surface.

## Getting to the feature
No route or UI — the "feature" is a shared export. Reach it by opening
`shared/st-ibs.ts` (export at ~line 36–40, right after `IbsAvailabilityContext`)
or by running the scenarios below verbatim from the repo root.

## Automated evidence (executed this session)
- `npx jest shared/st-ibs.spec.ts --coverage=false` — 28/28 green
- `npx tsx functions/scripts/verify/indicator-lib-2015-ibs-algo-version.ts` — 5/5 PASS
- `npx jest` (full suite, run at /proj review) — 365 suites / 24,532 tests green

## Scenarios

### S1 — export present with bump-rule doc
- **Confirms:** AC1 — the export exists, is `1`, and carries the documented
  bump rule.
- **Steps:** `type shared\st-ibs.ts | findstr /n "IBS_ALGO_VERSION"` (or open
  the file); confirm a doc comment above the export naming the persisted field
  `indicators.ibsVersion` and the bump rule ("bump when computeIbs semantics
  change").
- **Expected:** `export const IBS_ALGO_VERSION = 1;` with a `/** … */` comment
  immediately above it.
- **Result:** ☒ PASS — export at `shared/st-ibs.ts:39` with `/** … */` doc naming `indicators.ibsVersion` + the computeIbs-semantics bump rule

### S2 — spec pin green via @st/ibs alias
- **Confirms:** AC2 + AC4 — the constant is pinned through the same alias the
  FE jest `moduleNameMapper` uses.
- **Steps:** `npx jest shared/st-ibs.spec.ts --coverage=false`
- **Expected:** suite passes; the describe
  `'IBS_ALGO_VERSION — persisted-doc provenance (#1996/#2015)'` contributes one
  leg (`toBe(1)`, `Number.isInteger`, `> 0`).
- **Result:** ☒ PASS — 28/28 green; new describe contributes the `toBe(1)`/`isInteger`/`>0` leg via the `@st/ibs` import

### S3 — BE alias path resolves (verify script)
- **Confirms:** the exact import path #2016's `toZoneSignal` will use resolves
  under the functions tsconfig — the leg the jest suite cannot cover.
- **Steps:** `cd functions && npx tsx scripts/verify/indicator-lib-2015-ibs-algo-version.ts`
- **Expected:** 5 `OK` lines ending `=== 5 passed, 0 failed ===`; exit code 0.
- **Result:** ☒ PASS — `=== 5 passed, 0 failed ===`, exit 0 (ran `npx tsx scripts/verify/indicator-lib-2015-ibs-algo-version.ts` under functions/)

### S4 — no behavioral change to neighbors
- **Confirms:** AC3 — `computeIbs`, availability, and `partitionByIbs` are
  untouched.
- **Steps:** `git diff shared/st-ibs.ts` — the only `+` lines are the doc
  comment + `export const IBS_ALGO_VERSION = 1;`. `git diff shared/st-signal-filter.ts`
  produces no output (file untouched).
- **Expected:** additive-only diff in st-ibs.ts; empty diff in st-signal-filter.ts.
- **Result:** ☒ PASS — `git diff shared/st-signal-filter.ts` empty; st-ibs.ts diff is additive-only (doc comment + export line)

## Manual UI/UX refinement pass
- Not applicable — no user-facing surface (constant export; docs/comments were
  reviewed in-gate at /proj review).
- **Result:** N/A — no user-facing surface

## Findings
None — three-axis review PASSed with only nits (2 fixed in-gate, 2 accepted: dead export until #2016 lands; `IBS_ALGO_VERSION`/`ibsVersion` naming asymmetry per PRD).

## Traceability
| Acceptance criterion | Scenario |
|---|---|
| AC1 export documented w/ bump rule | S1 |
| AC2 spec pin via @st/ibs | S2 |
| AC3 neighbors byte-identical | S4 |
| AC4 jest green | S2 |
| BE alias resolves (TEST doc verify relay) | S3 |

## Regression / smoke
- `npx jest` — full suite must stay green (ran at review: 365/24,532).
- `shared/st-signal-filter.spec.ts`, `tests/functions/st-signal-detection-ibs-1677.test.ts`
  untouched and green — suppression/display path unaffected.

## Verdict
PASS — S1–S4 green via command-line execution; refinement pass N/A; no findings.

## Results log
| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-16 | #2015 | devin | PASS | S1–S4 executed this session; jest 28/28; verify script 5/5 |
