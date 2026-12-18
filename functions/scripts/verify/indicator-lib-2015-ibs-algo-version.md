# indicator-lib-2015-ibs-algo-version

**Task:** #2015 — SHARED: IBS_ALGO_VERSION export (Thread #1996, Topic #261)

Verifies `IBS_ALGO_VERSION` resolves through the `@st/ibs` alias under the
functions tsconfig — the same import path `toZoneSignal` (#2016) uses to stamp
`indicators.ibsVersion` on `st-signals` docs — and that the export carries its
contract value.

## Run

```powershell
cd functions
npx tsx scripts/verify/indicator-lib-2015-ibs-algo-version.ts
```

No flags, no arguments, no environment — pure constant surface. Read-only;
does not touch Firestore (no `ALLOW_PROD_WRITES` needed).

## PASS

```
— IBS_ALGO_VERSION export —
OK   import resolves via @st/ibs (script reaching this line)
OK   is a number
OK   positive integer
OK   currently 1 (bump = deliberate PRD act)
— neighbor surface intact —
OK   computeIbs still resolves via @st/ibs

=== 5 passed, 0 failed ===
```

## FAIL

Any `FAIL` line means: the export is missing (BE import will not compile /
runtime `undefined` stamp), the value drifted from `1` without the deliberate
computeIbs-semantics PRD, or the `@st/ibs` alias broke under the functions
tsconfig. Fix `shared/st-ibs.ts` or the tsconfig path mapping — never bump the
expected value to green the script.
