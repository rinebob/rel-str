/**
 * Nightly 2D emission arm — task #1823, Thread #1086 (Two-Day Bars).
 *
 * `st-trend-rider.strategy` `execute()` folds the loaded daily series via
 * shared `aggregateDailyToTwoDay` (start-anchored, end-dated — #1820
 * conformance) and runs the same V1/V2 last-bar detection on the folded
 * series with timeframe '2D', so `2D_ST_TREND_RIDER_{V1,V2}_{LONG,SHORT}`
 * records persist through the normal worker → persistSymbolSignals path
 * (`deriveTimeframe` + `barStatusByTimeframe['2D']` were pre-staged in
 * #1820).
 *
 * Pinned contract:
 * - Gate: ≥45 folded bars (≈90 daily — the #1088 honest-zones
 *   precondition), independent of the ≥45-daily daily-arm gate.
 * - barDate = last folded pair's end date (the second daily bar's `d`;
 *   a trailing odd bar is a 1-bar developing pair that may emit — mirrors
 *   D behavior, IBS availability governs).
 * - IBS partition applies on the folded series — a last pair closing in
 *   the wrong half of its range classifies suppressed for LONG, and the
 *   doc still persists (#2016 emit-all).
 *
 * Fixture shapes were probed against the real band/zone computation:
 * - V1 LONG/SHORT last-pair uptick: 84-bar ±1% drift, 8-bar ∓1% pull,
 *   4-bar ±1% recovery (96 daily → 48 folded; zone tail …2,2,3).
 * - V2 LONG last-pair uptick: 120-bar +1% drift, 12-bar −1% pull,
 *   6-bar +1% recovery (138 daily → 69 folded; zone tail …2,2,3).
 * - Developing-pair fire: 77/8/4 → 89 daily → 44 pairs + 1 odd bar;
 *   the single-bar last pair carries the uptick.
 * - Gate boundary: the same shape at 90 daily (45 folded) fires and at
 *   88 daily (44 folded) is blocked — detection-level probes confirm the
 *   44-folded series WOULD fire, so a silent result proves the gate.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { execute } from '../../../functions/src/st-cloud-function/strategies/st-trend-rider/st-trend-rider.strategy';
import type { OHLCV, StrategyInput, StrategyConfig } from '../../../functions/src/st-cloud-function/strategies/base-strategy';

// ─── Fixture builders ───────────────────────────────────────────────────────

/**
 * Drift/pull/recovery path — mirrors the `strategyInput` builder in
 * st-signal-detection-ibs-1677.test.ts. Dates monotonic from 2026-01-01 —
 * all safely in the past so IBS is defined under the real wall clock
 * (execute() injects no `now` by design).
 */
function shape(drift: number, pull: number, rec: number, dir: 1 | -1 = 1): OHLCV[] {
  const bars: OHLCV[] = [];
  let p = 100;
  const push = (pct: number) => {
    const c = p * pct;
    const d = new Date(Date.UTC(2026, 0, 1 + bars.length)).toISOString().slice(0, 10);
    bars.push({
      open: p,
      high: Math.max(p, c) * 1.004,
      low: Math.min(p, c) * 0.996,
      close: c,
      volume: 0,
      date: d,
    });
    p = c;
  };
  const g = dir === 1 ? 1.01 : 0.99;
  const b = dir === 1 ? 0.99 : 1.01;
  for (let i = 0; i < drift; i++) push(g);
  for (let i = 0; i < pull; i++) push(b);
  for (let i = 0; i < rec; i++) push(g);
  return bars;
}

function input(bars: OHLCV[]): StrategyInput {
  return { symbol: 'TEST', marketDate: '2026-06-01', bars };
}

const twoDay = (out: { signalType?: string }[]) => out.filter(s => s.signalType?.startsWith('2D_'));

// ─── Emission ───────────────────────────────────────────────────────────────

describe('execute() — 2D nightly emission (#1823)', () => {
  it('emits 2D_ST_TREND_RIDER_V1_LONG when the last folded pair upticks above zero', () => {
    const out = execute(input(shape(84, 8, 4)), { ibsThreshold: 0.5 });
    const v1 = out.filter(s => s.signalType === '2D_ST_TREND_RIDER_V1_LONG');
    assert.equal(v1.length, 1);
    assert.equal(v1[0].action, 'LONG');
  });

  it('emits 2D_ST_TREND_RIDER_V1_SHORT on the mirrored path', () => {
    const out = execute(input(shape(84, 8, 4, -1)), { ibsThreshold: 0.5 });
    const v1 = out.filter(s => s.signalType === '2D_ST_TREND_RIDER_V1_SHORT');
    assert.equal(v1.length, 1);
    assert.equal(v1[0].action, 'SHORT');
  });

  it('emits 2D_ST_TREND_RIDER_V2_LONG on the V2 detector', () => {
    const out = execute(input(shape(120, 12, 6)), { ibsThreshold: 0.5 });
    const v2 = out.filter(s => s.signalType === '2D_ST_TREND_RIDER_V2_LONG');
    assert.equal(v2.length, 1);
    assert.equal(v2[0].action, 'LONG');
  });

  it('dates the signal to the last folded pair end date (last daily bar)', () => {
    const bars = shape(84, 8, 4);
    const out = execute(input(bars), { ibsThreshold: 0.5 });
    const v1 = out.filter(s => s.signalType === '2D_ST_TREND_RIDER_V1_LONG');
    assert.equal(v1[0].barDate, bars.at(-1)!.date);
  });
});

// ─── ≥45-folded gate ────────────────────────────────────────────────────────

describe('execute() — 2D folded-bar gate', () => {
  it('emits at the boundary: 90 daily → 45 folded', () => {
    const out = execute(input(shape(78, 8, 4)), { ibsThreshold: 0.5 });
    assert.ok(twoDay(out).length > 0, 'expected 2D_* signals at 45 folded bars');
  });

  it('blocks below the boundary: 88 daily → 44 folded — same firing shape, no 2D_* output', () => {
    const out = execute(input(shape(76, 8, 4)), { ibsThreshold: 0.5 });
    assert.equal(twoDay(out).length, 0);
  });
});

// ─── Fold conformance ───────────────────────────────────────────────────────

describe('execute() — fold conformance on degenerate input', () => {
  it('a mid-series invalid-close bar does not shift 2D pairing (count-preserving fold)', () => {
    const bars = shape(84, 8, 4);
    // Plant a placeholder-style bar mid-series: no usable close, no ac
    // rescue → normalizeBars drops it. Fold runs BEFORE normalize on the
    // field-mapped series, so the drop can only kill the bar's own pair —
    // subsequent pairing must not shift off-phase vs the raw fold FE uses.
    bars[50] = { open: 0, high: 0, low: 0, close: 0, volume: 0, date: bars[50].date };
    const out = execute(input(bars), { ibsThreshold: 0.5 });
    const v1 = out.filter(s => s.signalType === '2D_ST_TREND_RIDER_V1_LONG');
    assert.equal(v1.length, 1, '2D signal still fires — pairing intact past the degenerate pair');
    assert.equal(v1[0].barDate, bars.at(-1)!.date);
  });
});

// ─── Developing last pair ───────────────────────────────────────────────────

describe('execute() — developing last pair', () => {
  it('may emit on the trailing 1-bar pair (89 daily → 45 folded, last pair is odd)', () => {
    const bars = shape(77, 8, 4);
    const out = execute(input(bars), { ibsThreshold: 0.5 });
    const v1 = out.filter(s => s.signalType === '2D_ST_TREND_RIDER_V1_LONG');
    assert.equal(v1.length, 1);
    assert.equal(v1[0].barDate, bars.at(-1)!.date, 'developing pair end-dates to the odd daily bar');
  });
});

// ─── IBS filter on the folded series ────────────────────────────────────────

describe('execute() — IBS filter on 2D', () => {
  it('persists the 2D long even when the last pair closes in the lower half (IBS ≈ 0.25)', () => {
    const bars = shape(84, 8, 4);
    // Flat-close tall-wick last bar: keeps the zone uptick intact but drags
    // the folded pair's close into the bottom of its range (pair IBS ≈ 0.25,
    // probe-verified). Suppression is display-only since #2016 — the doc
    // persists carrying the failing ibs.
    const prev = bars[bars.length - 2];
    const last = bars.at(-1)!;
    last.open = prev.close * 1.005;
    last.high = last.open * 1.06;
    last.low = last.open * 0.997;
    last.close = last.open * 1.001;
    const out = execute(input(bars), { ibsThreshold: 0.5 });
    const v1 = out.filter(s => s.signalType === '2D_ST_TREND_RIDER_V1_LONG');
    assert.equal(v1.length, 1);
    const ibs = v1[0].indicators?.ibs;
    assert.ok(typeof ibs === 'number' && ibs < 0.5);
  });
});
