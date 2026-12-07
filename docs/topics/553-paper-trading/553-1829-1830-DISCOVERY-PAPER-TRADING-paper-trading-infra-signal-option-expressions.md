**Topic:** Paper Trading Infra  
**Topic Slug:** paper-trading-infra  
**Thread:** Signal Option Expressions  
**Thread Slug:** signal-option-expressions  
**Issue:** #1830  
**Thread Parent:** #1829  
**Topic Parent:** #553  
**Task:** #1830  
**Domain:** PAPER-TRADING  
**Type:** DISCOVERY  
**Status:** Draft  
**Created:** 2026-12-04  
**Last Updated:** 2026-12-04  

# Discovery — default signal-expression variant lists

Decides which `REPLAY_VARIANTS` entries make the curated default fan-out
lists (`Record<TradeSide, VariantId[]>` constant — Q1/Q2 locked). One-time
fan-out per accept: each variant becomes one staged `pap_*` ticket → one
`source=SIGNAL` position at the noon-PT fill pass.

## Variant inventory (21 — `shared/options-replay-templates.ts`)

| id | structure | legs | direction bias | notes |
|---|---|---|---|---|
| `csp-45-20` | short-put | S 45DTE 20Δ p | bullish | credit; cash-secured — capital = strike×100 |
| `csp-30-30` | short-put | S 30DTE 30Δ p | bullish | credit; nearer/richer than 45-20 |
| `lc-30-20` | long-call | L 30DTE 20Δ c | bullish | debit; cheap directional |
| `lc-45-15` | long-call | L 45DTE 15Δ c | bullish | debit; cheapest directional |
| `lc-365-75` | long-call | L 365DTE 75Δ c | bullish | LEAP — stock substitute; big debit |
| `lp-45-30` | long-put | L 45DTE 30Δ p | bearish | debit |
| `sc-45-20` | short-call | S 45DTE 20Δ c | bearish | **naked — undefined risk**; registry flags the live-blocking caveat |
| `pcs-45-20-5` | put-credit-spread | S 20Δ p + L 5Δ p @45 | bullish | credit, defined risk |
| `ccs-45-20-5` | call-credit-spread | S 20Δ c + L 5Δ c @45 | bearish | credit, defined risk |
| `pds-45-40-15` | put-debit-spread | L 40Δ p + S 15Δ p @45 | bearish | debit, defined risk |
| `cds-45-40-15` | call-debit-spread | L 40Δ c + S 15Δ c @45 | bullish | debit, defined risk |
| `ic-45-20-10` | iron-condor | S20p+L10p+S20c+L10c @45 | neutral | 4-leg; range bet |
| `ib-45-50-20` | iron-butterfly | S50c+S50p+L20c+L20p @45 | neutral | 4-leg; pinned-strike bet |
| `ccal-30-60-20` | call-calendar | S 30DTE c + L 60DTE c | neutral | cross-expiry |
| `pcal-30-60-20` | put-calendar | S 30DTE p + L 60DTE p | neutral | cross-expiry |
| `cdiag-180-21-70-20` | call-diagonal | L 180DTE 70Δ c + S 21DTE 20Δ c | bullish-lean | cross-expiry (PMCC-style) |
| `pdiag-180-21-70-20` | put-diagonal | L 180DTE 70Δ p + S 21DTE 20Δ p | bearish-lean | cross-expiry |
| `lst-45-50` | long-straddle | L 50Δ c + L 50Δ p @45 | neutral | pure long-vol |
| `lng-45-20` | long-strangle | L 20Δ p + L 20Δ c @45 | neutral | long-vol wings |
| `sng-45-20` | short-strangle | S 20Δ p + S 20Δ c @45 | neutral | **short vol — undefined risk** |
| `cov-45-20` | covered-call | L stock + S 20Δ c @45 | bullish-lean | **stock leg** — collides with the equity trade semantics |

## Fill-complexity ordering (drives phasing)

1. **Same-expiry, option-only** — singles + verticals: one expiration
   search + per-leg `selectContractAtCoordinate`. The fill pass already
   does exactly this shape per ticket today (single leg — N legs is the
   extension).
2. **Cross-expiry, option-only** — calendars + diagonals: each leg
   targets a *different* DTE; the ticket must carry per-leg coordinates
   and the fill resolves each against its own expiration window.
3. **Stock-leg structures** — covered call: `kind:'stock'` leg. The
   accept already mints an equity trade; whether the covered-call ticket
   mints its *own* share leg or joins the equity trade is a design
   question (double-exposure vs shared leg).
4. **Undefined-risk** — `sc-45-20` (naked call), `sng-45-20` (short
   strangle): the registry itself flags the blocking caveat. Paper
   accounts don't model margin — include or exclude is a policy call,
   not a mechanics call.

## Decided lists (user call, 2026-12-04)

**Debit structures only — no credit positions, no calendars, no
diagonals, no strangles/straddles, no covered call.** One debit spread +
one long single per side:

```ts
SIGNAL_EXPRESSION_VARIANT_LISTS: Record<TradeSide, readonly string[]> = {
  [TradeSide.LONG]:  ['cds-45-40-15', 'lc-30-20'],
  [TradeSide.SHORT]: ['pds-45-40-15', 'lp-45-30'],
}
```

| side | debit spread | single (debit) |
|---|---|---|
| LONG | `cds-45-40-15` — L 40Δ c + S 15Δ c @45 | `lc-30-20` — L 30DTE 20Δ c |
| SHORT | `pds-45-40-15` — L 40Δ p + S 15Δ p @45 | `lp-45-30` — L 45DTE 30Δ p |

Consequences:

- **Every position is defined-risk** — max loss = debit paid. The whole
  undefined-risk policy question (naked `sc`, `sng`) evaporates; CSP
  capital (~strike×100) never books. Sizing becomes "debit per accept,"
  not "margin."
- Fill stays phase-1 mechanics: same expiry, option legs only.
- `lc-30-20` over `lc-45-15`: closer to the money (20Δ) — more
  participation per signal; sits beside `lp-45-30` as the "simple
  directional" leg of each list. Coin-flip detail — adjustable at
  blueprint if a different coordinate is wanted.

## Open items for the grill (updated 2026-12-04)

- ~~List membership~~ — **DECIDED**: debit-only lists above.
- ~~Undefined-risk policy~~ — **MOOT**: no credit/naked members.
- ~~Covered call~~ — **OUT** (stock-leg collision question never reached).
- ~~Phase-2 membership~~ — **MOOT**: calendars/diagonals/strangle/
  straddle all excluded.
- **Capital (simpler now)** — per-accept cost = `cds|pds` max-width
  debit + `lc|lp` premium; bounded by construction. Does the paper
  account still need a per-accept cap, or just let debits accrue?
