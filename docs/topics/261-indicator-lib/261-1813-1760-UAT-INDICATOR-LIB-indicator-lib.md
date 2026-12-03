**Topic:** Trading Indicator Library  
**Topic Slug:** indicator-lib  
**Thread:** Signal Dot Placement  
**Thread Slug:** signal-dot-placement  
**Issue:** #1813  
**Thread Parent:** #1816  
**Topic Parent:** #261  
**Task:** #1760  
**Domain:** INDICATOR-LIB  
**Type:** UAT  
**Status:** Complete  
**Created:** 2026-12-02  
**Last Updated:** 2026-12-02  

# UAT — #1760 fixed-distance dot placement vs self-owned centerline

## Scope

AC1–AC6 of #1760 — "FE-IMPL: fixed-distance dot placement vs ST StdDev band
centerline (flex-chart)": signal-dot y placement moves off per-bar
`∓ X×ATR` offsets onto a dedicated EMA-20 close centerline at a fixed 3%
distance, self-owned (independent of ST StdDev band internals), in shared
code (`shared/st-dot-placement.ts`) consumed by both the BE `dotMarkers`
emitter and the FE emitter, Pine hand-mirrored. Per-family deviation
(documented): trigger-bands breakout dots anchor to the **band edge**
they broke, at the same fixed 3% — not the centerline — so breakout dots
stay adjacent to their band. `trendStrength` dots are explicitly opted
out (oscillator pane, `diHist ± fixed offset`).

## Prerequisites

- Dev server already running (`http://localhost:4200`) — do not start anything.
- For the TradingView leg: a TradingView account with the `rb-ps/rb-ta/ind/`
  Pine scripts pasted into the editor (no special plan needed).
- No credentials or seed data — the sandbox fixture is self-contained.

## Getting to the feature

- **Primary surface:** navigate directly to
  `http://localhost:4200/flex-chart-sandbox` (dev sandbox route — not in
  the nav). The chart auto-loads; pick the **TWO_DAY** interval from the
  interval selector if it isn't already selected. Zone signal dots
  (teal/green circles for longs, orange/red crosses for shorts) render on
  the price pane automatically.
- **Prod surface (optional cross-check):** any flex-chart that renders
  Trend Rider zone dots via `dotMarkers` — e.g. a symbol chart with zone
  signals — uses the same `marker.y` the BE computed.
- **Pine surface:** TradingView chart → Pine Editor → paste
  `rb-ps/rb-ta/ind/rb-st-zones.pine` (zones) and
  `rb-ps/rb-ta/ind/rb-st-trigger-bands.pine` (trigger bands) → Add to
  chart.

## Automated evidence

Executed in this QA pass (results also in Results log):

- `npx jest st-dot-placement st-trend-rider-dots trigger-bands-local.spec
  --coverage=false` — 60/60 PASS. Pins: constant offset across varying
  bar ranges, long-below/short-above, suppressed-dot parity, pre-warmup
  bar-extreme fallback, NaN carry-forward.
- `cd functions && npm run test:signal-detection` — 86/86 PASS including
  5 `generateZoneDotMarkers` placement pins through the real BE pipeline.
- `npx tsx --test ../tests/functions/st-trigger-bands-series.test.ts` —
  15/15 PASS (band-edge ±3% anchor pins).
- Parity audits — `indicator-lib-1676-pine-parity.ts` 45 PASS/0 FAIL;
  `indicator-lib-878-pine-parity.ts` 28 PASS/0 FAIL (Pine mirrors the new
  mechanism; ATR gone).
- `functions` tsc clean; root tsc clean except two pre-existing
  foreign-session errors outside this diff.
- Value demo (this pass): scripted walk of `computeDotPlacementLine` +
  `placeSignalDotY` prints per-bar anchor/y — constant 3% gap, fallback
  on bars 0–18.

## Scenarios

### S1 — Constant-distance placement on the price pane

**Feature:** AC1 (fixed distance off dedicated centerline) + AC2
(longs below / shorts above).  
**Start:** `/flex-chart-sandbox` on the TWO_DAY dataset.  
**Steps:** look at any run of consecutive zone signal dots on the price
pane. Compare the gap between a dot and its nearest bars on a
low-volatility stretch vs a high-volatility stretch.  
**Expected:** every dot sits on/parallel to a smooth midline — the gap is
visually constant (3% of the line), NOT bar-dependent. Longs sit below
price, shorts above. The old ATR look (each dot a different distance
from its bar) should be gone.  
**Result/evidence:** PASS — user 2026-12-02 ("ok much better … all pass")

### S2 — Pre-warmup fallback dots

**Feature:** AC5 (centerline unavailable → fallback).  
**Steps:** scroll the TWO_DAY chart to the left edge (first ~19 bars).
Signal dots in that window still render, anchored just outside the bar's
own extreme (below-low longs / above-high shorts).  
**Expected:** dots present, never absent, each just outside its bar.  
**Result/evidence:** PASS — user 2026-12-02 ("all pass")

### S3 — Trigger-bands breakout dots at band edge

**Feature:** documented deviation — TB dots anchor to the band edge
(not the centerline) at the same fixed 3%.  
**Steps:** sandbox with the trigger-bands dataset/indicator enabled (same
TWO_DAY surface). Find a breakout dot.  
**Expected:** the dot sits just outside the band edge it broke — below
the lower band on a long breakout, above the upper band on a short —
at a small fixed gap (3% of the band level), not 1.5×ATR away.  
**Result/evidence:** PASS — user 2026-12-02 ("all pass")

### S4 — trendStrength dots unchanged

**Feature:** opt-out — oscillator-pane `trendStrength` dots keep
`diHist ± offset`.  
**Steps:** enable the trendStrength pane in the sandbox.  
**Expected:** its dots still sit inside the oscillator pane around the
histogram — no price-pane placement change.  
**Result/evidence:** PASS — user 2026-12-02 ("all pass")

### S5 — Pine visual parity (manual, TradingView)

**Feature:** AGENTS.md Pine-mirror contract.  
**Steps:** in TradingView, load `rb-st-zones.pine` on a liquid daily
symbol (e.g. SPY, 1y daily). Compare dot positions against the web-app
flex-chart for the same symbol/timeframe. Repeat for
`rb-st-trigger-bands.pine` if TB dots are in scope for the check.  
**Expected:** same dots on the same bars at the same placement (line∓3%
with bar-extreme fallback pre-warmup; TB band-edge∓3%).  
**Result/evidence:** PASS — user 2026-12-02 ("looks good"); repo file re-pasted over the stale TV-saved v5 script. Title renamed to "ST Zones + Signals" during the check (rides with the ship).

## Manual UI/UX refinement pass

- Dot gap reads cleanly at typical zoom levels on dense daily/weekly
  charts — **PASS** (user 2026-12-02: "reads cleanly", "ok much better").
- Ghost (suppressed) dots at ~35% opacity render at the same positions —
  covered by S1 pass.
- No visual regression vs the ATR era — **PASS**; one refinement request
  filed as #1814 (make the 3% configurable), not a defect.

## Findings

- **#1814 — CHORE: make signal-dot placement offset (3%) configurable** —
  user note during S1–S4 ("ok much better. can we make that 3%
  configurable?"). Filed under Thread #1816 at 4_BACKLOG; refinement,
  not a defect — does not block this gate.

## Traceability

| AC | Scenario(s) |
|---|---|
| AC1 dedicated centerline ± fixed distance; self-owned series; unit spec'd | S1 + automated specs/parity |
| AC2 longs below, shorts above | S1, S5 |
| AC3 mechanism in shared code; series adoption spec'd | Automated (module consumers) + S3/S4 |
| AC4 placement seam works FE- or BE-computed; seam documented | Automated (BE pins + FE spec through real emitter) |
| AC5 pre-warmup fallback defined | S2 + specs |
| AC6 sandbox demonstrates; specs pin; jest + tsc green | S1–S4 + Automated evidence |
| TB band-edge deviation (documented) | S3 |

## Regression / smoke

- [ ] Zone V1/V2 emitted + suppressed dots still render at all (no blank
  marker set) — S1 covers visually; specs cover data.
- [ ] Zero-cross dots (same plot family) unaffected — same placement path.
- [ ] Sandbox non-TWO_DAY paths still render (lean request path didn't
  change).
- [ ] `dotMarkers` payload shape unchanged (`{emitted, suppressed}` —
  #1728 consumers unaffected; only `y` values differ).

## Verdict

**PASS** — all scenarios + refinement pass user-verified 2026-12-02. One non-blocking refinement finding (#1814).

## Results log

- 2026-12-02 — Automated evidence executed (all green; see Automated
  evidence). Value demo (`.devin/tmp/qa-1760-dot-demo.ts`) on a 30-bar
  fixture: gap = 3.00% on **every** bar — pre-warmup bars 0–18 anchor to
  bar extremes (line `undef`), post-seed bars anchor to the EMA line, and
  a NaN close at idx 25 carries the line forward (104.75) with the gap
  still exactly 3.00%.
- 2026-12-02 — User visual legs: S1–S4 PASS + refinement PASS ("ok much
  better", "reads cleanly"). Finding filed: #1814 (configurable 3% —
  non-blocking).
- 2026-12-02 — S5 PASS ("looks good") — repo v6 files re-pasted into TV
  over the stale v5 saves; Pine title renamed "ST Zones + Signals". All
  legs green → QA PASS.
