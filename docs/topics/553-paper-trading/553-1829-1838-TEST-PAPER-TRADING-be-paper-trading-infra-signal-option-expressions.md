**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Option Expressions  
**Thread Slug:** signal-option-expressions  
**Issue:** #1838  
**Thread Parent:** #1829  
**Topic Parent:** #553  
**Domain:** PAPER-TRADING  
**Type:** TEST  
**Status:** Approved  
**Created:** 2026-12-04  
**Last Updated:** 2026-12-05  

# Test Plan — BE: signal option expressions

## Scope

BE-T1 (mint changes) through BE-T5 (cohort exit). All seams are deps-
injected — no emulator needed; the existing `backfill-signal-trade`
deps-seam spec pattern is the model.

## Unit / deps-seam Tests

### backfill-signal-trade (modified spec)

- Accept LONG → groups.create called before emits; equity trade carries
  `positionGroupId`; two staged tickets (`cds-45-40-15`, `lc-30-20`)
  carry `origin.positionGroupId` + `legs[]` + `variantId` +
  `dollarAmount` + `signalDate`.
- Accept SHORT → `pds-45-40-15` + `lp-45-30` tickets.
- Equity qty = `1000/close` fractional (close $1500 → 0.66… qty).
- Resume/re-accept: same ticket ids (seeded dedupe) — no double-stage,
  no second group.
- `signalDate < today` → fill module invoked with just-staged ids;
  `signalDate == today` → module NOT invoked (noon pass owns it).
- Fill error at accept → accept still succeeds, ticket stays staged.

### signal-expression-fill (new spec)

- Pick-doc branch: both legs resolve → one multi-leg trade minted via
  applyEntryFill, `positionGroupId` override set, group join called.
- `no_chain` / `no_match` on any leg → ticket `unfillable`, no mint.
- Day-entry absent entirely → stays staged (not unfillable).
- qty = floor(1000/netDebit); netDebit > $1000/contract → `unfillable`
  `oversize`.
- Mark backfill: marks seeded for each trading day signalDate→today
  via avProvider.
- Live branch (`signalDate == marketDate`): selects via callTool
  chain path, not pick docs.
- Year boundary: pick-doc fetch keyed on signalDate's year.

### expression-fill-pass (modified spec)

- `expressionLegs` ticket dispatched to signal branch; single-leg
  `expressionTemplate` ticket unchanged (regression pin).
- `signalDate == marketDate` → live branch; `<` → pick-doc branch.
- Live-ticket retry semantics unchanged; signal `unfillable` terminal.

### eval-pass cohort (new spec)

- Governing fire on equity trade with `positionGroupId` → group's OPEN
  option trades get applyExitFill at same-day mark.
- No `positionGroupId` → no cohort lookup (regression pin).
- Expired/CLOSED member skipped; option positions carry no variantRuns.
- Already-exited stock at accept → options still mint, close at the
  stock's historical exit date.

## Test Seams

Deps-injected function level (`deps` objects like existing
`backfill-signal-trade.test.ts`) — pickDocClient, avProvider, callTool,
ledger writers, groups all fake.

## Test data / fixtures

- Signal day `2026-11-20`, accept `2026-11-24` (backfill) and
  `2026-11-20` (same-day); LONG + SHORT signal fixtures.
- Pick-doc day entries with literal contractIds (e.g.
  `QQQ261016C00710000`) + marks; `no_chain`/`no_match`/absent-day rows.
- Net-debit fixtures: $2.50 → qty 4; $1200 → oversize.

## Existing Test Coverage

`backfill-signal-trade.test.ts` deps-seam pattern + forward-walk specs;
`expression-fill-pass` staged-ticket specs; `eval-pass` governing specs.
Gap: multi-leg ticket mint + pick-doc consumer + cohort exit — all new.

## Edge Cases

- Chainless symbol accept → both tickets `unfillable`, equity still mints.
- Accept on holiday/weekend signalDate → pick-doc day absent → staged.
- Duplicate group membership on re-fill (idempotent addMembers).
- Fractional qty FE display — smoke-check dashboard doesn't truncate.

## Verify relay

`cd functions && npm run test:paper-trading && npx jest tests/functions/paper-trading`
