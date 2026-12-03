import { Injectable, Signal, effect, inject, signal, untracked } from '@angular/core';
import { buildLogTickStripLines, resolveChartPalette } from '@flex-chart/theme';
import type { ComputedIndicatorSeries, FlexChartConfig, FlexChartDataset, PriceBar } from '../flex-chart.types';
import { ChartViewportStore } from '../store/chart-viewport.store';
import { ChartYAxisViewportController } from './chart-y-axis-viewport-controller.service';
import { fromLogAxis, nicePriceTicks, toLogAxis } from '@flex-chart/scale-math';
import type { ChartAxisState, SfChartInstance } from './chart-instance.types';
import { IV30_AXIS_NAME, computeIvAxisViewport } from '../indicators/iv30-overlay.indicator';
import type { IvOverlayPoint } from '../indicators/iv30-overlay.indicator';

/**
 * Wraps the Syncfusion Chart instance and centralizes every imperative
 * operation the component used to perform directly: dataBind/refresh,
 * zoom positioning, and Y-axis viewport application.
 *
 * The component only tells the facade *what* should happen (initial zoom,
 * visible range snap); the facade decides *how* to mutate the chart and
 * when to rebind it.
 */
@Injectable()
export class ChartLifecycleFacade {
  /** Empty categories past the last bar, matching the component's right margin. */
  private static readonly RIGHT_MARGIN_BARS = 5;

  private readonly viewport = inject(ChartViewportStore);
  private readonly yAxisController = inject(ChartYAxisViewportController);

  /** References to the component's input signals. Initialized with defaults so
   *  methods can be called safely before `connectAndActivate()`; effects are
   *  registered there so they track the actual input signals.
   */
  private chartSignal: Signal<SfChartInstance | null> = signal(null);
  private chartData: Signal<FlexChartDataset | null> = signal(null);
  private config: Signal<FlexChartConfig> = signal({ indicators: [] });
  private computedSeries: Signal<ComputedIndicatorSeries[]> = signal([]);
  /** #1799 — the bespoke IV overlay points (bar-index space) — the named
   *  IV axis needs the same visible-window fit the price axis gets. */
  private ivOverlaySeries: Signal<readonly IvOverlayPoint[]> = signal([]);

  /** Idempotency key for the initial-zoom effect — prevents re-applying zoom when only
   *  indicator configs change (same dataset, same interval, same zoom days).
   */
  private readonly lastZoomKey = signal<string | null>(null);
  /** Last dataset object the initial zoom ran on — a new object identity (symbol
   *  or interval change) re-applies zoom even when the key happens to match.
   */
  private lastZoomDataset: FlexChartDataset | null = null;
  /** Last chart instance the initial zoom ran on — the ejs-chart is destroyed and
   *  recreated on chartKey change, so a new instance must re-apply the zoom even
   *  when the dataset and key are unchanged.
   */
  private lastZoomChart: SfChartInstance | null = null;
  /** Last chartData reference seen by the dataBind effect — used to skip dataBind
   *  on a fresh dataset change and only call it for async series updates on the same dataset.
   */
  private lastDataBindDataset: FlexChartDataset | null = null;
  /** Last-seen value of `showZoomToolbar` — guards the toolbar-change effect so a full
   *  chart refresh only fires when the setting actually flips, not on every config read.
   */
  private readonly lastShowToolbar = signal<boolean | null>(null);
  /** Last-seen value of `logScale` — guards the scale-change effect so the Y-axis
   *  re-snaps only when the scale mode actually flips.
   */
  private readonly lastLogScale = signal<boolean | null>(null);
  /** Writable backing signal for `chartState`; updated after every dataBind/viewport change. */
  private readonly chartStateSignal = signal<ChartAxisState | null>(null);
  /** Read-only snapshot of the current chart axis state (rects, ranges, value types) */
  readonly chartState: Signal<ChartAxisState | null> = this.chartStateSignal.asReadonly();

  /** Bind the facade to the component's typed chart reference and inputs, and register lifecycle effects.
   */
  connectAndActivate(
    chart: Signal<SfChartInstance | null>,
    chartData: Signal<FlexChartDataset | null>,
    config: Signal<FlexChartConfig>,
    computedSeries: Signal<ComputedIndicatorSeries[]>,
    ivOverlaySeries: Signal<readonly IvOverlayPoint[]>,
  ): void {
    this.chartSignal = chart;
    this.chartData = chartData;
    this.config = config;
    this.computedSeries = computedSeries;
    this.ivOverlaySeries = ivOverlaySeries;

    // Applies initial zoom whenever the chart becomes available, the dataset
    // changes, or the zoom range config changes. Keyed so it does not re-apply
    // for indicator-only config changes.
    effect(() => {
      const chart = this.chartSignal();
      const data = this.chartData();
      const config = this.config();
      if (!chart || !data || data.bars.length === 0) return;

      const key = `${config.visibleBars ?? 0}-${config.interval ?? ''}-${data.bars.length}`;
      // Re-apply when the dataset object, the chart instance, or the zoom key
      // changed. A new chart instance alone (chartKey recreation on symbol
      // change) must re-apply — the previous run may have applied zoom to the
      // old, now-destroyed chart before the reset effect cleared the viewport.
      const stale = chart !== this.lastZoomChart
        || data !== this.lastZoomDataset
        || untracked(this.lastZoomKey) !== key;
      if (!stale) return;
      this.lastZoomChart = chart;
      this.lastZoomDataset = data;
      this.lastZoomKey.set(key);

      this.applyInitialZoom();
      this.viewport.setLifecycle('ready');
    });

    // Rebinds when indicator data changes — Syncfusion doesn't pick up [dataSource]
    // updates on existing series when async callable data arrives (e.g. dot markers).
    // dataBind() is much cheaper than refresh() and still forces Syncfusion to read
    // the latest series dataSource arrays.
    // Skip when chartData itself just changed — Syncfusion's declarative bindings handle
    // the full re-render; calling dataBind() concurrently causes a getVisibleSeries crash.
    effect(() => {
      const series = this.computedSeries();
      const currentData = untracked(this.chartData);
      const key = series.map((s) => s.data.length).join(',');
      if (key === '') return;

      // Dataset changed — record it and let the declarative render handle initialization.
      if (currentData !== this.lastDataBindDataset) {
        this.lastDataBindDataset = currentData;
        return;
      }

      const chart = untracked(this.chartSignal);
      if (!chart || !chart.series?.length) return;
      chart.animateSeries = false;
      try { chart.dataBind(); } catch { /* suppress residual Syncfusion race */ }
    });

    // Refreshes the chart when zoom toolbar visibility changes — Syncfusion ignores
    // runtime zoomSettings updates so a full refresh is required, but only when
    // the setting actually changes to avoid unnecessary full renders.
    effect(() => {
      const showToolbar = this.config().showZoomToolbar ?? false;
      const last = untracked(this.lastShowToolbar);
      this.lastShowToolbar.set(showToolbar);
      if (last === null || last === showToolbar) return;

      const chart = this.chartSignal();
      if (!chart) return;
      chart.animateSeries = false;
      chart.refresh();
    });

    // Re-snaps the Y-axis to the visible range when the scale mode flips —
    // axis units change (price vs log10 of price), so the previous extents
    // are meaningless and must be recomputed immediately.
    effect(() => {
      const logScale = !!this.config().logScale;
      const last = untracked(this.lastLogScale);
      this.lastLogScale.set(logScale);
      if (last === null || last === logScale) return;
      if (!this.chartSignal()) return;
      this.snapYAxisToCurrentVisibleRange();
    });

    // #1799 — refit the IV axis when the overlay series lands or changes
    // (async `getIvMetrics` data, or the toggle flipping the series on/off):
    // the window snaps only run on user zoom/scroll, so without this a
    // series arriving after the initial zoom would leave the axis at
    // auto-range over the whole dataSource. The window comes from the
    // primaryXAxis zoom PROPS — axisCollections[0].visibleRange is stale
    // (pre-zoom, full range) when this effect runs in the same change
    // detection as applyInitialZoom, which was stomping the fresh fit
    // with full-dataset extents.
    effect(() => {
      const chart = this.chartSignal();
      const points = this.ivOverlaySeries();
      const data = this.chartData();
      if (!chart || !data || data.bars.length === 0) return;
      const total = data.bars.length + ChartLifecycleFacade.RIGHT_MARGIN_BARS;
      const xAxis = chart.primaryXAxis;
      const fac = xAxis?.zoomFactor ?? 1;
      const pos = xAxis?.zoomPosition ?? 0;
      this.setIvViewportForRange(points, pos * total, (pos + fac) * total);
    });

    // Applies Y-axis viewport changes imperatively and rebinds. This is the single
    // place where Y-axis min/max are written to the Syncfusion instance.
    effect(() => {
      const chart = this.chartSignal();
      const viewport = this.viewport.yAxisViewport();
      const ivViewport = this.viewport.ivYAxisViewport();
      if (!chart || !viewport) return;

      // #1799 — same imperative fit for the named IV axis: write the
      // window's min/max, or clear to auto-range when the window holds no
      // IV points (and when the overlay is off — hidden anyway).
      const ivAxis = chart.axes?.find((a) => a.name === IV30_AXIS_NAME);
      if (ivAxis) {
        ivAxis.minimum = ivViewport?.min;
        ivAxis.maximum = ivViewport?.max;
      }

      if (chart.primaryYAxis) {
        chart.primaryYAxis.minimum = viewport.min;
        chart.primaryYAxis.maximum = viewport.max;

        // Log mode draws real gridlines+labels as stripLines at exact
        // log10(roundPrice) positions — the generated uniform ticks are
        // hidden, so a label always matches its gridline's true value.
        const logScale = !!untracked(this.config).logScale;
        if (logScale) {
          const priceLo = fromLogAxis(viewport.min);
          const priceHi = fromLogAxis(viewport.max);
          const ticks = nicePriceTicks(priceLo, priceHi);
          // Single tick source — the gutter label divs read the same list.
          this.viewport.setLogTicks(ticks);
          const palette = resolveChartPalette(untracked(this.config).appearance);
          chart.primaryYAxis.stripLines = buildLogTickStripLines(
            ticks.map((price) => toLogAxis(price)),
            palette,
          );
        } else {
          this.viewport.setLogTicks([]);
          if (chart.primaryYAxis.stripLines?.length) {
            chart.primaryYAxis.stripLines = [];
          }
        }
      }

      chart.animateSeries = false;
      // Syncfusion can throw on dataBind while its DOM is mid-rebuild (e.g.
      // blanked axis labels on a symbol switch) — never let that abort the
      // effect before chartState is refreshed.
      try { chart.dataBind(); } catch { /* suppress residual Syncfusion race */ }

      // Re-captures axis rects/ranges so overlay and crosshair logic can react
      // to the updated viewport without reading the chart instance directly.
      this.refreshChartState();
    });
  }

  /** Hard refresh — re-renders the full chart. Use when series data shape changes. */
  refresh(): void {
    const chart = this.chartSignal();
    if (!chart) return;
    chart.animateSeries = false;
    chart.refresh();
  }

  /** Apply initial X-axis zoom and Y-axis range for the current dataset.
   *  The right margin adds empty categories past the last bar so the chart
   *  doesn't draw the latest candle flush against the right edge.
   */
  applyInitialZoom(): void {
    const chart = this.chartSignal();
    const data = this.chartData();
    const config = this.config();
    if (!chart || !data || data.bars.length === 0) return;

    const margin = ChartLifecycleFacade.RIGHT_MARGIN_BARS;
    const totalCategories = data.bars.length + margin;
    const initialVisibleBars = config.visibleBars ?? 60;
    const visibleCount = Math.max(1, Math.min(initialVisibleBars, data.bars.length));
    const visibleRange = visibleCount + margin;
    const zoomFactor = visibleRange / totalCategories;
    const zoomPosition = (data.bars.length - visibleCount) / totalCategories;

    if (chart.primaryXAxis) {
      chart.primaryXAxis.minimum = 0;
      chart.primaryXAxis.maximum = data.bars.length - 1 + margin;
      chart.primaryXAxis.zoomFactor = zoomFactor;
      chart.primaryXAxis.zoomPosition = zoomPosition;
    }

    const visibleStart = Math.max(0, data.bars.length - visibleCount);
    const visibleBars = data.bars.slice(visibleStart);
    this.setYAxisViewport(!!config.logScale, visibleBars, visibleStart, data.bars.length - 1);
  }

  /** Snap the Y-axis to the visible bar range after zoom/scroll. */
  snapYAxisToVisibleRange(rangeMin: number, rangeMax: number): void {
    const data = this.chartData();
    if (!data || data.bars.length === 0) return;

    const minIdx = Math.max(0, Math.floor(rangeMin));
    const maxIdx = Math.min(data.bars.length - 1, Math.ceil(rangeMax));
    const visibleBars = data.bars.slice(minIdx, maxIdx + 1);
    const config = this.config();
    this.setYAxisViewport(!!config.logScale, visibleBars, minIdx, maxIdx);
  }

  /** Move the X window one visible range in `direction` (#1802 chart
   *  paging). `zoomPosition`/`zoomFactor` are the axis's source of truth —
   *  `calculateVisibleRangeOnZooming` re-derives `visibleRange` from them
   *  on the next layout, so the move is a pure position write + the same
   *  refresh pair Syncfusion's pan uses. Bounds clamp silently — a page
   *  at the edge is a no-op with no re-render. */
  pageX(direction: -1 | 1): void {
    const axis = this.zoomableXAxis();
    if (!axis) return;
    const fac = axis.zoomFactor ?? 1;
    this.setXZoomPosition((axis.zoomPosition ?? 0) + direction * fac, fac);
  }

  /** Jump the X window to a data bound — `start` shows the earliest
   *  bars, `end` the latest (the right-margin tail sits inside the
   *  window, matching the initial-zoom landing). */
  jumpToX(edge: 'start' | 'end'): void {
    const axis = this.zoomableXAxis();
    if (!axis) return;
    const fac = axis.zoomFactor ?? 1;
    this.setXZoomPosition(edge === 'start' ? 0 : 1 - fac, fac);
  }

  /** Center the X window on bar `index` (#1805 go-to-date + row→chart
   *  nav) — the same zoomPosition write the pager uses, aimed so the
   *  target bar sits mid-window (`index/n − fac/2`). Out-of-range
   *  indices ride the same edge clamp the pager's bounds use. A
   *  fully-visible chart is a no-op — the bar is already on screen. */
  goToXIndex(index: number): void {
    const axis = this.zoomableXAxis();
    const n = this.chartData()?.bars.length;
    if (!axis || !n) return;
    const fac = axis.zoomFactor ?? 1;
    this.setXZoomPosition(index / n - fac / 2, fac);
  }

  /** The paging-capable axis or null — needs a live chart, bars to move
   *  through, and a windowed view (zoomFactor < 1 = fully visible). */
  private zoomableXAxis(): { zoomPosition?: number; zoomFactor?: number } | null {
    const chart = this.chartSignal();
    const axis = chart?.primaryXAxis;
    if (
      !chart || !axis || !this.chartData() ||
      this.chartData()!.bars.length === 0 ||
      (axis.zoomFactor ?? 1) >= 1
    ) {
      return null;
    }
    return axis;
  }

  /** Clamp + write + re-render — the single site where a runtime
   *  `zoomPosition` lands. No-op when the requested position equals the
   *  current one (edges). */
  private setXZoomPosition(requested: number, zoomFactor: number): void {
    const chart = this.chartSignal();
    const axis = chart?.primaryXAxis;
    if (!chart || !axis) return;
    const next = Math.min(Math.max(requested, 0), Math.max(0, 1 - zoomFactor));
    if (next === (axis.zoomPosition ?? 0)) return;
    axis.zoomPosition = next;
    // Same refresh pair Syncfusion's own pan uses (zooming.js panComplete)
    // — refreshAxis+refreshBound re-runs layout so visibleRange re-derives
    // from the mutated zoom props; then the Y resnap + state recapture
    // close out like a scroll gesture.
    chart.animateSeries = false;
    chart.refreshAxis();
    chart.refreshBound();
    this.snapYAxisToCurrentVisibleRange();
  }

  /** Snap the Y-axis to whatever the chart's current X-axis visible range is. */
  snapYAxisToCurrentVisibleRange(): void {
    const chart = this.chartSignal();
    const data = this.chartData();
    if (!chart || !data || data.bars.length === 0) return;

    const xAxis = chart.axisCollections?.[0];
    if (!xAxis?.visibleRange) return;

    this.snapYAxisToVisibleRange(
      xAxis.visibleRange.min ?? 0,
      xAxis.visibleRange.max ?? 0,
    );
    this.refreshChartState();
  }

  /** Capture the current axis rects/ranges from the Syncfusion instance.
   *  Also flushes a dataBind so any series updates that arrived before the
   *  chart finished its initial render are applied now that series are populated.
   */
  refreshChartState(): void {
    const chart = this.chartSignal();
    if (!chart) {
      this.chartStateSignal.set(null);
      return;
    }
    if (chart.series?.length) {
      chart.animateSeries = false;
      try { chart.dataBind(); } catch { /* suppress Syncfusion race during initial render */ }
    }
    const xAxis = chart.axisCollections?.[0];
    const yAxis = chart.primaryYAxis;
    if (!xAxis?.visibleRange || !xAxis?.rect || !yAxis?.visibleRange || !yAxis?.rect) {
      this.chartStateSignal.set(null);
      return;
    }
    this.chartStateSignal.set({
      xAxis: {
        visibleRange: xAxis.visibleRange,
        rect: xAxis.rect,
      },
      yAxis: {
        visibleRange: yAxis.visibleRange,
        rect: yAxis.rect,
        valueType: yAxis.valueType ?? 'Double',
      },
    });
  }


  private setYAxisViewport(
    logScale: boolean,
    visibleBars: PriceBar[],
    minIndex: number,
    maxIndex: number,
  ): void {
    const viewport = this.yAxisController.computeViewport(logScale, visibleBars);
    this.viewport.setYAxisViewport(viewport);
    this.setIvViewportForRange(this.ivOverlaySeries(), minIndex, maxIndex);
  }

  /** #1799 — compute + store the IV axis viewport for a bar-index window. */
  private setIvViewportForRange(
    points: readonly IvOverlayPoint[],
    minIndex: number,
    maxIndex: number,
  ): void {
    this.viewport.setIvYAxisViewport(
      computeIvAxisViewport(points, Math.floor(minIndex), Math.ceil(maxIndex)),
    );
  }
}
