**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Option Expressions  
**Thread Slug:** signal-option-expressions  
**Issue:** #1838  
**Thread Parent:** #1829  
**Topic Parent:** #553  
**Domain:** PAPER-TRADING  
**Type:** TEST  
**Status:** Complete  
**Created:** 2026-12-04  
**Last Updated:** 2026-12-05  

# Test Plan — SHARED: signal option expressions

## Scope

SHARED-T1 only: `SIGNAL_EXPRESSION_VARIANT_LISTS`, multi-leg ticket
terms, `unfillable` ticket state.

## Unit Tests

- **List drift guard** (in `options-replay-templates.spec.ts`, imitating
  the #1494 `validateVariantRegistry` describe): every id in both lists
  resolves to a real `REPLAY_VARIANTS` entry; every resolved variant's
  legs are on pick-grid coordinates (`legToPickDocCoordinate` succeeds);
  every resolved variant is debit-only — `structure` in
  {long-call, long-put, call-debit-spread, put-debit-spread} and all
  legs are option legs (a debit spread's short leg is still defined-risk).
- **Terms shape** (`paper-trading-contracts.spec.ts`): a terms object
  with `expressionLegs` round-trips; `expressionLegs` +
  `expressionTemplate` coexisting is allowed but consumers prefer
  legs when present.
- **State machine** (`st-order-tickets.spec.ts`): `'unfillable'` in the
  states union; `staged → unfillable` transition legal; `unfillable → *`
  illegal (terminal); live-state mapping covers it (same bucket as
  cancelled/expired, distinct label).

## Test Seams

Pure shared types + registry validator — no Firestore, no deps.

## Test data / fixtures

Real registry ids only — `cds-45-40-15`, `lc-30-20`, `pds-45-40-15`,
`lp-45-30` — plus a deliberately bogus id (`'xx-99-99'`) asserting the
guard catches unresolvable entries, and a credit variant id
(`'pcs-45-20-5'`) asserting the debit-only check fires.

## Existing Test Coverage

`options-replay-templates.spec.ts` describe `validateVariantRegistry
(#1494)` — imitate its structure; `st-order-tickets.spec.ts` state
pins (:27/:64/:124) — extend.

## Edge Cases

- Empty list member (guard must reject empty arrays)
- Duplicate ids within a list (reject — double-staging same variant)
- Variant whose legs fall off-grid (reject — pick-doc lookup impossible)

## Verify relay

`npx jest shared/options-replay-templates.spec.ts shared/st-order-tickets.spec.ts shared/paper-trading-contracts.spec.ts`
