/**
 * Savant Trader Chart Indicators — Base configuration and attachment helpers
 *
 * Builds the base ST indicator configurations used by the signal detail
 * and quick-charts panels, plus the helpers that attach HTF zone windows,
 * signal dots, and ST Trend Rider dots to an existing indicator list.
 */
import type { IndicatorConfig, IndicatorOption } from '../../../../features/shared/components/flex-chart/flex-chart.types';
import { ChartIntervalKey, StIndicator } from '../../../../features/shared/components/flex-chart/flex-chart.types';
import { BarsInterval } from '../../../../core/models/partner.types';
import { ST_INDICATOR_OPTIONS, buildDefaultConfig } from '../../../../features/shared/components/flex-chart/indicators/indicator-registry';
import { ST_SIGNAL_DOTS_INDICATOR } from '../../../../features/shared/components/flex-chart/indicators/st-signal-dots.indicator';
import { ST_TRIGGER_BANDS_DOTS_INDICATOR } from '../../../../features/shared/components/flex-chart/indicators/st-trigger-bands.indicator';
import { ST_ZONE_V1_UPTICK_DOTS_INDICATOR, ST_ZONE_V2_UPTICK_DOTS_INDICATOR } from '../../../../features/shared/components/flex-chart/indicators/st-trend-rider-dots.indicator';
import type { ZoneMarkerVisibility } from '../../../../features/shared/components/flex-chart/indicators/st-trend-rider-dots.indicator';
import { ST_ZONE_WINDOW_MONTHLY_INDICATOR, ST_ZONE_WINDOW_WEEKLY_INDICATOR } from '../../../../features/shared/components/flex-chart/indicators/st-zone-window.indicator';
import { ST_SUPPRESSED_DOT_COLORS, ST_SUPPRESSED_DOT_MARKER_SHAPE, ST_UPTICK_DOT_COLORS } from '@flex-chart/indicator-visuals';

/** Single scatter/dot point used for signal dots, uptick dots, and HTF window markers. */
export type ChartScatterPoint = { x: Date; y: number; color?: string; index?: number };

export type { ZoneMarkerVisibility };
export { ZONE_MARKER_VISIBILITIES } from '../../../../features/shared/components/flex-chart/indicators/st-trend-rider-dots.indicator';

/** Which marker sets a visibility state requests — `addChartExtras` ANDs
 *  each flag into the extras population so 'suppressed' also withholds the
 *  solid series (not just adds ghosts on top). */
export function zoneMarkerSets(vis: ZoneMarkerVisibility): { emitted: boolean; suppressed: boolean } {
  return { emitted: vis !== 'suppressed', suppressed: vis !== 'emitted' };
}

/** Maps a `BarsInterval` to its corresponding `ChartIntervalKey` enum value —
 *  used wherever the two enums must be bridged (config building, indicator
 *  scope lookups). BarsInterval is D/W/M-only here; anything else falls
 *  through to DAILY. */
export function chartIntervalKey(interval: BarsInterval): ChartIntervalKey {
  return interval === BarsInterval.WEEKLY
    ? ChartIntervalKey.WEEKLY
    : interval === BarsInterval.MONTHLY
      ? ChartIntervalKey.MONTHLY
      : ChartIntervalKey.DAILY;
}

// ---------------------------------------------------------------------------
// Base configuration
// ---------------------------------------------------------------------------

/** Indicator IDs shown by default for each interval. */
const INDICATORS_BY_INTERVAL: Record<ChartIntervalKey, StIndicator[]> = {
  [ChartIntervalKey.DAILY]:   [StIndicator.TREND_BANDS, StIndicator.TREND_STRENGTH, StIndicator.ZONE, StIndicator.ZONE_V2],
  [ChartIntervalKey.WEEKLY]:  [StIndicator.TREND_BANDS, StIndicator.TREND_STRENGTH, StIndicator.ZONE, StIndicator.ZONE_V2],
  [ChartIntervalKey.MONTHLY]: [StIndicator.TREND_BANDS, StIndicator.TREND_STRENGTH, StIndicator.ZONE, StIndicator.ZONE_V2],
  // 2D is a sandbox-eval interval — client-computable indicators only (no
  // backend-fed extras exist for it).
  [ChartIntervalKey.TWO_DAY]: [StIndicator.TREND_BANDS, StIndicator.TREND_STRENGTH, StIndicator.ZONE, StIndicator.ZONE_V2],
};

/** Pre-built base IndicatorConfig map with pane assignments and display names. */
const BASE_CONFIGS = new Map<string, IndicatorConfig>(
  (() => {
    const m: [string, IndicatorConfig][] = [];
    // Trigger Bands is in ST_INDICATOR_OPTIONS (promoted in #932) but stays
    // out of INDICATORS_BY_INTERVAL — resolvable by id for opt-in selection,
    // never auto-loaded on a default chart.
    for (const opt of ST_INDICATOR_OPTIONS) {
      const cfg = buildDefaultConfig(opt);
      // Pane slots come from each indicator's defaultPane (canonical layout:
      // lower-1 trend strength + dots, lower-2 zone V1, lower-3 zone V2 +
      // HTF windows, lower-4 band width). Only display names are overridden here.
      if (opt.id === StIndicator.ZONE) {
        cfg.options = { ...cfg.options, name: 'ST-ZONE V1' };
      }
      if (opt.id === StIndicator.ZONE_V2) {
        cfg.options = { ...cfg.options, name: 'ST-ZONE V2' };
      }
      m.push([opt.id, cfg]);
    }
    return m;
  })()
);

// ---------------------------------------------------------------------------
// Colors
// ---------------------------------------------------------------------------

export const UptickDotColors = ST_UPTICK_DOT_COLORS;

// ---------------------------------------------------------------------------
// Public builder API
// ---------------------------------------------------------------------------

/** Build the base indicator list for an interval (D/W/M). */
export function buildBaseIndicators(interval: ChartIntervalKey): IndicatorConfig[] {
  return INDICATORS_BY_INTERVAL[interval]
    .map(id => BASE_CONFIGS.get(id))
    .filter((cfg): cfg is IndicatorConfig => cfg !== undefined);
}

/** Build a config for any registered indicator by its ID, or undefined if not registered. */
export function buildConfigForId(id: string): IndicatorConfig | undefined {
  const cfg = BASE_CONFIGS.get(id);
  return cfg ? { ...cfg } : undefined;
}

/** Add a zone-window indicator, returning a new indicator list.
 *  Upserts by id — a same-id placeholder selected in the indicator menu
 *  is replaced rather than duplicated (duplicate ids break @for track). */
export function addHtfZoneWindow(
  indicators: IndicatorConfig[],
  option: IndicatorOption,
  data: ChartScatterPoint[],
): IndicatorConfig[] {
  if (data.length === 0) return indicators;
  const cfg = buildDefaultConfig(option);
  cfg.pane = option.defaultPane ?? 'lower-3';
  cfg.data = data;
  return [...indicators.filter(i => i.id !== cfg.id), cfg];
}

/** Add signal dots, returning a new indicator list. Upserts by id. */
export function addSignalDots(
  indicators: IndicatorConfig[],
  data: ChartScatterPoint[],
): IndicatorConfig[] {
  if (data.length === 0) return indicators;
  const cfg = buildDefaultConfig(ST_SIGNAL_DOTS_INDICATOR);
  cfg.pane = 'lower-1';
  cfg.data = data;
  return [...indicators.filter(i => i.id !== cfg.id), cfg];
}

/** Add ST Trend Rider dots, returning a new indicator list. Upserts by id. */
export function addUptickDots(
  indicators: IndicatorConfig[],
  option: IndicatorOption,
  data: ChartScatterPoint[],
): IndicatorConfig[] {
  if (data.length === 0) return indicators;
  const cfg = buildDefaultConfig(option);
  cfg.pane = 'overlay';
  cfg.data = data;
  return [...indicators.filter(i => i.id !== cfg.id), cfg];
}

/** Add IBS-suppressed Trend Rider dots as a parallel ghost series
 *  (#1679/#1680). Suppressed points keep their candidate's placement +
 *  a brightened family hue — the distinction is the marker glyph
 *  (`markerShape: 'Plus'` at a heavier `lineWidth` — Syncfusion strokes
 *  Plus/Cross glyphs with series.width; QA #1770 found the
 *  alpha-dimmed variant illegible and the identity-hue cross still
 *  too dim). Distinct id (`${option.id}-suppressed`) keeps
 *  it a sibling, never a merge, of the emitted series. */
export function addSuppressedDots(
  indicators: IndicatorConfig[],
  option: IndicatorOption,
  data: ChartScatterPoint[],
): IndicatorConfig[] {
  if (data.length === 0) return indicators;
  const cfg = buildDefaultConfig(option);
  cfg.id = `${cfg.id}-suppressed`;
  cfg.options = {
    ...cfg.options,
    name: `${option.defaultOptions?.name ?? option.label} (suppressed)`,
    markerShape: ST_SUPPRESSED_DOT_MARKER_SHAPE,
    lineWidth: 3,
  };
  cfg.pane = 'overlay';
  cfg.data = data.map(p => ({ ...p, color: ST_SUPPRESSED_DOT_COLORS[p.color ?? ''] ?? p.color }));
  return [...indicators.filter(i => i.id !== cfg.id), cfg];
}

/** The symbol-review occurrence overlay's indicator id (#1655) — a
 *  sibling of the uptick-dots family (same scatter type, own id so it
 *  upserts independently of any selected dots series). */
export const REVIEW_OCCURRENCE_DOTS_ID = 'st-review-occurrence-dots';

/** Add the symbol-review occurrence dots, returning a new indicator list.
 *  Not a menu-selectable extra — the host page feeds points directly, so
 *  this builder is invoked by input rather than by ChartExtras. Upserts by
 *  id (same `addSuppressedDots` pattern — distinct id, shared scatter type). */
export function addReviewMarkers(
  indicators: IndicatorConfig[],
  data: ChartScatterPoint[],
): IndicatorConfig[] {
  if (data.length === 0) return indicators;
  const cfg = buildDefaultConfig(ST_ZONE_V1_UPTICK_DOTS_INDICATOR);
  cfg.id = REVIEW_OCCURRENCE_DOTS_ID;
  cfg.options = { ...cfg.options, name: 'Review signals' };
  cfg.pane = 'overlay';
  cfg.data = data;
  return [...indicators.filter(i => i.id !== cfg.id), cfg];
}

/** Add the Trigger Bands pullback/breakout dots, returning a new indicator list. Upserts by id. */
export function addTriggerBandsDots(
  indicators: IndicatorConfig[],
  data: ChartScatterPoint[],
): IndicatorConfig[] {
  if (data.length === 0) return indicators;
  const cfg = buildDefaultConfig(ST_TRIGGER_BANDS_DOTS_INDICATOR);
  cfg.pane = 'overlay';
  cfg.data = data;
  return [...indicators.filter(i => i.id !== cfg.id), cfg];
}

/** Bundle of optional Savant Trader extras to attach to a base indicator list. */
export interface ChartExtras {
  htfWindow?: { option: IndicatorOption; data: ChartScatterPoint[] };
  signalDots?: ChartScatterPoint[];
  uptickDotsV1?: ChartScatterPoint[];
  uptickDotsV2?: ChartScatterPoint[];
  /** #1679 — IBS-suppressed candidates per version; rendered as ghosts
   *  when the consumer's zone-marker visibility state admits them. */
  uptickDotsV1Suppressed?: ChartScatterPoint[];
  uptickDotsV2Suppressed?: ChartScatterPoint[];
  /** #1680 — which zone-marker sets render. Prod surfaces pass one shared
   *  state (the toolbar selector); the sandbox can pass per-version states
   *  (its `markerVisibility` param is per-option). Defaults to 'emitted'. */
  zoneVisibility?: ZoneMarkerVisibility | { v1: ZoneMarkerVisibility; v2: ZoneMarkerVisibility };
  triggerBandsDots?: ChartScatterPoint[];
}

/** Conditionally add HTF windows, signal dots, uptick dots, and their
 *  IBS-suppressed ghost siblings, returning a new indicator list. */
export function addChartExtras(
  indicators: IndicatorConfig[],
  extras: ChartExtras,
): IndicatorConfig[] {
  const vis = extras.zoneVisibility ?? 'emitted';
  const v1Sets = zoneMarkerSets(typeof vis === 'string' ? vis : vis.v1);
  const v2Sets = zoneMarkerSets(typeof vis === 'string' ? vis : vis.v2);
  let result = indicators;
  if (extras.htfWindow) {
    result = addHtfZoneWindow(result, extras.htfWindow.option, extras.htfWindow.data);
  }
  if (extras.signalDots) {
    result = addSignalDots(result, extras.signalDots);
  }
  if (extras.uptickDotsV1 && v1Sets.emitted) {
    result = addUptickDots(result, ST_ZONE_V1_UPTICK_DOTS_INDICATOR, extras.uptickDotsV1);
  }
  if (extras.uptickDotsV2 && v2Sets.emitted) {
    result = addUptickDots(result, ST_ZONE_V2_UPTICK_DOTS_INDICATOR, extras.uptickDotsV2);
  }
  if (extras.uptickDotsV1Suppressed && v1Sets.suppressed) {
    result = addSuppressedDots(result, ST_ZONE_V1_UPTICK_DOTS_INDICATOR, extras.uptickDotsV1Suppressed);
  }
  if (extras.uptickDotsV2Suppressed && v2Sets.suppressed) {
    result = addSuppressedDots(result, ST_ZONE_V2_UPTICK_DOTS_INDICATOR, extras.uptickDotsV2Suppressed);
  }
  if (extras.triggerBandsDots) {
    result = addTriggerBandsDots(result, extras.triggerBandsDots);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Convenience option references
// ---------------------------------------------------------------------------

export { ST_ZONE_WINDOW_MONTHLY_INDICATOR, ST_ZONE_WINDOW_WEEKLY_INDICATOR };
export { ST_ZONE_V1_UPTICK_DOTS_INDICATOR, ST_ZONE_V2_UPTICK_DOTS_INDICATOR };
