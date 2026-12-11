**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Option Expressions  
**Thread Slug:** signal-option-expressions  
**Issue:** #1932  
**Thread Parent:** #1829  
**Topic Parent:** #553  
**Task:** #1847  
**Domain:** PAPER-TRADING  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-10  
**Last Updated:** 2026-12-10  

# UAT — #1847 BE-T5: cohort exit

**Getting to the feature:** no user-facing surface — BE-only pass
change. The evidence surface is `cd functions && npx tsx --test
../tests/functions/paper-trading/eval-pass-cohort.test.ts` (same
convention as #1843–#1846).

**Refinement pass:** Not applicable — no user-facing surface.

## Acceptance criteria → scenarios

| Issue AC | Scenario |
|---|---|
| Governing `applyExitFill` on grouped trade → dep → members at same-day marks | S1, S3 |
| No `positionGroupId` → no cohort lookup | S4 |
| Expired/CLOSED members skipped; members carry no variantRuns | S5 |
| Idempotent rerun-safe | S6 |
| TEST-BE §eval-pass cohort rows (incl. already-exited stock) | S1, S7 |
| Regression — suite + build | S2, S8 |

## Scenarios

- **S1 — focused spec** — `eval-pass-cohort.test.ts` fresh → 9/9.
- **S2 — full suite** — `npm run test:paper-trading` → 647/647 (spec
  registered in the npm script).
- **S3 — AC1** — spec 1: stock governing close sweeps 2 members at
  their OWN marks (5.0/3.0), same-day date, qty, userId;
  `cohortLookups` fires once with the group id.
- **S4 — AC2** — spec 2: `positionGroupId` absent → `cohortLookups===0`,
  close still lands. Plus dep-absent spec 3 (pre-#1847 callers safe).
- **S5 — AC3** — dep contract: `status==OPEN` + `isOpenOptionPosition`
  excludes expired/settled members + the share-legs governing member;
  members minted `variantRuns:[]` → absent from `runUpdates` (spec 7
  pin).
- **S6 — AC4** — spec 9: second pass finds no OPEN members; member
  closed exactly once.
- **S7 — heal rows** — spec 7: CLOSED stock + stragglers → members at
  `exitFill.date` marks w/ AV_EOD provenance (already-exited stock at
  accept); spec 8: mark-gap straggler skipped loudly + retryable.
- **S8 — build + wiring** — `tsc` clean on surface; esbuild
  `lib\index.js`; greps: `defaultEvalDeps` wires
  `listOpenOptionTradesByGroup`, `position-repository` query exists,
  orchestrator logs `cohort=`.

## Results log

**Verdict: PASS — ship-eligible.** All scenario runs fresh on the
uncommitted #1847 diff. *S8 caveat: the worktree's 4 tsc errors are in
another session's #1890 verify script — zero in the #1847 surface.

| Scenario | Result | Evidence |
|---|---|---|
| S1 | ☑ PASS | 9/9 fresh — governing sweep, no-group pin, dep-absent, mark-gap, per-member isolation, policy closer, heal×3 |
| S2 | ☑ PASS | 647/647 fresh suite (+9; spec registered in `test:paper-trading`) |
| S3 | ☑ PASS | spec 1: members at own marks 5.0/3.0 same-day, qty+userId correct, `cohortLookups` once w/ group id |
| S4 | ☑ PASS | spec 2: `cohortLookups===0`; spec 3: dep absent → close lands, no errors |
| S5 | ☑ PASS | dep: `status==OPEN` + `isOpenOptionPosition` (share-legs governing + expired/settled excluded); `variantRuns:[]` members absent from `runUpdates` |
| S6 | ☑ PASS | spec 9: 2nd pass 0 closes; member closed once total |
| S7 | ☑ PASS | spec 7: fill date = stock's exit date, member's mark on that date, AV_EOD; spec 8: mark-gap → loud skip + retry |
| S8 | ☑ PASS* | esbuild `lib\index.js` 2.2mb; tsc — 4 errors ALL in foreign `scripts/verify/multi-leg-spread-1890-emit-qa.ts` (other session WIP); wiring greps: dep wired `eval-pass-deps:84`, repo `position-repository:181`, `cohort=` log `:291` |
