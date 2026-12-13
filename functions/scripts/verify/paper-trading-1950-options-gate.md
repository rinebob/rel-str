# paper-trading-1950-options-gate — Verification Guide

Task #1950 (Thread #1935, Topic #743): options-enabled gate in the
signal-cohort mint — a pick on a symbol absent from
`st-config/optionsEnabledSymbols` mints a Stock-Only Mint (group +
fractional $1,000 stock trade + equity pick ticket, zero staged `pap_*`
expression tickets).

## Scripts

### `paper-trading-1950-options-gate.ts`

Mint-gate behavior + the real prod doc the gate consumes.

**Usage** (from `functions/`):

```text
npx tsx scripts/verify/paper-trading-1950-options-gate.ts
SKIP_LIVE=true npx tsx scripts/verify/paper-trading-1950-options-gate.ts
```

| Flag / env | Effect |
|---|---|
| `SKIP_LIVE=true` | Skips leg 2 (the prod Firestore read). Legs 1 + 3 still run — no credentials needed. |
| (default) | All three legs; leg 2 needs ADC with prod read access. |

**Legs:**

1. **Seam replay (no env)** — `backfillSignalTrade` over an in-memory
   ledger with `isOptionsEnabledSymbol` wired `false` / `true` / absent:
   - `false` → `created`, exactly 1 equity emit, group
     `memberTicketIds = [pap_{tradeId}]`, drain never invoked, stock
     trade minted.
   - `true` → `created`, 3 emits (pick + 2 expression), group covers all
     members, drain receives the staged ids.
   - absent → legacy full emission (back-compat).
2. **Prod doc audit (ADC, read-only)** — reads the real
   `st-config/optionsEnabledSymbols` doc: exists, `symbols` is a
   non-empty `string[]`, entries uppercase + deduped (matching the
   normalized pick symbols the dep compares), and prints the enabled
   set size + sample. **Nothing is written.**
3. **Static wiring pin** — `signal-trade-callables.ts` wires
   `isOptionsEnabledSymbol` to `stConfigDocPath('optionsEnabledSymbols')`
   with the `enabledSet ??=` memo; `backfill-signal-trade.ts` gates
   `variantIds` on the dep's verdict.

**PASS:** every check prints `✓`, exit 0.
**FAIL:** prints `✗` with the offending leg + detail, exit 1.

**Setup/teardown:** none — read-only. No test data created; nothing to
clean up.
