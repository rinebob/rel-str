**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Option Expressions  
**Thread Slug:** signal-option-expressions  
**Issue:** #1925  
**Thread Parent:** #1829  
**Topic Parent:** #553  
**Task:** #1846  
**Domain:** PAPER-TRADING  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-09  
**Last Updated:** 2026-12-09  

# UAT — #1846 BE-T4: accept-time inline drain wiring

**Getting to the feature:** no user-facing surface — BE-only acceptance
wiring. The evidence surface is `cd functions && npx tsx --test
../tests/functions/paper-trading/*.test.ts` (same as #1843–#1845).

**Refinement pass:** Not applicable — no user-facing surface.

## Acceptance criteria → scenarios

| Issue AC | Scenario |
|---|---|
| Accept constructs fill deps (pickDoc + AV + ledger + groups); **no RH MCP session** | S3, S7 |
| Historical tickets fill inline at accept | S1, S4 |
| Fill errors logged, ticket stays staged, accept never fails | S5 |
| Specs per TEST-BE §backfill-signal-trade fill-invocation rows | S4, S6 |
| Regression — suite + build | S2, S8 |

## Scenarios

- **S1 — focused module spec** — `npx tsx --test
  tests/functions/paper-trading/signal-expression-fill.test.ts` →
  19/19 incl. 3 `fillSignalExpressionTicketsByIds` specs (multi-id
  drain, missing-ticket skip, all-miss silent).
- **S2 — full suite** — `npm run test:paper-trading` → 638/638.
- **S3 — no-MCP wiring (AC1)** — `signal-trade-callables.ts` calls
  `signalExpressionFillProdDeps()` with no `callTool`; the factory only
  spreads `callTool` when provided; `createRobinhoodMcpSessionManager`
  reachable only from `expressionFillPassTimer`. Live-ticket safety:
  `requireDep` throw → per-ticket `errors` → stays staged.
- **S4 — invocation rows (TEST-BE)** — `backfill-signal-trade.test.ts`
  `:812` (signalDate < today → seam invoked w/ just-staged ids +
  marketDate), `:820` (signalDate == today → NOT invoked).
- **S5 — best-effort containment (TEST-BE)** — `:830` (seam throw →
  accept still `created`, tickets stay staged).
- **S6 — adapter spec coverage** — `signal-expression-fill.test.ts`
  `describe fillSignalExpressionTicketsByIds` — fetch+drain,
  gone-ticket skip (no error), all-miss empty summary.
- **S7 — prod wiring greps** — seam wired in `signal-trade-callables.ts`;
  `signalExpressionFillProdDeps` called at both drain sites; timer
  passes `sharedSeams.callTool` (single source); `sharedSeams` feeds
  pass deps only.
- **S8 — build** — `tsc --noEmit` exit 0; `npm run build` →
  `lib\index.js` ~2.2mb no errors.

## Results log

**Verdict: PASS — ship-eligible.** All scenario runs fresh on the
uncommitted #1846 diff. *S8 caveat: the worktree's only tsc error is in
another session's #1919 verify script — unrelated to this task; #1846's
files contribute zero errors.

| Scenario | Result | Evidence |
|---|---|---|
| S1 | ☑ PASS | 19/19 fresh — 3 adapter specs green (fetch+drain, gone-skip, all-miss) |
| S2 | ☑ PASS | 638/638 fresh suite |
| S3 | ☑ PASS | `signal-trade-callables.ts` — zero MCP references; `signalExpressionFillProdDeps()` no-arg call at :171; `createRobinhoodMcpSessionManagerFromKms` reachable only from `expression-fill-pass.ts:723` + unrelated passes |
| S4 | ☑ PASS | `backfill-...test.ts` 44/44 fresh — `:812` invoked w/ ids+marketDate; `:820` same-day NOT invoked |
| S5 | ☑ PASS | `:830` seam-throw → accept `created`, tickets staged |
| S6 | ☑ PASS | adapter `describe` — getTicket fetch per id, null-skip w/o error, all-miss `{filled:0,skipped:0,unfillable:0,errors:[]}` |
| S7 | ☑ PASS | both drain sites call the factory; timer passes `sharedSeams.callTool` (single-sourced); `sharedSeams` feeds pass deps only |
| S8 | ☑ PASS* | esbuild `lib\index.js` 2.2mb clean; tsc — 1 error, ALL in foreign `scripts/verify/backtest-signal-histogram-1919-*` (#1919 WIP, other session); zero in #1846 surface |
