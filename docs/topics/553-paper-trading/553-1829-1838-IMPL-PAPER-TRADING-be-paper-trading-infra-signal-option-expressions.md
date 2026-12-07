**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Option Expressions  
**Thread Slug:** signal-option-expressions  
**Issue:** #1838  
**Thread Parent:** #1829  
**Topic Parent:** #553  
**Domain:** PAPER-TRADING  
**Type:** IMPL  
**Status:** Approved  
**Created:** 2026-12-04  
**Last Updated:** 2026-12-05  

# Implementation Plan — BE: signal option expressions

## Architecture overview

Accept → group + equity + staged tickets → per-ticket fill → multi-leg
position in group → cohort exit. One new module owns the signal-ticket
fill with two provider branches picked by `signalDate` vs `marketDate`;
the accept callable invokes it inline for historical tickets, the
scheduled pass drains the rest (same-day live + backstop retries).

```
generatePaperSignalTrades → backfillSignalTrade
   ├─ groups.create()                       (new — #1703 parity)
   ├─ equity trade — 1000/close fractional  (sizing change)
   ├─ pick ticket                           (existing)
   └─ staged tickets × variants[side]       (new — expressionLegs)
        └─ signalDate < today → fillSignalExpressionTickets() INLINE
              └─ pick-doc per leg → applyEntryFill → groups.addMembers
expressionFillPassTimer → runExpressionFillPass
   └─ signal ticket: signalDate == marketDate → live path (multi-leg)
                     signalDate <  marketDate → same fill module
eval-pass → governing exit on equity trade
   └─ positionGroupId → close group's OPEN option members (new seam)
```

## Boundary

Covers: mint changes, the fill module, pass integration, accept-time
drain, cohort exit, mark backfill. NOT scope: shared contracts (SHARED
blueprint — dependency), pick-doc client internals (exists), FE (none),
variant-run exits on option positions (deferred per PRD).

## Files

```
functions/src/paper-trading/passes/backfill-signal-trade.ts     — modified: group emit, fractional sizing, staged-ticket emits, inline historical drain call
functions/src/paper-trading/passes/signal-expression-fill.ts    — NEW: per-ticket fill module (pick-doc + live branches)
functions/src/paper-trading/passes/expression-fill-pass.ts      — modified: signal-ticket discriminator + multi-leg live path
functions/src/paper-trading/signal-trade-callables.ts           — modified: fill deps wiring at accept
functions/src/paper-trading/exits/eval-pass.ts                  — modified: cohort-exit seam
functions/src/paper-trading/exits/eval-pass-deps.ts             — modified: group-member listing dep
functions/src/options-replay/pick-doc-client.ts                 — reused as-is (SA delta-picks fetch)
functions/src/paper-trading/engine/quote-providers/av-eod-option-quote-provider.ts — reused (historical marks)
tests/functions/paper-trading/{backfill-signal-trade,signal-expression-fill,expression-fill-pass,eval-pass-cohort}.test.ts — spec coverage
```

## Modules

### 1. `backfill-signal-trade.ts` — accept mint (modified)

- `deps.groups.create()` before emits — absorbs **#1703** (open
  4_BACKLOG; its ACs are a subset of this task — close it as absorbed
  or land it here verbatim).
- Equity qty: `1000 / signal-day close` **fractional** (was 1 share) —
  `PaperTradeLeg.quantity` is `number`, float-safe; ledger math already
  multiplies qty through.
- After `emitPickTicket`: one staged ticket per
  `SIGNAL_EXPRESSION_VARIANT_LISTS[side]` — terms carry resolved
  `expressionLegs` (variant legs → `OptionLeg` coordinates verbatim),
  `expressionVariantId`, `dollarAmount: 1000`, `signalDate`,
  `origin.positionGroupId`; idSeed `{signalDedupeKey}:{variantId}`.
- If `signalDate < marketDate`: invoke `fillSignalExpressionTickets`
  for the just-staged ids — awaited, best-effort try/catch (errors
  leave tickets staged for the scheduled pass; accept never fails on
  a fill error).

### 2. `signal-expression-fill.ts` — per-ticket fill (new)

`fillSignalExpressionTickets(tickets, marketDate, deps)` → per ticket:

- **Historical branch** (`signalDate < marketDate`, or `==` with
  market closed): per leg → `partnerOptionsDeltaPicksV1(symbol, type,
  |Δ|×100, dte, year)` → `days[signalDate]` → contract + mark +
  `underlyingClose`. Miss `no_chain`/`no_match` → ticket `unfillable`
  (terminal; day-entry absent on a published day = retry once via
  staged state, SA publishes overnight).
- **Live branch** (`signalDate == marketDate`, market open): existing
  `selectContractAtCoordinate` per leg over `callTool` chains/quotes.
- **Mint**: all-or-nothing — every leg resolves or nothing mints.
  `applyEntryFill` with `legs[]` (entryMark per leg),
  `tradeOverrides.positionGroupId` + signal dims; qty =
  `floor(terms.dollarAmount / netDebitPerContract)`; qty 0 → `unfillable`
  reason `oversize`. Then `groups.addMembers(groupId)`.
- **Mark backfill**: minted position with `signalDate < today` seeds
  `marks[d]` per trading day via `AvEodOptionQuoteProvider` per
  contractId until the mark pass takes over — mirrors the equity
  forward-walk.
- Deps seam mirrors `ExpressionFillPassDeps`: pickDocClient, avProvider,
  callTool (live only), applyEntryFill, groups, ticket transitions,
  listTradingDays, now.

### 3. `expression-fill-pass.ts` — discriminator (modified)

- `terms.expressionLegs` present → dispatch to the fill module's branch
  selected by `signalDate == marketDate`; else existing single-leg
  `expressionTemplate` path untouched.
- Live multi-leg: extend the existing single-leg selection loop to
  N-leg all-or-nothing (same coordinate selector per leg).
- Signal tickets get the new terminal `unfillable`; live tickets keep
  retry-on-error semantics unchanged.

### 4. `eval-pass.ts` — cohort exit (modified)

- After a governing `applyExitFill` commits on a trade carrying
  `positionGroupId`: `deps.listOpenOptionTradesByGroup(groupId)` →
  `applyExitFill` each at the same day's mark. New dep in
  `eval-pass-deps.ts` backed by `position-repository`.
- Idempotent across reruns — members already CLOSED are skipped by
  status; a member settled at expiry is excluded (not OPEN).
- No variantRuns on option positions — the stock's exit IS their exit.

## Contracts

- `fillSignalExpressionTickets` signature + deps interface — the
  accept call site and the scheduled pass both consume it.
- `partnerOptionsDeltaPicksV1` params `{symbol,type,delta,dte,year}` →
  `PickDocument.days[date]` — year-sharded; a signalDate near a year
  boundary needs the matching shard (legs same signalDate ⇒ one year).
- `AvEodOptionQuoteProvider.getEodChain(symbol, asOfDate)` → per-
  contractId marks for the backfill window.
- Equity fractional qty rides existing `quantity: number` — FE
  displays must not truncate (verify dashboard renders decimals).

## Decisions

- Per-ticket module over whole-queue callable — the accept site runs
  the same function the pass does; no HTTP surface, no second drain.
- Historical-only inline fill (no MCP at accept) — same-day live fills
  own the noon pass's MCP session; accept stays pick-doc + AV only.
- `signalDate==marketDate` inside the pass decides live-vs-pick-doc —
  a same-day ticket missed by the noon pass falls into the historical
  branch automatically once the pick doc lands. No special-casing.
- Cohort exit lives in eval-pass (the governing-commit site) not a new
  pass — one scan already knows when the baseline dies.

## Sequence / phases

```
BE-T1  mint changes (group + sizing + staged emits)   — needs SHARED-T1
BE-T2  signal-expression-fill module (both branches)  — needs SHARED-T1
BE-T3  pass integration (dispatch + multi-leg live)   — needs BE-T2
BE-T4  accept-time drain wiring                        — needs BE-T1+T2
BE-T5  cohort exit                                     — needs BE-T1
```

BE-T1 is the critical path; T2/T5 parallel-able after SHARED-T1.

## Prior art / regression

- `runExpressionFillPass` deps + timer wiring (:666) — dep-set shape
  to mirror for the accept site.
- `paperSignalOrder` (`callables.ts:319`) — groups.create + emit order.
- Equity forward-walk in `backfill-signal-trade.ts` — mark-backfill
  mirror for option legs.
- `manage-exit-scan-pass` reconcile — not involved; signal positions
  carry no instance runs (unchanged).
- Live single-leg fill behavior must stay regression-identical for
  `paperSignalOrder` tickets.

## Verify relay

`cd functions && npm run test:paper-trading && npx jest tests/functions/paper-trading`

## Risks / open seams

- Pick-doc day absent for a just-passed date (SA publishes overnight) —
  staged retry covers; bound = whatever keeps tickets honest (no bound
  today — acceptable, errors are visible via lastError).
- Year-shard boundary: a Dec-31 signal fetched after Jan-1 needs the
  prior-year shard keyed on signalDate's year — the client is already
  per-year; pass `signalDate`'s year, not today's.
- AV vs RH mark drift on backfilled fills — documented in PRD.
