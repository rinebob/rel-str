/**
 * Savant Trader Chart Indicators
 *
 * Public barrel for Savant Trader chart indicator utilities. Implementation lives in
 * the `chart-indicators/` directory; this file re-exports the stable public API
 * so callers do not need to know the internal module layout.
 */

export type { ChartScatterPoint, ChartExtras, ZoneMarkerVisibility } from './chart-indicators/base-indicators';
export type { ExtrasSignals } from './chart-indicators/extras-signals';
export {
  buildBaseIndicators,
  buildConfigForId,
  chartIntervalKey,
  addHtfZoneWindow,
  addSignalDots,
  addUptickDots,
  addSuppressedDots,
  addTriggerBandsDots,
  addChartExtras,
  zoneMarkerSets,
  ZONE_MARKER_VISIBILITIES,
  UptickDotColors,
} from './chart-indicators/base-indicators';

export {
  uptickDotsFromHistory,
  convertTrendStrengthDotMarkers,
  convertZoneDotMarkers,
  convertHtfWindowData,
  convertTriggerBandsDotMarkers,
  zoneMarkerVisibilityFromParams,
} from './chart-indicators/signal-marker-converters';

export {
  convertIntervalIndicators,
  injectCallableIndicatorData,
  injectTriggerBandsData,
} from './chart-indicators/indicator-converters';

export { bindTriggerBandsRequest } from './chart-indicators/trigger-bands-request';
export type { TriggerBandsRequestStore } from './chart-indicators/trigger-bands-request';

export { createExtrasSignals } from './chart-indicators/extras-signals';

export { ST_ZONE_WINDOW_MONTHLY_INDICATOR, ST_ZONE_WINDOW_WEEKLY_INDICATOR } from './chart-indicators/base-indicators';
export { ST_ZONE_V1_UPTICK_DOTS_INDICATOR, ST_ZONE_V2_UPTICK_DOTS_INDICATOR } from './chart-indicators/base-indicators';
