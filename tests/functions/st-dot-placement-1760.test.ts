/**
 * #1760 — FE-IMPL: fixed-distance dot placement vs the self-owned centerline.
 *
 * Pins the BE dotMarkers wiring: `generateZoneDotMarkers` anchors
 * `dotMarkers.zoneV*` y to the shared placement centerline
 * (@st/dot-placement — EMA-20 of close) at a fixed %-offset, replacing the
 * ATR-scaled offsets whose distance from price varied bar to bar.
 *
 * Contract pinned here:
 *   - emitted/suppressed zone dots sit `line ∓ DOT_PLACEMENT_OFFSET_PCT` —
 *     identical on bars of different ranges (the fixed-distance pin)
 *   - pre-warmup (fewer than 20 closes) the signal bar's own extreme
 *     anchors: low*(1−pct) / high*(1+pct)
 *   - marker y == placeSignalDotY(line[i], bar, direction) — the BE emits
 *     exactly what the shared module computes (BE/FE visual parity)
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  generateZoneSignals,
  generateZoneDotMarkers,
  type IndicatorDataPoint,
} from '../../functions/src/st-cloud-function/indicator-computation';
import {
  computeDotPlacementLine,
  placeSignalDotY,
  DOT_PLACEMENT_LINE_PERIOD,
  DOT_PLACEMENT_OFFSET_PCT,
} from '@st/dot-placement';
import type { OhlcBar } from '../../functions/src/common/market-data-types';

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Indicator points carrying a hand-written zone sequence (V1==V2). */
function points(zones: (number | null)[], dates: string[]): IndicatorDataPoint[] {
  return zones.map((z, i) => ({
    d: dates[i],
    zoneV1: z,
    zoneV2: z,
    diPlus: null,
    diMinus: null,
    diHist: null,
    htfDiHist: null,
    adx: null,
    bands: [],
    htfZoneV2: null,
  }));
}

/** Bars at close `c` with per-index [low,high] overrides. `lo`/`hi` defaults
 *  give ibs 0.5 (boundary-emits for both directions). */
function mkBars(n: number, dates: string[], c = 100, lo = 95, hi = 105): OhlcBar[] {
  return dates.slice(0, n).map((d) => ({ d, o: c, h: hi, l: lo, c, v: 1000 }));
}

const D23 = Array.from({ length: 23 }, (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}`);
// Upticks at idx 20 (2→3) and 22 (2→3); the 3→2 down-delta at 21 re-arms.
const ZONES23 = [...Array(20).fill(2), 3, 2, 3];

// ─── Fixed-distance placement ───────────────────────────────────────────────

describe('generateZoneDotMarkers — fixed-distance placement (#1760)', () => {
  it('post-warmup long dots sit the same distance below the line on tight and wide bars', () => {
    const pts = points(ZONES23, D23);
    const bars = mkBars(23, D23);
    bars[22] = { ...bars[22], l: 70, h: 130 }; // ibs (100−70)/60 = 0.5 → still emits
    const sets = generateZoneSignals(pts, bars, 'V1', 'D');
    assert.equal(sets.emitted.length, 2);

    const dm = generateZoneDotMarkers(sets, bars, 'V1');
    assert.equal(dm.emitted.length, 2);
    // line = 100 at both indices → both y = 100*(1−0.03) = 97. Under ATR,
    // the wide bar's dot sat far lower — the defect this task removes.
    assert.ok(Math.abs(dm.emitted[0].y - 97) < 1e-6, `y[20] ${dm.emitted[0].y}`);
    assert.ok(Math.abs(dm.emitted[1].y - 97) < 1e-6, `y[22] ${dm.emitted[1].y}`);
  });

  it('short dots sit the same fixed distance above the line', () => {
    const sz = [...Array(20).fill(-2), -3, -2, -3];
    const pts = points(sz, D23);
    const bars = mkBars(23, D23); // ibs 0.5 → shorts emit (≤ bound inclusive)
    const sets = generateZoneSignals(pts, bars, 'V1', 'D');
    assert.equal(sets.emitted.length, 2);

    const dm = generateZoneDotMarkers(sets, bars, 'V1');
    assert.ok(Math.abs(dm.emitted[0].y - 103) < 1e-6, `y ${dm.emitted[0].y}`);
    assert.ok(Math.abs(dm.emitted[1].y - 103) < 1e-6);
  });

  it('suppressed dots carry the same placement math as emitted', () => {
    const pts = points(ZONES23, D23);
    const bars = mkBars(23, D23);
    bars[22] = { ...bars[22], l: 70, h: 140 }; // ibs ≈ 0.43 < 0.5 → suppress
    const sets = generateZoneSignals(pts, bars, 'V1', 'D');
    assert.equal(sets.emitted.length, 1);
    assert.equal(sets.suppressed.length, 1);

    const dm = generateZoneDotMarkers(sets, bars, 'V1');
    assert.ok(Math.abs(dm.suppressed[0].y - 97) < 1e-6, `suppressed y ${dm.suppressed[0].y}`);
  });

  it('pre-warmup indices anchor to the signal bar extreme at the same fixed pct', () => {
    // 5 bars — every index is pre-warmup → long y = low*(1−0.03).
    const d5 = D23.slice(0, 5);
    const pts = points([2, 2, 2, 2, 3], d5);
    const bars = mkBars(5, d5, 100, 90, 110);
    const sets = generateZoneSignals(pts, bars, 'V1', 'D');
    assert.equal(sets.emitted.length, 1);

    const dm = generateZoneDotMarkers(sets, bars, 'V1');
    const expected = 90 * (1 - DOT_PLACEMENT_OFFSET_PCT);
    assert.ok(Math.abs(dm.emitted[0].y - expected) < 1e-6, `y ${dm.emitted[0].y}`);
  });

  it('marker y composes the shared module exactly — BE/FE parity seam', () => {
    const pts = points(ZONES23, D23);
    const bars = mkBars(23, D23);
    const sets = generateZoneSignals(pts, bars, 'V1', 'D');
    const dm = generateZoneDotMarkers(sets, bars, 'V1');
    const line = computeDotPlacementLine(bars);

    assert.ok(line[DOT_PLACEMENT_LINE_PERIOD - 2] === undefined, 'warmup pin');
    for (const m of [...dm.emitted, ...dm.suppressed]) {
      const expected = placeSignalDotY(line[m.index], bars[m.index], m.direction);
      assert.ok(expected !== null);
      assert.equal(m.y, expected);
    }
  });
});
