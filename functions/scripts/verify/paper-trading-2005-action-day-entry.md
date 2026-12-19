# paper-trading-2005-action-day-entry

**Topic:** #743 — Gallery Order Ticket View  
**Task:** #2005 — BE: `backfillSignalTrade` action-day entry basis  
**Script:** `npx tsx scripts/verify/paper-trading-2005-action-day-entry.ts` (no env)

Verifies `SignalPick.entryAsOf === 'action-day'` in the signal-cohort mint:
entry resolves to the last stored bar on/before the action day's market
date (weekend click → Friday's close), the marks map begins at entry, and
provenance keeps the signal's date. Absent/`'signal-bar'` stays
byte-identical (backdated entry + back-marks).

## Legs

1. **Seam replay (no env)** — `backfillSignalTrade` over the real
   `applyEntryFill`/`applyExitFill` ledger on an in-memory store:
   weekend `now()` enters at Friday's close and drains staged tickets
   inline (`entry < marketDate`); a trading-day `now()` enters at
   today's bar and leaves tickets staged for the noon-PT pass; an
   absent-`entryAsOf` pick mints backdated with back-marks.
2. **Static wiring pin** — `signal-trade-callables.ts` propagates
   `entryAsOf` through pick normalization; the mint reads
   `item.entryAsOf`; `auto-paper-ingest-pass.ts` never constructs the
   field (the whitelist path stays on the default branch).

## Result

PASS — 13 checks, 0 failed (2026-12-16).
