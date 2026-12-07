# Verify — paper-trading signal-expression contracts (task #1842, Thread #1829)

Covers the SHARED blueprint's contract surface for accept-time option
fan-out: the curated `SIGNAL_EXPRESSION_VARIANT_LISTS`, the multi-leg
`expressionLegs` ticket terms fields, and the terminal `unfillable`
ticket state + `markUnfillable` transition.

## Script

`paper-trading-signal-expr-contracts-1842.ts` — **no credentials needed**
(dry; storage is an in-memory doc store behind the writer's deps seam —
the exercised code paths are the real registry validator, terms
validator, and `StOrderTicketWriter` transitions).

```bash
npx tsx scripts/verify/paper-trading-signal-expr-contracts-1842.ts
```

## Checks

| # | Check | Pass |
|---|-------|------|
| 1 | Lists pin LONG `['cds-45-40-15','lc-30-20']` / SHORT `['pds-45-40-15','lp-45-30']` | OK |
| 2 | `validateSignalExpressionLists()` → `[]` on shipped lists + real registry | OK |
| 3 | Guard flags a credit variant (`pcs-45-20-5`) | OK |
| 4 | Guard flags an unknown id | OK |
| 5 | `validateStTicketTerms` accepts `{dollarAmount: 1000, expressionLegs}` | OK |
| 6 | `expressionLegs` terms are option-like → integer-qty rule applies | OK |
| 7 | `'unfillable'` ∈ `ST_TICKET_STATES` | OK |
| 8 | `markUnfillable`: staged → unfillable, stamps `lastError` + `terminalAt` | OK |
| 9 | `unfillable` is terminal — `markFilled` rejected, state holds | OK |

## Notes

- Failures print `FAIL` lines + a nonzero exit; a clean run prints `OK`
  per check then `PASS`.
- If the lists are edited, the drift guard (check 2) re-verifies
  resolution + debit-only structures — no script change needed.
- `unfillable` vs `failed`: unfillable is the terminal static-miss
  verdict (history can't change); `failed` remains the retryable-fault
  terminal.
