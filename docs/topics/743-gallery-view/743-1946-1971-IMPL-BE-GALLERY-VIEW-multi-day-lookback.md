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
**Last Updated:** 2026-12-18  

# Implementation Plan — BE: Multi-Day Signal Lookback

## Architecture overview

The mint (`generatePaperSignalTrades` → `backfillSignalTrade`) currently
has two shapes: backdated picks fill at `signalBarDate` marks + backfill
marks; same-day picks mint + leave staged expression tickets for the
noon-PT pass. This task adds the third shape the lookback needs:
**action-day entry** — `pick.entryAsOf === 'action-day'` resolves the
entry date to the action day instead of `signalBarDate`, then runs the
same-day shape end-to-end. Dedupe (`signalDedupeKey`) stays keyed on the
*signal's* identity — one cohort per firing regardless of basis.

## Boundary

- **Covers:** `functions/src/paper-trading/passes/backfill-signal-trade.ts`
  — entry-date resolution + the two spots that branch on pick age;
  its spec; a verify-script leg if cheap.
- **NOT:** the `SignalPick.entryAsOf` field itself (SHARED area), the
  gallery call site (FE area), auto-paper ingest (never sends the
  field), group-join logic (none — mints always create a new group).
- **Cross-area handoffs:** consumes `SignalEntryAsOf` from
  `shared/paper-trading-contracts.ts`.

## Files

```
functions/src/paper-trading/passes/backfill-signal-trade.ts   — modified: entry-date
                                                                 resolution + staged-drain
                                                                 branch reads entryAsOf
functions/src/paper-trading/signal-trade-callables.ts         — modified: in-gate fix —
                                                                 pick normalization
                                                                 propagates+validates
                                                                 entryAsOf
tests/functions/paper-trading/backfill-signal-trade.test.ts   — modified: action-day legs
functions/scripts/verify/paper-trading-2005-action-day-entry.ts/.md — added: seam replay
                                                                 + static wiring pin
```

## Modules

### 1. `functions/src/paper-trading/passes/backfill-signal-trade.ts` — `backfillSignalTrade` (modified)

One derivation near the top of the mint body:

```ts
const entryDate =
  item.entryAsOf === 'action-day' ? lastTradingDay(bars, deps.now()) : item.signalBarDate;
```

Then every entry-side read of `item.signalBarDate` keys on `entryDate`:

- `entryIdx = bars.findIndex(b => b.d === entryDate)` — action-day mints
  find the latest stored bar (the same-day mint's exact lookup; an
  action day with no stored bar resolves to the last trading day —
  `lastTradingDay` = last `b.d ≤ marketDatePT`, so a weekend click
  enters at Friday's close, not an error).
- `daysHeld = 0` on the action-day path — no back-marks accumulate; the
  marks map starts at click time, identical to a same-day mint.
- The staged-drain branch (`item.signalBarDate < marketDate →
  fillSignalExpressionTickets` inline) keys on `entryDate < marketDate`
  instead — action-day picks keep staged tickets for the noon-PT pass,
  not the historical inline drain.
- Provenance untouched: `signalId = signalDedupeKey(symbol, signalType,
  signalBarDate)`, `synthesizeComputedSignal`/`origin.signalId`,
  `trade.signalBarDate`, `entryDate`-stamped provenance fields all keep
  the *signal's* date — only the entry/fill basis moves.

## Contracts

- `SignalPick.entryAsOf` (SHARED) — absent ≡ `'signal-bar'` ≡ today's
  behavior. `'action-day'` = entry at the last trading day's marks.
- Deterministic trade ids / dedupe unchanged — `entryAsOf` is **not**
  part of any id or dedupe key (one cohort per `signalId`, forever).

## Decisions

- Entry date = last trading day ≤ now (`lastTradingDay` over stored
  bars) **over** literal `marketDatePT` — a weekend/holiday click must
  still resolve to a real bar rather than error.
- Reuse the same-day shape **over** a third bespoke path — the staged
  ticket flow, mark accumulation, and snackbar semantics are already
  the "enter now" behavior; the basis is a one-line entry-date swap.
- `entryAsOf` excluded from dedupe keys **over** keying it — dedupe is
  per-firing; the PRD pins re-click → adopt, never re-mint.

## Sequence / phases

- Single task: derivation + branch rewire + spec legs. Blocks on SHARED
  (the field type); FE blocks on this.

## Prior art / regression

- The same-day staged path (`signalBarDate === marketDate`) is the
  regression target — action-day should produce structurally identical
  output with only the provenance `signalBarDate` differing.
- `backfill-signal-trade.test.ts` same-day legs are the spec shape to
  mirror; historical legs must stay green unchanged.
- `synthesizeComputedSignal` (#1767/#1825) — doc-free mint shape; its
  `marketDate: barDate` provenance stays the signal's date.

## Verify relay

```
npx jest tests/functions/paper-trading/backfill-signal-trade.test.ts
cd functions && npm run test:paper-trading
npx tsc --noEmit
```

## Risks / open seams

- Action day with no stored bar at all (fresh symbol, ingest gap) →
  `lastTradingDay` finds nothing → same `no stored bar` error as a
  same-day mint hits; acceptable — spec pins it.
- Auto-paper ingest never sends `entryAsOf` — verified: the pass builds
  `applyEntryFill` inputs directly and never constructs a `SignalPick`;
  verify-script leg 2 pins it statically.

## Implementation notes (as-built)

- `handleGeneratePaperSignalTrades` normalization re-enumerated pick
  keys and would have dropped `entryAsOf` — same class of in-gate bug
  the #2004 review caught in `signalPickFromReviewOccurrence`. Fixed
  in-task: the field passes through + an `invalid-argument` arm rejects
  unknown values; a spec leg pins both.
- The cohort shares the entry basis (review pass-2 fixes): group
  `idDate` keys on `entryDate` (PRD: "the group's create date stays the
  action date") and staged expression tickets stamp
  `terms.signalDate: entryDate` — that field is the fill path's
  resolution coordinate, not provenance, so option legs resolve at the
  entry day's pick-doc/live quotes alongside the equity fill.
  `signalContext.barDate`/`origin.signalId` remain signal-dated.
- Resume keys `entryIdx` on the stored entry fill (`seededEntry.date`,
  ledger truth) — re-mints audit/walk bars since the real entry, not
  today's action-day resolution; also lets a cross-basis pick complete
  a crashed mint's missing marks instead of only deduping.
- `entryDate < signalBarDate` refuses — a future-dated pick or a stale
  corpus would mint an entry before the signal existed.
- Resume audit + walk iterate a `postEntryBars` slice bounded at
  `marketDate` for action-day mints — a stray future-dated stored bar
  can neither mint a mark nor read as "missing" on re-mint.
- `mintSeeded` admits any `SDS_BARS` entry on/before `marketDate` for
  action-day picks (the fill date is unknowable before the bars read);
  cross-basis re-picks still dedupe — verified by spec legs.
