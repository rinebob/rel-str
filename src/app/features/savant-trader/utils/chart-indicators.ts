/**
 * Savant Trader Chart Indicators
 *
 * Public barrel for Savant Trader chart indicator utilities. Implementation lives in
 * the `chart-indicators/` directory; this file re-exports the stable public API
 * so callers do not need to know the internal module layout.
 */

export type { ChartScatterPoint, ChartExtras, ZoneMarkerVisibility, DotDisposition } from './chart-indicators/base-indicators';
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
  dotDispositionKey,
  partitionByDisposition,
  ZONE_MARKER_VISIBILITIES,
  UptickDotColors,
  RESPONSE_INTERVAL_KEY,
} from './chart-indicators/base-indicators';

export {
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

export { iv30Points, buildIvOverlayConfig } from './chart-indicators/iv-overlay';
export { ST_IV30_OVERLAY_INDICATOR, IV30_AXIS_NAME } from './chart-indicators/iv-overlay';
export { earningsMarkerInputs, EARNINGS_AXIS_NAME } from './chart-indicators/iv-overlay';

export { createExtrasSignals } from './chart-indicators/extras-signals';

export { ST_ZONE_WINDOW_MONTHLY_INDICATOR, ST_ZONE_WINDOW_WEEKLY_INDICATOR } from './chart-indicators/base-indicators';
export { ST_ZONE_V1_UPTICK_DOTS_INDICATOR, ST_ZONE_V2_UPTICK_DOTS_INDICATOR } from './chart-indicators/base-indicators';
