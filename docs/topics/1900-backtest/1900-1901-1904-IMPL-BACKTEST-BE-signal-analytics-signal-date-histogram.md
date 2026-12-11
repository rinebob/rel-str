**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Historical Signal Date Histogram  
**Thread Slug:** signal-date-histogram  
**Issue:** #1904  
**Thread Parent:** #1901  
**Topic Parent:** #1900  
**Domain:** BACKTEST  
**Type:** IMPL  
**Status:** Complete  
**Created:** 2026-12-09  
**Last Updated:** 2026-12-10  

# Implementation Plan — BE: Signal Date Histogram Generator

## Architecture overview

An offline `npx tsx` script that recomputes every daily V1+V2 zone signal the nightly pipeline would have emitted, for the full `symbol-data` bar history (2019→now), across the resolved universe — then writes the committed JSON asset the FE consumes.

```
st-symbol-lists (PRIMARY, SECONDARY)
st-config/optionsEnabledSymbols.symbols   ──► resolveUniverse (dedupe)
        │                                        │
        ▼                                        ▼
per symbol: getCachedBarsFromSymbolData ──► computeIndicatorInterval
        ──► generateZoneSignals(dData, bars, 'V1'|'V2', 'D').emitted
        ──► dedupe (symbol, date, direction)          st-symbols ──► attrs join
        │                                                        │
        └──────────────► SignalHistogramArtifact ──► src/assets/data/signal-histogram.json
```

Read-only against prod Firestore — no writes, no `ALLOW_PROD_WRITES` needed. The script is the refresh path: rerun + recommit the asset.

## Boundary

Covers: the generator script, its helpers, and a small spec slice for the pure parts (universe resolution, dedupe). NOT-scope: no scheduler/CF (manual refresh only), no Firestore writes, no W_/2D_ timeframes, no suppressed candidates, no rendering.

Cross-area handoffs: consumes `SignalHistogramArtifact`/`UNCLASSIFIED` from SHARED (blocked by it); emits the asset FE reads.

## Files

```
functions/scripts/analysis/signal-histogram-generate.ts         — NEW: the generator
functions/scripts/analysis/signal-histogram-universe.ts         — NEW: universe resolution + attr join (pure-ish, db injected)
functions/scripts/analysis/signal-histogram-universe.spec.ts    — NEW: spec for dedupe/resolve/attr-join pure parts
src/assets/data/signal-histogram.json                           — GENERATED output (committed)
```

## Modules

### 1. `functions/scripts/analysis/signal-histogram-universe.ts` — resolution + dedupe (new)

- `resolveUniverse(db)` — PRIMARY + SECONDARY from `st-symbol-lists` (`{uid}_{KEY}` docs; resolve the single user's docs — probe showed exactly one uid), `symbols` array from `st-config/optionsEnabledSymbols`. Union → `{symbol → lists[]}` map (`lists[]` carries `PRIMARY`/`SECONDARY`/`OPTIONS_ENABLED` tags for the attr table). Note: `optionsEnabled` membership is the st-config singleton, NOT an `st-symbols` field — verified live (130 entries, source `sa-reconcile`).
- `joinSymbolAttrs(db, universe)` — per symbol, `st-symbols/{sym}` → `{sector, industry, marketCapTier}` with `UNCLASSIFIED` fallback per missing field.
- `dedupeSignals(rows)` — `Map<"sym|date|dir">` — a symbol firing V1-uptick and V2-zero-cross same day same direction counts once.

### 2. `functions/scripts/analysis/signal-histogram-generate.ts` — the script (new)

Per symbol (mirroring `two-day-signal-count-1088.ts` exactly):

```ts
const { dailyBars } = await getCachedBarsFromSymbolData(symbol, marketDate);
if (dailyBars.length < 90) → skipped++;
const dData = computeIndicatorInterval(dailyBars);
for (const version of ['V1','V2']) {
  const sets = generateZoneSignals(dData, dailyBars, version, 'D');
  sets.emitted → push {s: symbol, d: sig.d, dir: sig.direction}
}
```

- Only `'D'` timeframe, only `.emitted` (post-IBS partition — suppressed candidates excluded per PRD).
- Env flags following prior art: `SYMBOLS=SPY,QQQ` (slice for dev loops), `OUT=path` (default `src/assets/data/signal-histogram.json`), `PROJECT=rel-str`.
- Final `artifact satisfies SignalHistogramArtifact` + `JSON.stringify(artifact)` write. Console summary: processed/skipped counts, total signals, date range, file size.
- Concurrency: serial loop is fine (~330 symbols × 1 read + local compute ≈ minutes); add `CONCURRENCY` flag only if a real run proves slow.

## Contracts

Writes `SignalHistogramArtifact` (SHARED) to `src/assets/data/signal-histogram.json`. The committed asset is the FE's only input — no runtime backend contract.

## Decisions

- **Full recompute on every run** — simplest correct refresh; ~330 symbols is cheap (rejected: incremental append keyed to last-generated date — complexity for a monthly/quarterly manual job).
- **Offline script, not a CF** — manual cadence, no scheduler surface (rejected: nightly Firestore artifact — user call, infra for a rarely-viewed chart).
- **`getCachedBarsFromSymbolData` over raw symbol-data reads** — identical bar source as prod emission (rejected: bespoke daily-bar fetch — would silently diverge on cache trimming).
- **≥90-bar gate inherited from prior art** — stricter than prod's ≥45; symbols under it can't produce meaningful zones anyway.

## Sequence / phases

- Phase 1: universe resolution + attr join + spec (depends on SHARED contract).
- Phase 2: per-symbol pipeline + artifact write; run a `SYMBOLS=` slice, then full universe; commit asset.
- **Blocked by:** SHARED Phase 1.

## Prior art / regression

- `functions/scripts/two-day-signal-count-1088.ts` — canonical pipeline (loader → computeIndicatorInterval → generateZoneSignals, emitted partition, env-flag conventions, summary-table output).
- `functions/scripts/analysis/zone-signal-date-histogram.ts` — this Thread's CSV scanner; same `firebase-admin-init` + Firestore patterns.
- `functions/scripts/tmp-probes/probe-lists.ts` / `probe-attrs.ts` — verified shapes: `st-symbol-lists` `{uid}_{KEY}` docs with `symbols` array; `st-symbols` `sector`/`industry`/`marketCapTier` fields.
- Regression fence: nightly emission path is untouched — this script only reads.

## Verify relay

```powershell
npx jest functions/scripts/analysis/signal-histogram-universe.spec.ts   # jest runs from repo root (root jest.config.js)
cd functions
npx tsx scripts/analysis/signal-histogram-generate.ts   # SYMBOLS=SPY,QQQ,AAPL first
```

Spot-check: pick 2 symbols, compare generated dates against `st-signals` docs for the same symbol+direction — **coverage, not equality**: prod records last-bar evaluations on the run-day *partial* bar (`detectLastBarSignals`, uptick candidates only), while the artifact is a completed-bar recompute that also emits zero-cross rows. Partial-bar evals and later bar revisions (dividend/split adjustments, repairs) shift or erase real-vs-generated dates — so `backtest-signal-histogram-1921-generate.ts` gates CONFIRMED-doc coverage at ≥40% per symbol / ≥50% overall within ±5d (observed 2026-12-10: 93% on SPY+QQQ; see `functions/scripts/verify/backtest-signal-histogram-1921.md` "Why coverage, not equality").

## Risks / open seams

- **IBS partition uses wall-clock now** (same caveat as #1088) — signals on today's developing bar vary marginally by run time. Accepted; monthly cadence makes this noise.
- **Universe drift** — lists change over time; the artifact bakes membership at generation time (documented in SHARED contract). Regenerate to refresh.
- **~330 symbols × full history** — untested at this scale; if runtime is painful, `CONCURRENCY` env flag is the escape hatch (p-limit-style worker pool, no new dep if avoidable).
- **`st-symbol-lists` single-user assumption** — probe showed one uid; if a second user appears, the script should pick the uid owning PRIMARY and warn on multiples.
