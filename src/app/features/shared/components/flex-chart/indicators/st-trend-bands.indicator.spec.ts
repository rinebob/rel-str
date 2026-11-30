import { computeStTrendBands } from '@st/trend-bands';
import { ST_TREND_BAND_COLORS } from '@flex-chart/indicator-visuals';
import {
  calculateStTrendBands,
  computeAllBands,
} from './st-trend-bands.indicator';
import type { PriceBar } from '../flex-chart.types';

jest.mock('@st/trend-bands', () => {
  const actual = jest.requireActual<typeof import('@st/trend-bands')>('@st/trend-bands');
  return { ...actual, computeStTrendBands: jest.fn(actual.computeStTrendBands) };
});

const mockedCompute = jest.mocked(computeStTrendBands);

function makeBars(n: number): PriceBar[] {
  return Array.from({ length: n }, (_, i) => {
    const base = 100 + i * 0.35 + Math.sin(i * 0.6) * 4;
    const spread = 1.5 + (i % 5) * 0.4;
    return {
      date: `2026-02-${String((i % 28) + 1).padStart(2, '0')}`,
      x: new Date(2026, 1, i + 1),
      open: base,
      high: base + spread,
      low: base - spread * 0.8,
      close: base + Math.sin(i * 1.3) * 0.9,
      volume: 1000000 + i * 1000,
    };
  });
}

const BARS = makeBars(150);
const SHARED = jest.requireActual<typeof import('@st/trend-bands')>('@st/trend-bands');

describe('st-trend-bands.indicator — shared-engine delegation (#1731)', () => {
  beforeEach(() => mockedCompute.mockClear());

  it('computeAllBands delegates the band stage to computeStTrendBands(bars)', () => {
    computeAllBands(BARS);
    expect(mockedCompute).toHaveBeenCalledTimes(1);
    expect(mockedCompute.mock.calls[0][0]).toBe(BARS);
  });

  it('calculateStTrendBands delegates the band stage to computeStTrendBands(bars)', () => {
    calculateStTrendBands(BARS, {});
    expect(mockedCompute).toHaveBeenCalledTimes(1);
    expect(mockedCompute.mock.calls[0][0]).toBe(BARS);
  });

  it('computeAllBands output is byte-identical to the shared engine result, adapted to BandSeriesData', () => {
    const shared = SHARED.computeStTrendBands(BARS);
    const out = computeAllBands(BARS);

    const expected = [shared.band1, shared.band2, shared.band3, shared.band4].map((band, i) => ({
      bandIndex: i + 1,
      bullColor: ST_TREND_BAND_COLORS[i][0],
      bearColor: ST_TREND_BAND_COLORS[i][1],
      data: BARS.map((b, j) => ({
        index: j,
        date: b.x,
        open: band.o[j],
        high: band.h[j],
        low: band.l[j],
        close: band.c[j],
      })).filter(p => !isNaN(p.open)),
    }));

    expect(out).toEqual(expected);
  });

  it('calculateStTrendBands maps band1.m / band3.m / band1.h / band1.l / band1.up per bar', () => {
    const shared = SHARED.computeStTrendBands(BARS);
    const out = calculateStTrendBands(BARS, {}) as Array<{
      x: Date; y: number; y2: number; bandHigh: number; bandLow: number; up: boolean;
    }>;

    const expected = BARS.map((b, i) => ({
      x: b.x,
      y: shared.band1.m[i],
      y2: shared.band3.m[i],
      bandHigh: shared.band1.h[i],
      bandLow: shared.band1.l[i],
      up: shared.band1.up[i],
    })).filter(p => !isNaN(p.y));

    expect(out).toEqual(expected);
  });

  it('HTF bands keep jagged stepping — carried values between close bars', () => {
    const out = computeAllBands(BARS);
    const band3 = out[2].data;
    // Post-warmup: on non-HTF-close bars (index % 3 !== 2) the band carries the
    // previous bar's values exactly; on close bars it may step.
    let carries = 0;
    let steps = 0;
    for (const p of band3) {
      if (p.index === 0) continue;
      const prev = band3.find(q => q.index === p.index - 1);
      if (!prev) continue;
      if ((p.index % 3) !== 2) {
        expect(p.open).toBe(prev.open);
        carries++;
      } else {
        steps++;
      }
    }
    expect(carries).toBeGreaterThan(0);
    expect(steps).toBeGreaterThan(0);
  });

  it('returns [] below the 30-bar warmup guard', () => {
    expect(computeAllBands(BARS.slice(0, 20))).toEqual([]);
    expect(calculateStTrendBands(BARS.slice(0, 20), {})).toEqual([]);
  });
});
