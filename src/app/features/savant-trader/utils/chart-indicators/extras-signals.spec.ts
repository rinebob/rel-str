/**
 * createExtrasSignals — 2D arms (#1827). The factory takes an optional
 * third interval-data signal for the client-folded 2D interval; its
 * derived signals mirror the D/W members so surfaces consume one API.
 * Every `d` on the 2D block is a pair END date (#1824 BE contract) — the
 * converters map it to `x` verbatim, so the join is pinned by value.
 */
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { createExtrasSignals } from './extras-signals';
import type { IntervalData } from '../../common/indicator.types';
import { UptickDotColors } from './base-indicators';
import { toDatePt } from '../utils';

const TWO_DAY_DATA: IntervalData = {
  indicators: {},
  signals: {},
  dotMarkers: {
    zoneV1: {
      emitted: [
        { d: '2026-01-08', index: 1, direction: 'long', y: 88, version: 'V1', signalType: '2D_ST_TREND_RIDER_V1_LONG' },
      ],
      suppressed: [
        { d: '2026-01-06', index: 0, direction: 'short', y: 80, version: 'V1', signalType: '2D_ST_TREND_RIDER_V1_SHORT' },
      ],
    },
    zoneV2: {
      emitted: [
        { d: '2026-01-08', index: 1, direction: 'short', y: 87, version: 'V2', signalType: '2D_ST_TREND_RIDER_V2_SHORT' },
      ],
      suppressed: [],
    },
    trendStrength: [
      { d: '2026-01-08', index: 1, direction: 'long', y: 50, version: 'TS', signalType: '2D_TS_LONG' },
    ],
  },
  htfWindows: {
    weekly: [{ d: '2026-01-08', y: 5, color: '#f00' }],
  },
};

describe('createExtrasSignals — 2D arms (#1827)', () => {
  it('emits the 2D dot families, weekly window, and signal dots from the third arg', () => {
    const extras = TestBed.runInInjectionContext(() =>
      createExtrasSignals(
        signal<IntervalData | undefined>(undefined),
        signal<IntervalData | undefined>(undefined),
        signal<IntervalData | undefined>(TWO_DAY_DATA),
      ),
    );

    // Signal dots (trendStrength family) — d joins verbatim to x.
    expect(extras.twoDaySignalDots()).toHaveLength(1);
    expect(extras.twoDaySignalDots()[0].x).toEqual(toDatePt('2026-01-08'));

    // Zone dots emitted + suppressed, per version, hue by side/version.
    expect(extras.twoDayUptickDotsV1()).toHaveLength(1);
    expect(extras.twoDayUptickDotsV1()[0].color).toBe(UptickDotColors.v1Long);
    expect(extras.twoDayUptickDotsV2()).toHaveLength(1);
    expect(extras.twoDayUptickDotsV2()[0].color).toBe(UptickDotColors.v2Short);
    expect(extras.twoDayUptickDotsV1Suppressed()).toHaveLength(1);
    expect(extras.twoDayUptickDotsV1Suppressed()[0].x).toEqual(toDatePt('2026-01-06'));
    expect(extras.twoDayUptickDotsV2Suppressed()).toEqual([]);

    // Dot identity rides on the point for occurrence joins (#1802).
    expect(extras.twoDayUptickDotsV1()[0].signalType).toBe('2D_ST_TREND_RIDER_V1_LONG');

    // 2D's HTF is the weekly window (#1824: htfWindows.weekly on the block).
    expect(extras.windowDataWeeklyOnTwoDay()).toHaveLength(1);
    expect(extras.windowDataWeeklyOnTwoDay()[0].y).toBe(5);
  });

  it('returns empty 2D signals when the third arg is omitted (back-compat)', () => {
    const extras = TestBed.runInInjectionContext(() =>
      createExtrasSignals(
        signal<IntervalData | undefined>(TWO_DAY_DATA),
        signal<IntervalData | undefined>(undefined),
      ),
    );

    expect(extras.twoDaySignalDots()).toEqual([]);
    expect(extras.twoDayUptickDotsV1()).toEqual([]);
    expect(extras.twoDayUptickDotsV2()).toEqual([]);
    expect(extras.twoDayUptickDotsV1Suppressed()).toEqual([]);
    expect(extras.twoDayUptickDotsV2Suppressed()).toEqual([]);
    expect(extras.windowDataWeeklyOnTwoDay()).toEqual([]);
    // D/W members unaffected by the new signature.
    expect(extras.dailyUptickDotsV1()).toHaveLength(1);
  });
});
