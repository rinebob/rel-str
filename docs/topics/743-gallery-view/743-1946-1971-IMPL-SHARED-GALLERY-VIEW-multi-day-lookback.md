**Topic:** Gallery Order Ticket View  
**Topic Slug:** order-ticket-gallery-view  
**Thread:** Multi-Day Signal Lookback  
**Thread Slug:** gallery-multi-day-signal-lookback  
**Issue:** #1971  
**Thread Parent:** #1946  
**Topic Parent:** #743  
**Domain:** GALLERY-VIEW  
**Type:** IMPL  
**Status:** Complete  
**Created:** 2026-12-16  
**Last Updated:** 2026-12-16  

# Implementation Plan — SHARED: Multi-Day Signal Lookback

## Architecture overview

One additive contract change: `SignalPick` gains an optional entry-basis
instruction so a mint caller can declare "enter at action-day marks"
instead of the default "backfill from `signalBarDate`." The field is
request-only — nothing new is persisted; the minted trade already
records `signalBarDate` (provenance) and the entry fill's own date, so
the basis is derivable from the doc.

## Boundary

- **Covers:** `shared/paper-trading-contracts.ts` — the `SignalPick`
  interface + its doc comment; its spec if a contract pin exists.
- **NOT:** mint behavior (BE area), gallery call-site wiring (FE area),
  any persisted schema.
- **Cross-area handoffs:** BE reads `pick.entryAsOf` to choose the fill
  path; FE passes `'action-day'` on lookback mints.

## Files

```
shared/paper-trading-contracts.ts       — modified: SignalPick.entryAsOf
shared/paper-trading-contracts.spec.ts  — modified if a contract spec exists
                                          (pin: absent → 'signal-bar' default
                                          semantics documented)
```

## Modules

### 1. `shared/paper-trading-contracts.ts` — `SignalPick` (modified)

```ts
export type SignalEntryAsOf = 'signal-bar' | 'action-day';

export interface SignalPick {
  symbol: string;
  /** YYYY-MM-DD — the signal's bar date. */
  signalBarDate: string;
  /** e.g. D_ST_TREND_RIDER_V2_LONG — must be a supported signal type. */
  signalType: string;
  /** Signal bar's IBS at fire time — stamped into `signalIndicators` on a
   *  doc-free mint (#1767); persisted docs carry their own indicators. */
  ibs?: number | null;
  /** Entry basis for this pick. Absent/'signal-bar' = today's behavior —
   *  entry at signalBarDate marks, marks backfilled from stored bars.
   *  'action-day' = enter at the action day's marks with no back
   *  history (the same-day-staged shape applied to any pick age).
   *  Request-only — never persisted; the trade's signalBarDate + fill
   *  date already carry the truth. */
  entryAsOf?: SignalEntryAsOf;
}
```

## Contracts

- **`SignalPick.entryAsOf?: 'signal-bar' | 'action-day'`** — optional,
  default `'signal-bar'` (absent = today's exact behavior, so
  symbol-review's backdated mints are untouched). FE gallery sends
  `'action-day'`. BE interprets; nothing persists the flag.

## Decisions

- Explicit request field **over** age-implied basis — a silent
  date-derived semantic would change symbol-review's backdated mints;
  each caller declares intent.
- Request-only flag **over** a persisted field — `signalBarDate` +
  fill date already make the basis derivable from the doc.
- New `SignalEntryAsOf` union type **over** raw string — the same shape
  as the codebase's other closed vocabularies (ST_*_TYPES consts).

## Sequence / phases

- Single task: field + docs + optional spec pin. No phases.
- Cross-area: BE and FE both block on this (the BE reads the field, the
  FE sends it) — ship order SHARED → BE → FE.

## Prior art / regression

- `SignalPick` gained `ibs?` in #1767 — same additive-optional shape.
- `GENERATE_PAPER_SIGNAL_TRADES_MAX_ITEMS` batching unchanged.
- Symbol-review mints must behave byte-identical with the field absent.

## Verify relay

```
npx jest shared/paper-trading-contracts.spec.ts
npx tsc --noEmit
```

## Risks / open seams

- None structural — a purely additive optional field.
