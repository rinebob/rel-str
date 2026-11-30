/**
 * ST-Trend-Bands — Savant Trader Trend Bands
 *
 * THEORY
 * ------
 * Double-smoothed price bands that act as dynamic trend filters. Each band
 * applies EMA pre-smoothing to raw OHLC, transforms via a proprietary method,
 * then applies EMA post-smoothing. The result is a set of smooth bands that
 * define trend direction and provide cross-trigger entry signals.
 *
 * Four bands are produced:
 *   - Band 1 (CTF fast): lengths 5/5 on chart timeframe
 *   - Band 2 (CTF slow): lengths 10/10 on chart timeframe
 *   - Band 3 (HTF fast): lengths 5/5 scaled by HTF multiplier
 *   - Band 4 (HTF slow): lengths 10/10 scaled by HTF multiplier
 *
 * CALCULATION
 * ----------
 * Per band:
 * 1. Pre-smooth raw OHLC with EMA(length) → smoothed O, H, L, C
 * 2. Proprietary transform on smoothed OHLC (recursive, seed on first bar)
 * 3. Post-smooth with EMA(afterLength) → final band O, H, L, C
 * 4. Force body: H = max(O,C), L = min(O,C), mid = L + |H-L|/2
 * 5. Trend: up = C > O, dn = O > C
 * 6. Cross triggers: crossover(rawClose, bandHigh), crossunder(rawClose, bandLow)
 *
 * HTF bands multiply smoothing lengths by htfMultiplier (3, e.g. daily→3-day)
 * and use a deeper lookback for the recursive seed.
 *
 * PARAMETERS
 * ----------
 * Lengths and htfMultiplier are fixed inside the shared engine
 * (shared/st-trend-bands.ts — CTF 5/10, HTF ×3). The picker exposes
 * ctfFastLength/ctfSlowLength knobs but they are currently inert — wiring
 * them requires a shared-engine signature change (see #1731 review notes).
 * - ctfFastLength (default: 5) — pre-smooth length for CTF fast band (inert)
 * - ctfSlowLength (default: 10) — pre-smooth length for CTF slow band (inert)
 *
 * USAGE NOTES
 * -----------
 * - Bands overlay on price; trend direction is determined by band slope (C > O = up)
 * - Cross triggers (price crossing band high/low) are primary entry signals
 * - Composite trend categories (threeUp, twoUp, etc.) are derived from
 *   combining band 1/2/3 up/dn flags
 *
 * CHART RENDERING
 * ---------------
 * - Pane: overlay (main price pane)
 * - Axis: price scale
 * - Series: 4 bands rendered as filled rectangles (H/L) with directional coloring
 */

import { ST_TREND_BAND_COLORS } from '@flex-chart/indicator-visuals';
import { computeStTrendBands } from '@st/trend-bands';
import type { IndicatorOption, IndicatorCalculator, PriceBar } from '../flex-chart.types';
import { StIndicator } from '../flex-chart.types';

// =============================================================================
// 1. CHART CONFIGURATION
// =============================================================================

export const ST_TREND_BANDS_INDICATOR: IndicatorOption = {
  id: 'st-trend-bands',
  label: 'ST Trend Bands',
  type: StIndicator.TREND_BANDS,
  defaultPane: 'overlay',
  axisScale: 'price',
  params: [
    { key: 'ctfFastLength', label: 'CTF Fast Length', default: 5, min: 2, max: 50 },
    { key: 'ctfSlowLength', label: 'CTF Slow Length', default: 10, min: 2, max: 100 },
  ],
  defaultOptions: {
    referenceLines: [],
  },
};

// =============================================================================
// 2. CALCULATION (delegates the band stage to the shared engine — #1731)
// =============================================================================

export const calculateStTrendBands: IndicatorCalculator = (bars, params) => {
  if (bars.length < 30) return [];

  const { band1, band3 } = computeStTrendBands(bars);

  // Return band high/low for rendering as filled ranges
  // y = band1 high, y2 = band1 low, bandHigh/bandLow used for additional bands
  // up = band1 direction (for coloring)
  return bars.map((b, i) => ({
    x: b.x,
    y: band1.m[i],
    y2: band3.m[i],
    bandHigh: band1.h[i],
    bandLow: band1.l[i],
    up: band1.up[i],
  })).filter(p => !isNaN(p.y));
};

/**
 * Exported for direct use by the flex-chart component to render all 4 bands.
 * Returns 4 arrays of band candle data ready for Syncfusion Candle series.
 */
export function computeAllBands(bars: PriceBar[]): BandSeriesData[] {
  if (bars.length < 30) return [];

  const { band1, band2, band3, band4 } = computeStTrendBands(bars);
  const bands = [band1, band2, band3, band4];

  return bands.map((band, bandIdx) => ({
    bandIndex: bandIdx + 1,
    bullColor: ST_TREND_BAND_COLORS[bandIdx][0],
    bearColor: ST_TREND_BAND_COLORS[bandIdx][1],
    data: bars.map((b, i) => ({
      index: i,
      date: b.x,
      open: band.o[i],
      high: band.h[i],
      low: band.l[i],
      close: band.c[i],
    })).filter(p => !isNaN(p.open)),
  }));
}

export interface BandDataPoint {
  index: number;
  date?: Date;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
}

export interface BandSeriesData {
  bandIndex: number;
  bullColor: string;
  bearColor: string;
  data: BandDataPoint[];
}
