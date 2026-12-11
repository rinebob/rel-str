**Topic:** Signal Analytics  
**Topic Slug:** signal-analytics  
**Thread:** Historical Signal Date Histogram  
**Thread Slug:** signal-date-histogram  
**Issue:** #1904  
**Thread Parent:** #1901  
**Topic Parent:** #1900  
**Domain:** BACKTEST  
**Type:** TEST  
**Status:** Complete  
**Created:** 2026-12-09  
**Last Updated:** 2026-12-10  

# Test Plan — BE: Signal Date Histogram Generator

## Scope

BE area — the generator script and its universe-resolution/attr-join/dedupe helpers. Covers the two BE phases (resolution+attrs, pipeline+write). The heavy lift — `getCachedBarsFromSymbolData`/`computeIndicatorInterval`/`generateZoneSignals` — is already-covered prod code; this plan tests the new composition, not the engine.

## E2E User Journeys

- **Slice run** — `SYMBOLS=SPY,QQQ npx tsx scripts/analysis/signal-histogram-generate.ts` (from `functions/`) → valid artifact written to `OUT` path, `satisfies SignalHistogramArtifact`, console summary sane. Manual; the real verify.
- **Full run** — no `SYMBOLS` → ~330 symbols processed, `universe.resolved` ≈ union size minus skipped, asset ~1 MB, committed.
- **Ground-truth spot-check** — for 2 symbols, compare generated dates (Aug 2026+ range) against real `st-signals` docs same symbol+direction: **coverage within ±5d of CONFIRMED docs** (≥40% per symbol / ≥50% overall), not exact equality — prod emits on partial run-day bars (uptick detector only) and bars get revised. Executed in `scripts/verify/backtest-signal-histogram-1921-generate.ts` leg 2; semantics documented in its `.md` ("Why coverage, not equality").

## Integration Tests

`functions/scripts/analysis/signal-histogram-universe.spec.ts` with a stub `db` (fake collection API returning canned docs):

- `resolveUniverse` — PRIMARY(2 syms) + SECONDARY(2, one overlapping) + optionsEnabled(2, one overlapping) → union deduped; `lists[]` tags correct (`['PRIMARY']`, `['PRIMARY','SECONDARY']`, `['OPTIONS_ENABLED']`, etc.); `universe` counts recorded.
- `joinSymbolAttrs` — st-symbols docs with full attrs, missing `marketCapTier` (ETF), missing all (no doc) → `UNCLASSIFIED` fallbacks per field; `lists[]` carried through from resolution.

## Unit Tests

- `dedupeSignals` — V1-uptick + V2-zero-cross same (sym,date,dir) → one row; same dir different dates → kept; same date different dir → kept.
- Artifact assembly — rows sorted by (d, s); `generatedAt`/`version` populated; attr table keyed to every signaled symbol.

## Test Seams

- Highest: `resolveUniverse`/`joinSymbolAttrs`/`dedupeSignals` with injected `db` — the only new logic.
- The pipeline loop itself is verified by the E2E slice run — unit-testing it would mean mocking the entire prod engine for zero confidence gain (scope discipline: it's composition glue).

## Test data / fixtures

- Stub db: `st-symbol-lists` docs `{uid}_PRIMARY: {symbols:['AAA','BBB']}`, `{uid}_SECONDARY: {symbols:['BBB','CCC']}`; `st-config/optionsEnabledSymbols: {symbols:['CCC','DDD']}`; `st-symbols` docs for AAA (full attrs), BBB (no marketCapTier), DDD (absent → all UNCLASSIFIED).
- Live slice: `SYMBOLS=SPY,QQQ` — both verified to have 2019→2026 `symbol-data` daily bars (probe-bar-depth).
- Ground truth: `st-signals` docs exist Aug 2026+ for symbols in the universe — compare `barDate`+`direction`.

## Existing Test Coverage

- `two-day-signal-count-1088.ts` runs the same engine composition but has no spec (analysis script precedent — specs only on the extracted helpers).
- `getCachedBarsFromSymbolData`, `computeIndicatorInterval`, `generateZoneSignals`, `partitionByIbs` — covered by existing functions/src specs; not re-tested here.

## Edge Cases

- Symbol in universe with no `symbol-data` doc → counted `skipped`, no crash.
- `<90` daily bars → `skipped` (prior-art gate).
- No `st-symbols` doc for a universe symbol → all attrs UNCLASSIFIED, still in `symbols` table.
- Empty emitted set for a symbol → contributes zero rows, no error.
- `SYMBOLS` slice bypasses universe resolution (dev loop only — log a line saying so).

## Verify relay

```powershell
npx jest functions/scripts/analysis/signal-histogram-universe.spec.ts   # jest runs from repo root (root jest.config.js)
cd functions
npx tsx scripts/analysis/signal-histogram-generate.ts    # SYMBOLS=SPY,QQQ slice first
# then full run; validate output parses:
node -e "const a=require('../src/assets/data/signal-histogram.json'); console.log(a.signals.length, Object.keys(a.symbols).length)"
```
