**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Historical Signal Date Histogram  
**Thread Slug:** signal-date-histogram  
**Issue:** #1927  
**Thread Parent:** #1901  
**Topic Parent:** #1900  
**Task:** #1920  
**Domain:** BACKTEST  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-10  
**Last Updated:** 2026-12-10  

# UAT — BE: universe resolution + attr join + dedupe (#1920)

## Scope

The histogram generator's input helpers
(`functions/scripts/analysis/signal-histogram-universe.ts`):
`resolveUniverse` (PRIMARY ∪ SECONDARY ∪
`st-config/optionsEnabledSymbols` → deduped `symbol → lists[]` map +
counts), `joinSymbolAttrs` (`st-symbols` → sector/industry/marketCapTier
with `UNCLASSIFIED` fallbacks), and `dedupeSignals` (one row per
symbol/date/direction across the merged V1+V2 family). No user-facing
surface — offline script inputs consumed by generator task #1921.

## Prerequisites

- Repo checkout on `prod`; `cd C:\aa\projects\rel-str` for jest.
- Application Default Credentials for the live-verify leg
  (`gcloud auth application-default login` once; prod reads only — no
  writes, no `ALLOW_PROD_WRITES`).
- No dev server, no UI, no seed data — the stub db carries all fixtures.

## Getting to the feature

Command-line only. Jest runs from **repo root** (root `jest.config.js`;
`functions/` has no config — running jest inside `functions/` fails to
parse TS). tsx runs from `functions/` so `../../src/firebase-admin-init`
resolves.

```powershell
npx jest functions/scripts/analysis/signal-histogram-universe.spec.ts   # repo root
cd functions
npx tsx scripts/verify/backtest-signal-histogram-1920-universe.ts
```

## Automated evidence

- `signal-histogram-universe.spec.ts` — 6 specs (stub `db`, no env).
- `backtest-signal-histogram-1920-universe.ts` — 3 legs against live prod
  reads; prints per-check `OK`/`FAIL`, `ALL CHECKS PASSED` + exit 0.
- `npx tsc --noEmit -p functions/tsconfig.json` — clean.

## Scenarios

### S1 — Stub-db spec run (all pure helpers)

Confirms ACs 1–3 without any Firestore dependency.

- **Start:** repo root.
- **Run:** `npx jest functions/scripts/analysis/signal-histogram-universe.spec.ts --coverage=false`
- **Expect:** `Tests: 6 passed, 6 total`.
- **Result/evidence:** __PASS__ — 6/6 green; covers union dedupe +
  `lists[]` tags (PRIMARY, PRIMARY+SECONDARY, SECONDARY+OPTIONS_ENABLED,
  OPTIONS_ENABLED), per-source/union counts, absent-source → empty,
  missing-field AND missing-doc UNCLASSIFIED, `lists[]` carry, dedupe
  collapse + cross-date/cross-dir kept, empty input.

### S2 — Live Firestore read path (resolveUniverse + joinSymbolAttrs)

Confirms the real `st-symbol-lists` / `st-config` / `st-symbols` reads
produce the artifact's attr table.

- **Start:** `cd functions`, ADC present.
- **Run:** `npx tsx scripts/verify/backtest-signal-histogram-1920-universe.ts`
- **Expect:** leg 1 — counts non-zero, union consistent, tag invariants,
  SPY/QQQ/AAPL resolved; leg 2 — attr row per symbol, planted
  `ZZZ_NOT_A_SYMBOL_1920` → all-UNCLASSIFIED, AAPL sector populated;
  leg 3 — dedupe invariant; `ALL CHECKS PASSED`, exit 0.
- **Result/evidence:** __PASS__ — counts primary=215 secondary=81
  optionsEnabled=130 union=349; `AAPL sector=TECHNOLOGY`; all checks OK.

### S3 — Build/typecheck regression

Confirms the new module + spec compile under both tsconfigs and the
jest mapper additions resolve.

- **Start:** repo root.
- **Run:** `npx tsc --noEmit -p functions/tsconfig.json` and
  `cd functions && npm run build`
- **Expect:** zero diagnostics; esbuild bundle succeeds.
- **Result/evidence:** __PASS__ — clean typecheck; `lib\index.js 2.2mb`
  build green. Full jest suite also green: 359 suites / 23,625 tests.

## Manual UI/UX refinement pass

Not applicable — no user-facing surface (offline generator input
helpers; output arrives with generator task #1921 and the FE task).

## Findings

None. Two scope-suppressed nits recorded in the code-review doc;
AC4's literal `cd functions && npx jest` invocation documented as
non-working — the root invocation above is the reproducible command.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| resolveUniverse deduped union + `lists[]` + counts | S1, S2 |
| joinSymbolAttrs UNCLASSIFIED per missing field + missing doc; `lists[]` carried | S1, S2 |
| dedupeSignals keeps same-dir-diff-date + same-date-diff-dir | S1, S2 |
| spec green with stub db | S1 (note: root jest invocation) |

## Regression / smoke

- [x] functions build (`npm run build`) — green
- [x] `tsc --noEmit -p functions/tsconfig.json` — clean (also caught +
      fixed a leftover unused import in the shipped 1919 verify script)
- [x] Full jest suite — 359 suites / 23,625 tests / 0 failures
- [x] Verify runner registrations (`README.md` index + run-all.ts) —
      `#1920` entries added without touching foreign rows

## Verdict

**PASS** — S1–S3 green; no user-facing surface to refine; no findings.

## Results log

- 2026-12-10 — S1 PASS (6/6), S2 PASS (349-symbol union live), S3 PASS
  (typecheck + build + full suite). QA #1927 resolved.
