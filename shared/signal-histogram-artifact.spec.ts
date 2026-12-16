/**
 * @topic #1900 — Signal Analytics · Thread #1969 Signal-Type Filtering
 *         (task #1980)
 *
 * Specs for the artifact v2 contract surface
 * (`shared/signal-histogram-artifact.ts`): the `signalTypes` registry
 * snapshot the FE dropdown renders, `signalTypeId`'s direction-strip for
 * emitted signalType strings, and the version-2 bump the FE guard keys on.
 */
import {
  SIGNAL_HISTOGRAM_ARTIFACT_VERSION,
  SIGNAL_HISTOGRAM_TYPES,
  signalTypeId,
} from './signal-histogram-artifact';

describe('SIGNAL_HISTOGRAM_ARTIFACT_VERSION', () => {
  it('is 2 — the type-dimension contract', () => {
    expect(SIGNAL_HISTOGRAM_ARTIFACT_VERSION).toBe(2);
  });
});

describe('SIGNAL_HISTOGRAM_TYPES', () => {
  it('registers the Trend Rider V1/V2 ids with friendly labels', () => {
    expect(SIGNAL_HISTOGRAM_TYPES).toEqual([
      { id: 'D_ST_TREND_RIDER_V1', label: 'Trend Rider V1' },
      { id: 'D_ST_TREND_RIDER_V2', label: 'Trend Rider V2' },
    ]);
  });

  it('has unique ids', () => {
    const ids = SIGNAL_HISTOGRAM_TYPES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('signalTypeId', () => {
  it('strips the direction suffix the row dir field already carries', () => {
    expect(signalTypeId('D_ST_TREND_RIDER_V1_LONG')).toBe('D_ST_TREND_RIDER_V1');
    expect(signalTypeId('D_ST_TREND_RIDER_V2_SHORT')).toBe('D_ST_TREND_RIDER_V2');
  });

  it('preserves the interval prefix — 2D ids stay namespaced', () => {
    expect(signalTypeId('2D_ST_TREND_RIDER_V2_LONG')).toBe('2D_ST_TREND_RIDER_V2');
  });

  it('returns strings without a direction suffix unchanged — non-TR families register explicit ids', () => {
    expect(signalTypeId('TRIGGER_BANDS_LONG_PULLBACK')).toBe('TRIGGER_BANDS_LONG_PULLBACK');
    expect(signalTypeId('D_SOME_FUTURE_TYPE')).toBe('D_SOME_FUTURE_TYPE');
  });
});
