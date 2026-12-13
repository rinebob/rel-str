**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Signal Card Paper Trade Button  
**Thread Slug:** signal-card-paper-button  
**Issue:** #1943  
**Thread Parent:** #1935  
**Topic Parent:** #743  
**Domain:** GALLERY-VIEW  
**Type:** TEST  
**Status:** Complete  
**Created:** 2026-12-12  
**Last Updated:** 2026-12-12  

# Test Plan — BE: Signal Card Paper Trade Button

## Scope

One BE task (BE-1): the options-enabled gate inside `backfillSignalTrade` + its production wiring in `generatePaperSignalTradesProdDeps`. Covers the Stock-Only Mint behavior — a pick on a non-`optionsEnabledSymbols` symbol mints group + stock trade + equity pick ticket with zero staged expression tickets.

## E2E User Journeys

- None — behavior is exercised through the FE gallery Paper click (FE TEST plan journeys) and verified server-side by unit specs. A live verify-script run of `generatePaperSignalTrades` against a non-enabled symbol is optional UAT material, not required for gate confidence.

## Integration Tests

- `handleGeneratePaperSignalTrades` with a stubbed `isOptionsEnabledSymbol` returning false: request `{items:[{symbol:'XYZ', signalType:'<valid>', signalBarDate:'<historical>'}]}` → `results[0].status === 'created'` and no expression `pap_*` emits reach the stubbed `tickets.emit` — only the equity pick ticket (`instrument` equity, `idSeed` = trade seed).
- Prod-deps shape: the wired `isOptionsEnabledSymbol` memoizes — two picks on different symbols → exactly one `st-config/optionsEnabledSymbols` read (assert via the stubbed doc read, or cover implicitly through the dep-seam seam if prod wiring isn't directly unit-testable).

## Unit Tests

In `tests/functions/paper-trading/backfill-signal-trade.test.ts` (or a dedicated gate spec block following the file's existing describe style):

- **Enabled symbol (dep returns true):** `SIGNAL_EXPRESSION_VARIANT_LISTS[side]` emits — assert `tickets.emit` call count = 1 equity + 2 expression tickets (LONG side → `cds-45-40-15` + `lc-30-20`); group `memberTicketIds` covers all three; inline drain called with the emitted ids for a historical `signalBarDate`.
- **Non-enabled symbol (dep returns false):** `tickets.emit` called exactly once (equity pick ticket only); zero `instrument: 'option'` emits; group `memberTicketIds` = `[pap_{tradeId}]` only; `memberTradeIds` = `[tradeId]`; stock trade still mints (fractional `qty = 1000 / close`, `trailing-8` governing); inline drain is NOT invoked with an empty list (assert call count 0 or that it receives `[]` — pin whichever behavior impl lands).
- **Dep absent (legacy):** no `isOptionsEnabledSymbol` in deps → full expression set emits exactly as today — the regression-identical case.
- **LONG vs SHORT parity:** non-enabled gate applies identically for `pds-45-40-15`/`lp-45-30` — one spec asserting zero expression emits on the SHORT side is enough (the lists' content is already pinned by `validateSignalExpressionLists` tests elsewhere).
- **Per-pick evaluation:** batch `[enabled, non-enabled]` → first mints full cohort, second mints stock-only; dep invoked per pick (or once per memoized set — pin the actual call pattern).

## Test Seams

- Highest: `backfillSignalTrade(item, deps)` — every write seam (`tickets.emit`, `groups.create`, `applyEntryFill`, `commitBackfill`, `fillSignalExpressionTickets`) is already an injected dep; assert on the captured emit args.
- New seam: `isOptionsEnabledSymbol` — `jest.fn` / plain async stub returning true/false.
- Callable level: `handleGeneratePaperSignalTrades` with `deps.mint` stubbed only if wiring the gate at the handler level — preferred assertion stays inside the mint spec where the emission observable lives.

## Test data / fixtures

- Reuse the existing spec's pick fixtures from `backfill-signal-trade.test.ts` (real `st-signals` occurrence shape, `d`-ascending bars). Symbol for the non-enabled case: any literal not in the enabled set, e.g. `'ZZTOP'` — or the existing fixture symbol with the dep returning false (the dep is the switch, not the symbol value).
- Enabled-set doc shape: `{ symbols: ['AMD','MSFT','NVDA',...], updatedAt, source }` per `StOptionsEnabledSymbolsDoc` — only needed if prod-wiring specs read the doc directly.

## Existing Test Coverage

- `backfill-signal-trade.test.ts` — mint, resume/adopt, ticket emit, inline drain branches.
- `eval-pass-cohort.test.ts` — cohort exit semantics (9 specs); the gate doesn't touch exit behavior.
- `signalExpressionFill` specs — own the `unfillable` terminal path the gate now prevents at mint time.
- Gap filled: no prior spec distinguishes enabled vs non-enabled symbols at mint — the gate introduces that branch.

## Edge Cases

- Dep absent → legacy full emission (back-compat for other mint callers/tests).
- `isOptionsEnabledSymbol` throws → decide + pin: treat as enabled (fail-open, mint proceeds) or error the pick (`MintResult.status='error'`); spec whichever impl chooses — recommendation: fail-open with a warn, consistent with this file's fail-soft emit style.
- Missing `st-config/optionsEnabledSymbols` doc in prod wiring → empty set → stock-only for all (fail-closed) — spec at the wiring seam if reachable, else document.
- Empty `variantIds` → group mints with `memberTicketIds: [pap_{tradeId}]` only; `origin`/`rollups` unchanged.

## Verify relay

```text
cd functions && npm run build
npx jest tests/functions/paper-trading/backfill-signal-trade.test.ts --coverage=false
```
