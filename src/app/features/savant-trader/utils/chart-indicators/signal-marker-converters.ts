/**
 * Savant Trader Chart Indicators â€” Callable signal marker conversion
 *
 * Converts backend pre-computed signal markers (trend-strength dots, zone
 * uptick dots, HTF zone windows) into chart-ready scatter-point arrays.
 */
import { ChartIntervalKey } from '../../../../features/shared/components/flex-chart/flex-chart.types';
import type { IntervalData } from '../../common/indicator.types';
import { toDatePt } from '../../utils/utils';
import type { ChartScatterPoint, ZoneMarkerVisibility } from './base-indicators';
import { UptickDotColors } from './base-indicators';
import {
  isTriggerBandsSignalType,
  ST_SIGNAL_DOT_COLORS,
  ST_TRIGGER_BANDS_DOT_COLORS,
  ST_UPTICK_DOT_COLORS,
} from '@flex-chart/indicator-visuals';

const SIGNAL_DOT_LONG_COLOR = ST_SIGNAL_DOT_COLORS.long;
const SIGNAL_DOT_SHORT_COLOR = ST_SIGNAL_DOT_COLORS.short;

// Back-compat re-exports — the zone-marker visibility plumbing moved to
// base-indicators (#1680); existing import sites still resolve here.
export type { ZoneMarkerVisibility } from './base-indicators';
export { zoneMarkerSets, ZONE_MARKER_VISIBILITIES } from './base-indicators';

/** Convert backend trend-strength dot markers into scatter dots on the histogram. */
export function convertTrendStrengthDotMarkers(
  intervalData: IntervalData | undefined,
): ChartScatterPoint[] {
  const markers = intervalData?.dotMarkers?.trendStrength ?? [];
  return markers.map((m) => ({
    x: toDatePt(m.d),
    y: m.y,
    color: m.direction === 'long' ? SIGNAL_DOT_LONG_COLOR : SIGNAL_DOT_SHORT_COLOR,
    index: m.index,
  }));
}

/** Resolve the 3-state zone-marker visibility from a param-override record.
 *  Unrecognized values fall back to 'emitted' (prod-identical). A persisted
 *  `showSuppressedSignals:true` never reaches here — the settings loader
 *  migrates it to `markerVisibility:'both'` before def-filtering
 *  (sandbox-settings.ts). `ZoneMarkerVisibility`/`zoneMarkerSets` live in
 *  base-indicators.ts beside the extras they gate. */
export function zoneMarkerVisibilityFromParams(
  overrides: Record<string, number | string | boolean> | undefined,
): ZoneMarkerVisibility {
  const v = overrides?.['markerVisibility'];
  return v === 'emitted' || v === 'suppressed' || v === 'both' ? v : 'emitted';
}

/** Convert backend pre-computed zone dot markers into overlay long/short dots. */
export function convertZoneDotMarkers(
  intervalData: IntervalData | undefined,
  v1 = true,
  set: 'emitted' | 'suppressed' = 'emitted',
): ChartScatterPoint[] {
  const key = v1 ? 'zoneV1' : 'zoneV2';
  // Shape-tolerant across the #1728 roll: pre-1728 dotMarkers are plain
  // DotMarker[]; post-1728 carry {emitted,suppressed}. FE and functions
  // deploy separately, so both shapes must read during the window — a
  // legacy flat array reads as emitted and carries no suppressed set.
  const raw = intervalData?.dotMarkers?.[key];
  const markers = Array.isArray(raw) ? (set === 'emitted' ? raw : []) : raw?.[set] ?? [];
  if (markers.length === 0) return [];

  const longColor = v1 ? UptickDotColors.v1Long : UptickDotColors.v2Long;
  const shortColor = v1 ? UptickDotColors.v1Short : UptickDotColors.v2Short;

  return markers.map((m) => ({
    x: toDatePt(m.d),
    y: m.y,
    color: m.direction === 'long' ? longColor : shortColor,
    index: m.index,
    // #1802 — the marker's own identity rides on the point so a click
    // resolves `stSignalOccurrenceId(symbol, d, signalType)` directly.
    d: m.d,
    signalType: m.signalType,
  }));
}

/** Convert backend pre-computed HTF window data into chart-ready window dots. */
export function convertHtfWindowData(
  intervalData: IntervalData | undefined,
  key: ChartIntervalKey.WEEKLY | ChartIntervalKey.MONTHLY,
): ChartScatterPoint[] {
  const markers = key === ChartIntervalKey.WEEKLY
    ? intervalData?.htfWindows?.weekly
    : intervalData?.htfWindows?.monthly;
  return (markers ?? []).map((m) => ({ x: toDatePt(m.d), y: m.y, color: m.color }));
}

/**
 * Convert the Trigger Bands dot markers of one interval into overlay scatter
 * points. Colour comes from the marker's signalType (side by hue, breakout vs
 * pullback by strength); a marker with an unrecognised signalType is dropped
 * rather than drawn in a guessed colour. Absent markers yield an empty list.
 */
export function convertTriggerBandsDotMarkers(
  intervalData: IntervalData | undefined,
): ChartScatterPoint[] {
  const dots: ChartScatterPoint[] = [];
  for (const m of intervalData?.dotMarkers?.triggerBands ?? []) {
    if (!isTriggerBandsSignalType(m.signalType)) continue;
    const color = ST_TRIGGER_BANDS_DOT_COLORS[m.signalType];
    dots.push({ x: toDatePt(m.d), y: m.y, color, index: m.index });
  }
  return dots;
}
