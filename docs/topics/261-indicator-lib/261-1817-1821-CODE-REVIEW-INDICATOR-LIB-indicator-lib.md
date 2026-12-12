**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Two-Day Bars  
**Thread Slug:** two-day-bars  
**Issue:** #1817  
**Thread Parent:** #1086  
**Topic Parent:** #261  
**Task:** #1821  
**Domain:** SHARED  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-03  
**Last Updated:** 2026-12-03  

## Verdict: PASS

## Summary

#1821 — SHARED: Same-series fold conformance pin in parity audit. Ships a
permanent, live conformance check proving the FE chart-store fold input
and the BE nightly fold input are the same series — the "fold the FULL
series from its first bar" contract from `st-two-day-bars.ts` made
enforceable rather than merely documented.

| Axis | Result |
|---|---|
| Standards | 0 critical / 0 major / 1 minor (fixed in-gate) / 1 nit |
| Spec | 3/3 ACs MET; 1 documented plan deviation (justified) |
| Thermo | 0 high / 0 medium / 2 low |

## Diff under review (5 files)

- `functions/scripts/verify/indicator-lib-1821-fold-conformance.ts` (new)
- `functions/scripts/verify/indicator-lib-1821-fold-conformance.md` (new guide)
- `functions/scripts/verify/README.md` (index + run-order entry)
- `functions/scripts/verify/run-all.ts` (registration)
- `tests/functions/fold-conformance-1821.test.ts` (new node:test pin)
- `jest.config.js` (in-gate fix — see Standards minor #1)

## Standards

**0 critical, 0 major.**

- minor — `jest.config.js`: the newly-installed `.agents/` skill pack
  (marmicode, commit `fb609d3b`) contains vitest example specs that jest's
  `testMatch: ['**/*.spec.ts']` was discovering → 9 foreign suite failures.
  Fixed in-gate by adding `<rootDir>/.agents/` to
  `testPathIgnorePatterns` (same treatment as the `.devin/` exclusion).
- nit — the script's self-test legs run once per invocation on the first
  symbol only; per-symbol self-tests would be noise, current placement is
  right.
- Replica fidelity verified line-by-line against `chart.service.ts:93-109`
  (`fetchSymbolBars`): same shard enumeration, same `?? []`, same
  `localeCompare` sort — the intentional duplication is documented as the
  audit point.
- Conventions followed: verify-script naming, per-task guide, README
  index + run-order registration, `run-all.ts` registry, node:test pin
  style matching the #1820 precedent.

## Spec

| AC | Status | Evidence |
|---|---|---|
| 'Full-series from first bar' contract pinned in `st-two-day-bars.ts` docs | MET | Header "Conformance contract (#1820)" lines 18–22 (landed in #1820 review remediation, verified in-file) |
| Parity-audit conformance leg: FE vs symbol-data series → identical first-bar + pair end-date set on SPY/QQQ/MSFT (live) | MET | 14/14 PASS live: SPY 1863 bars, QQQ 1864, MSFT 1864 — identical first bar, identical length, identical folded pair end-date sets |
| Mismatched parity FAILS loud | MET | Exit 1 on any FAIL; two self-test legs inside every run prove the comparator rejects offset/truncated series; 4/4 node:test pins on the exported `diffFoldedSeries` |

**Plan deviation (justified):** the IMPL step said "fold conformance
check inside the parity-audit script" (i.e., a leg of the pine-parity
scripts). Shipped as a dedicated script instead: the pine-parity audits
are static-grep audits of `.pine` files owned by #1822 (Pine mirror),
while this leg is a live data check independent of Pine. A standalone
script matches the verify convention and keeps #1821/#1822 cleanly
separable. The AC wording ("parity-audit conformance leg") is satisfied
by the script family regardless of file.

## Thermo-nuclear

**0 high, 0 medium.**

- low — `diffFoldedSeries` spreads `[...feDaily]`/`[...beDaily]` for the
  `readonly → T[]` type bridge; harmless (fold doesn't mutate).
- low — Firestore read failures land in `main().catch` → exit 1; correct
  (a failed audit is a failed audit).
- Comparator edge cases checked by hand: `bePairs` shorter →
  `fePairs.findIndex` hits `undefined` comparison → caught; prefix-agreeing
  length divergence → length check catches; offset-by-one → all three
  diffs fire. All three modes pinned in the node:test.
- `invokedDirectly` guard (`fileURLToPath(import.meta.url) ===
  resolve(process.argv[1])`) verified both directions: direct tsx run
  executes main; node:test import does not.

## Test results

- Live audit: **14 PASS / 0 FAIL** on prod `symbol-data` (SPY/QQQ/MSFT).
- node:test pin: **4/4** (`tests/functions/fold-conformance-1821.test.ts`).
- `tsc --noEmit` on `functions/tsconfig.json`: clean (script is in the
  `scripts/verify/*.ts` include).
- Full jest suite: **355/355 suites, 22,826 tests green** — after the
  in-gate `.agents/` exclusion; the 9 pre-fix "failures" were foreign
  vitest examples, not project code.

## Pass sequence

```text
First pass complete — Standards 0c/0m/1m/1n; Spec 3/3 ACs MET + 1 documented deviation; Thermo 0H/0M/2L — captured above
Second pass complete — union coverage over all 5 files + jest.config; comparator edge cases re-walked (offset, truncate, prefix-agree); no unexamined error paths
Convergence: PASS — no critical/major findings; the .agents/ jest-discovery failure was foreign tooling content, fixed in-gate via testPathIgnorePatterns
```
