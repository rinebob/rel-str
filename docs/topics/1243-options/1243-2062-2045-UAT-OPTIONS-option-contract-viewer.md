**Topic:** Option Contract Time-Series Viewer  
**Topic Slug:** option-contract-viewer  
**Thread:** Strategy List Option Chart Port  
**Thread Slug:** option-chart-strategy-lists  
**Issue:** #2062  
**Thread Parent:** #1963  
**Topic Parent:** #1243  
**Task:** #2045  
**Domain:** OPTIONS  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-19  
**Last Updated:** 2026-12-19  

# UAT — FE-1: minted-row emit — closeDate markers + missing-leg-data (#2045)

## Scope

FE-1 taught `rowsToMixedEntries` two minted-aware behaviors:

1. **closeDate markers** — each minted leg's `closeDate` joins the
   emitted bucket's `markerDates` so a closed position's span marks
   open→close. Lands on **both** emit arms (contract and spread — the
   IMPL §6 as-built note records the spread-arm-only spec text was
   widened deliberately: a closed single-leg position also spans
   open→close).
2. **`missing-leg-data` rejection** — rows with absent or empty `legs`
   now bucket to a named rejection instead of throwing inside
   `singleOptionLeg`; `legsSignature`/`singleOptionLeg` gained
   `?.`/`= []` guards so every public surface degrades cleanly.
   `RejectedReason` extended; exhaustive `rejectionReasonLabel` switch
   gained the `'position has no leg data'` case.

Task acceptance criteria:
1. `rowsToMixedEntries` emits `PlottedContractEntry` for 1-leg minted rows / `PlottedSpreadEntry` for ≥2-leg
2. `markerDates` = [openDate] + `closeDate` when present
3. Missing/`legs`-absent rows → named `missing-leg-data` rejection
4. `rowEmitKey`/`legsSignature`/`toPairLines`/`singleOptionLeg` unchanged on both row kinds

Review-round fixes this UAT also confirms:
- `minted` spec factory hoisted to file scope (dedup)
- `missing-leg-data` label spec added (`rejectionReasonLabel` coverage)
- `toMatchObject` marker asserts

Descoped/deferred:
- **Live UI check** — no runtime producer exists until FE-3's positions
  adapter (#2047). This task is emit-util-level; evidence is spec-level.
- **Legs-absent template guard** — picker/table `@for (row.legs)` is
  unguarded but unreachable without a producer; recorded on the QA issue
  for #2047 to wire `row.legs ?? []` when real data lands.

## Prerequisites

- Repo at `C:\aa\projects\rel-str`, `prod` branch, node modules installed.
- No services, credentials, accounts, seed data, or feature flags —
  every scenario is a `npx jest` / `npx tsc` command.

## Getting to the feature

No route or entry point — this task has **no runtime-reachable surface**
yet. The emit path changes behavior only for rows no code path can
produce until #2047 ships the positions adapter. The feature is
exercised through the test seams below; the tester does not open the app.

## Automated evidence (executed this session)

- `npx jest contract-list-emit option-chart-services --coverage=false` — **60/60 green** (5 new emit specs + label assertion)
- `npx tsc --noEmit` — clean on all touched files (15 pre-existing errors in committed `scripts/bulk-swing-sweep.ts` + `portfolio-dashboard.store.spec.ts` — unrelated, on HEAD)
- `npx jest` full suite — 364/366 suites, 24,789/24,796 green; the 7 failures were all under **foreign in-flight edits** (sess-20261206-ohlc, #1892) — all 4 implicated suites re-run clean (177/177)

## Scenarios

### S1 — closeDate markers on both emit arms
- **Confirms:** AC 1, 2 — closed minted positions mark open→close on
  contract AND spread entries; open positions emit no phantom close.
- **Steps:** `npx jest contract-list-emit.util.spec --coverage=false`
- **Expected:** specs green — closed 2-leg minted spread →
  `markerDates: ['2026-03-24', '2026-04-10']`; closed 1-leg → same on
  the contract entry; open minted spread → `['2026-03-24']` only.
- **Result:** ☑ PASS — 21/21 emit specs green (2026-12-19)

### S2 — legs-absent rows reject as missing-leg-data
- **Confirms:** AC 3 — absent AND empty `legs` collapse into one named
  rejection bucket; no public surface throws.
- **Steps:** `npx jest contract-list-emit.util.spec --coverage=false`
- **Expected:** spec green — both malformed rows → one
  `reason: 'missing-leg-data'` rejection; `toPairLines` → `[]`;
  `rowEmitKey` no-throw and identical on both.
- **Result:** ☑ PASS (2026-12-19)

### S3 — missing-leg-data rejection label
- **Confirms:** AC 3's user-facing surface — the rejection chip renders
  a real label, switch stays exhaustive.
- **Steps:** `npx jest option-chart-services.spec --coverage=false`
- **Expected:** spec green —
  `rejectionReasonLabel('missing-leg-data')` ===
  `'position has no leg data'`.
- **Result:** ☑ PASS — 39/39 services specs green (2026-12-19)

### S4 — pick-doc rows unchanged (regression pin)
- **Confirms:** AC 4 — the change is additive for minted legs only;
  pick-doc lifecycle is untouched.
- **Steps:** `npx jest contract-list-emit.util.spec --coverage=false`
- **Expected:** spec green — pick-doc spread emits
  `markerDates: ['2026-03-24']` (no closeDate exists on pick-doc legs);
  all 16 pre-existing emit specs unmodified and green.
- **Result:** ☑ PASS (2026-12-19)

### S5 — regression: touched files compile + full suite
- **Confirms:** nothing downstream broke; the new `RejectedReason`
  member hit every exhaustive consumer.
- **Steps:** `npx tsc --noEmit`; `npx jest --coverage=false`
- **Expected:** tsc clean on touched files (only pre-existing foreign
  noise); suite green modulo known foreign flake.
- **Result:** ☑ PASS — tsc clean on touched files; suite 24,789/24,796
  with all 7 failures verified foreign (sess-ohlc #1892) and re-run
  clean (2026-12-19)

## Manual UI/UX refinement pass

- No render surface changed — this task is emit-util + a rejection
  label. The minted render arms were DOM-verified in #2044's UAT (S4/S5)
  and are unchanged here.
- Live in-app inspection **deferred** — no producer exists; legs-absent
  and minted rows are unreachable at runtime until #2047 lands the
  positions adapter.
- **Result:** ☑ PASS (spec-level) — live-visual deferred to #2048,
  recorded

## Findings

- **None new.** Carried checklist items (recorded on #2062):
  - `closeDate <= expiration` — **verified by construction** (settlement
    writer stamps observed-close date; `paper-trading-engine-settlement-724`
    pins weekday + weekend-expiry cases).
  - Latent template guard — picker/table `@for (row.legs)` unguarded;
    #2047 must wire `row.legs ?? []` (or a row-level arm) when the
    adapter produces real minted docs.
  - Flagged minors (documented in the CODE-REVIEW findings ledger, not
    blocking): `boundVisible` closeDate-as-openDate edge; closeDate
    round-trips through the `date,id` textarea as a pseudo-pick.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 contract/spread emit for minted rows | S1 |
| AC2 markerDates = openDate + closeDate | S1 |
| AC3 missing-leg-data rejection | S2, S3 |
| AC4 emit helpers unchanged on both row kinds | S4 |
| Review fix: factory hoist | S1–S4 (all specs use it) |
| Review fix: label spec | S3 |
| Review fix: toMatchObject idiom | S1, S4 |

## Regression / smoke

- [x] pick-doc emit unchanged — all 16 pre-existing emit specs green
- [x] rejection labels for `wrong-underlying`/`unsupported-spread`/`stock-legs` unchanged — services specs green
- [x] `RejectedReason` exhaustive switch — tsc proves no missed case
- [x] legs-absent rows can no longer throw in `singleOptionLeg`/`legsSignature`/`rowEmitKey`/`toPairLines` — S2
- [x] full suite green modulo verified-foreign flake — S5

## Verdict

**PASS** — all five scenarios green; evidence is spec-level with
live-visual explicitly deferred to #2048 (no producer exists).

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-19 | #2045 | sess-20261217-495b | PASS | 5/5 scenarios green; live-visual deferred to #2048; legs-absent template guard carried to #2047 |
