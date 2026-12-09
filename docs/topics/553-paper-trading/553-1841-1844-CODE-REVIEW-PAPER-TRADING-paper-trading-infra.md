**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading  
**Thread:** Signal Option Expressions  
**Thread Slug:** signal-option-expressions  
**Issue:** #1841  
**Thread Parent:** #1829  
**Topic Parent:** #553  
**Task:** #1844  
**Domain:** PAPER-TRADING  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# Code Review — #1844 signal-expression-fill module

Review of the new `signal-expression-fill` pass module: `fillSignalExpressionTickets(tickets, marketDate, deps)` — per-ticket fill for staged `pap_*` tickets carrying `terms.expressionLegs`, with a historical pick-doc branch and a live `selectContractAtCoordinate` branch, all-or-nothing mint, group join, and mark backfill.

Axes run inline (sub-agents unavailable — same precedent as #1842/#1843). Two passes, verdict PASS.

## Files reviewed

- `functions/src/paper-trading/passes/signal-expression-fill.ts` (new, ~640 lines)
- `tests/functions/paper-trading/signal-expression-fill.test.ts` (new, 16 specs, 3 suites)
- `functions/package.json` (`test:paper-trading` spec registration — single-line diff)

## Standards

- Deps seam mirrors `expression-fill-pass.ts` — `Pick<>`-narrowed providers (`pickDoc`, `avProvider`, `callTool`), optional providers enforced via `requireDep`, ticket-transition deps, `now()`. Consistent.
- `Pick<>` narrowing is correctly minimal — `avProvider` exposes only `getEodChain`; `groups` only `addMembers`.
- File size ~640 lines vs the pass's ~690 — consistent with the codebase's pass-module convention.
- Spec harness mirrors the pass spec (recording `callTool`/`pickDoc` wrappers, `entryFills` capture, `shardFor` fixture) — conventions followed.
- Error handling: per-ticket try/catch lands failures in `summary.errors` without aborting the batch; provider throws leave the ticket staged — retryable by design.
- No dead code, no unused imports (cleaned during implementation).

## Spec — AC coverage (IMPL-BE #1841)

| AC | Status | Evidence |
|---|---|---|
| `fillSignalExpressionTickets(tickets, marketDate, deps)` deps-seamed signature | Met | `SignalExpressionFillDeps` — 14 members |
| Historical branch: pick-doc per leg keyed on signalDate's year → `days[signalDate]` → contract/mark/underlyingClose | Met | `resolveLegViaPickDoc`; Dec-31 boundary spec pins year shard |
| Live branch: `selectContractAtCoordinate` per leg over `callTool` chains | Met | `resolveLegLive` — nearest-DTE expirations → instruments → quotes → select |
| `no_chain`/`no_match` → terminal `unfillable`; absent day-entry → staged | Met | `miss` kind → `markTicketUnfillable`; `no_day_entry` → `recordTicketError` + staged |
| All-or-nothing mint; `qty = floor(dollarAmount / netDebit×100)`; qty 0 → `oversize` | Met | legs resolved before any write; epsilon-guarded floor; `oversize` verdict |
| `groups.addMembers` post-mint | Met | join after `applyEntryFill`; join failure → staged for heal replay |
| Mark backfill per trading day via `avProvider.getEodChain` | Met | `backfillMarks` — per-day try/catch, leg-row miss skips day |
| TEST-BE spec matrix | Met | 16 specs — pick-doc, live, guards suites |

## Thermo-nuclear

- Dedupe doctrine verified — `listTradesByTicketId` heal runs before terms validation AND inside the mint retry loop; a stamp between the snapshot and write heals instead of sibling-minting. `already exists` → re-read → heal, bounded by `MINT_ATTEMPTS`.
- Cancel race: `getTicket` state re-check after terms validation, before any provider work — a racing cancel wins.
- Fill honesty: `fill.date = signalDate` / `AV_EOD` for historical, `marketDate` / `RH_MCP` for live — no back-dating live fills.
- `signalDate > marketDate` → `invalid_terms` stamp (spec'd guard).
- Trade id `{SYM}-{YYMMDD}-sig-{VARIANT}-{NN}` on **signalDate** — groups under the signal's date like the group doc; no contract segment for multi-leg. Consistent.
- Sequential per-leg + per-ticket processing — accept drains ≤2 tickets/pass; volume trivially low. Documented.
- Fixtures typed honestly — `PickDocDayEntry`/`HistoricalOptionContract` casts are local-shape fakes, not `as never` type erasure.
- Live-branch miss → `no_contract` stays staged → next-day pass auto re-routes to the pick-doc branch — retry semantics preserved.

## Findings

| Severity | Finding | Disposition |
|---|---|---|
| major (fixed in review) | Float-sum floor under-count: `floor(1000 / (2.4999…×100))` could mint 3 contracts where $2.50 exact → 4. Added `+1e-9` epsilon inside the floor + a `$2.50 → qty 4` spec pinning TEST-BE's fixture value | Fixed — `signal-expression-fill.ts:420`, spec `sizes an exact-boundary debit at the full contract count` |
| minor | `resolveLegLive` (~75 lines) near-duplicates the pass's `selectContract`; the `heal` closure (~40 lines) mirrors the pass's heal | Accepted — deliberate mirror semantics; #1845 touches the pass's dispatch path and is the natural place to unify if warranted |
| nit | `terms.expression` doc says "resolved at fill time" but the module reads `terms.expression ?? expressionVariantId` without stamping | Accepted — `expr` flows into `dims.expression` on the trade doc; no ticket rewrite needed |

## Test results

- `signal-expression-fill.test.ts`: **16/16** green
- `test:paper-trading` suite: **628/628** green
- `tsc` exit 0; esbuild bundle clean; eslint clean on the module

## Pass sequence

```text
First pass complete — 1 major defect (float floor under-count → epsilon + spec fix), 1 minor duplication note, 1 nit
Second pass complete — no new findings; all error paths re-verified (provider throw → staged, unfillable throw → propagates, heal/cancel/dedupe doctrine matches pass)
Convergence: PASS — single new module + spec; every AC spec-pinned; defect fixed in-review; two passes converged clean
```

## Verdict: **PASS**
