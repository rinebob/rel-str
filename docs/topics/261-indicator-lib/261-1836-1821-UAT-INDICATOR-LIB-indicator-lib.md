**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Two-Day Bars  
**Thread Slug:** two-day-bars  
**Issue:** #1836  
**Thread Parent:** #1086  
**Topic Parent:** #261  
**Task:** #1821  
**Domain:** SHARED  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-12  
**Last Updated:** 2026-12-12  

# UAT — SHARED: Same-series fold conformance pin in parity audit (#1821)

## Scope

Task #1821 shipped a permanent, live conformance check proving that the
FE chart-store fold input and the BE nightly fold input are the **same
daily series** — the "fold the FULL series from its first bar" contract
from `shared/st-two-day-bars.ts` made enforceable rather than merely
documented. Deliverables:

- `functions/scripts/verify/indicator-lib-1821-fold-conformance.ts` —
  the live audit (FE `fetchSymbolBars` replica vs
  `getCachedBarsFromSymbolData` full history).
- `functions/scripts/verify/indicator-lib-1821-fold-conformance.md` —
  the script guide.
- `tests/functions/fold-conformance-1821.test.ts` — node:test pin for
  the exported `diffFoldedSeries` comparator.
- `jest.config.js` — `.agents/` added to `testPathIgnorePatterns`
  (in-gate fix; foreign vitest examples were breaking discovery).

Task acceptance criteria:

1. 'Full-series from first bar' contract pinned in `st-two-day-bars.ts`
   docs.
2. Parity-audit conformance leg: FE vs symbol-data series → identical
   first-bar + pair end-date set on SPY/QQQ/MSFT (live).
3. Mismatched parity FAILS loud.

## Prerequisites

- **ADC** (Application Default Credentials) with read access to prod
  Firestore `rel-str` — the audit reads live `symbol-data` year shards.
  No writes; the script is read-only.
- Node.js + `npx tsx` (repo toolchain); run from `functions/`.
- The IPv4 DNS preload is configured user-level
  (`NODE_OPTIONS=--require C:\Users\bob\.config\node\ipv4-only.cjs`) —
  terminals opened before it was set need the manual export from
  `AGENTS.md`.
- No dev server, browser, or UI surface is involved — the script's
  PASS/FAIL lines are the feature.

## Getting to the feature

Route: none — verification tooling, no app surface. Entry point:
`cd functions && npx tsx scripts/verify/indicator-lib-1821-fold-conformance.ts`.
Guide: `functions/scripts/verify/indicator-lib-1821-fold-conformance.md`.

## Automated evidence (executed this session)

- `cd functions && npx tsx scripts/verify/indicator-lib-1821-fold-conformance.ts`
  — **14 PASS / 0 FAIL**, exit 0 (2026-12-12). SPY 1869 daily bars,
  QQQ 1870, MSFT 1870; identical first bar, identical length, identical
  folded pair end-date set per symbol; both self-test legs PASS.
- `cd functions && npx tsx --test ../tests/functions/fold-conformance-1821.test.ts`
  — **4/4 pass** (identical → no diffs; offset-by-one → diffs;
  tail-truncated → diffs; same-start-different-length → diffs).
- `npx jest shared/st-two-day-bars.spec.ts --coverage=false` —
  **11/11 pass** (fold contract regression).

## Scenarios

### S1 — Live conformance audit on prod symbol-data
- **Confirms:** FE-side loaded daily series ≡ BE nightly fold input —
  identical first bar and folded pair end-date set on real prod data.
- **Steps:** `cd functions`, run
  `npx tsx scripts/verify/indicator-lib-1821-fold-conformance.ts`
  (default `SYMBOLS=SPY,QQQ,MSFT`).
- **Expected:** per symbol, PASS on non-empty series, identical first
  daily bar, identical length, identical folded pair end-date set;
  summary `0 FAIL`, exit 0.
- **Result:** ☑ PASS — 14 PASS / 0 FAIL on live prod `symbol-data`
  (2026-12-12). SPY 1869 / QQQ 1870 / MSFT 1870 daily bars — bar counts
  grew vs review-time (1863/1864/1864) as expected on live data.

### S2 — Comparator node:test pin
- **Confirms:** `diffFoldedSeries` semantics pinned — identical series
  clean; offset, truncated, and prefix-agreeing divergences all diff.
- **Steps:** `cd functions`, run
  `npx tsx --test ../tests/functions/fold-conformance-1821.test.ts`.
- **Expected:** 4/4 tests pass.
- **Result:** ☑ PASS — 4/4 (2026-12-12).

### S3 — FAILS-loud proven (self-test legs)
- **Confirms:** the audit cannot pass vacuously — a conformance check
  that can't fail isn't a check (AC3).
- **Steps:** same invocation as S1 — the script runs two self-test legs
  once per run on the first symbol; no extra flags.
- **Expected:** `PASS  SELF-TEST: offset-by-one fold input is rejected`
  and `PASS  SELF-TEST: tail-truncated fold input is rejected` appear in
  the output; any real mismatch prints `FAIL` and exits 1.
- **Result:** ☑ PASS — both self-test legs green inside the 14-PASS
  live run (2026-12-12); comparator's reject modes independently pinned
  by S2's 4/4.

## Manual UI/UX refinement pass

- Not applicable — no user-facing surface; output is the script's
  PASS/FAIL lines.
- **Result:** ☑ N/A

## Findings

None. (Review-time note: `.agents/` jest discovery was fixed in-gate
via `jest.config.js` `testPathIgnorePatterns` — verified working: jest
on `shared/st-two-day-bars.spec.ts` runs clean, 11/11.)

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — 'Full-series from first bar' contract pinned in `st-two-day-bars.ts` docs | verified in review (doc lines 18–22); S1 exercises the contract live |
| AC2 — conformance leg: identical first-bar + pair end-date set on SPY/QQQ/MSFT (live) | S1 |
| AC3 — mismatched parity FAILS loud | S2, S3 |
| QA checklist — live audit re-run green | S1 |
| QA checklist — node:test pin green (4/4) | S2 |
| QA checklist — self-test legs reject offset + truncated on every run | S3 |

## Regression / smoke

- `npx jest shared/st-two-day-bars.spec.ts --coverage=false` — 11/11
  green; the fold contract the audit pins is unaffected.
- Script remains registered in `functions/scripts/verify/run-all.ts`
  and indexed in `functions/scripts/verify/README.md` (verified
  in-file); audit is read-only — no prod writes (`assertProdWritesAllowed`
  invariant untouched).

## Verdict

PASS — S1–S3 green on live prod data; no user-facing surface; no
findings. Task #1821 is ship-eligible.

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-12 | #1821 | Devin (sess-20261212-c7e2) | PASS | 14 PASS/0 FAIL live audit; 4/4 node:test; 11/11 fold spec; bar counts grew vs review (live data) |
