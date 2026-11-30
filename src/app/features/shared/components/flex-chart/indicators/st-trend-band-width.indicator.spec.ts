import { computeStTrendBands } from '@st/trend-bands';
import {
  calculateStTrendBandWidth,
  computeBandWidthDots,
} from './st-trend-band-width.indicator';
import type { PriceBar } from '../flex-chart.types';

jest.mock('@st/trend-bands', () => {
  const actual = jest.requireActual<typeof import('@st/trend-bands')>('@st/trend-bands');
  return { ...actual, computeStTrendBands: jest.fn(actual.computeStTrendBands) };
});

const mockedCompute = jest.mocked(computeStTrendBands);

function makeBars(n: number): PriceBar[] {
  return Array.from({ length: n }, (_, i) => {
    // Two regimes: a tight range for the first 90 bars, then a sustained
    // directional expansion — the band span widens >1.25× vs 10 bars ago and
    // stays elevated, so validSetup fires on real data (non-vacuous).
    const trending = i >= 90;
    const base = trending ? 100 + (i - 90) * 1.6 : 100 + Math.sin(i * 0.3) * 0.4;
    const spread = trending ? 4.0 : 0.5;
    const drift = trending ? 1.8 : Math.sin(i * 1.1) * 0.2;
    return {
      date: `2026-02-${String((i % 28) + 1).padStart(2, '0')}`,
      x: new Date(2026, 1, i + 1),
      open: base,
      high: base + spread,
      low: base - spread * 0.8,
      close: base + drift,
      volume: 1000000 + i * 1000,
    };
  });
}

const BARS = makeBars(150);
const SHARED = jest.requireActual<typeof import('@st/trend-bands')>('@st/trend-bands');

/** Reference width/validSetup computed from shared bands + the FE-local formula. */
function expectedSeries(bars: PriceBar[], p: { N: number; expansionThreshold: number; retainThreshold: number; maxPullbackBars: number }) {
  const { band1, band2, band3, band4 } = SHARED.computeStTrendBands(bars);
  const len = bars.length;
  const width = new Array<number>(len).fill(NaN);
  for (let i = 0; i < len; i++) {
    const maxH = Math.max(band1.h[i], band2.h[i], band3.h[i], band4.h[i]);
    const minL = Math.min(band1.l[i], band2.l[i], band3.l[i], band4.l[i]);
    const close = bars[i].close;
    if (isFinite(maxH) && isFinite(minL) && close > 0) width[i] = (maxH - minL) / close * 100;
  }
  const validSetup = new Array<boolean>(len).fill(false);
  let lastSpikeBar = -Infinity;
  for (let i = p.N; i < len; i++) {
    const w = width[i];
    const wN = width[i - p.N];
    if (isNaN(w) || isNaN(wN) || wN === 0) continue;
    const ratio = w / wN;
    if (ratio > p.expansionThreshold) lastSpikeBar = i;
    validSetup[i] = (i - lastSpikeBar <= p.maxPullbackBars) && (ratio > p.retainThreshold);
  }
  return { width, validSetup };
}

const DEFAULTS = { N: 10, expansionThreshold: 1.25, retainThreshold: 1.10, maxPullbackBars: 10 };

describe('st-trend-band-width.indicator — shared-engine delegation (#1731)', () => {
  beforeEach(() => mockedCompute.mockClear());

  it('calculateStTrendBandWidth delegates the band stage to computeStTrendBands(bars)', () => {
    calculateStTrendBandWidth(BARS, {});
    expect(mockedCompute).toHaveBeenCalledTimes(1);
    expect(mockedCompute.mock.calls[0][0]).toBe(BARS);
  });

  it('computeBandWidthDots delegates the band stage to computeStTrendBands(bars)', () => {
    computeBandWidthDots(BARS);
    expect(mockedCompute).toHaveBeenCalledTimes(1);
    expect(mockedCompute.mock.calls[0][0]).toBe(BARS);
  });

  it('lower-pane output equals the shared-band width formula (%-of-close) at every emitted bar', () => {
    const { width, validSetup } = expectedSeries(BARS, DEFAULTS);
    const out = calculateStTrendBandWidth(BARS, {}) as Array<{ x: Date; y: number; color: string }>;

    const expected: Array<{ x: Date; y: number; color: string }> = [];
    for (let i = DEFAULTS.N; i < BARS.length; i++) {
      const w = width[i];
      const wN = width[i - DEFAULTS.N];
      if (isNaN(w) || isNaN(wN) || wN === 0) continue;
      expected.push({ x: BARS[i].x, y: w, color: validSetup[i] ? '#2196f3' : '#ffc107' });
    }
    expect(out).toEqual(expected);
    // The fixture must actually exercise the setup regime — a zero-hit run
    // would let the color branch pass vacuously.
    expect(out.some(p => p.color === '#2196f3')).toBe(true);
    expect(out.some(p => p.color === '#ffc107')).toBe(true);
  });

  it('overlayStrength=1 scales output to the (ratio-1)*50 window', () => {
    const { width } = expectedSeries(BARS, DEFAULTS);
    const out = calculateStTrendBandWidth(BARS, { overlayStrength: 1 }) as Array<{ x: Date; y: number }>;

    const i0 = out[0] ? BARS.findIndex(b => b.x === out[0].x) : -1;
    expect(i0).toBeGreaterThanOrEqual(DEFAULTS.N);
    out.forEach(pt => {
      const i = BARS.findIndex(b => b.x === pt.x);
      const ratio = width[i] / width[i - DEFAULTS.N];
      expect(pt.y).toBeCloseTo((ratio - 1) * 50, 10);
    });
  });

  it('price-pane dots sit at low*0.995 on exactly the validSetup bars', () => {
    const { validSetup } = expectedSeries(BARS, DEFAULTS);
    const dots = computeBandWidthDots(BARS);

    const expected = BARS.flatMap((b, i) =>
      validSetup[i] ? [{ x: b.x, y: b.low * 0.995, color: '#4caf50' }] : []);
    expect(dots).toEqual(expected);
    // Vacuity pin — the fixture must produce at least one setup bar.
    expect(dots.length).toBeGreaterThan(0);
  });

  it('param overrides flow through (N changes the emitted range)', () => {
    const p = { ...DEFAULTS, N: 5 };
    const { width, validSetup } = expectedSeries(BARS, p);
    const out = calculateStTrendBandWidth(BARS, { N: 5 }) as Array<{ x: Date; y: number; color: string }>;

    const expected: Array<{ x: Date; y: number; color: string }> = [];
    for (let i = p.N; i < BARS.length; i++) {
      const w = width[i];
      const wN = width[i - p.N];
      if (isNaN(w) || isNaN(wN) || wN === 0) continue;
      expected.push({ x: BARS[i].x, y: w, color: validSetup[i] ? '#2196f3' : '#ffc107' });
    }
    expect(out).toEqual(expected);
    expect(out.length).toBeGreaterThan(0);
  });

  it('returns [] below the 30-bar warmup guard', () => {
    expect(calculateStTrendBandWidth(BARS.slice(0, 20), {})).toEqual([]);
    expect(computeBandWidthDots(BARS.slice(0, 20))).toEqual([]);
  });
});
