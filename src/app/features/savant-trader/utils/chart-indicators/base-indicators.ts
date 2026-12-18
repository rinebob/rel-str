/**
 * Savant Trader Chart Indicators — Base configuration and attachment helpers
 *
 * Builds the base ST indicator configurations used by the signal detail
 * and quick-charts panels, plus the helpers that attach HTF zone windows,
 * signal dots, and ST Trend Rider dots to an existing indicator list.
 */
import type { FlexChartInterval, IndicatorConfig, IndicatorOption } from '../../../../features/shared/components/flex-chart/flex-chart.types';
import { ChartIntervalKey, StIndicator } from '../../../../features/shared/components/flex-chart/flex-chart.types';
import { buildIvOverlayConfig } from './iv-overlay';
import type { EarningsMarkerInput } from '../../../../features/shared/components/flex-chart/indicators/earnings-markers.indicator';
import { BarsInterval } from '../../../../core/models/partner.types';
import { ST_INDICATOR_OPTIONS, buildDefaultConfig } from '../../../../features/shared/components/flex-chart/indicators/indicator-registry';
import { ST_SIGNAL_DOTS_INDICATOR } from '../../../../features/shared/components/flex-chart/indicators/st-signal-dots.indicator';
import { ST_TRIGGER_BANDS_DOTS_INDICATOR } from '../../../../features/shared/components/flex-chart/indicators/st-trigger-bands.indicator';
import { ST_ZONE_V1_UPTICK_DOTS_INDICATOR, ST_ZONE_V2_UPTICK_DOTS_INDICATOR } from '../../../../features/shared/components/flex-chart/indicators/st-trend-rider-dots.indicator';
import type { ZoneMarkerVisibility } from '../../../../features/shared/components/flex-chart/indicators/st-trend-rider-dots.indicator';
import { ST_ZONE_WINDOW_MONTHLY_INDICATOR, ST_ZONE_WINDOW_WEEKLY_INDICATOR } from '../../../../features/shared/components/flex-chart/indicators/st-zone-window.indicator';
import {
  ST_ACCEPTED_DOT_COLOR,
  ST_ACCEPTED_DOT_MARKER_SHAPE,
  ST_ACCEPTED_DOT_SIZE,
  ST_REJECTED_DOT_COLOR,
  ST_REJECTED_DOT_MARKER_SHAPE,
  ST_SUPPRESSED_DOT_COLORS,
  ST_SUPPRESSED_DOT_MARKER_SHAPE,
  ST_UPTICK_DOT_COLORS,
} from '@flex-chart/indicator-visuals';
import type { SymbolIndicatorSeriesResponse } from '../../common/indicator.types';

/** #1827 — FE `ChartIntervalKey` spellings vs the callable's `intervals`
 *  block keys. Identical for D/W/M; the fold's FE key 'two-day' maps to
 *  BE's camelCase 'twoDay'. Every `response.intervals` read goes through
 *  this so 'two-day' never silently resolves undefined. */
export const RESPONSE_INTERVAL_KEY: Record<ChartIntervalKey, keyof SymbolIndicatorSeriesResponse['intervals']> = {
  [ChartIntervalKey.DAILY]: 'daily',
  [ChartIntervalKey.WEEKLY]: 'weekly',
  [ChartIntervalKey.MONTHLY]: 'monthly',
  [ChartIntervalKey.TWO_DAY]: 'twoDay',
};

/** Single scatter/dot point used for signal dots, uptick dots, and HTF window markers. */
export type ChartScatterPoint = { x: Date; y: number; color?: string; index?: number;
  /** #1802 — source marker identity carried by zone-dot families so a
   *  dot click resolves its occurrence without re-joining series config:
   *  `stSignalOccurrenceId(symbol, d, signalType)`. Absent on families
   *  that aren't tradable candidates (trend-strength, trigger bands,
   *  HTF windows) — the absence IS the no-op signal. */
  d?: string; signalType?: string };

export type { ZoneMarkerVisibility };
export { ZONE_MARKER_VISIBILITIES } from '../../../../features/shared/components/flex-chart/indicators/st-trend-rider-dots.indicator';

/** Which marker sets a visibility state requests — `addChartExtras` ANDs
 *  each flag into the extras population so 'suppressed' also withholds the
 *  solid series (not just adds ghosts on top). */
export function zoneMarkerSets(vis: ZoneMarkerVisibility): { emitted: boolean; suppressed: boolean } {
  return { emitted: vis !== 'suppressed', suppressed: vis !== 'emitted' };
}

/** Maps a prod chart interval (`FlexChartInterval` — D/W/M plus the
 *  client-folded 'TWO_DAY', #1826) to its `ChartIntervalKey` — used wherever
 *  the two keys must be bridged (config building, indicator scope lookups). */
export function chartIntervalKey(interval: FlexChartInterval): ChartIntervalKey {
  return interval === 'TWO_DAY'
    ? ChartIntervalKey.TWO_DAY
    : interval === BarsInterval.WEEKLY
      ? ChartIntervalKey.WEEKLY
      : interval === BarsInterval.MONTHLY
        ? ChartIntervalKey.MONTHLY
        : ChartIntervalKey.DAILY;
}

/** Indicator-menu badge text for a prod chart interval — 'D'/'2D'/'W'/'M'.
 *  Shared so both toolbar surfaces render identical badges (#1826). */
export function intervalBadge(interval: FlexChartInterval): string {
  return interval === 'TWO_DAY'
    ? '2D'
    : interval === BarsInterval.WEEKLY
      ? 'W'
      : interval === BarsInterval.MONTHLY
        ? 'M'
        : 'D';
}

// ---------------------------------------------------------------------------
// Base configuration
// ---------------------------------------------------------------------------

/** Indicator IDs shown by default for each interval. */
const INDICATORS_BY_INTERVAL: Record<ChartIntervalKey, StIndicator[]> = {
  [ChartIntervalKey.DAILY]:   [StIndicator.TREND_BANDS, StIndicator.TREND_STRENGTH, StIndicator.ZONE, StIndicator.ZONE_V2],
  [ChartIntervalKey.WEEKLY]:  [StIndicator.TREND_BANDS, StIndicator.TREND_STRENGTH, StIndicator.ZONE, StIndicator.ZONE_V2],
  [ChartIntervalKey.MONTHLY]: [StIndicator.TREND_BANDS, StIndicator.TREND_STRENGTH, StIndicator.ZONE, StIndicator.ZONE_V2],
  // Selectable in prod since #1826 — the base ST set only; dots/extras
  // land when #1827 wires the 2D data path.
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

/** #1805 — a dot's curation disposition, joined from the review pane's
 *  occurrences by the same `d`/`signalType` identity #1802 stamps on
 *  zone-dot families. `accepted` = a PaperTrade claims the occurrence;
 *  `rejected` = a persisted signal-rejection record exists. */
export type DotDisposition = 'accepted' | 'rejected';

/** #1805 — the disposition map's key format, `${d}|${signalType}` (the
 *  same identity fields each zone dot carries). One home — the page's
 *  `dotDispositions` computed and `partitionByDisposition` both build
 *  it; a drift between the two sites would silently mis-render dots
 *  (a rejected dot stays emitted, no error). NOTE: a third encoding of
 *  occurrence identity beside `signalDedupeKey` (`{SYM}_{type}_{date}`)
 *  and `stSignalOccurrenceId` (`{SYM}_{date}_{type}`) — this one is
 *  dot-scoped, deliberately symbol-less (the pane is per-symbol). */
export function dotDispositionKey(d: string, signalType: string): string {
  return `${d}|${signalType}`;
}

/** Partition an emitted dot set by curation disposition (#1805) —
 *  accepted and undecided dots stay in the emitted series (accepted
 *  also populate the backing-ring sibling); rejected dots are pulled
 *  out entirely and render as the cross ghost. Points without
 *  `d`/`signalType` are always undecided — the key can't form. */
export function partitionByDisposition(
  data: ChartScatterPoint[],
  dispositions: ReadonlyMap<string, DotDisposition> | undefined,
): { emitted: ChartScatterPoint[]; accepted: ChartScatterPoint[]; rejected: ChartScatterPoint[] } {
  const emitted: ChartScatterPoint[] = [];
  const accepted: ChartScatterPoint[] = [];
  const rejected: ChartScatterPoint[] = [];
  for (const p of data) {
    const d = p.d && p.signalType ? dispositions?.get(dotDispositionKey(p.d, p.signalType)) : undefined;
    if (d === 'rejected') {
      rejected.push(p);
    } else {
      emitted.push(p);
      if (d === 'accepted') accepted.push(p);
    }
  }
  return { emitted, accepted, rejected };
}

/** #1805 — backing ring for accepted dots: a larger Circle sibling in
 *  one accent hue added BEFORE the emitted series so the real dot
 *  renders on top (reads as a halo). */
export function addAcceptedDots(
  indicators: IndicatorConfig[],
  option: IndicatorOption,
  data: ChartScatterPoint[],
): IndicatorConfig[] {
  if (data.length === 0) return indicators;
  const cfg = buildDefaultConfig(option);
  cfg.id = `${cfg.id}-accepted`;
  cfg.options = {
    ...cfg.options,
    name: `${option.defaultOptions?.name ?? option.label} (accepted)`,
    markerShape: ST_ACCEPTED_DOT_MARKER_SHAPE,
    markerSize: ST_ACCEPTED_DOT_SIZE,
  };
  cfg.pane = 'overlay';
  // The scatter template uses pointColorMapping — the accent rides on
  // each point, not options.color.
  cfg.data = data.map(p => ({ ...p, color: ST_ACCEPTED_DOT_COLOR }));
  return [...indicators.filter(i => i.id !== cfg.id), cfg];
}

/** #1805 — rejected dots leave the emitted series and render as 'X'
 *  ghosts, the same sibling treatment as IBS-suppressed (#1680). One
 *  neutral grey — a family hue would read as a live signal. Both the
 *  emitted and suppressed streams feed the same sibling id, so unlike
 *  the other builders this one MERGES into an existing config rather
 *  than replacing it — a suppressed-stream call after the emitted-
 *  stream call must not drop the emitted ghosts. */
export function addRejectedDots(
  indicators: IndicatorConfig[],
  option: IndicatorOption,
  data: ChartScatterPoint[],
): IndicatorConfig[] {
  if (data.length === 0) return indicators;
  const cfg = buildDefaultConfig(option);
  cfg.id = `${cfg.id}-rejected`;
  const pts = data.map(p => ({ ...p, color: ST_REJECTED_DOT_COLOR }));
  const existing = indicators.find(i => i.id === cfg.id);
  if (existing) {
    const merged = { ...existing, data: [...(existing.data ?? []), ...pts] };
    return indicators.map(i => (i.id === cfg.id ? merged : i));
  }
  cfg.options = {
    ...cfg.options,
    name: `${option.defaultOptions?.name ?? option.label} (rejected)`,
    markerShape: ST_REJECTED_DOT_MARKER_SHAPE,
    lineWidth: 3,
  };
  cfg.pane = 'overlay';
  // Same pointColorMapping seam as accepted/suppressed — the grey rides
  // on each point, not options.color.
  cfg.data = pts;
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


/** Add the externally-fed iv30 overlay (#1799), returning a new indicator
 *  list. Upserts by id. The points are date-keyed `{x, y}` — the adapter's
 *  `ivOverlaySeries` joins them to the bar index and renders null gaps on
 *  the dedicated left-side axis (opposed to the right-side price axis). */
export function addIvOverlay(
  indicators: IndicatorConfig[],
  points: { x: Date; y: number }[],
  earnings: EarningsMarkerInput[] = [],
): IndicatorConfig[] {
  if (points.length === 0 && earnings.length === 0) return indicators;
  const cfg = buildIvOverlayConfig(points, earnings);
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
  /** #1726 — merged-family sets (uptick + zero-cross), matching BE
   *  `dotMarkers.zoneV*`; the `uptick` name predates zero-cross. */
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
  /** #1799 — date-keyed `iv30` points for the left-axis price-pane overlay.
   *  Only the daily interval offers the option; the store's session cache
   *  means passing points never refetches. */
  ivOverlay?: { x: Date; y: number }[];
  /** #1800 — earnings marker inputs (date + am/pm + finished tooltip
   *  label); resolved adapter-side onto the hidden bottom-edge axis.
   *  Rides the same overlay config — markers mount as soon as they
   *  arrive even while the iv30 line is still loading. */
  ivEarnings?: EarningsMarkerInput[];
  /** #1805 — curation dispositions keyed `${d}|${signalType}` (the same
   *  identity fields each dot carries). Accepted dots stay emitted and
   *  gain a backing-ring sibling; rejected dots leave the emitted series
   *  and render as cross ghosts. Absent/empty → no partition (all dots
   *  undecided — quick-charts and non-review surfaces pass nothing). */
  dotDispositions?: ReadonlyMap<string, DotDisposition>;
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
    const p = partitionByDisposition(extras.uptickDotsV1, extras.dotDispositions);
    // Ring renders UNDER the emitted dot — the accepted sibling must
    // precede the emitted series in the config list (Syncfusion draws
    // in declaration order).
    result = addAcceptedDots(result, ST_ZONE_V1_UPTICK_DOTS_INDICATOR, p.accepted);
    result = addUptickDots(result, ST_ZONE_V1_UPTICK_DOTS_INDICATOR, p.emitted);
    result = addRejectedDots(result, ST_ZONE_V1_UPTICK_DOTS_INDICATOR, p.rejected);
  }
  if (extras.uptickDotsV2 && v2Sets.emitted) {
    const p = partitionByDisposition(extras.uptickDotsV2, extras.dotDispositions);
    result = addAcceptedDots(result, ST_ZONE_V2_UPTICK_DOTS_INDICATOR, p.accepted);
    result = addUptickDots(result, ST_ZONE_V2_UPTICK_DOTS_INDICATOR, p.emitted);
    result = addRejectedDots(result, ST_ZONE_V2_UPTICK_DOTS_INDICATOR, p.rejected);
  }
  if (extras.uptickDotsV1Suppressed && v1Sets.suppressed) {
    // Suppressed rows can be rejected too — partition so the rejected
    // ghost is the 'X' cross, not the suppressed 'Plus' (one visual for
    // "ruled out" whichever stream it came from).
    const p = partitionByDisposition(extras.uptickDotsV1Suppressed, extras.dotDispositions);
    result = addSuppressedDots(result, ST_ZONE_V1_UPTICK_DOTS_INDICATOR, p.emitted);
    result = addRejectedDots(result, ST_ZONE_V1_UPTICK_DOTS_INDICATOR, p.rejected);
  }
  if (extras.uptickDotsV2Suppressed && v2Sets.suppressed) {
    const p = partitionByDisposition(extras.uptickDotsV2Suppressed, extras.dotDispositions);
    result = addSuppressedDots(result, ST_ZONE_V2_UPTICK_DOTS_INDICATOR, p.emitted);
    result = addRejectedDots(result, ST_ZONE_V2_UPTICK_DOTS_INDICATOR, p.rejected);
  }
  if (extras.triggerBandsDots) {
    result = addTriggerBandsDots(result, extras.triggerBandsDots);
  }
  if (extras.ivOverlay || extras.ivEarnings) {
    result = addIvOverlay(result, extras.ivOverlay ?? [], extras.ivEarnings);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Convenience option references
// ---------------------------------------------------------------------------

export { ST_ZONE_WINDOW_MONTHLY_INDICATOR, ST_ZONE_WINDOW_WEEKLY_INDICATOR };
export { ST_ZONE_V1_UPTICK_DOTS_INDICATOR, ST_ZONE_V2_UPTICK_DOTS_INDICATOR };
