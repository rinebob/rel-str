import { Injectable, Signal, computed, signal, untracked } from '@angular/core';
import type {
  FlexChartConfig,
  FlexChartDataset,
  ComputedIndicatorSeries,
  IndicatorPane,
  IndicatorType,
} from '../flex-chart.types';
import {
  StIndicator,
  MAIN_PANE_PERCENT_DEFAULT,
  MAIN_PANE_PERCENT_MAX,
  MAIN_PANE_PERCENT_MIN,
} from '../flex-chart.types';
import { resolveChartPalette } from '@flex-chart/theme';
import { computeIndicators, groupIndicatorsByPane } from '../flex-chart-calculations';
import { computeAllBands, type BandSeriesData, type BandDataPoint } from '../indicators/st-trend-bands.indicator';
import { computeStdDevLinesSeries, type StdDevLineSeriesData } from '../indicators/st-std-dev-lines.indicator';
import { computeZigZagSeries, type ZigZagChartSeries } from '../indicators/st-zigzag.indicator';
import { computeAnchoredVwapSeries, type AnchoredVwapLineSeries } from '../indicators/st-anchored-vwap.indicator';
import { computeTriggerBandLines, type TriggerBandLine } from '../indicators/st-trigger-bands.indicator';
import {
  buildIvOverlayPoints,
  IV30_AXIS_DESCRIPTOR,
  type IvOverlayPoint,
} from '../indicators/iv30-overlay.indicator';
import {
  EARNINGS_AXIS_DESCRIPTOR,
  resolveEarningsMarkers,
  type EarningsMarkerPoint,
} from '../indicators/earnings-markers.indicator';
import { toLogAxis } from '@flex-chart/scale-math';
import type { ChartYAxisViewport } from '../store/chart-viewport.store';

/** Indicator types whose series are emitted by bespoke adapter computeds
 *  (trend bands, std-dev lines, zigzag, anchored VWAP, trigger bands, IV30
 *  overlay) rather
 *  than the generic `series.data` pipe. The template excludes these from the
 *  generic main-pane line loop so they are not double-drawn. */
export const BESPOKE_MAIN_PANE_INDICATORS: ReadonlySet<IndicatorType> = new Set<IndicatorType>([
  StIndicator.TREND_BANDS,
  StIndicator.ST_STD_DEV_LINES,
  StIndicator.ST_ZIGZAG,
  StIndicator.ST_ANCHORED_VWAP,
  StIndicator.ST_TRIGGER_BANDS,
  StIndicator.IV30_OVERLAY,
]);

export interface LowerPaneView {
  /** The pane slot ID (e.g. 'lower-1'). */
  id: IndicatorPane;
  /** Syncfusion Y-axis name bound to this pane (e.g. 'lowerYAxis1'). */
  axisName: string;
  /** Computed series assigned to this pane. Empty when the pane is inactive. */
  series: ComputedIndicatorSeries[];
  /** True when any series uses `axisScale: 'fixed-0-100'` — forces Y min=0, max=100. */
  useFixedScale: boolean;
  /** Fixed Y-axis minimum from the first series with `axisScale: 'fixed'`; undefined otherwise. */
  axisMin: number | undefined;
  /** Fixed Y-axis maximum from the first series with `axisScale: 'fixed'`; undefined otherwise. */
  axisMax: number | undefined;
}

export interface ChartAxisView {
  /** Syncfusion axis name — must match the `yAxisName` on each series assigned to this pane. */
  name: string;
  /** Always 'Double' — all lower-pane indicators use numeric Y values. */
  valueType: 'Double';
  /** Lower axes render on the right (true); the main-pane IV axis takes the
   *  default left side (false) — the price axis already owns the right. */
  opposedPosition: boolean;
  /** Row index into `chartRows`; 0–3 for lower panes (same order as
   *  LOWER_PANE_SLOTS), 4 = the main row (the IV axis lives there). */
  rowIndex: number;
  /** Y-axis minimum. Undefined lets Syncfusion auto-range; set for fixed-scale indicators. */
  minimum: number | undefined;
  /** Y-axis maximum. Undefined lets Syncfusion auto-range; set for fixed-scale indicators. */
  maximum: number | undefined;
  /** Fully hides the axis (no chrome, no gutter) while keeping it declared —
   *  the axes array stays structurally fixed so toggles never force a
   *  Syncfusion reinit. Always true for lower panes (they hide via chrome). */
  visible: boolean;
  /** Label format string; empty string hides labels on inactive (empty) panes. */
  labelFormat: string;
  /** Axis label text color — from the active chart palette. */
  labelStyle: { color: string };
  /** Grid line style — hidden (width 0) on inactive panes. */
  majorGridLines: { width: number; color: string };
  /** Axis border line style — hidden (width 0) on inactive panes. */
  lineStyle: { width: number; color: string };
  /** Crosshair tooltip disabled on all lower axes — crosshair is price-axis only. */
  crosshairTooltip: { enable: boolean };
  /** No range padding — indicators define their own meaningful Y extents. */
  rangePadding: 'None';
  /** Vertical insets (px) inside the pane's row so dots/lines don't rest on
   *  the pane divider borders. */
  plotOffsetTop: number;
  plotOffsetBottom: number;
  stripLines: {
    start: number;
    size: number;
    sizeType: 'Pixel';
    color: string;
    dashArray: string;
    visible: boolean;
    opacity: number;
    zIndex: 'Over';
    text: string;
    textStyle: { color: string; size: string };
    horizontalAlignment: 'End';
    verticalAlignment: 'Middle';
  }[];
}

/**
 * Transforms `FlexChartDataset` into chart-ready series, panes, axes, and row
 * definitions. Keeps all X-axis index mapping in one place so the shell
 * component does not own data-transformation logic.
 */
@Injectable()
export class ChartDataAdapter {
  /** References to the component's input signals. Defaults are only used if any
   *  computed is read before `connect()` is called.
   */
  private chartData: Signal<FlexChartDataset | null> = signal(null);
  private config: Signal<FlexChartConfig> = signal({ indicators: [] });
  private ivYAxisViewport: Signal<ChartYAxisViewport | null> = signal(null);

  /** Price→axis-unit transform for the active scale (identity when linear).
   *  Every value bound to a primary-pane series goes through this so the
   *  log axis is just a Double axis over log10 prices. */
  private transformY(v: number): number {
    return this.config().logScale ? toLogAxis(v) : v;
  }

  /** Map the named price fields on a point through the scale transform. */
  private mapFields<T extends object>(p: T, fields: readonly (keyof T)[]): T {
    const out = { ...p };
    for (const f of fields) {
      const v = out[f];
      if (typeof v === 'number') (out as Record<keyof T, unknown>)[f] = this.transformY(v);
    }
    return out;
  }

  private mapY<T extends { y: number }>(p: T): T {
    return { ...p, y: this.transformY(p.y) };
  }

  private mapOhlc<T extends { open: number; high: number; low: number; close: number }>(p: T): T {
    return {
      ...p,
      open: this.transformY(p.open),
      high: this.transformY(p.high),
      low: this.transformY(p.low),
      close: this.transformY(p.close),
    };
  }

  /** Bind the adapter to the component's input signals once. */
  connect(
    chartData: Signal<FlexChartDataset | null>,
    config: Signal<FlexChartConfig>,
    ivYAxisViewport?: Signal<ChartYAxisViewport | null>,
  ): void {
    this.chartData = chartData;
    this.config = config;
    if (ivYAxisViewport) this.ivYAxisViewport = ivYAxisViewport;
  }

  /** Active theme palette — resolved from `config.appearance` (default dark). */
  private readonly palette = computed(() => resolveChartPalette(this.config().appearance));

  /** Remap an emitted color through the active palette. Indicator calculators
   *  and external builders emit the light-vocabulary hexes — known values get
   *  appearance-specific variants; custom colors pass through unchanged. */
  private themeColor(color: string | undefined): string | undefined {
    if (!color) return color;
    return this.palette().colorRemap[color.toLowerCase()] ?? color;
  }

  /** Bars mapped to Category-axis index values with display labels. */
  categoryBars = computed(() => {
    const data = this.chartData();
    if (!data) return [];

    return data.bars.map((bar, index) => {
      const d = bar.x;
      const label = d.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
      return { index, ...this.mapOhlc(bar), date: bar.x, label };
    });
  });

  /** Date-to-index lookup built from bars — keyed only on `chartData` so it is not
   *  rebuilt on every indicator config change (which also triggers `computedSeries`).
   */
  private dateToIndex = computed<Map<number, number>>(() => {
    const data = this.chartData();
    const map = new Map<number, number>();
    if (!data) return map;
    data.bars.forEach((bar, idx) => map.set(bar.x.getTime(), idx));
    return map;
  });

  /** Indicator series with index-based x values for the Category axis. */
  computedSeries = computed<ComputedIndicatorSeries[]>(() => {
    const data = this.chartData();
    const cfg = this.config();
    if (!data || data.bars.length === 0 || cfg.indicators.length === 0) {
      return [];
    }

    const originalSeries = computeIndicators(data.bars, cfg.indicators);
    const dateToIndex = this.dateToIndex();

    return originalSeries.map((series) => {
      // 'overlay' renders on the main price pane — every numeric value field
      // on a main-pane series is a price and transforms to axis units.
      const isPrimaryPane = series.config.pane === 'main' || series.config.pane === 'overlay';
      const options = series.config.options;
      const themedConfig = options.color || options.color2
        ? {
            ...series.config,
            options: {
              ...options,
              color: this.themeColor(options.color),
              color2: this.themeColor(options.color2),
            },
          }
        : series.config;
      return {
        ...series,
        config: themedConfig,
        data: series.data
          .map((point) => {
            const themed = {
              ...point,
              color: this.themeColor(point.color),
              y2Color: this.themeColor(point.y2Color),
            };
            if (!point.x) return { ...themed, index: -1 };
            const rawIndex = dateToIndex.get(point.x.getTime());
            const mappedIndex = rawIndex == null || rawIndex >= data.bars.length ? -1 : rawIndex;
            if (rawIndex != null && rawIndex >= data.bars.length) {
              console.warn(
                `[flex-chart] ${series.config.type} point ${point.x.toISOString()} mapped to index ${rawIndex} but only ${data.bars.length} bars exist; dropping.`,
              );
            }
            const p = { ...themed, index: mappedIndex };
            return isPrimaryPane
              ? this.mapFields(p, ['y', 'y2', 'y3', 'bandHigh', 'bandLow'])
              : p;
          })
          .filter((p) => p.index >= 0),
      };
    });
  });

  /** Computed series grouped by pane ID — shared source for `mainPaneSeries` and `lowerPanes`. */
  private groupedSeries = computed(() => groupIndicatorsByPane(this.computedSeries()));

  mainPaneSeries = computed(() => this.groupedSeries()['main'] || []);

  /** Fallback band data computed from bars — memoized separately so the expensive
   *  `computeAllBands` (4× O(n) EMA passes) only reruns when `chartData` changes,
   *  not on every indicator config or selection change.
   */
  private fallbackBandData = computed<BandSeriesData[]>(() => {
    const data = this.chartData();
    if (!data || data.bars.length < 30) return [];
    return computeAllBands(data.bars);
  });

  /** ST Trend Band candle series — uses pre-computed `bandData` from the callable response
   *  when available; falls back to inline computation from bars otherwise.
   */
  trendBandSeries = computed<BandSeriesData[]>(() => {
    const data = this.chartData();
    const mainSeries = this.mainPaneSeries();
    const trendBands = mainSeries.find((s) => s.config.type === StIndicator.TREND_BANDS);
    if (!data || data.bars.length === 0 || !trendBands) return [];

    const dateToIndex = this.dateToIndex();
    const barCount = data.bars.length;

    const bands = trendBands.config.bandData && trendBands.config.bandData.length > 0
      ? trendBands.config.bandData
      : this.fallbackBandData();

    return bands.map((band) => ({
      ...band,
      bullColor: this.themeColor(band.bullColor) ?? band.bullColor,
      bearColor: this.themeColor(band.bearColor) ?? band.bearColor,
      data: (() => {
        const mapped = band.data
          .map((p) => {
            // Rebase by date when the band data was computed against a different bar set
            // (e.g. full history vs. a clipped two-year view). Fall back to the stored
            // index only when no date is available; then clamp to the current category range.
            let index = p.index;
            if (p.date) {
              const rebased = dateToIndex.get(p.date.getTime());
              if (rebased !== undefined) index = rebased;
            }
            if (index < 0 || index >= barCount) {
              if (index >= barCount) {
                console.warn(
                  `[flex-chart] ST Trend Band point ${p.date?.toISOString() ?? `#${p.index}`} mapped to index ${index} but only ${barCount} bars exist; dropping.`,
                );
              }
              return null;
            }
            const numericP = p as unknown as { index: number; date?: Date; open: number; high: number; low: number; close: number };
            return this.mapOhlc({ ...numericP, index }) as BandDataPoint;
          })
          .filter((p): p is BandDataPoint => p != null)
          // Syncfusion builds the Category axis category order from the first rendered
          // candle series' data array order. Sorting guarantees ascending indices and
          // prevents a reversed/wrapped axis when the callable response returns points
          // newest-first.
          .sort((a, b) => a.index - b.index);

        // Syncfusion's Category X-axis derives its category list from the first
        // candle series. If that series starts after index 0, the missing leading
        // categories are appended at the end, wrapping early price candles to the
        // right edge. Pad every band series to the full bar range with empty points
        // so the axis always sees categories 0..barCount-1 in order.
        const dense: BandDataPoint[] = new Array(barCount).fill(null).map((_, i) => ({
          index: i,
          open: null,
          high: null,
          low: null,
          close: null,
        }));
        for (const p of mapped) {
          dense[p.index] = p;
        }
        return dense;
      })(),
    }));
  });

  /** Std Dev Lines series — computes all line series + fill zones from bars
   *  using the indicator's params. Only active when a ST_STD_DEV_LINES indicator
   *  is in the config.
   */
  stdDevLineSeries = computed<StdDevLineSeriesData>(() => {
    const data = this.chartData();
    const cfg = this.config();
    if (!data || !cfg || data.bars.length === 0) return { lines: [], fills: [] };

    const stdDevConfig = cfg.indicators.find(
      (i) => i.type === StIndicator.ST_STD_DEV_LINES,
    );
    if (!stdDevConfig) return { lines: [], fills: [] };

    const series = computeStdDevLinesSeries(data.bars, stdDevConfig.params);
    return {
      lines: series.lines.map((line) => ({
        ...line,
        color: this.themeColor(line.color) ?? line.color,
        data: line.data.map((p) => this.mapY(p)),
      })),
      fills: series.fills.map((fill) => ({
        ...fill,
        color: this.themeColor(fill.color) ?? fill.color,
        data: fill.data.map((p) => this.mapFields(p, ['high', 'low'])),
      })),
    };
  });

  /** ZigZag series — computes solid confirmed-pivot segments + dashed projected
   *  segment from bars for each ST_ZIGZAG indicator config. Returns an array
   *  to support multiple ZigZag instances (e.g. large + small swings).
   *  Empty array when no ST_ZIGZAG indicator is configured.
   */
  zigZagSeries = computed<ZigZagChartSeries[]>(() => {
    const data = this.chartData();
    const cfg = this.config();
    if (!data || !cfg || data.bars.length === 0) return [];

    const zigZagConfigs = cfg.indicators.filter(
      (i) => i.type === StIndicator.ST_ZIGZAG,
    );
    if (zigZagConfigs.length === 0) return [];

    return zigZagConfigs.map((zigZagConfig) => {
      const zz = computeZigZagSeries(data.bars, zigZagConfig.params, {
        instanceId: zigZagConfig.id,
        lineColor: typeof zigZagConfig.params['lineColor'] === 'string'
          ? zigZagConfig.params['lineColor'] as string
          : undefined,
      });
      return {
        ...zz,
        lines: zz.lines.map((line) => ({
          ...line,
          color: this.themeColor(line.color) ?? line.color,
          data: line.data.map((p) => this.mapY(p)),
        })),
        projectedLine: zz.projectedLine
          ? {
              ...zz.projectedLine,
              color: this.themeColor(zz.projectedLine.color) ?? zz.projectedLine.color,
              data: zz.projectedLine.data.map((p) => this.mapY(p)),
            }
          : undefined,
        triggers: zz.triggers
          ? {
              ...zz.triggers,
              data: zz.triggers.data.map((p) => ({
                ...this.mapY(p),
                color: this.themeColor(p.color) ?? p.color,
              })),
            }
          : undefined,
      };
    });
  });

  /** Trigger Bands step lines — state-coloured upper/lower band segments built from the
   *  callable series carried on the indicator config (`triggerBandData`). Empty until the
   *  data arrives; the indicator has no inline calculator by design.
   */
  triggerBandSeries = computed<TriggerBandLine[]>(() => {
    const data = this.chartData();
    const cfg = this.config();
    if (!data || !cfg || data.bars.length === 0) return [];

    const triggerConfig = cfg.indicators.find((i) => i.type === StIndicator.ST_TRIGGER_BANDS);
    if (!triggerConfig?.triggerBandData?.length) return [];

    return computeTriggerBandLines(
      triggerConfig.triggerBandData,
      this.dateToIndex(),
      data.bars.length,
    ).map((line) => ({
      ...line,
      color: this.themeColor(line.color) ?? line.color,
      data: line.data.map((p) => ({
        ...p,
        y: p.y === null ? null : this.transformY(p.y),
        color: this.themeColor(p.color) ?? p.color,
      })),
    }));
  });

  /** Anchored VWAP series — the fixed 14 series (4 VWAP slots per set x history +
   *  active, plus per set the ZigZag chain,
   *  developing leg, and confirmation-marker Scatter) of the first
   *  ST_ANCHORED_VWAP indicator, so a second instance
   *  cannot change the series count. Prices go through the scale transform;
   *  `null` break points are kept so the chart draws gaps. Point colors are
   *  themed too — the chain is a MultiColoredLine whose leg color lives on
   *  the points. Empty array when no ST_ANCHORED_VWAP indicator is configured.
   */
  anchoredVwapSeries = computed<AnchoredVwapLineSeries[]>(() => {
    const data = this.chartData();
    const cfg = this.config();
    if (!data || !cfg || data.bars.length === 0) return [];

    const avwapConfig = cfg.indicators.find((i) => i.type === StIndicator.ST_ANCHORED_VWAP);
    if (!avwapConfig) return [];

    return computeAnchoredVwapSeries(data.bars, avwapConfig.params).map((line) => ({
      ...line,
      color: this.themeColor(line.color) ?? line.color,
      data: line.data.map((p) => ({
        ...p,
        y: p.y === null ? null : this.transformY(p.y),
        ...(p.color !== undefined ? { color: this.themeColor(p.color) ?? p.color } : {}),
      })),
    }));
  });

  /** IV30 overlay points — the externally-fed `iv30` series carried on the
   *  config's `iv30Data`, joined onto the bar index with explicit `null`
   *  gaps (never zeros). Values are NOT price-transformed: the series binds
   *  its own named axis (`iv30YAxis`), not the log price axis. Empty when no
   *  IV30_OVERLAY indicator is configured or the config carries no data.
   */
  /** The IV30 overlay's config when present — shared lookup for the
   *  overlay series and its earnings-marker leg (#1800). */
  private readonly ivOverlayConfig = computed(
    () => this.config()?.indicators.find((i) => i.type === StIndicator.IV30_OVERLAY),
  );

  ivOverlaySeries = computed<IvOverlayPoint[]>(() => {
    const data = this.chartData();
    if (!data || data.bars.length === 0) return [];
    const ivConfig = this.ivOverlayConfig();
    if (!ivConfig?.iv30Data?.length) return [];
    return buildIvOverlayPoints(data.bars, ivConfig.iv30Data, this.dateToIndex());
  });

  /** Earnings markers (#1800) — the overlay config's `earningsData` resolved
   *  onto bar indices (`am` → report bar, `pm` → next trading bar, else skip)
   *  and anchored to the hidden `earningsYAxis` (min 0 / max 1) so markers pin
   *  to the pane bottom regardless of data ranges. Empty without an
   *  IV30_OVERLAY config or earnings data. */
  earningsMarkerSeries = computed<EarningsMarkerPoint[]>(() => {
    const data = this.chartData();
    if (!data || data.bars.length === 0) return [];
    const ivConfig = this.ivOverlayConfig();
    if (!ivConfig?.earningsData?.length) return [];
    return resolveEarningsMarkers(data.bars, ivConfig.earningsData);
  });

  /** Fixed set of lower-pane slot IDs — always emitted so Syncfusion never sees a
   *  structural axes/rows change (which triggers a full chart reinit and 3-5 second
   *  delay on indicator toggle). Panes with no active series get 0% height.
   *  @note Keep in sync with pane assignments in `base-indicators.ts` (BASE_CONFIGS).
   *  Do NOT derive from indicator `defaultPane` values — BASE_CONFIGS overrides panes at
   *  runtime (e.g. Zone V2 defaultPane is lower-1 but BASE_CONFIGS assigns it to lower-3).
   */
  private static readonly LOWER_PANE_SLOTS: IndicatorPane[] = ['lower-1', 'lower-2', 'lower-3', 'lower-4'];

  /** All lower pane slots, each populated with its active series (empty array when inactive). */
  lowerPanes = computed<LowerPaneView[]>(() => {
    const grouped = this.groupedSeries();
    return ChartDataAdapter.LOWER_PANE_SLOTS.map((paneId) => {
      const series = grouped[paneId] ?? [];
      const axisName = `lowerYAxis${paneId.replace('lower-', '')}`;
      const useFixedScale = series.some((s) => s.config.options.axisScale === 'fixed-0-100');
      const fixedIndicator = series.find((s) => s.config.options.axisScale === 'fixed');
      const axisMin = fixedIndicator?.config.options.axisMin;
      const axisMax = fixedIndicator?.config.options.axisMax;
      return { id: paneId, axisName, series, useFixedScale, axisMin, axisMax };
    });
  });

  /** Y-axes for all lower panes — reflects active indicators including strip lines,
   *  min/max, and grid line visibility. Depends on `lowerPanes()` so it updates
   *  whenever the indicator config changes.
   */
  chartAxes = computed<ChartAxisView[]>(() => {
    const palette = this.palette();
    const axes = this.lowerPanes().map((pane, index) => {
      const stripLines = pane.series
        .flatMap((s) => s.config.options.referenceLines || [])
        .map((ref) => {
          const color = this.themeColor(ref.color) ?? ref.color;
          return {
            start: ref.value,
            size: 1,
            sizeType: 'Pixel' as const,
            color,
            dashArray: ref.dashArray || '',
            visible: true,
            opacity: 1,
            zIndex: 'Over' as const,
            text: '',
            textStyle: { color, size: '10px' },
            horizontalAlignment: 'End' as const,
            verticalAlignment: 'Middle' as const,
          };
        });

      return {
        name: pane.axisName,
        valueType: 'Double' as const,
        opposedPosition: true,
        rowIndex: index,
        visible: true,
        minimum: pane.useFixedScale ? 0 : pane.axisMin,
        maximum: pane.useFixedScale ? 100 : pane.axisMax,
        labelFormat: pane.series.length > 0 ? '{value}' : '',
        labelStyle: { color: palette.axisText },
        majorGridLines: { width: pane.series.length > 0 ? 0.5 : 0, color: palette.gridLine },
        lineStyle: { width: pane.series.length > 0 ? 1 : 0, color: palette.axisLine },
        crosshairTooltip: { enable: false },
        rangePadding: 'None' as const,
        plotOffsetTop: 8,
        plotOffsetBottom: 8,
        stripLines,
      };
    });

    // #1799 — the IV30 overlay's opposed-side axis on the MAIN pane row.
    // Always emitted (visible toggles, never the array's shape) so the IV
    // toggle mounts/unmounts the overlay declaratively — a structural
    // axes change would force a 3-5s Syncfusion reinit. No gridlines:
    // they would fight the price axis's own grid across the same row.
    const ivActive = this.ivOverlaySeries().length > 0;
    // Untracked — per-frame viewport writes must NOT re-emit this array
    // (the [axes] input is expensive). The lifecycle facade writes the same
    // fit imperatively; carrying it here keeps every declarative reapply
    // (indicator toggles, palette, data arrival) from stomping it with
    // undefined → auto-range.
    const ivViewport = untracked(() => this.ivYAxisViewport());
    axes.push({
      ...IV30_AXIS_DESCRIPTOR,
      valueType: 'Double' as const,
      minimum: ivViewport?.min,
      maximum: ivViewport?.max,
      rowIndex: this.lowerPanes().length,
      visible: ivActive,
      labelFormat: ivActive ? '{value}' : '',
      labelStyle: { color: palette.axisText },
      majorGridLines: { width: 0, color: palette.gridLine },
      lineStyle: { width: ivActive ? 1 : 0, color: palette.axisLine },
      crosshairTooltip: { enable: false },
      rangePadding: 'None' as const,
      plotOffsetTop: 8,
      plotOffsetBottom: 8,
      stripLines: [],
    });

    // #1800 — hidden bottom-edge axis for the earnings markers. Dedicated
    // so markers pin to pane-bottom regardless of data ranges (the IV
    // axis's windowed fit could clip y=0 whenever its min >0). Always
    // emitted like iv30YAxis — shape-stability, never chrome.
    axes.push({
      ...EARNINGS_AXIS_DESCRIPTOR,
      valueType: 'Double' as const,
      minimum: 0,
      maximum: 1,
      rowIndex: this.lowerPanes().length,
      visible: false,
      labelFormat: '',
      labelStyle: { color: palette.axisText },
      majorGridLines: { width: 0, color: palette.gridLine },
      lineStyle: { width: 0, color: palette.axisLine },
      crosshairTooltip: { enable: false },
      rangePadding: 'None' as const,
      plotOffsetTop: 0,
      plotOffsetBottom: 0,
      stripLines: [],
    });
    return axes;
  });

  /** Row heights for all panes — collapses inactive lower panes to 0% so they
   *  don't consume space. Depends on `lowerPanes()` so it updates with indicator config.
   *  The main pane takes `mainPanePercent` (clamped); the remainder splits evenly
   *  across active lower panes with the Math.floor residue landing back on main.
   */
  chartRows = computed(() => {
    const panes = this.lowerPanes();
    const activePaneCount = panes.filter((p) => p.series.length > 0).length;
    const requested = this.config().mainPanePercent ?? MAIN_PANE_PERCENT_DEFAULT;
    const mainPct = Math.min(MAIN_PANE_PERCENT_MAX, Math.max(MAIN_PANE_PERCENT_MIN, requested));
    const lowerPct = activePaneCount > 0 ? Math.floor((100 - mainPct) / activePaneCount) : 0;
    const border = { color: this.palette().paneDivider, width: 1 };
    const rows = panes.map((pane) => ({
      height: pane.series.length > 0 ? `${lowerPct}%` : '0%',
      border,
    }));
    rows.push({ height: `${100 - lowerPct * activePaneCount}%`, border });
    return rows;
  });
}
