**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Signal Card Paper Trade Button  
**Thread Slug:** signal-card-paper-button  
**Issue:** #1943  
**Thread Parent:** #1935  
**Topic Parent:** #743  
**Domain:** GALLERY-VIEW  
**Type:** IMPL  
**Status:** Complete  
**Created:** 2026-12-12  
**Last Updated:** 2026-12-12  

# Implementation Plan — BE: Signal Card Paper Trade Button

## Architecture overview

One change: an options-enabled gate inside the signal-cohort mint. `backfillSignalTrade` currently fans every accept into the full curated cohort — position group → fractional $1,000 stock trade → one staged `pap_*` expression ticket per `SIGNAL_EXPRESSION_VARIANT_LISTS[side]` entry. For a symbol absent from `st-config/optionsEnabledSymbols`, those staged tickets are dead on arrival — the expression fill path terminates them `unfillable` (no_chain/no_match).

The gate is a new optional dep seam on `BackfillSignalTradeDeps` — `isOptionsEnabledSymbol?(symbol): Promise<boolean>`. The mint resolves it once per pick before building `variantIds`/`expressionSeeds`: on `false` both become `[]`, so the position group mints covering only the equity member, the pick ticket + stock trade land unchanged, and `emitExpressionTickets` emits nothing. A Stock-Only Mint (CONTEXT.md). Every accept surface (gallery Paper button, signal-review accept) inherits the behavior because the check lives inside the callable.

Production wiring memoizes one read of `st-config/optionsEnabledSymbols` (`symbols: string[]`, sorted/deduped/uppercase per `StOptionsEnabledSymbolsDoc`) per callable invocation — a curated batch clusters on few symbols; no per-pick doc reads.

## Boundary

- IN: `backfillSignalTrade` deps interface + the `variantIds`/`expressionSeeds` derivation; `generatePaperSignalTradesProdDeps` wiring (one memoized admin read); the empty-drain edge (verify the inline `fillSignalExpressionTickets` call no-ops on `[]`).
- NOT: request/response shape (`{ items: SignalPick[] }` / `MintResult[]` unchanged — callers need no flag); variant lists, $1,000 notional, `trailing-8` governing exit, `CURATED_GOVERNING_POLICY`; expression fill passes; FE surfaces; the `pap_*`/group `userId: 'auto-paper'` ledger identity.
- Handoff to FE: stock-only mints return `status: 'created'` exactly like full mints — the FE does not distinguish them; no new result field.

## Files

```
functions/src/paper-trading/passes/backfill-signal-trade.ts       — modified: `isOptionsEnabledSymbol?` dep + gate before `variantIds`/`expressionSeeds` (~line 298)
functions/src/paper-trading/signal-trade-callables.ts             — modified: prod dep — memoized `stConfigDocPath('optionsEnabledSymbols')` read per invocation
shared/st-collections.ts                                          — read-only reference: `StOptionsEnabledSymbolsDoc`, `stConfigDocPath`
tests/functions/paper-trading/backfill-signal-trade.test.ts       — spec coverage for the gate
```

## Modules

### 1. `functions/src/paper-trading/passes/backfill-signal-trade.ts` — `BackfillSignalTradeDeps` + mint gate (modified)

Add to the deps interface:

```ts
/** Options-enabled check — gate for expression-ticket emission. Absent
 *  dep preserves legacy behavior (every symbol treated as enabled). */
isOptionsEnabledSymbol?(symbol: string): Promise<boolean>;
```

In `backfillSignalTrade`, after `side` normalizes and before `variantIds`/`expressionSeeds`:

```ts
const optionsEnabled = deps.isOptionsEnabledSymbol
  ? await deps.isOptionsEnabledSymbol(item.symbol)
  : true;
const variantIds = optionsEnabled ? SIGNAL_EXPRESSION_VARIANT_LISTS[side] : [];
```

`expressionSeeds` derives from `variantIds` as today → `[]` on the stock-only path. Everything downstream (`createPositionGroup` member list, `emitExpressionTickets` loop, inline drain ids) already tolerates an empty list — verify the drain call site skips `[]` without calling the fill seam.

### 2. `functions/src/paper-trading/signal-trade-callables.ts` — `generatePaperSignalTradesProdDeps` (modified)

Add the memoized production dep inside the `mint` closure:

```ts
let enabledSet: Promise<ReadonlySet<string>> | null = null;
isOptionsEnabledSymbol: async (symbol) => {
  enabledSet ??= db.doc(stConfigDocPath('optionsEnabledSymbols')).get()
    .then((snap) => new Set((snap.data() as StOptionsEnabledSymbolsDoc | undefined)?.symbols ?? []));
  return (await enabledSet).has(symbol);
},
```

Missing doc → empty set → stock-only mints for every symbol (fail-closed: a deleted/misconfigured enabled-set emits no dead tickets rather than minting unfillable ones).

## Contracts

None — no request/response, doc-shape, or shared-type changes. `MintResult` is untouched; a stock-only mint is indistinguishable from a full mint at the contract level.

## Decisions

- **Server-side gate over a caller-passed flag** — single point of truth; every accept surface (gallery, signal-review, any future caller) gets identical behavior. Rejected: `stockOnly` request param — duplicates enabled-set logic per caller and lets callers disagree.
- **Optional dep, absent = enabled (legacy)** — matches this file's fail-soft dep convention (`tickets?`, `groups?`, `fillSignalExpressionTickets?`); existing tests and any other mint caller are unaffected. The production wiring is where the gate actually engages.
- **Memoize the enabled-set read per invocation** — one doc read per call, not per pick; the set is small and static within a request.
- **Fail-closed on a missing config doc** — empty set → stock-only for all symbols. Rejected: fail-open — a misconfigured doc would mint `unfillable` tickets everywhere, the exact failure this gate exists to prevent.

## Sequence / phases

Single phase, one task:

- BE-1 — options-enabled gate: dep seam + mint gate + prod wiring + unit specs.

## Prior art / regression

- `tests/functions/paper-trading/backfill-signal-trade.test.ts` — existing dep-injection spec style for this pass.
- `tests/functions/paper-trading/eval-pass-cohort.test.ts` — cohort semantics reference (9 specs).
- Regression surface: enabled symbols must mint the byte-identical cohort (group members, expression tickets, inline drain). The dep-absent path must be a pure no-op on today's behavior.
- `assertProdWritesAllowed` invariant — test dep stubs must never reach prod writes.

## Verify relay

```text
cd functions && npm run build
npx jest tests/functions/paper-trading/backfill-signal-trade.test.ts --coverage=false
```

## Risks / open seams

- Enabled-set drift between mint time and fill time is out of scope — a symbol removed from the set after minting keeps its already-staged tickets (the fill path owns that lifecycle).
- The gate is per-pick on `item.symbol` — uppercase-normalized upstream in the callable, matching the doc's uppercase `symbols[]`.
