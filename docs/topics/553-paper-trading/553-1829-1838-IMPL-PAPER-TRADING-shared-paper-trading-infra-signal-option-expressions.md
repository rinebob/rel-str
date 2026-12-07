**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Option Expressions  
**Thread Slug:** signal-option-expressions  
**Issue:** #1838  
**Thread Parent:** #1829  
**Topic Parent:** #553  
**Domain:** PAPER-TRADING  
**Type:** IMPL  
**Status:** Complete  
**Created:** 2026-12-04  
**Last Updated:** 2026-12-05  

# Implementation Plan — SHARED: signal option expressions

## Architecture overview

Two shared surfaces everything else pins against: (1) the **default
variant lists** — `Record<TradeSide, readonly string[]>` beside
`REPLAY_VARIANTS`, referencing real registry ids; (2) the **multi-leg
staged-ticket terms** — extending the `pap_*` ticket terms from
single-leg `SignalExpressionTemplate` to a `legs[]` coordinate snapshot
plus provenance, sizing, and signal-day anchoring fields, plus a new
terminal `unfillable` ticket state.

## Boundary

Covers: shared constants, contract types, ticket-state machine
extension, and the drift-guard specs. NOT scope: any function-side fill,
mint, or exit logic (BE blueprint), any UI (none exists in this thread),
pick-doc client code (already in `functions/src/options-replay/`).

## Files

```
shared/options-replay-templates.ts          — modified: SIGNAL_EXPRESSION_VARIANT_LISTS export
shared/options-replay-templates.spec.ts     — modified: list drift-guard describe
shared/st-order-tickets.ts                  — modified: terms fields + optionLike + 'unfillable' state
functions/src/order-tickets/st-order-ticket-writer.ts — modified: ALLOWED_FROM + markUnfillable
shared/st-order-tickets.spec.ts             — modified: unfillable transition/state pins
shared/paper-trading-contracts.spec.ts      — modified or NEW: terms-shape pins
```

## Modules

### 1. `shared/options-replay-templates.ts` — `SIGNAL_EXPRESSION_VARIANT_LISTS` (new export)

```ts
/** Curated per-direction default lists — the variants an accepted
 *  signal fans out into (#1829). Debit structures only. */
export const SIGNAL_EXPRESSION_VARIANT_LISTS = {
  LONG:  ['cds-45-40-15', 'lc-30-20'],
  SHORT: ['pds-45-40-15', 'lp-45-30'],
} as const satisfies Record<TradeSide, readonly string[]>;
```

`TradeSide` imports from `./common` (already imported by
`paper-trading-contracts.ts`). Placement next to `REPLAY_VARIANTS`
keeps the curated list adjacent to the registry it references — the
validator can walk both.

### 2. `shared/st-order-tickets.ts` — staged-ticket terms (extended)

**Corrected during implementation:** the registry's `OptionLeg`
(`options-replay-contracts.ts`) already IS the recipe shape —
`{kind:'option', type, targetDelta, dte, side}` — and `dollarAmount`
already IS the notional field; no parallel types were invented. On
`StTicketTerms` beside `expressionTemplate`: `expressionLegs?:
OptionLeg[]` (frozen snapshot), `expressionVariantId?: string`
(provenance), `signalDate?: string`. Presence of `expressionLegs`
discriminates a signal-expression ticket; `optionLike` in
`validateStTicketTerms` counts it so the option-integer qty rule
applies. `st-order-ticket-writer.ts` gained
`ALLOWED_FROM.unfillable = ['staged']` + `markUnfillable` (stamps
lastError + terminalAt) + the emitter Pick.

### 3. `shared/st-order-tickets.ts` — `'unfillable'` state (modified)

Add to the state union (:30) + `STATES` array (:33) + the live-state
mapping (:228 region). Terminal like `cancelled`/`expired` — distinct
from `failed` (a fault worth retrying) because a static-history miss
can never succeed on retry.

## Contracts

- Ticket `terms.expressionLegs` is the frozen-at-accept recipe — the
  BE fill path resolves coordinates verbatim, never re-derives from
  `expressionVariantId` (provenance only, registry drift cannot
  rewrite a queued ticket).
- `unfillable` carries the miss reason in the existing
  `StTicketError`/`lastError` field: `no_chain` / `no_match` /
  `no_contract` / `oversize`.

## Decisions

- New `unfillable` state over reusing `failed` — `failed` implies a
  retryable fault; unfillable is a static-data verdict. Self-describing
  in the console.
- Lists live in `options-replay-templates.ts` not a new module — the
  drift guard needs the registry in scope anyway.
- `OptionLeg` reused over a new SignalExpressionLeg — the registry
  recipe shape is already grid-pinned and `legToPickDocCoordinate`
  accepts it verbatim. `dollarAmount` reused over a new
  `targetNotional` — same field, same meaning.

## Sequence / phases

Single task — all three edits land together (the terms contract is
consumed only by BE; no ordering constraint beyond BE-T1 waiting on it).

## Prior art / regression

- `validateVariantRegistry` (:597) + its spec describe (:266) — the
  drift-guard pattern to imitate for the lists.
- `SignalExpressionTemplate` (:330) — do NOT repurpose; additive only,
  `paperSignalOrder` tickets keep emitting the old field.

## Verify relay

`npx jest shared/options-replay-templates.spec.ts shared/st-order-tickets.spec.ts shared/paper-trading-contracts.spec.ts`

## Risks / open seams

- `unfillable` added mid-union — audit every switch/site that maps
  ticket state → UI/live-state (console views, emit transitions) for
  exhaustive handling.
