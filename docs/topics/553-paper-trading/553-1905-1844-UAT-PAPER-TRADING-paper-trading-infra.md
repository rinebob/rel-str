**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading  
**Thread:** Signal Option Expressions  
**Thread Slug:** signal-option-expressions  
**Issue:** #1905  
**Thread Parent:** #1829  
**Topic Parent:** #553  
**Task:** #1844  
**Domain:** PAPER-TRADING  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# UAT — #1844 signal-expression-fill module

QA evidence for the new `signal-expression-fill` pass module (`fillSignalExpressionTickets`) — the per-ticket fill for staged `pap_*` tickets carrying `terms.expressionLegs`. Module + dep seam only; prod wiring is #1845 (pass dispatch) + #1846 (accept-time drain).

## Scope

- Issue #1844 ACs 1–7: deps-seamed `fillSignalExpressionTickets`; historical pick-doc branch; live `selectContractAtCoordinate` branch; all-or-nothing mint + sizing/oversize; `groups.addMembers`; mark backfill; specs per TEST-BE.

## Prerequisites

- Working tree at the #1844 commit boundary (uncommitted working state at review time).
- No credentials needed — all evidence is spec/compile surfaces (fakes seam all providers).

## Getting to the feature

The module is `functions/src/paper-trading/passes/signal-expression-fill.ts`, exported as `fillSignalExpressionTickets(tickets, marketDate, deps)`. It is intentionally **unwired** — nothing in `signal-trade-callables.ts` or `expression-fill-pass.ts` references it yet (that is #1845/#1846). All verification is via the spec/compile surfaces below; there is no user-visible surface to navigate to.

## Automated evidence

All commands run from `functions/`:

```powershell
npx tsx --test ../tests/functions/paper-trading/signal-expression-fill.test.ts
npm run test:paper-trading
npx tsc --noEmit
npm run build
```

## Scenarios

### S1 — Focused suite green
- **Confirms:** all 16 #1844 specs pass across the three suites (pick-doc branch, live branch, guards).
- **Steps:** `npx tsx --test ../tests/functions/paper-trading/signal-expression-fill.test.ts`.
- **Expected:** `pass 16`, `fail 0`.
- **Result:** ☑ PASS

### S2 — Full paper-trading suite green
- **Confirms:** no regression across the ledger/repository/callable/pass surfaces (registration in `test:paper-trading` covers the new spec).
- **Steps:** `npm run test:paper-trading`.
- **Expected:** `pass 628`, `fail 0`.
- **Result:** ☑ PASS

### S3 — Historical pick-doc branch (issue ACs 1, 2)
- **Confirms:** per-leg `partnerOptionsDeltaPicksV1` shard request `{symbol, type, deltaPct, dte, year}` keyed on **signalDate's** year; `days[signalDate]` pick → contractID/strike/expiration/mark; `underlyingClose` forwarded to `applyEntryFill` (ledger seeds `marks[signalDate]`); a Dec-31 signal resolves against the prior-year shard.
- **Steps:** spec its `resolves both legs, mints one multi-leg trade, joins the group, fills the ticket`, `fetches each leg shard keyed on the leg coordinate + signalDate year`, `keys the shard on signalDate's year, not the market year (Dec-31 boundary)` inside S1's run.
- **Expected:** shard requests recorded with year = signalDate year; mint carries `fill.date = signalDate`, `quoteSource = AV_EOD`, `underlyingClose` set.
- **Result:** ☑ PASS

### S4 — Terminal vs retry verdicts (issue AC 4)
- **Confirms:** `no_chain`/`no_match` pick-doc statuses → `markTicketUnfillable` (terminal, no mint); absent `days[signalDate]` entry → `recordTicketError(no_day_entry)` + stays staged; malformed terms (incl. `signalDate > marketDate`, same `invalid_terms` branch) → error stamp + staged.
- **Steps:** spec its `marks the ticket unfillable when a leg reports no_chain`, `marks the ticket unfillable when a leg reports no_match`, `leaves the ticket staged when the day-entry is absent`, `stays staged on missing expressionLegs terms`.
- **Expected:** unfillable verdicts carry the pick status; retryable misses leave `state: staged`, no `applyEntryFill` call.
- **Result:** ☑ PASS

### S5 — All-or-nothing mint + sizing (issue AC 4)
- **Confirms:** every leg resolves before any write (all miss specs assert zero `applyEntryFill` calls); `qty = floor(dollarAmount / (netDebit × 100))` with the boundary epsilon (`$2.50 debit → qty 4` exact); `netDebit ≤ 0` or qty 0 → `unfillable` `oversize`.
- **Steps:** spec its `sizes an exact-boundary debit at the full contract count ($2.50 → qty 4)`, `marks the ticket unfillable oversize when netDebit > $1000/contract` plus the miss specs' no-mint assertions.
- **Expected:** qty math exact at boundaries; no partial mint.
- **Result:** ☑ PASS

### S6 — Live branch (issue AC 3)
- **Confirms:** `signalDate == marketDate` resolves each leg via `fetchOptionExpirations → fetchAllOptionInstruments → fetchOptionQuotes → selectContractAtCoordinate` over `callTool` (no pickDoc contact); selection miss → `no_contract` + staged (retry semantics); mint carries `fill.date = marketDate`, `quoteSource = RH_MCP`; no mark backfill for same-day mints.
- **Steps:** spec its `selects contracts over callTool chains, never the pick doc`, `leaves the ticket staged on a live no-contract miss`, `does not run the mark backfill for a same-day mint`.
- **Expected:** callTool calls recorded; pickDoc never called; RH_MCP fill dims.
- **Result:** ☑ PASS

### S7 — Dedupe/heal + group join + mark backfill (issue ACs 5, 6)
- **Confirms:** a trade already stamped with the ticket id heals the ticket (`markTicketFilled`, no sibling mint); post-mint `groups.addMembers(groupId, {tradeIds:[tradeId]})` joins (inside the mint spec); historical mints backfill `marks[d]` per trading day signalDate→marketDate via `avProvider.getEodChain`, skipping days with missing leg rows; non-staged ticket state → skipped (cancel wins).
- **Steps:** spec its `heals a stamped trade instead of re-minting`, `resolves both legs, mints one multi-leg trade, joins the group, fills the ticket` (join assertion), `backfills marks for each trading day after signalDate via the AV provider`, `skips a ticket that left staged before the fill`.
- **Expected:** dedupe before and inside the mint loop; `addMembers` called per filled ticket; mark dates enumerable.
- **Result:** ☑ PASS

### S8 — Unwired invariant + compile relay
- **Confirms:** the module is not referenced by prod wiring yet (staged `expressionLegs` tickets remain inert pending #1845/#1846); tsc + esbuild are clean.
- **Steps:** `grep -rn "signal-expression-fill\|fillSignalExpressionTickets" functions/src/`; `npx tsc --noEmit`; `npm run build`.
- **Expected:** zero matches outside the new module file itself; tsc exit 0; `lib\index.js` bundles.
- **Result:** ☑ PASS

## Manual UI/UX refinement pass

Not applicable — no user-facing surface (BE pass module; the fill results surface on the existing paper-trades views only once #1845/#1846 wire it).

## Findings

- One stale-comment nit fixed during QA: `signal-trade-callables.ts:160` said the drain dep is "wired in #1844" — the module landed with #1844 but the drain wiring is #1846's scope (pass dispatch is #1845). Comment corrected.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — deps-seamed `fillSignalExpressionTickets(tickets, marketDate, deps)` | S1, S8 |
| AC2 — Historical branch: pick-doc cell fetch keyed on signalDate's year → `days[signalDate]` | S3 |
| AC3 — Live branch: `selectContractAtCoordinate` per leg over `callTool` | S6 |
| AC4 — All-or-nothing mint; `no_chain`/`no_match` → `unfillable`; absent day-entry → staged; `floor(dollarAmount/netDebit)`; qty 0 → `oversize` | S4, S5 |
| AC5 — `groups.addMembers` on minted trades | S7 |
| AC6 — Mark backfill `marks[d]` per trading day via `AvEodOptionQuoteProvider` | S7 |
| AC7 — Specs green per TEST-BE §signal-expression-fill | S1, S2 |
| Resilience — heal/dedupe, cancel race, per-ticket error isolation | S7 |
| Wiring boundary — module delivered but prod-inert until #1845/#1846 | S8 |

## Regression / smoke

- [x] S2 full suite green (regression surface — all neighboring pass/ledger specs)
- [x] S8 grep confirms no premature wiring (staged tickets stay inert)

## Verdict

☐ PENDING — execute S1–S8 on fresh runs.

## Results log

| Date | Runner | S1 | S2 | S3 | S4 | S5 | S6 | S7 | S8 | Verdict |
|---|---|---|---|---|---|---|---|---|---|---|
| 2026-12-08 | Devin (sess-20261117-mg44) | ☑ | ☑ | ☑ | ☑ | ☑ | ☑ | ☑ | ☑ | PASS |
