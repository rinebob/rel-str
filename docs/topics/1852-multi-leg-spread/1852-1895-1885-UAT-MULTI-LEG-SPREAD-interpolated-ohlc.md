**Topic:** Interpolated OHLC Options  
**Topic Slug:** interpolated-ohlc  
**Thread:** Spread Candles  
**Thread Slug:** spread-candles  
**Issue:** #1895  
**Thread Parent:** #1853  
**Topic Parent:** #1852  
**Task:** #1885  
**Domain:** MULTI-LEG-SPREAD  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# UAT — SHARED: PlottedEntry union + batch/OHLC types (#1885)

## Scope

Shared contract widening for spread-candles plotting: `PlottedEntry` is now a
discriminated union (`PlottedContractEntry | PlottedSpreadEntry`) with an
`isSpreadEntry` narrow; `PlottedSeriesResponse` is the common stored-data shape;
`shared/spread-contracts.ts` carries the SA-verified wire shapes (string
`mark`/`bid`/`ask`, all-or-nothing interpolated OHLC, `SpreadBatch*` request/
response + `SpreadErrorCode`); `PlottedContract` gained the `id` record key.
Legacy run/list types remain `@deprecated` until their readers die in
#1889/#1893.

Task acceptance criteria (as amended on the issue):
1. `PlottedEntry` discriminated union + `isSpreadEntry` narrow
2. `PlottedSeriesResponse` added; `PartnerHistoricalOptionsContractV2Response` assignable
3. `SpreadObservation` += `open?/high?/low?`; `SpreadTimeSeriesResponse` += envelope
4. Batch types defined per SA wire shape
5. Dead types deleted — STAGED to #1889/#1893 (readers still live)
6. `npx tsc --noEmit` clean on functions + src

Descoped to later tasks: spread producers (#1890), `loadPlotted` spread branch
(#1891), leg→definition/classify/key/label/normalize utils (#1886).

## Prerequisites

- Node/npm on PATH; repo at `c:\aa\projects\rel-str`; no credentials, ADC, or
  Firestore needed — all checks are offline.
- Concrete fixture used throughout (corpus-verified): `QQQ261016C00710000`
  ($710 call, exp 2026-10-16) and `QQQ261016C00720000` ($720 call) — the legs of
  the `2026-06-01` QQQ vertical used in the spec and verify fixtures.
- The dev server is already running — do NOT start a server, and do NOT open a
  browser for the tester. Write every step against the already-running app.

## Getting to the feature

No user-facing surface — this task is shared types + compile-time guards. The
nearest visible surface is a **regression** check: route `/options/chart`,
entry point: nav → "Options" → chart page; the contract-list button in the left
panel emits the `date,id` lines that ride the touched union/emit code.

## Automated evidence (executed this session)

- `npx jest shared/spread-contracts.spec.ts --coverage=false` — 7 tests green
- `npx tsx scripts/verify/multi-leg-spread-1885-contracts.ts` — 16 checks OK
- `npx tsc --noEmit -p tsconfig.json` (FE) — clean (pre-existing unrelated
  errors only: portfolio-dashboard specs, `scripts/bulk-swing-sweep.ts`)
- `cd functions && npx tsc --noEmit` — clean
- `npx jest --coverage=false` — 356/356 suites, 23,058 tests green

## Scenarios

### S1 — Spec pins the SA wire shapes + union
- **Confirms:** AC 1–4 — `SpreadObservation` string mark/OHLC, batch
  request/response envelopes, single-spread legs+envelope, union both arms,
  `PlottedSeriesResponse` assignability.
- **Steps:** `npx jest shared/spread-contracts.spec.ts --coverage=false`
- **Expected:** `Tests: 7 passed`.
- **Result:** ☒ PASS — `Tests: 7 passed` (2026-12-08)

### S2 — Verify script exercises real aliases + wire parity
- **Confirms:** AC 1–4 through `@spread/contracts` / `@options-contract/contracts`
  tsconfig aliases (same resolution the app uses); spread arm carries no
  `contractId`; batch success items carry no `legs`.
- **Steps:** `npx tsx scripts/verify/multi-leg-spread-1885-contracts.ts`
- **Expected:** every line `OK`, ends `All checks passed`, exit 0.
- **Result:** ☒ PASS — 16 checks OK, `All checks passed` (2026-12-08)

### S3 — Union narrowing is compile-enforced
- **Confirms:** AC 1, 6 — contract readers can't silently see a spread record:
  every `entry.contractId` identity read routes through `PlottedContract.id` or
  a `isSpreadEntry` guard; `parsePlottedEntries`/emit utils produce
  `PlottedContractEntry[]` only.
- **Steps:** `npx tsc --noEmit -p tsconfig.json`; `cd functions && npx tsc --noEmit`
- **Expected:** no errors in changed files (only the pre-existing baseline
  errors listed under Automated evidence).
- **Result:** ☒ PASS — FE + BE `tsc --noEmit` clean; Angular template build also clean after F1 fix (2026-12-08)

### S4 — Full-suite regression
- **Confirms:** the union refactor didn't break the plotted-pipeline callers
  (chips, focus, emit, loadPlotted).
- **Steps:** `npx jest --coverage=false`
- **Expected:** all suites pass.
- **Result:** ☒ PASS — 356/356 suites, 23,104 tests (2026-12-08)

### S5 — UI regression smoke (contract path unchanged)
- **Confirms:** the live page still parses/emits contract entries — the union
  didn't disturb the paste→chip→series path that FE tasks build on.
- **Steps:** on `/options/chart`, paste the literal lines below into the
  contract-id textarea and click Load:
  ```
  2026-06-01,QQQ261016C00710000
  QQQ261016C00720000
  ```
- **Expected:** two chips render (710C with an open-date marker, 720C bare),
  both series plot, no reject notice for either token.
- **Result:** ☒ PASS — user-verified 2026-12-08: two chips render (710C with open-date marker, 720C bare), both series plot, no reject notice

## Manual UI/UX refinement pass

- Not applicable for a user surface — no new UI ships in this task. S5 covers
  the only affected visible surface as a regression smoke.
- **Result:** ☒ PASS — no new UI ships; S5 confirmed the affected surface unchanged

## Findings

**F1 — Angular template still read `entry.contractId` (found + fixed in-place).**
`tsc --noEmit` does not check Angular templates, so six `.entry.contractId`
reads in `option-chart.component.html` (chip track/highlight/pin/hidden/pin-
icon/aria-label, lines 631-666) slipped past the review's typecheck AC and
broke `ng serve` with TS2339. Fixed in place: all six now read `c.id` (the
record key), rebuild green, no behavior change. Lesson for the gate: Angular
template typecheck requires an actual `ng build`/`ng serve` — record `npx ng
build` as the AC-6 verifier for tasks touching templates.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 union + `isSpreadEntry` | S1, S2, S3 |
| AC2 `PlottedSeriesResponse` assignability | S1, S2 |
| AC3 OHLC + envelope fields | S1, S2 |
| AC4 batch types per SA wire | S1, S2 |
| AC5 dead types staged (#1889/#1893) | S3 (compiles w/ readers), review doc |
| AC6 `tsc --noEmit` clean | S3, S4 |
| Union-refactor regression (chips/emit/loadPlotted) | S4, S5 |

## Regression / smoke

- `npx jest --coverage=false` — full suite
- `/options/chart` contract paste → chips/series (S5)

## Verdict

PASS — S1–S5 green; one defect found and fixed in-place (F1: template `entry.contractId` → `c.id`); no open findings.

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-08 | #1885 | Devin + user (S5) | PASS | F1 template narrowing found at QA, fixed in-place; S5 user-confirmed on live dev server |
