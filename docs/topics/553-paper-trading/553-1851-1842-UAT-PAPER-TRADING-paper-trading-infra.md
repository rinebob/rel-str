**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Option Expressions  
**Thread Slug:** signal-option-expressions  
**Issue:** #1851  
**Thread Parent:** #1829  
**Topic Parent:** #553  
**Task:** #1842  
**Domain:** PAPER-TRADING  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-05  
**Last Updated:** 2026-12-05  

# UAT — signal-expression contracts (#1842)

## Scope

SHARED-T1 delivered the contract layer every BE signal-expression task pins against:

- `SIGNAL_EXPRESSION_VARIANT_LISTS` — curated per-direction debit-variant lists (LONG `['cds-45-40-15','lc-30-20']`, SHORT `['pds-45-40-15','lp-45-30']`) in `shared/options-replay-templates.ts`.
- `validateSignalExpressionLists` — the drift guard: every id resolves to a registry variant, debit-only structures, option legs only, no duplicates, non-empty per side.
- Ticket terms `expressionLegs`/`expressionVariantId`/`signalDate` on `StTicketTerms` (reuses `OptionLeg`; notional rides existing `dollarAmount`); `optionLike` extended so expression tickets get the integer-qty rule.
- `'unfillable'` terminal ticket state — `StTicketState` union + `ST_TICKET_STATES`, writer `ALLOWED_FROM['unfillable'] = ['staged']` + `markUnfillable(ticketId, error, now)`, FE `STATE_TO_STATUS` → FAILED, BE `TERMINAL_STATES` += unfillable.
- Verify script `scripts/verify/paper-trading-signal-expr-contracts-1842.ts` (no credentials) + run-all/README registration.

Task acceptance criteria:

1. `SIGNAL_EXPRESSION_VARIANT_LISTS` pins both per-side lists.
2. Terms fields present, additive, `expressionTemplate` untouched.
3. `'unfillable'` legal terminal state across union / transitions / live-state mapping.
4. Drift-guard spec exercises shipped-lists-clean plus bogus/duplicate/credit/stock-leg/empty negatives.
5. Specs green: `options-replay-templates.spec.ts`, `st-order-tickets.spec.ts`, `st-order-ticket-writer.test.ts`, `order-ticket-st-mapper.spec.ts`.

Review-round fixes this UAT also confirms: FE `STATE_TO_STATUS` unfillable→FAILED + spec rows; BE `TERMINAL_STATES` += unfillable; `scripts/verify/data-pipeline-st-types-998.ts` state-set pin updated to 8 states.

## Prerequisites

- Repo checkout on branch `prod`; Node + deps installed (`npm ci` already done — the dev server runs).
- No credentials, no emulator, no Firestore access needed — every scenario is command-line against shared contracts, the writer's deps seam, and specs.
- From the repo root `C:\aa\projects\rel-str`.

## Getting to the feature

Contract surface — no route or UI. The feature is verified by command line against these files:

- `shared/options-replay-templates.ts` — `SIGNAL_EXPRESSION_VARIANT_LISTS` + `validateSignalExpressionLists` (~line 596)
- `shared/st-order-tickets.ts` — `StTicketState` union + `expressionLegs`/`expressionVariantId`/`signalDate` terms (~lines 31, 103)
- `functions/src/order-tickets/st-order-ticket-writer.ts` — `ALLOWED_FROM['unfillable']` + `markUnfillable` (~lines 122, 274)
- `functions/src/order-tickets/legacy-order-intents.ts` — `TERMINAL_STATES` (~line 94)
- `src/app/features/savant-trader/services/order-ticket-st-mapper.ts` — `STATE_TO_STATUS` (~line 65)
- `scripts/verify/paper-trading-signal-expr-contracts-1842.ts` — executable check script

## Automated evidence (executed this session)

- `npx jest shared/options-replay-templates.spec.ts shared/st-order-tickets.spec.ts --coverage=false` — 2 suites / 77 tests green
- `cd functions && npx tsx --test ../tests/functions/st-order-ticket-writer.test.ts` — 28/28 green
- `npx jest src/app/features/savant-trader/services/order-ticket-st-mapper.spec.ts --coverage=false` — 47/47 green
- `npx jest --coverage=false` — 355 suites / 22,884 tests green
- `cd functions && npx tsc --noEmit` — clean (0 errors)
- `npx tsc --noEmit` (root) — 15 pre-existing foreign errors, zero in touched files
- `npx tsx scripts/verify/paper-trading-signal-expr-contracts-1842.ts` — 10/10 checks PASS

## Scenarios

### S1 — Fan-out lists + drift guard (verify script)

- **Confirms:** AC1 + AC4 — the curated lists exist, resolve, and the guard is a live function (not dead code).
- **Steps:** `npx tsx scripts/verify/paper-trading-signal-expr-contracts-1842.ts`
- **Expected:** first four lines print `OK` for lists-pin, guard-clean-on-shipped-lists, guard-flags-credit, guard-flags-unknown-id.
- **Result:** ☑ PASS — `OK lists pin LONG/SHORT defaults`, `OK validateSignalExpressionLists() clean on shipped lists`, `OK guard flags a credit variant`, `OK guard flags an unknown id` (2026-12-05)

### S2 — Signal-expression terms validate

- **Confirms:** AC2 — `expressionLegs`/`expressionVariantId`/`signalDate`/`dollarAmount` terms pass `validateStTicketTerms`; `expressionTemplate` untouched.
- **Steps:** same script (lines 5–6 of output).
- **Expected:** `OK signal-expression terms validate (dollarAmount notional)`.
- **Result:** ☑ PASS (2026-12-05)

### S3 — Integer-qty rule on expressionLegs (negative)

- **Confirms:** AC2 edge — a staged expression ticket with fractional `quantity` is rejected (options settle integral).
- **Steps:** same script (line 7 of output).
- **Expected:** `OK expressionLegs terms are option-like (integer qty rule)` — the validator throws on `quantity: 1.5`.
- **Result:** ☑ PASS (2026-12-05)

### S4 — `unfillable` lifecycle end-to-end

- **Confirms:** AC3 — `unfillable` is in `ST_TICKET_STATES`; staged→unfillable applies and stamps `lastError` + `terminalAt`; unfillable→filled is rejected (terminal, static-history misses never heal).
- **Steps:** same script (lines 8–11 of output) — exercises the real `StOrderTicketWriter` through its deps seam against an in-memory doc store.
- **Expected:** four `OK` lines: state in union; transition applied; doc stamped; later fill rejected with `applied === false`.
- **Result:** ☑ PASS — all four `OK`, script exits `PASS` overall (2026-12-05)

### S5 — Spec suites cover the contract

- **Confirms:** AC4 + AC5 — drift-guard spec actually invokes the guard on shipped lists and all five negative shapes; writer spec proves terminal semantics; mapper spec pins unfillable→FAILED and paper-terminal rows.
- **Steps:** `npx jest shared/options-replay-templates.spec.ts shared/st-order-tickets.spec.ts src/app/features/savant-trader/services/order-ticket-st-mapper.spec.ts --coverage=false` and `cd functions && npx tsx --test ../tests/functions/st-order-ticket-writer.test.ts`
- **Expected:** all green.
- **Result:** ☑ PASS — 124 jest tests green; 28/28 writer tests green (2026-12-05)

### S6 — Review-carried fixes landed

- **Confirms:** the three consumers that had to learn `unfillable` actually did (review findings).
- **Steps:** `grep -n "unfillable" src/app/features/savant-trader/services/order-ticket-st-mapper.ts functions/src/order-tickets/legacy-order-intents.ts scripts/verify/data-pipeline-st-types-998.ts`
- **Expected:** `unfillable: OrderTicketStatus.FAILED` in the mapper; `'unfillable'` inside `TERMINAL_STATES`; `'unfillable'` in the #998 pinned array.
- **Result:** ☑ PASS — all three greps hit (2026-12-05)

### S7 — Compile relay

- **Confirms:** the new union member + terms fields compile cleanly across FE and functions; no consumer broke.
- **Steps:** `cd functions && npx tsc --noEmit`; `npx tsc --noEmit` at root.
- **Expected:** functions clean; root shows only the 15 pre-existing foreign errors (scripts/bulk-swing-sweep.ts, foreign spec files) — none in any touched file.
- **Result:** ☑ PASS (2026-12-05)

## Manual UI/UX refinement pass

- Not applicable — no user-facing surface. The only FE-adjacent change is the ticket state→status mapping (`unfillable` displays as FAILED in the order-ticket queue if such a doc ever hydrates); spec-pinned at `order-ticket-st-mapper.spec.ts`.
- **Result:** ☑ N/A — recorded per template (2026-12-05)

## Findings

None. Three review-time nits are documented in `553-1840-1842-CODE-REVIEW-PAPER-TRADING-paper-trading-infra.md` (`SIGNAL_DEBIT_STRUCTURES` parallel constant — fails closed; empty-`expressionLegs` optionLike edge — meaningless input; unfillable-FAILED requeue loop — self-correcting). None block ship.

## Traceability

| Acceptance criterion | Scenario |
|---|---|
| AC1 — variant lists pinned | S1 |
| AC2 — terms fields additive + integer-qty | S2, S3 |
| AC3 — `unfillable` union/transitions/mapping | S4, S6 |
| AC4 — drift-guard spec | S1, S5 |
| AC5 — specs green | S5, S7 |
| Review fixes (mapper, TERMINAL_STATES, #998 pin) | S6 |

## Regression / smoke

- `npx jest --coverage=false` — 355 suites / 22,884 tests green (2026-12-05)
- Nearby surfaces unaffected: `expressionTemplate` single-leg tickets untouched (existing spec rows still green); `markFailed`/`markExpired` behavior unchanged (writer suite green); `STATE_TO_STATUS` existing mappings unchanged (mapper suite green).

## Verdict

PASS — S1–S7 green; refinement pass N/A (no user-facing surface); zero findings.

## Results log

| Date | Task | Executor | Result | Notes |
|---|---|---|---|---|
| 2026-12-05 | #1842 | devin | PASS | All contract checks + suites + compile relay green; QA #1851 |
