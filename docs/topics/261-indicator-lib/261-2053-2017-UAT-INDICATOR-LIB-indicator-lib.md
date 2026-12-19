**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Persist All Signal Candidates  
**Thread Slug:** emit-all-signal-candidates  
**Issue:** #2053  
**Thread Parent:** #1996  
**Topic Parent:** #261  
**Task:** #2017  
**Domain:** BE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-19  
**Last Updated:** 2026-12-19  

# UAT — BE post-deploy emit-all-candidates census verify script (#2017)

## Scope

Post-deploy census verification for #2016's emit-all-candidates widening:
the script audits the persisted `st-signals` corpus — asserts
`indicators.ibsVersion` on post-deploy docs, recomputes the emitted ∪
suppressed candidate sets per `(timeframe, barDate)` from live bars, and
counts docs that would have been suppressed pre-#2016 via
`direction` + `indicators.ibs` + threshold re-derivation.

Task acceptance criteria:
1. Script reads prod `st-signals` (read-only — no `ALLOW_PROD_WRITES` needed)
2. Asserts `indicators.ibsVersion` present on docs written after ship
3. Re-derives would-be-suppressed classification and reports count (> 0
   expected on a symbol with suppressed candidates)
4. FAIL-loud on regression (zero stamped docs / zero formerly-suppressible
   docs where corpus has candidates past the threshold)
5. Registered in `functions/scripts/verify/run-all.ts` + `README.md` row
6. Prior art convention followed (`indicator-lib-1823-twoday-emission`)

Review-round fixes this UAT also confirms (CODE-REVIEW F-1..F-9):
- F-1: `wouldBeSuppressed` accepts the uppercase `StSignalDirection` enum —
  the enum boundary self-test leg must PASS.
- F-2/F-4: `SINCE` defaults to PT market date; parity is filtered to the
  `_ST_TREND_RIDER_` family.
- F-7/F-8: per-symbol missing-index leg; self-test `now` pin.

## Prerequisites

- `cd functions` — all commands run from the functions directory.
- ADC credentials present (prod Firestore read; the same account used by
  every verify script). Read-only — no `ALLOW_PROD_WRITES` needed.
- The emit-all function change (#2016) is **not yet deployed** — default
  mode is the correct invocation pre-deploy; `EXPECT_LIVE=1` is the
  post-deploy assertion mode (its FAIL pre-deploy is itself evidence that
  the leg is live, see S4).

## Getting to the feature

There is no UI surface — the feature is a verify script:

```powershell
cd functions
npx tsx scripts/verify/indicator-lib-2017-emit-all-candidates.ts
```

Task guide: `functions/scripts/verify/indicator-lib-2017-emit-all-candidates.md`.

## Automated evidence (executed this session)

- `npx tsx scripts/verify/indicator-lib-2017-emit-all-candidates.ts` — 15/15 PASS (default mode)
- `SINCE=2026-12-01 npx tsx ...` — 15/15 PASS (5 real corpus docs classified unstamped)
- `npx tsc --noEmit -p tsconfig.json` — zero errors on the new file
- `npx jest --coverage=false` — 366 suites / 24,791 tests green

## Scenarios

### S1 — script exists + registered
- **Confirms:** AC5 — registration in run-all + README.
- **Steps:**
  ```powershell
  cd functions
  Select-String -Path scripts/verify/run-all.ts -Pattern "2017-emit-all"
  Select-String -Path scripts/verify/README.md -Pattern "2017-emit-all"
  ```
- **Expected:** one line each in run-all's scripts array; a README table
  row + numbered-list item.
- **Result:** ☑ PASS — `run-all.ts:114` `'indicator-lib-2017-emit-all-candidates.ts'`;
  `README.md:123` table row; `README.md:212` numbered item 92.

### S2 — default run: self-test FAIL-loud + census green
- **Confirms:** AC1–AC3 — script reads prod read-only, self-test fixtures
  prove emit-all end-to-end offline, census machinery runs on the real
  corpus.
- **Steps:**
  ```powershell
  cd functions
  npx tsx scripts/verify/indicator-lib-2017-emit-all-candidates.ts
  ```
- **Expected:** 8 self-test PASS lines (suppressed LONG/SHORT emit stamped
  records; enum boundary pin), per-symbol `series loaded` +
  `every recomputed signal carries its bar index` PASS, corpus line, exit 0.
- **Result:** ☑ PASS — 15/15; 8 self-test legs green incl. enum boundary pin;
  SPY/QQQ/MSFT loaded (1874/1875/1875 daily bars); `0 window docs` corpus line;
  exit 0.

### S3 — widened window: real corpus classification
- **Confirms:** census machinery non-vacuous on real docs — pre-deploy
  docs correctly classify unstamped; parity correctly deferred.
- **Steps:**
  ```powershell
  cd functions
  $env:SINCE="2026-12-01"; npx tsx scripts/verify/indicator-lib-2017-emit-all-candidates.ts
  ```
- **Expected:** per-symbol window doc counts > 0, `stamped 0`, parity legs
  absent (no stamped groups), exit 0.
- **Result:** ☑ PASS — 15/15; SPY 2 / QQQ 2 / MSFT 1 window docs, all
  `stamped 0` (pre-deploy corpus correctly not held to the contract);
  corpus line `5 window doc(s) — 0 stamped, 5 unstamped`.

### S4 — EXPECT_LIVE pre-deploy: FAIL-loud proof (negative scenario)
- **Confirms:** AC4 — the post-deploy assertion mode actually fails when
  its contract isn't met (proves the legs aren't vacuous).
- **Steps:**
  ```powershell
  cd functions
  $env:EXPECT_LIVE="1"; npx tsx scripts/verify/indicator-lib-2017-emit-all-candidates.ts
  ```
- **Expected:** `FAIL EXPECT_LIVE: window has post-deploy docs` — exit 1.
  **Pre-deploy this FAIL is correct** — rerun post-deploy for the real
  assertion. (The other two EXPECT_LIVE legs pass vacuously-true on an
  empty window — they constrain only when docs exist.)
- **Result:** ☑ PASS (negative proof) — `FAIL EXPECT_LIVE: window has
  post-deploy docs — 0 docs`, exit 1; the leg fires when the contract is
  unmet, so it cannot pass vacuously post-deploy either.

### S5 — suppressible-count leg exercises real classification (F-1 regression pin)
- **Confirms:** the review F-1 fix — the enum boundary leg and the
  predicate-vs-partition pins validate `wouldBeSuppressed` on BOTH
  direction vocabularies (uppercase `StSignalDirection` enum and
  lowercase persisted `TradeSide`).
- **Steps:** same command as S2; inspect the self-test block.
- **Expected:** `PASS self-test: wouldBeSuppressed accepts the uppercase
  StSignalDirection enum` + both `doc re-derivation agrees with canonical
  partition` legs PASS.
- **Result:** ☑ PASS — all three legs green in every run; the F-1 enum
  boundary is pinned on both vocabularies.

### S6 — guide + registrations accurate
- **Confirms:** the task guide documents every env var and every FAIL
  mode; README row + item text matches actual script behavior.
- **Steps:** read `indicator-lib-2017-emit-all-candidates.md` vs the
  script's env vars (`SYMBOLS`, `SINCE`, `EXPECT_LIVE`, `PROJECT`) and
  FAIL bullets vs `check(...)` call sites.
- **Expected:** every env var documented; every FAIL mode named in the
  guide's FAIL section.
- **Result:** ☑ PASS — guide documents `SYMBOLS`/`SINCE`/`EXPECT_LIVE`/
  `PROJECT`; FAIL section names self-test revert, parity mismatch,
  unstamped-in-window, suppressible shortfall, wrong-timeframe stamped
  doc, and missing index.

## Manual UI/UX refinement pass

- Not applicable — no user-facing surface (BE verify script).
- **Result:** ☑ N/A

## Findings

None. One environmental note: a transient ADC/OAuth token-fetch failure
(`oauth2.googleapis.com/token` — the known IPv6 routing issue, AGENTS.md)
caused `series loaded` FAILs on one re-run; retried green. The loader
surfaces the failure as a failed check — loud, not vacuous.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 reads prod st-signals read-only | S2, S3 |
| AC2 ibsVersion stamp assertion | S2 (stamp legs), S4 |
| AC3 would-be-suppressed re-derivation + count | S2, S3, S5 |
| AC4 FAIL-loud on regression | S4 (negative proof), S2 (self-test) |
| AC5 run-all + README registration | S1, S6 |
| AC6 prior-art convention | S2 (structure mirrors #1823) |

## Regression / smoke

- [x] `npx jest --coverage=false` — 366 suites / 24,791 tests green
- [x] `npx tsc --noEmit -p tsconfig.json` — zero errors on the new file
- [x] Default-mode run does NOT FAIL on empty post-deploy window — 15/15,
      exit 0

## Verdict

**PASS** — all six scenarios green. The script's self-test legs prove
emit-all end-to-end offline (FAIL-loud on a revert), the EXPECT_LIVE
pre-deploy FAIL demonstrates the post-deploy assertions aren't vacuous,
and the census machinery correctly classifies the real corpus. Post-deploy
UAT rerun with `EXPECT_LIVE=1` is the residual action — recorded on QA
#2053.

## Results log

- 2026-12-19 — S1 registrations confirmed (run-all:114, README:123/212).
  S2 default run 15/15. S3 widened-window run 15/15 (5 real docs, unstamped,
  parity deferred). S4 EXPECT_LIVE=1 → `FAIL window has post-deploy docs —
  0 docs`, exit 1 (FAIL-loud proof). S5 enum-boundary + partition pins
  green. S6 guide cross-checked vs env vars + check() call sites.
  jest 366/366 (24,791); tsc clean.
