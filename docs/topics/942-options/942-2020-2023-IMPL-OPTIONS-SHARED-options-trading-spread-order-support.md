**Topic:** Options Trading Support  
**Topic Slug:** options-trading-support  
**Thread:** Option spread orders  
**Thread Slug:** option-spread-orders  
**Issue:** #2023  
**Thread Parent:** #2020  
**Topic Parent:** #942  
**Domain:** OPTIONS  
**Type:** IMPL  
**Status:** Complete  
**Created:** 2026-12-17  
**Last Updated:** 2026-12-19  

# Implementation Plan — SHARED: Live leg resolution

## Architecture overview

The shared layer owns everything both the FE order dialog and the BE
paper-trading fill path must agree on: the live-resolution **orchestrator**
and its contracts. The per-coordinate select (`selectContractAtCoordinate`)
already lives in `shared/options-common.ts` — this plan extracts the
fetch→select loop that currently exists only as a private function inside
`signal-expression-fill.ts` (`resolveLegLive`) into a shared,
transport-injected module.

```
FE: SpreadResolutionService ─┐
                             ├─► shared/option-live-resolution.ts
BE: resolveLegLive (re-point)─┘     resolveOptionLegLive(fetchers, marketDate, legs)
                                        │  per leg:
                                        │    fetchExpirations → nearest-DTE top-N
                                        │    fetchInstruments → rows for those expiries
                                        │    fetchQuotes      → mark/delta per instrument
                                        │    candidates → selectContractAtCoordinate
                                        ▼
                              ResolvedLiveLeg | LegResolutionMiss
```

## Boundary

**In scope:** the orchestrator, its fetcher interface, resolved/miss result
types, the BE re-point, the shared spec.

**Not scope:** any UI, ticket model, leg-in execution, pricing, MCP client
wiring (FE area), the BE pass's `callTool` adapters themselves (they stay
in `signal-expression-fill.ts` — only the function body moves), pick-doc
resolution (stays as-is — replay/fill path keeps `resolveLegViaPickDoc`),
Black-Scholes (not needed — RH quotes carry delta).

## Files

```
shared/option-live-resolution.ts           — NEW: fetcher-injected orchestrator
shared/option-live-resolution.spec.ts      — NEW: unit coverage (jest picks up shared specs)
functions/src/paper-trading/passes/signal-expression-fill.ts
                                           — modified: private resolveLegLive replaced by
                                             shared call + local fetcher adapters
functions/src/types/partner.ts             — read-only: HistoricalOptionContract source stays
shared/options-common.ts                   — read-only: selectContractAtCoordinate unchanged
shared/options-replay-contracts.ts         — read-only: OptionLeg type source
```

## Modules

### 1. `shared/option-live-resolution.ts` — `resolveOptionLegLive` (new)

Signature (mirrors the BE original, transport replaced by injection):

```ts
export interface LiveOptionFetchers {
  /** Expiration list for the underlying (get_option_chains). */
  fetchExpirations(symbol: string): Promise<string[]>;
  /** Instruments for one expiration+type (get_option_instruments). */
  fetchInstruments(symbol: string, expiration: string, type: 'call' | 'put'):
    Promise<LiveInstrumentRow[]>;
  /** Quotes keyed by instrument id (get_option_quotes). */
  fetchQuotes(instrumentIds: string[]): Promise<Map<string, LiveQuoteRow>>;
}

export interface LiveInstrumentRow {
  id?: string;               // RH option_id — becomes the leg's ordering identity
  expiration_date?: string;
  strike_price?: string;
}
export interface LiveQuoteRow { mark?: string; delta?: string; bid?: string; ask?: string; }

export type LiveLegResolution =
  | { kind: 'resolved'; leg: OptionLeg; contractId: string; optionId: string;
      strike: number; expiration: string; mark?: number; delta?: number }
  | { kind: 'no_contract' };

export async function resolveOptionLegLive(
  fetchers: LiveOptionFetchers,
  marketDate: string,
  symbol: string,
  leg: OptionLeg,
): Promise<LiveLegResolution>
```

Behavior — lifted verbatim from `resolveLegLive` semantics:

- Nearest-DTE ordering: calendar days from `marketDate`, positive only,
  nearest first, ties → larger DTE; top `MAX_EXPIRATIONS` candidates.
- Candidate rows: instrument expiration + strike + quote mark + quote delta,
  OCC `contractId` built via `buildOccContractId` (move that helper to the
  shared module or import from its current owner — single definition).
- Selection: `selectContractAtCoordinate(marketDate, candidates, {type,
  targetDelta, dte})` — the SA-parity two-stage select already shared.
- `no_contract` when: no usable expiration, zero candidates, select returns
  null. **Not** when mark is missing — the order path prices later; the BE
  caller keeps its own mark-required check on top (see re-point note).
- `optionId` is carried out for the order path; BE callers ignore it
  (paper fills key on `contractId`).

### 2. `signal-expression-fill.ts` — re-point (modified)

- Delete the private `resolveLegLive`; call `resolveOptionLegLive` with
  adapters wrapping its existing `callTool` fetchers
  (`fetchOptionExpirations`, `fetchAllOptionInstruments`,
  `fetchOptionQuotes`).
- Preserve the pass-specific guards on top: mark-required (`cannot price
  the fill` → `no_contract`) and its logging shape — those are fill-pass
  semantics, not resolver semantics.

## Contracts

- `LiveOptionFetchers` — the only cross-area surface. FE implements it over
  `RobinhoodMcpClientService`; BE implements it over its `callTool`
  interface. Pure function + injected IO = the seam both sides share.
- `LiveLegResolution` — FE consumes `optionId`/`strike`/`expiration`/`mark`;
  BE consumes `contractId`/`strike`/`mark`/`delta`. One result type serves
  both.

## Decisions

- Inject fetchers rather than pass an MCP handle — keeps the module pure
  and spec-able without transport mocks; identical algorithm on both sides.
- `optionId` on the result even though BE ignores it — the order path's
  ordering identity is RH-namespaced; splitting result types per consumer
  would fork the contract.
- `no_contract` covers all selection misses; the BE's mark-required check
  stays caller-side — mark availability is a fill-time policy, not a
  selection criterion (matches `selectContractAtCoordinate` semantics).

## Sequence / phases

- S1 — Shared module + spec + BE re-point (one vertical slice: extraction
  and re-point can't land separately without breaking the BE).
- S2 — Dry verify script exercising the shared resolver against a recorded
  live-chain fixture. Blocked by S1.

## Prior art / regression

- `resolveLegLive` in `signal-expression-fill.ts` — the source algorithm;
  its `signal-expression-fill.test.ts` selection coverage is the regression
  baseline (all existing expectations must pass unchanged through the
  shared impl).
- `shared/options-common.ts` `selectContractAtCoordinate` — unchanged;
  reuse, don't reimplement.

## Verify relay

- `npx jest shared/option-live-resolution.spec.ts`
- `npm run test:sds` (functions suite — signal-expression-fill coverage
  must stay green post-re-point)
- Verify script S2: `npx tsx functions/scripts/verify/spread-live-resolution.ts`
  (dry fixture leg — no credentials, no prod writes)

## Risks / open seams

- `MAX_EXPIRATIONS` constant + `calendarDaysBetween`/`buildOccContractId`
  live in fill-pass utilities — move or share each once; don't fork.
- Quote delta is `null | string` on some instruments — excluded from
  candidates already (unparseable → dropped); confirm exclusion is
  symmetric on both transports.
