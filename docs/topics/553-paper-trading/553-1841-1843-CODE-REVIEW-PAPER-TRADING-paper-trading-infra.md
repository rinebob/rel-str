**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Option Expressions  
**Thread Slug:** signal-option-expressions  
**Issue:** #1841  
**Thread Parent:** #1829  
**Topic Parent:** #553  
**Task:** #1843  
**Domain:** PAPER-TRADING  
**Type:** CODE-REVIEW  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# Code Review — #1843 BE-IMPL: accept mint (group + fractional sizing + staged tickets)

Scope: `functions/src/paper-trading/passes/backfill-signal-trade.ts`, `functions/src/paper-trading/repository.ts`, `functions/src/paper-trading/signal-trade-callables.ts`, `tests/functions/paper-trading/backfill-signal-trade.test.ts`. Other modified files under `functions/src/paper-trading/engine/` belong to foreign sessions and are out of scope.

Axes ran inline (sub-agent spawning unavailable in this environment).

## Standards

Dep seams follow the codebase's `Pick<Emitter, ...>` convention; `groups` narrows to `'create'` and `fillSignalExpressionTickets` is a documented optional function seam (#1844 owns the impl). Ordering is correct: `groups.create()` runs after every dedupe return and before the first emit, so member tickets can carry `origin.positionGroupId`; `existing?.positionGroupId` short-circuits create on resume, and the writer's sameOrigin+membersCovered adoption makes a re-create cheap anyway. `stTicketId('paper', seed)` is the single id-minting path; `:` in the seed is Firestore-safe (only `/` is forbidden). Specs assert external behavior (emitted inputs, group input, drain calls) — no implementation-detail coupling; fakes are shaped by the dep types.

## Spec (acceptance criteria — issue #1843)

| AC | Status | Evidence |
|---|---|---|
| `groups.create()` per accept before any emits | Met | `createPositionGroup` before `emitPickTicket`; spec asserts group input (members `[pap_{tradeId}, pap_{sig}:{v1}, pap_{sig}:{v2}]`, `memberTradeIds`, `rollups`, origin, noon-UTC `idDate`) and emitted tickets carrying `origin.positionGroupId` (only possible if create resolved first) |
| Equity `1000/close` fractional + `positionGroupId` dims | Met | `qty` flows order/legs/fill/terms; `markFilled` uses `entryFill.quantity` (ledger truth); dims stamp verified by spec on both entry + commit-resume paths |
| One staged ticket per `SIGNAL_EXPRESSION_VARIANT_LISTS[side]` entry | Met | `emitExpressionTickets` post-entry; terms pin `expressionLegs` verbatim, `expressionVariantId`, `dollarAmount:1000`, `signalDate`, `side:'buy'` (debit structures), `auto:false`; LONG + SHORT specs |
| idSeed `{signalDedupeKey}:{variantId}` — resume stages nothing twice | Met | seeds + spec asserts identical idSeeds across a crash/resume pair; writer dedupes on doc id |
| `signalDate < today` → drain just-staged ids, best-effort | Met | `getMarketDatePT` compare; inner try/catch — failure warns, accept still `created` |
| `signalDate == today` → not invoked | Met | `<` compare; spec sets `now` to signalBarDate → zero calls |
| Specs green | Met | 44/44 focused |

PRD US-3 ($1,000 notional per position) is satisfied on the equity leg here; the option leg stamps `dollarAmount` for #1844's `floor(1000/netDebit)` resolution.

## Thermo-nuclear

Every post-entry failure lands inside the existing failure model: per-ticket emits are fail-soft (id excluded from the drain list), group-create failure mints ungrouped rather than blocking, drain failure is contained by its own try/catch and cannot reach the `markFailed` path. The drain runs only past `commitBackfill`, so a failed mint never drains a half-committed cohort; resume re-collects ids and re-drains — safe because the fill module dedupes on ticket ids (documented seam contract).

Interim-prod coherence verified: with `fillSignalExpressionTickets` unwired (#1844), staged `expressionLegs` tickets sit inert — `listStagedExpressionTickets` filters on `terms.expressionTemplate != null`, so the existing noon-PT `expressionFillPass` never sees them (no error path, no unfillable stamp).

## Findings

- **nit** — `backfill-signal-trade.ts` ~605/660: the `{type:'signal', signalId, runId, positionGroupId?}` member-origin literal is duplicated between `emitPickTicket` and `emitExpressionTickets` (~4 lines); a shared `memberOrigin` local would dedupe it. Not worth churn.
- **nit** — pick-ticket `terms.quantity` recomputes `1000/close` from current bars on resume rather than reading the ledger qty; unreachable in practice (emit dedupes on doc id, terms never re-land).
- **observation (by design)** — `memberTicketIds` declares ids before emits; a failed emit leaves a group listing a ticket id that never landed — deterministic and self-healing on resume (identical re-supplied list adopts + re-emits).
- **sequencing note** — staged `expressionLegs` tickets are inert until #1844 wires the drain dep and the fill pass; verified the existing pass filters them out.

## Test results

- `backfill-signal-trade.test.ts`: 44/44 (12 new fan-out specs; 2 existing assertions updated for emit arity 1→3 and dollar-scaled pnl)
- `test:paper-trading` suite: 612/612
- `test:st-order-tickets`: 21/21 · `test:st-position-groups`: 21/21
- functions `tsc --noEmit` clean; `npm run build` (esbuild) clean
- eslint: one pre-existing `no-empty-function` at HEAD:481 (`.catch(() => {})`) — not introduced by this change

## Pass log

- First pass — Standards/Spec/Thermo-nuclear over the full diff: 1 nit + 3 notes; all 7 ACs mapped.
- Second pass — serial coverage sweep (dedupe ordering, signalId-vs-occurrenceId, accountTarget/userId, fail-soft drain gating, spec-fixture hygiene, foreign-file exclusion): no new findings.
- Convergence: converged after two passes.

## Verdict

**PASS** — no critical or major findings. Task is QA-ready.
