**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Option Expressions  
**Thread Slug:** signal-option-expressions  
**Issue:** #1877  
**Thread Parent:** #1829  
**Topic Parent:** #553  
**Task:** #1843  
**Domain:** PAPER-TRADING  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-08  
**Last Updated:** 2026-12-08  

# UAT — #1843 BE-IMPL: accept mint (group + fractional sizing + staged tickets)

## Scope

`backfillSignalTrade` (the curated accept behind `generatePaperSignalTrades`) now mints the whole signal-expression cohort: one `st-position-groups` doc, the equity leg at `$1000/close` fractional shares, one staged `pap_*` ticket per `SIGNAL_EXPRESSION_VARIANT_LISTS[side]` entry carrying the frozen `expressionLegs` recipe, and a best-effort inline drain for backdated accepts. Covers the equity half of PRD US-3 ($1,000 notional per position) and all seven acceptance criteria on issue #1843.

## Prerequisites

- Repo checkout on `prod` with this change applied; Node deps installed (`functions/`).
- No credentials or emulator needed — every scenario is an injected-deps node:test run, a tsc/esbuild check, or a grep over source.

## Getting to the feature

The accept path is `generatePaperSignalTrades` (callable) → `backfillSignalTrade` in `functions/src/paper-trading/passes/backfill-signal-trade.ts`. In the app it is invoked from `/signals/symbol-review` (pick → mint button); it is not directly user-inspectable — all verification below is via the spec/compile surfaces.

## Automated evidence

All commands run from `functions/`:

```powershell
npx tsx --test ../tests/functions/paper-trading/backfill-signal-trade.test.ts
npm run test:paper-trading
npx tsc --noEmit
npm run build
```

## Scenarios

### S1 — Focused suite green incl. fan-out specs
- **Confirms:** the 12 new `#1843` specs + 32 pre-existing mint specs all pass.
- **Steps:** run `npx tsx --test ../tests/functions/paper-trading/backfill-signal-trade.test.ts`.
- **Expected:** `pass 44`, `fail 0` — including `backfillSignalTrade — signal-expression fan-out (#1843)` (12 its).
- **Result:** ☑ PASS — 44/44.

### S2 — Full paper-trading suite green
- **Confirms:** no regression across the ledger/repository/callable/pass surfaces.
- **Steps:** `npm run test:paper-trading`.
- **Expected:** `pass 612`, `fail 0`.
- **Result:** ☑ PASS — 612/612.

### S3 — Group mint before emits (issue ACs 1, 4)
- **Confirms:** one `st-position-groups` doc per accept — origin `{type:'signal', signalId: occurrenceId}`, `memberTicketIds` = `pap_{tradeId}` + `pap_{sig}:{variant}` × 2, `memberTradeIds` = `[tradeId]`, `rollups {openCount:1, closedCount:0}`, `idDate` noon-UTC of signalBarDate; emitted tickets carry `origin.positionGroupId`, the trade carries `positionGroupId`.
- **Steps:** spec its `mints one position group covering equity + expression members`, `links members to the group`, `resume re-supplies identical member ids`, `pre-#1843 doc resume` inside S1's run.
- **Expected:** all pass; resume re-supplies identical member lists (create() adopts); a legacy doc without `positionGroupId` gets the group minted + the id stamped via commitBackfill.
- **Result:** ☑ PASS.

### S4 — Fractional equity sizing (issue AC 2, PRD US-3)
- **Confirms:** `qty = 1000 / signalBarClose` lands on `order.quantity`, `legs[0].quantity`, `fill.quantity`, pick-ticket `terms.quantity`, and `markFilled.filledQty` (ledger truth).
- **Steps:** spec it `mints fractional equity qty — 1000 / signal-bar close` (close $102 → qty ≈ 9.8039).
- **Expected:** all five surfaces ≈ `1000/102`; `unrealizedPnl`/`realizedPnl` dollar-scale by qty (existing specs updated ×10).
- **Result:** ☑ PASS.

### S5 — Staged expression tickets (issue AC 3)
- **Confirms:** LONG accept stages `cds-45-40-15` + `lc-30-20`, SHORT stages `pds-45-40-15` + `lp-45-30` — `side:'buy'`, `instrument:'option'`, `dollarAmount:1000`, no `quantity`, `expressionLegs` deep-equal to the registry variant, `expressionVariantId`, `signalDate`, `auto:false`, `signalContext` stamped; only the pick ticket marks filled.
- **Steps:** spec its `stages one expression ticket per LONG list entry` + `SHORT mirror`.
- **Expected:** terms pin verbatim; `ticketsFilled` = `[pap_{tradeId}]` only.
- **Result:** ☑ PASS.

### S6 — Inline drain + same-day skip (issue ACs 5, 6)
- **Confirms:** `signalBarDate < getMarketDatePT(now)` → `fillSignalExpressionTickets(just-staged ids, marketDate)` called once; same-day → zero calls; drain throw → status stays `created`, `ticketsFailed` empty.
- **Steps:** spec its `drains just-staged ids inline`, `same-day signals stay staged`, `drain failure is best-effort`.
- **Expected:** past signal calls with `pap_{sig}:{variant}` ids + marketDate `2026-02-01`; same-day skip; throw isolated.
- **Result:** ☑ PASS.

### S7 — Fail-soft seams + dep-less callers (issue AC resilience)
- **Confirms:** `groups.create` returning null → mint succeeds, no `positionGroupId` on tickets/trade, drain still runs; `noGroups`/`noFill` dep-less callers mint fine; `ticketsFail` → all emits warn, no drain.
- **Steps:** spec its `group create failure is fail-soft`, `no groups dep`, existing `still mints when the ticket emit fails`.
- **Expected:** all `created`.
- **Result:** ☑ PASS.

### S8 — Prod wiring + compile relay
- **Confirms:** `generatePaperSignalTradesProdDeps` injects `StPositionGroupWriter`; `fillSignalExpressionTickets` intentionally unwired pending #1844 (staged `expressionLegs` tickets verified invisible to the existing noon pass — `listStagedExpressionTickets` filters on `terms.expressionTemplate != null`).
- **Steps:** `grep -n "groups\|StPositionGroupWriter" functions/src/paper-trading/signal-trade-callables.ts`; `npx tsc --noEmit`; `npm run build`.
- **Expected:** `groups` injected beside `tickets`; tsc clean; esbuild `lib\index.js` bundles.
- **Result:** ☑ PASS — import + `groups` in deps object present; tsc clean; `lib\index.js 2.1mb`.

## Manual UI/UX refinement pass

Not applicable — no user-facing surface (BE pass layer; FE display of fractional qty is covered by the pre-existing `quantity: number` contract and is a later task's display concern per IMPL-BE).

## Findings

None — review logged 1 nit (duplicated member-origin literal) + notes; none blocking.

## Traceability

| Criterion (issue #1843 + PRD US-3) | Scenario |
|---|---|
| `groups.create()` per accept before emits | S3, S8 |
| Equity `1000/close` fractional + `positionGroupId` dims | S3, S4 |
| One staged ticket per list entry w/ frozen terms | S5 |
| idSeed `{signalDedupeKey}:{variantId}` idempotent | S3 (resume spec) |
| `signalDate < today` → inline drain, best-effort | S6 |
| `signalDate == today` → no call | S6 |
| Specs green per TEST-BE | S1, S2 |
| Fail-soft group/emit/drain; dep-less callers | S7 |
| Pre-#1843 resume-stamp | S3 |
| #1844 seam left unwired safely | S8 |

## Regression / smoke

- [x] Dedupe/resume paths unchanged — all 32 pre-existing mint specs still green (S1/S2).
- [x] `CommitBackfilledTradeUpdate` gained only an optional field — no other consumer (grep: only `commitBackfilledTrade` call site is this mint).
- [x] `expressionFillPass` untouched and unaffected (expressionTemplate filter).
- [x] Callable validation/handler logic unchanged — `handleGeneratePaperSignalTrades` specs still green within the 612.

## Verdict

PASS — all eight scenarios green on fresh execution; refinement N/A.

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-08 | #1843 | devin-agent | PASS | S1–S8 automated evidence; no findings |
