**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Persist All Signal Candidates  
**Thread Slug:** emit-all-signal-candidates  
**Issue:** #2012  
**Thread Parent:** #1996  
**Topic Parent:** #261  
**Domain:** BE  
**Type:** TEST  
**Status:** Complete  
**Created:** 2026-12-16  
**Last Updated:** 2026-12-18  

# Test Plan — BE: emit all signal candidates + ibsVersion stamp

## Scope
BE area, two tasks: (A) `emitZoneSignals` emits `emitted ∪ suppressed` +
`toZoneSignal` stamps `ibsVersion`; (B) post-deploy census verify script.

## E2E User Journeys
- Nightly strategy run → `st-signals` corpus now includes docs for candidates the
  IBS filter suppresses — verified post-deploy by the census script, not by a
  user journey (no FE surface changes).
- Signal-review queue: first run after ship shows wider signal intake —
  confirmed via census counts + a spot-check on `st-signals` in the console.

## Integration Tests
`tests/functions/st-signal-detection-ibs-1677.test.ts` — rewrite suppression
expectations: a candidate that `partitionByIbs` would suppress (e.g. long-signal
candidate on a bar with `ibs ≥ 0.5`) now **does** produce an emitted doc. Assert:
- doc count = total candidates (emitted + suppressed), not emitted-only.
- each doc carries `indicators.ibs` (number | null) and `indicators.ibsVersion === 1`.
- doc order matches candidate order (or the chosen merge order).
`tests/functions/signal-detection-zero-cross.test.ts` — same widening where
emitted-only counts were pinned.
`tests/functions/paper-trading/replay-pass.test.ts` — audit: replay now sees the
complete set; update any assertion that pinned suppression-drop.

## Unit Tests
- `toZoneSignal`: emitted candidate → `ibsVersion: 1`, `ibs` passthrough
  (number, and `null` when uncomputable — missing/non-finite OHLC or a
  pre-activation bar; a zero-range bar computes 0.5, not null).
- `emitZoneSignals`: suppressed candidate → identical doc shape to an emitted
  one (no distinguishing field — this is the feature).

## Test Seams
- Highest: strategy-level emit functions (`detectAllStTrendRiderSignals`,
  `detectLastBarSignals`) on a fixture bar set — assert full corpus + stamps.
- Lower: `emitZoneSignals`/`toZoneSignal` unit legs via the existing ibs-1677
  spec's injected `ibsCtx` (freeze `now` so availability is deterministic).

## Test data / fixtures
Reuse the existing ibs-1677 fixtures: synthetic `OhlcBar[]` with known
`close ∈ range` positions producing `ibs` above and below 0.5 on candidate
bars — e.g. a bar `H=110 L=100 C=108` (ibs=0.8 → suppressed long) next to
`C=102` (ibs=0.2 → emitted long). Extend rather than rebuild.

## Existing Test Coverage
`st-signal-detection-ibs-1677.test.ts` already asserts suppression drops docs —
those legs flip sign. `signal-detection-zero-cross.test.ts` covers zero-cross
candidates; `replay-pass.test.ts` covers the analysis path. Marker-path tests
(`indicator-marker-path-ibs-1728.test.ts`) must stay **unchanged** — the
dotMarkers partition is untouched; run them to prove no regression.

## Edge Cases
- `ibs: null` candidates (uncomputable IBS — e.g. `H === L`) still emit docs;
  `ibsVersion` still stamps.
- Empty `suppressed` half → behavior identical to today.
- Doc id collision — suppressed candidate on the same bar+direction+type as an
  emitted one: impossible by construction (a candidate is in exactly one half),
  but assert unique doc ids per emitted set.
- Mixed availability: candidates before IBS activation (undefined → pass-through
  emitted today) still emit — no `ibsVersion` edge since it stamps regardless.

## Verify relay
- `npx jest tests/functions/st-signal-detection-ibs-1677.test.ts tests/functions/signal-detection-zero-cross.test.ts tests/functions/paper-trading/replay-pass.test.ts tests/functions/indicator-marker-path-ibs-1728.test.ts`
- `cd functions && npm run build`
- Post-deploy: `npx tsx functions/scripts/verify/indicator-lib-{task}-emit-all-candidates.ts`
  — samples recent `st-signals` docs; asserts `ibsVersion` present, counts docs
  that would have been suppressed (`direction` + `indicators.ibs` + threshold)
  and confirms they now persist.
