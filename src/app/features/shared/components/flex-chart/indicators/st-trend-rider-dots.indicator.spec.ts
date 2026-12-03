/**
 * #1679 — FE: IBS filter in detectZoneSignalDots + UptickDotResult partition
 * (Thread #1665, Topic #261).
 *
 * Spec-first suite for the filter: candidate partition emitted vs suppressed
 * on the signal bar's IBS, inclusive bounds, availability pass-through
 * (undefined → emitted), param plumbing, and FIRED-state semantics
 * (a suppressed candidate still consumes the state's only shot — mirrors
 * the BE filter in signal-detection.ts).
 */
import {
  detectZoneSignalDots,
  ST_ZONE_V1_UPTICK_DOTS_INDICATOR,
  ST_ZONE_V2_UPTICK_DOTS_INDICATOR,
  type UptickDotPoint,
} from './st-trend-rider-dots.indicator';
import type { PriceBar } from '../flex-chart.types';
import { detectZoneUptickCandidates, detectZoneZeroCrossCandidates } from '@st/signal-detect';
import { partitionByIbs } from '@st/signal-filter';
import { calculateStZone } from './st-zone.indicator';
import { computeStTrendBands, type OHLCV } from '@st/trend-bands';
import { computeStZone } from '@st/zone';

const LONG = '#4caf50';
const SHORT = '#f44336';

/** Pinned wall-clock for every filter-active call — after all fixture dates
 *  and past the noon-ET activation, so every fixture bar's IBS is
 *  computable regardless of when the suite runs. */
const NOW = new Date('2026-12-01T18:00:00Z');

/** PriceBar helper — `close` positioned inside [low, high] sets the bar's
 *  IBS = (close−low)/(high−low). */
function bar(date: string, close: number, low = 90, high = 110): PriceBar {
  return { date, x: new Date(`${date}T00:00:00Z`), open: close, high, low, close };
}

const DATES = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19'];

/** Zone series whose only signal is an uptick 2→3 on the last bar (long)
 *  or downtick -2→-3 (short), under a uniformly-signed HTF window. */
function zones(ys: number[], dates: readonly string[] = DATES): { x: Date; y: number }[] {
  return ys.map((y, i) => ({ x: new Date(`${dates[i]}T00:00:00Z`), y }));
}

const LONG_ZONES = zones([2, 2, 2, 3]);
const LONG_HTF = zones([1, 1, 1, 1]);
const SHORT_ZONES = zones([-2, -2, -2, -3]);
const SHORT_HTF = zones([-1, -1, -1, -1]);

function barsWithSignalClose(signalClose: number, low = 90, high = 110): PriceBar[] {
  return DATES.map((d, i) => (i === DATES.length - 1 ? bar(d, signalClose, low, high) : bar(d, 100, low, high)));
}

describe('detectZoneSignalDots — IBS filter (#1679)', () => {
  describe('partition', () => {
    it('long candidate with IBS ≥ T lands in emitted', () => {
      // close 106 on [90,110] → ibs = 0.8
      const r = detectZoneSignalDots(LONG_ZONES, LONG_HTF, barsWithSignalClose(106), LONG, SHORT, { now: NOW });
      expect(r.emitted).toHaveLength(1);
      expect(r.suppressed).toHaveLength(0);
      expect(r.emitted[0].x).toEqual(new Date('2026-11-19T00:00:00Z'));
    });

    it('long candidate with IBS < T lands in suppressed at identical placement', () => {
      // close 94 on [90,110] → ibs = 0.2
      const r = detectZoneSignalDots(LONG_ZONES, LONG_HTF, barsWithSignalClose(94), LONG, SHORT, { now: NOW });
      expect(r.emitted).toHaveLength(0);
      expect(r.suppressed).toHaveLength(1);
      const p = r.suppressed[0];
      expect(p.x).toEqual(new Date('2026-11-19T00:00:00Z'));
      expect(p.y).toBeLessThan(90); // below the bar low — same placement math as emitted
      expect(p.color).toBe(LONG);
    });

    it('boundary is inclusive: IBS == 0.5 emits long', () => {
      // close 100 on [90,110] → ibs = 0.5
      const r = detectZoneSignalDots(LONG_ZONES, LONG_HTF, barsWithSignalClose(100), LONG, SHORT, { now: NOW });
      expect(r.emitted).toHaveLength(1);
      expect(r.suppressed).toHaveLength(0);
    });

    it('short candidate with IBS > 1−T lands in suppressed', () => {
      const r = detectZoneSignalDots(SHORT_ZONES, SHORT_HTF, barsWithSignalClose(106), LONG, SHORT, { now: NOW });
      expect(r.emitted).toHaveLength(0);
      expect(r.suppressed).toHaveLength(1);
      expect(r.suppressed[0].color).toBe(SHORT);
      expect(r.suppressed[0].y).toBeGreaterThan(110); // above the bar high
    });

    it('short candidate with IBS ≤ 1−T emits; boundary 0.5 inclusive', () => {
      const lo = detectZoneSignalDots(SHORT_ZONES, SHORT_HTF, barsWithSignalClose(94), LONG, SHORT, { now: NOW });
      expect(lo.emitted).toHaveLength(1);
      const edge = detectZoneSignalDots(SHORT_ZONES, SHORT_HTF, barsWithSignalClose(100), LONG, SHORT, { now: NOW });
      expect(edge.emitted).toHaveLength(1);
    });

    it('non-finite OHLC can\'t filter — emits like the BE guard (NaN → pass-through)', () => {
      const bars = barsWithSignalClose(94);
      bars[bars.length - 1] = { ...bars[bars.length - 1], close: NaN };
      const r = detectZoneSignalDots(LONG_ZONES, LONG_HTF, bars, LONG, SHORT, { now: NOW });
      expect(r.emitted).toHaveLength(1);
      expect(r.suppressed).toHaveLength(0);
    });
  });

  describe('availability + pass-through', () => {
    it('undefined IBS (developing bar, pre-activation) → emitted', () => {
      // Signal bar dated today, `now` at 09:00 ET → computeIbs → undefined.
      const now = new Date('2026-11-19T14:00:00Z'); // 09:00 ET
      const bars = barsWithSignalClose(94); // ibs would be 0.2 if computable
      const r = detectZoneSignalDots(LONG_ZONES, LONG_HTF, bars, LONG, SHORT, { now });
      expect(r.emitted).toHaveLength(1);
      expect(r.suppressed).toHaveLength(0);
    });

    it('ibs param omitted → no suppression (unfiltered)', () => {
      const r = detectZoneSignalDots(LONG_ZONES, LONG_HTF, barsWithSignalClose(94), LONG, SHORT);
      expect(r.emitted).toHaveLength(1);
      expect(r.suppressed).toHaveLength(0);
    });
  });

  describe('threshold param', () => {
    it('threshold 0.7: IBS at the bound emits, just under suppresses', () => {
      const at = detectZoneSignalDots(LONG_ZONES, LONG_HTF, barsWithSignalClose(104), LONG, SHORT, { threshold: 0.7, now: NOW });
      expect(at.emitted).toHaveLength(1); // ibs = (104−90)/20 = 0.7 — boundary emits
      const under = detectZoneSignalDots(LONG_ZONES, LONG_HTF, barsWithSignalClose(103), LONG, SHORT, { threshold: 0.7, now: NOW });
      expect(under.emitted).toHaveLength(0);
      expect(under.suppressed).toHaveLength(1);
    });
  });

  describe('state machine parity', () => {
    it('a suppressed candidate consumes FIRED — the next uptick does not re-fire', () => {
      // Two upticks: 2→3 on bar 3 (suppressed, ibs 0.2), flat, then 3→4 on
      // the last bar — with FIRED consumed the second uptick must NOT
      // produce any dot.
      const dates = [...DATES, '2026-11-20'];
      const z = zones([2, 2, 3, 3, 4], dates);
      const htf = zones([1, 1, 1, 1, 1], dates);
      const bars = dates.map((d, i) => bar(d, i === 2 || i === 4 ? 94 : 100));
      const r = detectZoneSignalDots(z, htf, bars, LONG, SHORT, { now: NOW });
      expect(r.emitted).toHaveLength(0);
      expect(r.suppressed).toHaveLength(1);
      expect(r.suppressed[0].x).toEqual(new Date('2026-11-18T00:00:00Z'));
    });
  });

  describe('result shape + regression', () => {
    it('emitted points keep the UptickDotPoint shape {x, y, color}', () => {
      const r = detectZoneSignalDots(LONG_ZONES, LONG_HTF, barsWithSignalClose(106), LONG, SHORT, { now: NOW });
      const p: UptickDotPoint = r.emitted[0];
      expect(p.x).toBeInstanceOf(Date);
      expect(typeof p.y).toBe('number');
      expect(p.color).toBe(LONG);
    });
  });
});

/**
 * #1726 — merged-family emitter for the sandbox 2D path. `detectZoneSignalDots`
 * mirrors the BE `generateZoneSignals` structure: uptick + zero-cross
 * candidates merged, index-sorted, partitioned once — the emitted/suppressed
 * sets are identical to what `dotMarkers.zoneV*` carries on D/W surfaces
 * (there is no separate zero-cross option; both families render under the
 * same dots option, gated by the shared markerVisibility/ibsThreshold params).
 */

describe('detectZoneSignalDots — merged uptick + zero-cross (#1726)', () => {
  const CROSS_ZONES = zones([-2, -2, -2, 2]); // long cross on the last bar; flat lead-in fires nothing
  const FLAT_HTF = zones([-1, -1, -1, -1]);   // window negative → no uptick candidates

  describe('zero-cross partition', () => {
    it('long cross with IBS ≥ T lands in emitted', () => {
      const r = detectZoneSignalDots(CROSS_ZONES, FLAT_HTF, barsWithSignalClose(106), LONG, SHORT, { now: NOW });
      expect(r.emitted).toHaveLength(1);
      expect(r.emitted[0].x).toEqual(new Date('2026-11-19T00:00:00Z'));
      expect(r.emitted[0].color).toBe(LONG);
      expect(r.emitted[0].y).toBeLessThan(90);
    });

    it('long cross with IBS < T lands in suppressed at identical placement', () => {
      const r = detectZoneSignalDots(CROSS_ZONES, FLAT_HTF, barsWithSignalClose(94), LONG, SHORT, { now: NOW });
      expect(r.emitted).toHaveLength(0);
      expect(r.suppressed).toHaveLength(1);
      expect(r.suppressed[0].y).toBeLessThan(90);
      expect(r.suppressed[0].color).toBe(LONG);
    });

    it('short cross bound: IBS > 1−T suppresses, ≤ emits', () => {
      const shortCross = zones([1, 1, 2, -2]);
      const sup = detectZoneSignalDots(shortCross, FLAT_HTF, barsWithSignalClose(106), LONG, SHORT, { now: NOW });
      expect(sup.emitted).toHaveLength(0);
      expect(sup.suppressed).toHaveLength(1);
      expect(sup.suppressed[0].color).toBe(SHORT);
      expect(sup.suppressed[0].y).toBeGreaterThan(110);
      const emit = detectZoneSignalDots(shortCross, FLAT_HTF, barsWithSignalClose(94), LONG, SHORT, { now: NOW });
      expect(emit.emitted).toHaveLength(1);
    });

    it('undefined IBS (non-finite OHLC) passes through to emitted', () => {
      const bars = barsWithSignalClose(94);
      bars[bars.length - 1] = { ...bars[bars.length - 1], close: NaN };
      const r = detectZoneSignalDots(CROSS_ZONES, FLAT_HTF, bars, LONG, SHORT, { now: NOW });
      expect(r.emitted).toHaveLength(1);
      expect(r.suppressed).toHaveLength(0);
    });

    it('ctx omitted → unfiltered (threshold-0 equivalent)', () => {
      const r = detectZoneSignalDots(CROSS_ZONES, FLAT_HTF, barsWithSignalClose(94), LONG, SHORT);
      expect(r.emitted).toHaveLength(1);
      expect(r.suppressed).toHaveLength(0);
    });

    it('boundary is inclusive: IBS == 0.5 emits a long cross', () => {
      const r = detectZoneSignalDots(CROSS_ZONES, FLAT_HTF, barsWithSignalClose(100), LONG, SHORT, { now: NOW });
      expect(r.emitted).toHaveLength(1);
      expect(r.suppressed).toHaveLength(0);
    });

    it('threshold 0.7: cross IBS at the bound emits, just under suppresses', () => {
      const at = detectZoneSignalDots(CROSS_ZONES, FLAT_HTF, barsWithSignalClose(104), LONG, SHORT, { threshold: 0.7, now: NOW });
      expect(at.emitted).toHaveLength(1); // ibs = (104−90)/20 = 0.7 — boundary emits
      const under = detectZoneSignalDots(CROSS_ZONES, FLAT_HTF, barsWithSignalClose(103), LONG, SHORT, { threshold: 0.7, now: NOW });
      expect(under.emitted).toHaveLength(0);
      expect(under.suppressed).toHaveLength(1);
    });

    it('undefined IBS (developing bar, pre-activation) → emitted', () => {
      const now = new Date('2026-11-19T14:00:00Z'); // 09:00 ET on the signal bar's date
      const r = detectZoneSignalDots(CROSS_ZONES, FLAT_HTF, barsWithSignalClose(94), LONG, SHORT, { now });
      expect(r.emitted).toHaveLength(1);
      expect(r.suppressed).toHaveLength(0);
    });
  });

  describe('merged set', () => {
    it('emitted carries both families — uptick + cross on the same zone path', () => {
      // Negative lead-in, cross up at i=3 (−2→3), then a real uptick at i=5
      // (3→4, latch was never consumed — cross isn't part of the SM).
      const dates = [...DATES, '2026-11-20', '2026-11-23'];
      const z = zones([-1, -1, -2, 3, 3, 4], dates); // cross at i=3, uptick at i=5
      const htf = zones([1, 1, 1, 1, 1, 1], dates);
      const bars = dates.map((d) => bar(d, 106));
      const r = detectZoneSignalDots(z, htf, bars, LONG, SHORT, { now: NOW });
      expect(r.emitted).toHaveLength(2);
      expect(r.emitted.map((p) => p.x)).toEqual([
        new Date('2026-11-19T00:00:00Z'),
        new Date('2026-11-23T00:00:00Z'),
      ]);
    });

    it('emitted carries every passing candidate, index-sorted across families', () => {
      const dates = [...DATES, '2026-11-20'];
      const z = zones([1, -2, 2, 3, -4], dates); // short cross i=1, long cross i=2, uptick i=3, short cross i=4
      const htf = zones([1, 1, 1, 1, 1], dates);
      // ibs 0.8 everywhere: longs emit, the two short crosses suppress.
      const bars = dates.map((d) => bar(d, 106));
      const r = detectZoneSignalDots(z, htf, bars, LONG, SHORT, { now: NOW });
      expect(r.emitted.map((p) => p.x)).toEqual([
        new Date('2026-11-18T00:00:00Z'),
        new Date('2026-11-19T00:00:00Z'),
      ]);
      expect(r.suppressed.map((p) => p.x)).toEqual([
        new Date('2026-11-17T00:00:00Z'),
        new Date('2026-11-20T00:00:00Z'),
      ]);
    });
  });

  describe('parity with the shared engines (#1726)', () => {
    it('emitted/suppressed index sets equal uptick+zeroCross candidates through partitionByIbs', () => {
      const zoneNums = [-1, -1, -2, 3, 3, 4];
      const winNums = [1, 1, 1, 1, 1, 1];
      const dates = [
        '2026-11-16', '2026-11-17', '2026-11-18',
        '2026-11-19', '2026-11-20', '2026-11-23',
      ];
      const zonePts = zoneNums.map((y, i) => ({ x: new Date(`${dates[i]}T00:00:00Z`), y }));
      const winPts = winNums.map((y, i) => ({ x: new Date(`${dates[i]}T00:00:00Z`), y }));
      // i=3 cross emits (ibs 0.8), i=5 uptick suppresses (ibs 0.2).
      const closes = [100, 100, 100, 106, 100, 94];
      const bars = closes.map((c, i) => bar(dates[i], c));
      const ctx = { now: NOW, threshold: 0.5 };

      const cands = [
        ...detectZoneUptickCandidates(zoneNums, winNums, 'V1', 'D'),
        ...detectZoneZeroCrossCandidates(zoneNums, 'V1', 'D'),
      ].sort((a, b) => a.index - b.index);
      const be = partitionByIbs(cands, bars, 'D', ctx);

      const fe = detectZoneSignalDots(zonePts, winPts, bars, LONG, SHORT, ctx, 'V1');
      const feEmittedIdx = fe.emitted.map((d) => dates.indexOf(d.x.toISOString().slice(0, 10)));
      const feSuppIdx = fe.suppressed.map((d) => dates.indexOf(d.x.toISOString().slice(0, 10)));

      expect(feEmittedIdx.sort()).toEqual(be.emitted.map((c) => c.index).sort());
      expect(feSuppIdx.sort()).toEqual(be.suppressed.map((c) => c.index).sort());
      expect(be.emitted.map((c) => c.index)).toEqual([3]);
      expect(be.suppressed.map((c) => c.index)).toEqual([5]);
    });
  });
});

describe('dots indicator params (#1679/#1680)', () => {
  for (const opt of [ST_ZONE_V1_UPTICK_DOTS_INDICATOR, ST_ZONE_V2_UPTICK_DOTS_INDICATOR]) {
    it(`${opt.id} carries markerVisibility (3-state) + ibsThreshold with defaults`, () => {
      const keys = opt.params.map(p => p.key);
      expect(keys).toContain('markerVisibility');
      expect(keys).not.toContain('showSuppressedSignals');
      expect(keys).toContain('ibsThreshold');
      const vis = opt.params.find(p => p.key === 'markerVisibility')!;
      const t = opt.params.find(p => p.key === 'ibsThreshold')!;
      expect(vis.default).toBe('emitted');
      expect(vis.options).toEqual(['emitted', 'suppressed', 'both']);
      expect(t.default).toBe(0.5);
      expect(t.min).toBe(0);
      expect(t.max).toBe(1);
    });
  }
});

/**
 * #1727 — cross-surface parity: the sandbox emitter and the BE emit path
 * compose the SAME shared engine (detectZoneUptickCandidates +
 * partitionByIbs), so the emitted/suppressed index sets must be identical
 * on the same inputs. The BE wrapper adds only record shaping
 * (direction → StSignalDirection, indicators.ibs) after this identical
 * partition — composing the same two calls here is the honest parity check.
 * Zone-math parity is pinned too: the FE calculator delegates to the same
 * shared engine, so its emitted values must equal computeStZone's.
 *
 * Post-#1726 note: the FE emitter now mirrors the dotMarkers path
 * (`generateZoneSignals` — uptick + zero-cross merged), so the BE side
 * below composes the merged family, not the uptick-only st-signals
 * records path (detectAllStTrendRiderSignals, #319).
 */

describe('cross-surface parity (#1727)', () => {
  it('sandbox and BE emit paths produce identical emitted/suppressed index sets', () => {
    // Zone series with two long candidates (2, 4 — a down-delta re-arms
    // the latch between them) + one short (7 — the −1 bar positions
    // prevZone ≤ −1 for the −2 downtick). Window positive covers longs,
    // negative covers the short.
    const zoneNums = [2, 2, 3, 2, 4, 2, -1, -2, -3];
    const winNums = [1, 1, 1, 1, 1, 1, -1, -1, -1];
    const dates = [
      '2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14',
      '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20',
    ];
    const zonePts = zoneNums.map((y, i) => ({ x: new Date(`${dates[i]}T00:00:00Z`), y }));
    const winPts = winNums.map((y, i) => ({ x: new Date(`${dates[i]}T00:00:00Z`), y }));
    // Signal-bar closes: index 2 ibs=0.9 (long emits), 4 ibs=0.1 (long
    // suppresses), 7 ibs=0.9 (short suppresses — needs ≤0.5).
    const closes = [100, 100, 108, 100, 92, 100, 100, 108, 100];
    const bars = closes.map((c, i) => bar(dates[i], c));

    const ctx = { now: NOW, threshold: 0.5 };

    // BE emit path — exactly what generateZoneSignals composes (merged,
    // index-sorted): the +2→−1 flip at index 6 is a short cross; bar[6]
    // has ibs 0.5 which emits for a short at T=0.5 (≤ bound inclusive).
    const cands = [
      ...detectZoneUptickCandidates(zoneNums, winNums, 'V1', 'D'),
      ...detectZoneZeroCrossCandidates(zoneNums, 'V1', 'D'),
    ].sort((a, b) => a.index - b.index);
    const be = partitionByIbs(cands, bars, 'D', ctx);

    // FE emitter path.
    const fe = detectZoneSignalDots(zonePts, winPts, bars, LONG, SHORT, ctx, 'V1');

    const feEmittedIdx = fe.emitted.map((d) => dates.indexOf(d.x.toISOString().slice(0, 10)));
    const feSuppIdx = fe.suppressed.map((d) => dates.indexOf(d.x.toISOString().slice(0, 10)));

    expect(feEmittedIdx.sort()).toEqual(be.emitted.map((c) => c.index).sort());
    expect(feSuppIdx.sort()).toEqual(be.suppressed.map((c) => c.index).sort());
    // And the sets are the ones we designed: 2 + 6 emitted, 4 + 7 suppressed.
    expect(be.emitted.map((c) => c.index).sort()).toEqual([2, 6]);
    expect(be.suppressed.map((c) => c.index).sort()).toEqual([4, 7]);
  });

  it('zone math parity: FE calculateStZone values equal shared computeStZone', () => {
    // 60 bars of deterministic movement — enough for bands to engage.
    const prices = Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 4) * 8 + i * 0.3);
    const bars = prices.map((c, i) => {
      const date = `2026-01-${String((i % 28) + 1).padStart(2, '0')}`;
      return {
        date,
        x: new Date(Date.UTC(2026, Math.floor(i / 28), (i % 28) + 1)),
        open: c - 0.4, high: c + 1.2, low: c - 1.2, close: c,
      };
    });
    const fe = calculateStZone(bars, {});
    const ohlcv: OHLCV[] = bars.map((b) => ({ open: b.open, high: b.high, low: b.low, close: b.close }));
    const shared = computeStZone(ohlcv, computeStTrendBands(ohlcv)).zone;

    expect(fe.length).toBeGreaterThan(0);
    for (const p of fe) {
      const i = bars.findIndex((b) => b.x.getTime() === p.x.getTime());
      expect(p.y).toBe(shared[i]);
    }
  });
});

/**
 * #1760 — fixed-distance dot placement off the self-owned EMA-20 centerline
 * (replaces ATR-scaled offsets whose distance from price varied bar to bar).
 * Line available (i ≥ 19): y = line ∓ 3% — identical on every bar, including
 * wide-range bars that used to push dots far away. Pre-warmup: the bar's own
 * extreme anchors at the same fixed pct.
 */
describe('detectZoneSignalDots — fixed-distance placement (#1760)', () => {
  // 23 bars, closes uniform 100 → line = 100 for every post-warmup index.
  const D23 = Array.from({ length: 23 }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`);
  // Upticks at idx 20 (2→3) and 22 (2→3); the 3→2 down-delta at 21 re-arms.
  const ZONES23 = zones([...Array(20).fill(2), 3, 2, 3], D23);
  const HTF23 = zones(Array(23).fill(1), D23);
  // Bar 22 is deliberately wide [70,130] — under ATR its dot sat far below
  // the tight bar's dot; fixed-distance demands both sit identically.
  const bars23 = D23.map((d, i) => bar(d, 100, i === 22 ? 70 : 95, i === 22 ? 130 : 105));

  it('both post-warmup dots sit the same distance below the line — range-independent', () => {
    const r = detectZoneSignalDots(ZONES23, HTF23, bars23, LONG, SHORT, { now: NOW });
    expect(r.emitted).toHaveLength(2);
    // line = 100 at both signal indices → both dots at 100*(1−0.03) = 97.
    expect(r.emitted[0].y).toBeCloseTo(97);
    expect(r.emitted[1].y).toBeCloseTo(97);
  });

  it('short dots sit the same fixed distance above the line', () => {
    const sz = zones([...Array(20).fill(-2), -3, -2, -3], D23);
    const shtf = zones(Array(23).fill(-1), D23);
    const r = detectZoneSignalDots(sz, shtf, bars23, LONG, SHORT, { now: NOW });
    expect(r.emitted).toHaveLength(2);
    expect(r.emitted[0].y).toBeCloseTo(103);
    expect(r.emitted[1].y).toBeCloseTo(103);
  });

  it('suppressed dots share the emitted placement (same toDot path)', () => {
    // Widen bar 22 (close stays 100 → line stays 100) so ibs ≈ 0.43 < 0.5
    // suppresses the second uptick; its y still = 97.
    const b = [...bars23];
    b[22] = bar(D23[22], 100, 70, 140); // (100−70)/70 ≈ 0.43
    const r = detectZoneSignalDots(ZONES23, HTF23, b, LONG, SHORT, { now: NOW });
    expect(r.emitted).toHaveLength(1);
    expect(r.suppressed).toHaveLength(1);
    expect(r.suppressed[0].y).toBeCloseTo(97);
  });

  it('pre-warmup bars anchor to the bar extreme at the same fixed pct', () => {
    // 4-bar fixture — all indices pre-warmup → long y = low*(1−0.03).
    const r = detectZoneSignalDots(LONG_ZONES, LONG_HTF, barsWithSignalClose(106), LONG, SHORT, { now: NOW });
    expect(r.emitted).toHaveLength(1);
    expect(r.emitted[0].y).toBeCloseTo(90 * 0.97);
    expect(r.emitted[0].y).toBeLessThan(90);
  });
});
