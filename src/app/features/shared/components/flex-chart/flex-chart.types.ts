/**
 * Flex Chart Types
 *
 * Type definitions for the flexible multi-pane chart component.
 */

import type { BarsInterval } from '../../../../core/models/partner.types';
import type { ChartAppearance } from '@flex-chart/theme';
import type { BandSeriesData } from './indicators/st-trend-bands.indicator';
import type { TriggerBandPoint } from './indicators/st-trigger-bands.indicator';
import type { EarningsMarkerInput } from './indicators/earnings-markers.indicator';

/** Price bar data point */
export interface PriceBar {
  date: string;
  x: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

/** Chart-level data interval: the data-source `BarsInterval` plus `'TWO_DAY'`,
 *  the client-side fold of daily bars (#1820). `TWO_DAY` has no backend or
 *  storage counterpart — 2D bars are computed in memory from daily bars.
 *  Payload stamps carry it so a 2D chart is never confused with a daily
 *  chart by hosts gating on `BarsInterval.DAILY`. */
export type FlexChartInterval = BarsInterval | 'TWO_DAY';

/** Chart dataset */
export interface FlexChartDataset {
  symbol: string;
  interval: FlexChartInterval;
  bars: PriceBar[];
}

/** Snapped-bar identity emitted by `barSnap` when `snapToBar` is on —
 *  the bar the cursor resolved to. `date` is the bar's own
 *  YYYY-MM-DD string (PriceBar.date), the key hosts match rows on. */
export interface FlexChartBarSnap {
  index: number;
  date: string;
  interval: FlexChartInterval;
}

/** Scatter-dot click emitted by `dotClick` — the Syncfusion rendered-series
 *  index + the point index into its `dataSource`, plus the bound datum.
 *  `datum` is untyped by design: whatever the indicator attached rides
 *  through (zone dots carry `d` + `signalType`, #1802), and the host
 *  decides which scatter families are clickable. */
export interface FlexChartDotClick {
  seriesIndex: number;
  pointIndex: number;
  datum: unknown;
  /** The emitting chart's data interval — hosts whose click targets are
   *  daily-grain (occurrence rows) gate on `BarsInterval.DAILY` since a
   *  W/M dot's bar date can't join a daily row. A `'TWO_DAY'` stamp marks
   *  a client-folded chart (2D bar dates are real trading days, but the
   *  emitted bar is a pair, not a daily row). Emission is gated on a
   *  live dataset, so this is always the real interval. */
  interval: FlexChartInterval;
  /** #1805 — whether Shift was held at mousedown. Syncfusion's
   *  `IMouseEventArgs` carries no modifiers, so the component snapshots
   *  the native event's `shiftKey` on mousedown (which always precedes
   *  `chartMouseClick`). Hosts use it for the second curation gesture:
   *  click = accept-toggle, Shift+click = reject-toggle. */
  shiftKey: boolean;
}

/** The imperative paging surface a host calls to move the X window
 *  (#1802). `FlexChartComponent` implements it; spec mocks declare it so
 *  a renamed/mistyped method can't hide behind `jest.fn()`. */
export interface FlexChartPager {
  /** Page the X window one screen in `direction` (+1 forward, -1 back). */
  page(direction: -1 | 1): void;
  /** Jump the X window to a data bound — `start` earliest, `end` latest. */
  jumpTo(edge: 'start' | 'end'): void;
  /** Center the X window on bar `index` — the go-to-date + row→chart nav
   *  primitive (#1805). Out-of-range indices clamp to the bounds. */
  goToIndex(index: number): void;
  /** Navigate to the bar dated `date` (YYYY-MM-DD) — a between-bars date
   *  resolves to the first later bar; off either end clamps to the
   *  bound bar (#1805). */
  goToDate(date: string): void;
}

/** X-window bounds for host paging controls (#1802) — emitted through
 *  `pagingStateChange` whenever the chart's axis state is recaptured,
 *  so buttons disable exactly when the window can't move that way.
 *  `interval` is the single key source for multi-chart hosts — the
 *  emitting chart stamps it so the host never maps a binding to an
 *  interval itself. */
export interface FlexChartPagingState {
  canBack: boolean;
  canForward: boolean;
  interval?: FlexChartInterval;
}

/** ST indicator type enum — single source of truth for all ST indicator type strings */
export enum StIndicator {
  TREND_BANDS      = 'st-trend-bands',
  TREND_STRENGTH   = 'st-trend-strength',
  ZONE             = 'st-zone',
  ZONE_MTF         = 'st-zone-mtf',
  ZONE_V2          = 'st-zone-v2',
  ZONE_WINDOW      = 'st-zone-window',
  SIGNAL_DOTS      = 'st-signal-dots',
  ZONE_UPTICK_DOTS      = 'st-zone-uptick-dots',
  ST_TRIGGER_BANDS = 'st-trigger-bands',
  ST_TRIGGER_BANDS_DOTS = 'st-trigger-bands-dots',
  TREND_BAND_WIDTH = 'st-trend-band-width',
  ST_STD_DEV_LINES = 'st-std-dev-lines',
  ST_ZIGZAG       = 'st-zigzag',
  ST_ANCHORED_VWAP = 'st-anchored-vwap',
  IV30_OVERLAY    = 'st-iv30-overlay',
}

/** Time-range presets offered by chart range pill groups. Numeric members
 *  are literal bar counts ('25'|'50'|'100'); the rest are calendar presets. */
export type ChartRange = '25' | '50' | '100' | '6m' | '1y' | '5y' | 'all';

/** Chart data interval enum — replaces 'daily' | 'weekly' | 'monthly' magic strings */
export enum ChartIntervalKey {
  DAILY   = 'daily',
  WEEKLY  = 'weekly',
  MONTHLY = 'monthly',
  /** Rolling 2-trading-day bars folded client-side from daily bars.
   *  No `BarsInterval`/backend counterpart — payloads stamp `'TWO_DAY'`
   *  (`FlexChartInterval`). Production promotion: #1089 / #1826. */
  TWO_DAY = 'two-day',
}

/** Indicator types supported */
export type IndicatorType =
  | StIndicator
  | 'sma'      // Simple Moving Average
  | 'ema'      // Exponential Moving Average
  | 'bollinger' // Bollinger Bands
  | 'rsi'      // Relative Strength Index
  | 'macd'     // MACD
  | 'adx'      // Average Directional Index
  | 'volume'   // Volume bars
  | 'custom';  // Custom indicator (data provided externally)

/** Pane assignment for indicators */
export type IndicatorPane = 'main' | 'overlay' | 'lower-1' | 'lower-2' | 'lower-3' | 'lower-4';

/** Series type for rendering */
export type SeriesType = 'line' | 'area' | 'column' | 'band' | 'candle' | 'scatter';

/** Individual indicator configuration */
export interface IndicatorConfig {
  /** Unique ID for this indicator instance */
  id: string;

  /** Indicator type */
  type: IndicatorType;

  /** Which pane to render in */
  pane: IndicatorPane;

  /** Series type for rendering */
  seriesType: SeriesType;

  /** Indicator parameters (period, etc.) */
  params: Record<string, number | string | boolean>;

  /** Visual styling options */
  options: {
    /** Display name in legend */
    name?: string;

    /** Primary color */
    color?: string;

    /** Secondary color (for bands, fills) */
    color2?: string;

    /** Line width */
    lineWidth?: number;

    /** Show filled area under line */
    fillArea?: boolean;

    /** Opacity for fills */
    opacity?: number;

    /** Dash array for dashed lines */
    dashArray?: string;

    /** Visibility toggle */
    visible?: boolean;

    /** Y-axis scale: 'fixed-0-100' for RSI-type, 'price' for overlays, 'fixed' for custom range, 'auto' for everything else */
    axisScale?: 'auto' | 'fixed-0-100' | 'price' | 'fixed';

    /** Custom axis min/max (used when axisScale is 'fixed') */
    axisMin?: number;
    axisMax?: number;

    /** Horizontal reference lines to draw on this indicator's pane */
    referenceLines?: { value: number; color: string; dashArray?: string; label?: string }[];

    /** Show histogram (MACD histogram = MACD line - signal line) */
    showHistogram?: boolean;

    /** Scatter marker glyph (Syncfusion MarkerShape — 'Circle' default;
     *  'Plus' used by the suppressed ghost series, #1680 — plus/cross
     *  glyphs are stroked with the series `[width]`/`lineWidth`). */
    markerShape?: string;

    /** Scatter marker size in px (#1805) — defaults to the template's
     *  per-pane constant (10 overlay / 4 lower). The accepted-dot
     *  backing ring uses a larger size drawn under the emitted dot. */
    markerSize?: number;
  };

  /** Pre-calculated indicator data (optional - if not provided, will be calculated from price bars) */
  data?: { x: Date; y: number; y2?: number; y2Color?: string; y3?: number; color?: string }[];

  /** Pre-calculated band candle data for indicators rendered as multiple bands (e.g. ST-Trend-Bands) */
  bandData?: BandSeriesData[];

  /** Callable Trigger Bands series for ST_TRIGGER_BANDS (the renderer colours it by state; no calculator exists) */
  triggerBandData?: TriggerBandPoint[];

  /** Externally-supplied `iv30` series for ST_IV30_OVERLAY (#1799) — date-keyed
   *  values on the dedicated left-side axis (raw IV decimals, never price-
   *  transformed); no calculator exists. */
  iv30Data?: { x: Date; y: number }[];

  /** Externally-supplied earnings marker inputs for ST_IV30_OVERLAY (#1800) —
   *  date + am/pm timing + finished tooltip label; bar resolution happens
   *  adapter-side by first-bar >=/> scan (`dateToIndex` is exact-match
   *  only and can't express next-trading-bar semantics). */
  earningsData?: EarningsMarkerInput[];
}

/** Pane configuration */
export interface PaneConfig {
  /** Pane ID (matches IndicatorPane) */
  id: IndicatorPane;

  /** Height ratio relative to total chart height */
  heightRatio: number;

  /** Y-axis configuration */
  yAxis: {
    /** Axis label */
    label?: string;

    /** Format string for values */
    format?: string;

    /** Min value (auto if not specified) */
    min?: number;

    /** Max value (auto if not specified) */
    max?: number;
  };
}

/** Complete chart configuration */
export interface FlexChartConfig {
  /** Array of indicators to display */
  indicators: IndicatorConfig[];

  /** Pane configurations (optional - defaults will be created based on indicators) */
  panes?: PaneConfig[];

  /** Show/hide crosshair */
  showCrosshair?: boolean;

  /** Show/hide zoom toolbar */
  showZoomToolbar?: boolean;

  /** Enable/disable scrollbar */
  enableScrollbar?: boolean;

  /** Bars visible in the initial X-axis window (despite the name's history,
   *  this is a bar count — 30 on a weekly chart = 30 weeks). Clamped to the
   *  loaded bar count at the point of use. */
  visibleBars?: number;

  /** Data interval hint for axis label formatting */
  interval?: ChartIntervalKey;

  /** Use logarithmic scale for the price Y-axis */
  logScale?: boolean;

  /** Enable Syncfusion series tooltips (off by default — most surfaces rely
   *  on the crosshair overlay instead) */
  showTooltips?: boolean;

  /** Chart appearance — selects the chrome/series palette. Defaults to
   *  'dark' (TradingView-style dark surface); 'light' preserves the
   *  pre-theme look. */
  appearance?: ChartAppearance;

  /** Main price pane's vertical share (percent). Defaults to 60; active
   *  lower panes split the remainder evenly. Clamped to
   *  [MAIN_PANE_PERCENT_MIN, MAIN_PANE_PERCENT_MAX] at the point of use. */
  mainPanePercent?: number;

  /** Dev-mode gate. When true, indicator configs whose type is in
   *  DEV_INDICATOR_TYPES render normally; when false/absent those configs are
   *  stripped in `effectiveConfig` before anything downstream sees them, so
   *  prod surfaces can't draw unfinished indicators even if handed one.
   *  Dev tools (the flex-chart sandbox) set this; prod callers leave it unset. */
  dev?: boolean;
}

/** Clamp bounds for `FlexChartConfig.mainPanePercent` — keeps every active
 *  row non-degenerate (main pane dominant, lower panes still visible). */
export const MAIN_PANE_PERCENT_MIN = 20;
export const MAIN_PANE_PERCENT_MAX = 95;
export const MAIN_PANE_PERCENT_DEFAULT = 60;

/** Computed indicator series - supports both Date (DateTime) and index (Category) x values */
export interface ComputedIndicatorSeries {
  id: string;
  config: IndicatorConfig;
  data: { x?: Date; index?: number; y: number; y2?: number; y2Color?: string; y3?: number; bandHigh?: number; bandLow?: number; up?: boolean; color?: string }[];
}

/** Parameter definition for indicator config dialogs */
export interface IndicatorParamDef {
  key: string;
  label: string;
  default: number | string | boolean;
  /** Min/max for numeric params (ignored for string/boolean) */
  min?: number;
  max?: number;
  /** For string params: list of allowed values for dropdown rendering */
  options?: string[];
  /**
   * Control kind for surfaces that render an editor per param (the sandbox's
   * params panel). Declared on the def so input type isn't guessed from the
   * key name. Unset ⇒ callers fall back to the plain control for the value's
   * JS type.
   */
  input?: 'number' | 'color' | 'date' | 'text' | 'radio';
}

/** Available indicator definition — each indicator type exports one of these */
export interface IndicatorOption {
  id: string;
  label: string;
  type: IndicatorType;
  defaultPane: IndicatorPane;
  axisScale?: 'auto' | 'fixed-0-100' | 'price' | 'fixed';
  params: IndicatorParamDef[];
  /** Default options applied when this indicator is added (referenceLines, histogram, etc.) */
  defaultOptions?: Partial<IndicatorConfig['options']>;
}

/** Indicator calculation function signature */
export type IndicatorCalculator = (
  bars: PriceBar[],
  params: Record<string, number | string | boolean>
) => { x: Date; y: number; y2?: number; y2Color?: string; y3?: number; bandHigh?: number; bandLow?: number; up?: boolean }[];
