/**
 * #1760 — FE-IMPL: fixed-distance dot placement vs a self-owned centerline.
 *
 * Pins the shared placement module that replaces ATR-scaled offsets (the
 * #1655-UAT complaint: the distance from price varied bar to bar). The
 * centerline is an independent EMA-of-close — NOT the ST StdDev band
 * centerline — so band internals can change without moving dots. Longs
 * anchor below the line, shorts above, at a fixed %-of-anchor distance
 * that is constant across every bar. Pre-warmup (line undefined) the
 * bar's own extreme anchors the dot so emitted/suppressed dots still
 * land directionally outside the bar. Via the `@st/` alias.
 */
import {
  computeDotPlacementLine,
  placeSignalDotY,
  DOT_PLACEMENT_LINE_PERIOD,
  DOT_PLACEMENT_OFFSET_PCT,
} from '@st/dot-placement';

/** `{close}` fixture builder — uniform close unless overridden per index. */
function closesOf(n: number, close = 100): { close: number }[] {
  return Array.from({ length: n }, () => ({ close }));
}

describe('computeDotPlacementLine', () => {
  it('empty / sub-period inputs produce an all-undefined line', () => {
    expect(computeDotPlacementLine([])).toEqual([]);
    const line = computeDotPlacementLine(closesOf(5));
    expect(line).toHaveLength(5);
    expect(line.every((v) => v === undefined)).toBe(true);
  });

  it('is undefined for i < period-1 (warmup), defined from index period-1', () => {
    const line = computeDotPlacementLine(closesOf(25));
    expect(line[DOT_PLACEMENT_LINE_PERIOD - 2]).toBeUndefined();
    expect(line[DOT_PLACEMENT_LINE_PERIOD - 1]).toBeCloseTo(100);
    expect(line[24]).toBeCloseTo(100);
  });

  it('seeds at index period-1 with the SMA of the first period closes', () => {
    const bars = closesOf(20).map((b, i) => ({ close: 90 + i })); // 90..109
    const line = computeDotPlacementLine(bars);
    const seed = (90 + 109) / 2; // mean of 20 closes 90..109 = 99.5
    expect(line[19]).toBeCloseTo(seed);
  });

  it('applies EMA recursion (k = 2/(period+1)) after the seed', () => {
    const bars = [...closesOf(20, 100), { close: 120 }, { close: 120 }];
    const line = computeDotPlacementLine(bars);
    const k = 2 / (DOT_PLACEMENT_LINE_PERIOD + 1);
    const e20 = 100 + (120 - 100) * k; // 100*seed → toward 120
    expect(line[20]).toBeCloseTo(e20);
    expect(line[21]).toBeCloseTo(e20 + (120 - e20) * k);
  });

  it('accepts the BE OhlcBar shape ({c}) — tolerant bar fields', () => {
    const bars = closesOf(25).map(() => ({ c: 50 }));
    const line = computeDotPlacementLine(bars);
    expect(line[19]).toBeCloseTo(50);
  });

  it('a non-finite close carries the line forward — one bad tick cannot poison the rail', () => {
    const bars = closesOf(25, 100);
    bars[22] = { close: NaN };
    const line = computeDotPlacementLine(bars);
    expect(line[21]).toBeCloseTo(100);
    expect(line[22]).toBeCloseTo(100); // carried, not NaN
    expect(line[23]).toBeCloseTo(100);
  });

  it('a NaN inside the seed window delays the seed until a clean trailing window', () => {
    const bars = closesOf(25, 100);
    bars[0] = { close: NaN }; // taints the windows ending at 0..19
    const line = computeDotPlacementLine(bars);
    expect(line[19]).toBeUndefined(); // window [0..19] still tainted
    expect(line[20]).toBeCloseTo(100); // window [1..20] clean → seeds there
  });

  it('all-non-finite closes yield an all-undefined line', () => {
    const line = computeDotPlacementLine(closesOf(25).map(() => ({ close: NaN })));
    expect(line.every((v) => v === undefined)).toBe(true);
  });
});

describe('placeSignalDotY', () => {
  const PCT = DOT_PLACEMENT_OFFSET_PCT;

  describe('line available (post-warmup)', () => {
    it('longs anchor below the line at the fixed offset', () => {
      expect(placeSignalDotY(100, { low: 98, high: 102 }, 'long')).toBeCloseTo(100 * (1 - PCT));
    });

    it('shorts anchor above the line at the fixed offset', () => {
      expect(placeSignalDotY(100, { low: 98, high: 102 }, 'short')).toBeCloseTo(100 * (1 + PCT));
    });

    it('distance from the line is constant across bars of different ranges — the #1760 pin', () => {
      // Wide bar (low 80) and tight bar (low 98) on the same line: under ATR
      // the wide bar's dot sat much further away. Now both sit identically.
      const tight = placeSignalDotY(100, { low: 98, high: 101 }, 'long')!;
      const wide = placeSignalDotY(100, { low: 80, high: 110 }, 'long')!;
      expect(tight).toBeCloseTo(wide);
      expect(Math.abs(100 - tight)).toBeCloseTo(100 * PCT);
    });

    it('the offset scales with the line, not with the bar (same pct at any price)', () => {
      const cheap = placeSignalDotY(10, { low: 9, high: 11 }, 'long')!;
      const dear = placeSignalDotY(500, { low: 490, high: 510 }, 'long')!;
      expect(cheap).toBeCloseTo(10 * (1 - PCT));
      expect(dear).toBeCloseTo(500 * (1 - PCT));
    });

    it('long/short offsets are symmetric about the line', () => {
      const lo = placeSignalDotY(200, { low: 195, high: 205 }, 'long')!;
      const hi = placeSignalDotY(200, { low: 195, high: 205 }, 'short')!;
      expect(200 - lo).toBeCloseTo(hi - 200);
    });

    it('the bar is irrelevant once the line exists — even missing extremes still anchor on the line', () => {
      expect(placeSignalDotY(100, {}, 'long')).toBeCloseTo(100 * (1 - PCT));
    });
  });

  describe('pre-warmup fallback (line undefined)', () => {
    it('longs anchor below the bar low at the fixed offset', () => {
      expect(placeSignalDotY(undefined, { low: 90, high: 110 }, 'long')).toBeCloseTo(90 * (1 - PCT));
    });

    it('shorts anchor above the bar high at the fixed offset', () => {
      expect(placeSignalDotY(undefined, { low: 90, high: 110 }, 'short')).toBeCloseTo(110 * (1 + PCT));
    });

    it('BE {l,h} bar shape works identically', () => {
      expect(placeSignalDotY(undefined, { l: 90, h: 110 }, 'long')).toBeCloseTo(90 * (1 - PCT));
      expect(placeSignalDotY(undefined, { l: 90, h: 110 }, 'short')).toBeCloseTo(110 * (1 + PCT));
    });
  });

  describe('unusable anchors → null (caller skips the dot)', () => {
    it('no line and no bar → null', () => {
      expect(placeSignalDotY(undefined, undefined, 'long')).toBeNull();
      expect(placeSignalDotY(undefined, undefined, 'short')).toBeNull();
    });

    it('no line and the needed extreme is missing/non-finite → null', () => {
      expect(placeSignalDotY(undefined, { high: 110 }, 'long')).toBeNull(); // no low
      expect(placeSignalDotY(undefined, { low: NaN, high: 110 }, 'long')).toBeNull();
      expect(placeSignalDotY(undefined, { low: 90 }, 'short')).toBeNull(); // no high
    });

    it('non-finite line degrades to the bar extreme — a NaN close does not blank dots', () => {
      expect(placeSignalDotY(NaN, { low: 90, high: 110 }, 'long')).toBeCloseTo(90 * (1 - PCT));
      expect(placeSignalDotY(NaN, { low: 90, high: 110 }, 'short')).toBeCloseTo(110 * (1 + PCT));
    });
  });
});
