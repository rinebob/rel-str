**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Persist All Signal Candidates  
**Thread Slug:** emit-all-signal-candidates  
**Issue:** #2040  
**Thread Parent:** #1996  
**Topic Parent:** #261  
**Task:** #2016  
**Domain:** BE  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-18  
**Last Updated:** 2026-12-18  

# UAT — Task #2016: BE emit all candidates + ibsVersion stamp

Acceptance for the emit-all change: every IBS-filter candidate — emitted and
suppressed alike — persists an `st-signals` doc carrying `indicators.ibs` +
`indicators.ibsVersion`. Suppression is now display-only classification.

No UI surface — all scenarios are command-line. "Getting to the feature":
the emit seam is `emitZoneSignals`/`toZoneSignal` in
`functions/src/st-cloud-function/strategies/signal-detection.ts`; the probe
script below exercises it directly.

## Scenarios

### S1 — A suppressed candidate persists a doc carrying its failing ibs
**Confirms:** US-1 core. Long candidate on a 0.4-IBS bar (below T=0.5 —
pre-#2016 emitted nothing).
- Run: `npx tsx --test ../tests/functions/st-signal-detection-ibs-1677.test.ts` (from `functions/`)
- Assert via legs: `persists a long suppressed below the threshold`,
  `persists a short suppressed above 1 - T`, availability legs, state-machine
  legs (`[2,4]` index order across the partition split).
- **Expected:** 0 fail. **Result:** PASS — 35/35 legs green.

### S2 — Every doc carries `indicators.ibs` (number|null) + `ibsVersion === 1`
**Confirms:** US-3 provenance stamp, unconditional.
- Same suite — legs assert `ibsVersion === 1` on emitted, suppressed,
  `ibs: null` (missing OHLC), and omitted-filter outputs; field-identical
  doc shape asserted between suppressed and emitted candidates (V2 leg).
- **Expected:** 0 fail. **Result:** PASS.

### S3 — A live probe of the emit seam shows the widened set
**Confirms:** the seam itself, not just spec fixtures — one `npx tsx` probe
calling `detectAllStTrendRiderSignals` + `detectLastBarSignals` on a
suppressed-bar fixture prints the persisted docs.
- **Expected:** suppressed candidate appears with `ibs` below threshold +
  `ibsVersion: 1`; `detectLastBarSignals` returns a signal (was `null`
  pre-#2016).
- **Result:** PASS — see Results log for output.

### S4 — Marker path untouched; parity = full candidate set
**Confirms:** US-2 — `dotMarkers {emitted,suppressed}` unchanged; the
re-anchored parity invariant (`emitted ∪ suppressed` markers == strategy
docs) holds.
- Run: `npx tsx --test ../tests/functions/indicator-marker-path-ibs-1728.test.ts`
- **Expected:** 0 fail. **Result:** PASS — 39/39 legs green.

### S5 — Callers widen + regression relay
**Confirms:** `execute()` emits the suppressed V1 daily long (2D folded
series too); the rest of the strategy surface is unaffected.
- Run: `npx tsx --test "../tests/functions/st-cloud-function/*.test.ts"` +
  `npm run test:signal-detection`; `npm run build` clean.
- `git diff --stat` scope check: only `signal-detection.ts` + spec/docs
  files changed (no FE, no marker-path, no persister edits).
- **Expected:** green + clean build. **Result:** PASS — 84/84 + 86/86;
  build clean.

## Manual UI/UX refinement pass
N/A — no user-facing surface in this change.

## Findings (from review, carried for visibility)
- F-1 (OPEN — user decision): docs stamp `ibs` + `ibsVersion` but not the
  run's `ibsThreshold`; non-default-threshold verdicts can't be re-derived.
  PRD-accepted; recorded on QA #2040.
- Pre-existing `replay-pass.test.ts` legs 134/168 red at HEAD (tradeId
  `D_V2L` vs `V2L`, commit `1af5833e` / #1820) — unrelated to this diff.

## Results log

- 2026-12-18 — S1+S2 `st-signal-detection-ibs-1677.test.ts`: **35/35 pass**.
- 2026-12-18 — S4 `indicator-marker-path-ibs-1728.test.ts`: **39/39 pass**.
- 2026-12-18 — S5 `st-cloud-function/*.test.ts`: **84/84 pass**;
  `test:signal-detection` **86/86**; `npm run build` clean; `jest` full
  suite 365/365 (24,636) green from review.
- 2026-12-18 — S3 probe (`.devin/tmp/probe-2016-emit-all.ts`):
  `detectAllStTrendRiderSignals` on a 0.4-IBS bar emits **1** doc —
  `{action:"LONG", signalType:"D_ST_TREND_RIDER_V1_LONG",
  indicators:{…, ibs:0.4, ibsVersion:1}}` (was 0 pre-#2016);
  `detectLastBarSignals` on the same bar returns the signal (was `null`).

## Verdict

**QA PASS** — S1–S5 all green; every PRD AC verified end-to-end at the emit
seam; marker path untouched; build + full suite clean. Task #2016 is
ship-eligible.
