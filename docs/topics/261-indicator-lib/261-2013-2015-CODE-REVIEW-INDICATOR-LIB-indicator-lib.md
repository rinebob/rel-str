**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Persist All Signal Candidates  
**Thread Slug:** emit-all-signal-candidates  
**Issue:** #2013  
**Thread Parent:** #1996  
**Topic Parent:** #261  
**Task:** #2015  
**Domain:** INDICATOR-LIB  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-16  
**Last Updated:** 2026-12-16  

# Code Review — SHARED: IBS_ALGO_VERSION export (#2015)

## Pass sequence

```text
First pass complete — 1 minor (missing README Index-table row — fixed in-gate), 4 nits (2 fixed in-gate, 2 accepted)
Second pass complete — no findings; fixes verified, diff re-audited clean
Convergence: PASS — no critical/major findings, suite green, converged on pass 2
```

## Axes summary

- **Standards** — clean shape: export placement + JSDoc match `st-ibs.ts`
  conventions; spec describe follows file conventions; verify script mirrors
  the `indicator-lib-ibs-1675.ts` prior art (same `check()` helper, output
  format, header structure); registration correct in `run-all.ts:112`.
- **Spec** — all 4 ACs MET; every TEST-doc unit bullet has a real spec leg;
  IMPL modules + both decisions implemented as written; BE work correctly
  out of scope (deferred to #2016).
- **Thermo-nuclear** — "boring and direct, which is exactly what a 1-line
  constant should be." `=== 1` hard pin judged correct friction for a version
  contract; `indicators.ibsVersion` placement confirmed right (open Record,
  co-located with `ibs`); verify script earns its bytes on the tsconfig-alias
  leg the jest suite cannot cover.

## Findings by severity

- **Critical:** none.
- **Major:** none.
- **Minor:**
  1. README Index-table missing the #2015 row (only numbered item landed —
     concurrent-session overwrite). **Fixed in-gate:** row added at line 121.
- **Nits:**
  1. Spec comment "Stamped on every st-signals doc" — present tense before the
     writer exists. **Fixed in-gate:** now reads "Stamped by #2016…"
  2. Verify script `check('exported and defined', …!== undefined)` — vacuous
     (missing export fails at compile, not at the check). **Fixed in-gate:**
     relabeled to `'import resolves via @st/ibs (script reaching this line)'`.
  3. Dead export until #2016 ships — accepted; consumer is the very next task
     in the same thread, blocked-on-this by design.
  4. Naming asymmetry `IBS_ALGO_VERSION` vs `indicators.ibsVersion` — accepted;
     PRD decided the persisted field name; doc comment bridges them.
  5. Spec-file header still cites #1675 only — informational; the new describe
     carries `#1996/#2015` provenance.

## Test results

- `npx jest shared/st-ibs.spec.ts` — 28/28 green (27 pre-existing + 1 new leg).
- `npx jest` full suite — 365 suites / 24,532 tests green. (Worker teardown
  warning — known pre-existing leak, all suites pass.)
- `npx tsx functions/scripts/verify/indicator-lib-2015-ibs-algo-version.ts` —
  5/5 PASS under the functions tsconfig alias.
- `npx tsc --noEmit -p functions/tsconfig.json` — 32 pre-existing foreign
  errors, none in touched files.

## Verdict

**PASS** — all three axes clean at minor level or below; in-gate fixes applied
and re-verified; full suite green. Ready for `/proj qa 261 2015`.
