/**
 * Savant Trader Chart Indicators — Derived extras signals
 *
 * Computed signal factory for Savant Trader chart extras (HTF windows, signal dots,
 * uptick dots). This is the only module in this directory that depends on Angular
 * signals; the conversion helpers underneath it are pure functions.
 */
import { computed, signal, Signal } from '@angular/core';
import { ChartIntervalKey } from '../../../../features/shared/components/flex-chart/flex-chart.types';
import type { IndicatorOption } from '../../../../features/shared/components/flex-chart/flex-chart.types';
import {
  ST_ZONE_WINDOW_MONTHLY_INDICATOR,
  ST_ZONE_WINDOW_WEEKLY_INDICATOR,
} from '../../../../features/shared/components/flex-chart/indicators/st-zone-window.indicator';
import type { IntervalData } from '../../common/indicator.types';
import type { ChartScatterPoint } from './base-indicators';
import {
  convertHtfWindowData,
  convertTrendStrengthDotMarkers,
  convertZoneDotMarkers,
} from './signal-marker-converters';

/** Derived signal bundle for Savant Trader chart extras (HTF windows, signal dots, uptick dots). */
export interface ExtrasSignals {
  windowDataWeeklyOnDaily: Signal<ChartScatterPoint[]>;
  windowDataMonthlyOnWeekly: Signal<ChartScatterPoint[]>;
  dailySignalDots: Signal<ChartScatterPoint[]>;
  weeklySignalDots: Signal<ChartScatterPoint[]>;
  dailyUptickDotsV1: Signal<ChartScatterPoint[]>;
  dailyUptickDotsV2: Signal<ChartScatterPoint[]>;
  weeklyUptickDotsV1: Signal<ChartScatterPoint[]>;
  weeklyUptickDotsV2: Signal<ChartScatterPoint[]>;
  /** #1680 — IBS-suppressed sets shipped in dotMarkers.zoneV*.{suppressed}
   *  (empty on the legacy flat-array shape). Surfaces render them as ghosts
   *  under the zone-marker visibility selector. */
  dailyUptickDotsV1Suppressed: Signal<ChartScatterPoint[]>;
  dailyUptickDotsV2Suppressed: Signal<ChartScatterPoint[]>;
  weeklyUptickDotsV1Suppressed: Signal<ChartScatterPoint[]>;
  weeklyUptickDotsV2Suppressed: Signal<ChartScatterPoint[]>;
  /** #1827 — the client-folded 2D interval's extras, sourced from the
   *  callable's `intervals.twoDay` block. 2D's HTF is the weekly window
   *  (BE `twoDay.htfWindows.weekly`, #1824). */
  windowDataWeeklyOnTwoDay: Signal<ChartScatterPoint[]>;
  twoDaySignalDots: Signal<ChartScatterPoint[]>;
  twoDayUptickDotsV1: Signal<ChartScatterPoint[]>;
  twoDayUptickDotsV2: Signal<ChartScatterPoint[]>;
  twoDayUptickDotsV1Suppressed: Signal<ChartScatterPoint[]>;
  twoDayUptickDotsV2Suppressed: Signal<ChartScatterPoint[]>;
  /** #1827 — per-lane accessor keyed by the response interval key
   *  ('daily'|'weekly'|'twoDay'), bundling each lane's extras into one
   *  ChartExtras-shaped pick so lane-switching surfaces don't write a
   *  `weekly ? … : twoDay ? … : …` ternary per field. The `htfWindow`
   *  carries its indicator option: weekly's HTF is monthly; daily's and
   *  2D's are weekly. */
  byLane: {
    daily: LaneExtras;
    weekly: LaneExtras;
    twoDay: LaneExtras;
  };
}

/** One lane's extras bundle — ChartExtras-shaped (the htfWindow pair
 *  keeps its option alongside the data signal). */
export interface LaneExtras {
  htfWindow: { option: IndicatorOption; data: Signal<ChartScatterPoint[]> };
  signalDots: Signal<ChartScatterPoint[]>;
  uptickDotsV1: Signal<ChartScatterPoint[]>;
  uptickDotsV2: Signal<ChartScatterPoint[]>;
  uptickDotsV1Suppressed: Signal<ChartScatterPoint[]>;
  uptickDotsV2Suppressed: Signal<ChartScatterPoint[]>;
}

/**
 * Create the derived computed signals for Savant Trader chart extras.
 * Centralizes the daily→weekly and weekly→monthly HTF window relationships so
 * signal-detail and quick-charts don't duplicate the same computed signals.
 *
 * @param dailyIntervalData  - Signal for daily interval data
 * @param weeklyIntervalData  - Signal for weekly interval data
 * @param twoDayIntervalData  - Signal for the `intervals.twoDay` block
 *   (#1827) — optional; omitted on surfaces without a 2D chart.
 */
export function createExtrasSignals(
  dailyIntervalData: Signal<IntervalData | undefined>,
  weeklyIntervalData: Signal<IntervalData | undefined>,
  twoDayIntervalData?: Signal<IntervalData | undefined>,
): ExtrasSignals {
  const twoDay = twoDayIntervalData ?? signal<IntervalData | undefined>(undefined);
  const flat: Omit<ExtrasSignals, 'byLane'> = {
    windowDataWeeklyOnDaily: computed(() =>
      convertHtfWindowData(dailyIntervalData(), ChartIntervalKey.WEEKLY)),
    windowDataMonthlyOnWeekly: computed(() =>
      convertHtfWindowData(weeklyIntervalData(), ChartIntervalKey.MONTHLY)),
    dailySignalDots: computed(() => convertTrendStrengthDotMarkers(dailyIntervalData())),
    weeklySignalDots: computed(() => convertTrendStrengthDotMarkers(weeklyIntervalData())),
    dailyUptickDotsV1: computed(() => convertZoneDotMarkers(dailyIntervalData(), true)),
    dailyUptickDotsV2: computed(() => convertZoneDotMarkers(dailyIntervalData(), false)),
    weeklyUptickDotsV1: computed(() => convertZoneDotMarkers(weeklyIntervalData(), true)),
    weeklyUptickDotsV2: computed(() => convertZoneDotMarkers(weeklyIntervalData(), false)),
    dailyUptickDotsV1Suppressed: computed(() => convertZoneDotMarkers(dailyIntervalData(), true, 'suppressed')),
    dailyUptickDotsV2Suppressed: computed(() => convertZoneDotMarkers(dailyIntervalData(), false, 'suppressed')),
    weeklyUptickDotsV1Suppressed: computed(() => convertZoneDotMarkers(weeklyIntervalData(), true, 'suppressed')),
    weeklyUptickDotsV2Suppressed: computed(() => convertZoneDotMarkers(weeklyIntervalData(), false, 'suppressed')),
    windowDataWeeklyOnTwoDay: computed(() =>
      convertHtfWindowData(twoDay(), ChartIntervalKey.WEEKLY)),
    twoDaySignalDots: computed(() => convertTrendStrengthDotMarkers(twoDay())),
    twoDayUptickDotsV1: computed(() => convertZoneDotMarkers(twoDay(), true)),
    twoDayUptickDotsV2: computed(() => convertZoneDotMarkers(twoDay(), false)),
    twoDayUptickDotsV1Suppressed: computed(() => convertZoneDotMarkers(twoDay(), true, 'suppressed')),
    twoDayUptickDotsV2Suppressed: computed(() => convertZoneDotMarkers(twoDay(), false, 'suppressed')),
  };
  return {
    ...flat,
    byLane: {
      daily: {
        htfWindow: { option: ST_ZONE_WINDOW_WEEKLY_INDICATOR, data: flat.windowDataWeeklyOnDaily },
        signalDots: flat.dailySignalDots,
        uptickDotsV1: flat.dailyUptickDotsV1,
        uptickDotsV2: flat.dailyUptickDotsV2,
        uptickDotsV1Suppressed: flat.dailyUptickDotsV1Suppressed,
        uptickDotsV2Suppressed: flat.dailyUptickDotsV2Suppressed,
      },
      weekly: {
        htfWindow: { option: ST_ZONE_WINDOW_MONTHLY_INDICATOR, data: flat.windowDataMonthlyOnWeekly },
        signalDots: flat.weeklySignalDots,
        uptickDotsV1: flat.weeklyUptickDotsV1,
        uptickDotsV2: flat.weeklyUptickDotsV2,
        uptickDotsV1Suppressed: flat.weeklyUptickDotsV1Suppressed,
        uptickDotsV2Suppressed: flat.weeklyUptickDotsV2Suppressed,
      },
      twoDay: {
        htfWindow: { option: ST_ZONE_WINDOW_WEEKLY_INDICATOR, data: flat.windowDataWeeklyOnTwoDay },
        signalDots: flat.twoDaySignalDots,
        uptickDotsV1: flat.twoDayUptickDotsV1,
        uptickDotsV2: flat.twoDayUptickDotsV2,
        uptickDotsV1Suppressed: flat.twoDayUptickDotsV1Suppressed,
        uptickDotsV2Suppressed: flat.twoDayUptickDotsV2Suppressed,
      },
    },
  };
}
