/**
 * Flex Chart Component
 *
 * Flexible multi-pane chart with configurable indicators.
 * Supports dynamic indicator panes and various technical indicators.
 */
import {
  Component,
  input,
  output,
  viewChild,
  effect,
  ChangeDetectionStrategy,
  computed,
  ElementRef,
  inject,
  OnDestroy,
  NgZone,
  afterNextRender,
} from '@angular/core';
import {
  ChartModule,
  ChartComponent as SfChartComponent,
  CandleSeriesService,
  LineSeriesService,
  AreaSeriesService,
  ColumnSeriesService,
  RangeAreaSeriesService,
  ScatterSeriesService,
  MultiColoredLineSeriesService,
  DateTimeService,
  CategoryService,
  ZoomService,
  ScrollBarService,
  LegendService,
  StripLineService,
  TooltipService,
  IZoomCompleteEventArgs,
  IMouseEventArgs,
  ITooltipRenderEventArgs,
} from '@syncfusion/ej2-angular-charts';

import type {
  FlexChartDataset,
  FlexChartConfig,
  FlexChartBarSnap,
  FlexChartDotClick,
  FlexChartPager,
  FlexChartPagingState,
} from './flex-chart.types';
import { StIndicator, MAIN_PANE_PERCENT_DEFAULT } from './flex-chart.types';
import { DEV_INDICATOR_TYPES } from './indicators/indicator-registry';
import type { ChartAppearance, ChartPalette } from '@flex-chart/theme';
import { resolveChartPalette } from '@flex-chart/theme';
import { ChartViewportStore } from './store/chart-viewport.store';
import { ChartYAxisViewportController } from './services/chart-y-axis-viewport-controller.service';
import { ChartLifecycleFacade } from './services/chart-lifecycle-facade.service';
import {
  BESPOKE_MAIN_PANE_INDICATORS,
  ChartDataAdapter,
} from './services/chart-data-adapter.service';
import type { ChartDebugSnapshot, SfAxisLabelRenderArgs, SfChartInstance } from './services/chart-instance.types';
import { IV30_AXIS_NAME } from './indicators/iv30-overlay.indicator';
import { EARNINGS_AXIS_NAME } from './indicators/earnings-markers.indicator';
import { ChartAxisLabelService } from './services/chart-axis-label.service';
import { ChartSyncOverlayComponent } from './components/chart-sync-overlay.component';

@Component({
  selector: 'app-flex-chart',
  standalone: true,
  imports: [ChartModule, ChartSyncOverlayComponent],
  providers: [
    ChartViewportStore,
    ChartYAxisViewportController,
    ChartLifecycleFacade,
    ChartDataAdapter,
    ChartAxisLabelService,
    CandleSeriesService,
    LineSeriesService,
    AreaSeriesService,
    ColumnSeriesService,
    RangeAreaSeriesService,
    ScatterSeriesService,
    MultiColoredLineSeriesService,
    DateTimeService,
    CategoryService,
    ZoomService,
    ScrollBarService,
    LegendService,
    StripLineService,
    TooltipService,
  ],
  templateUrl: './flex-chart.component.html',
  styleUrl: './flex-chart.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FlexChartComponent implements OnDestroy, FlexChartPager {
  readonly StIndicator = StIndicator;
  /** Types whose series come from bespoke adapter computeds — excluded from
   *  the generic main-pane line loop (they render via dedicated blocks). */
  readonly bespokeMainPaneTypes = BESPOKE_MAIN_PANE_INDICATORS;

  private readonly el = inject(ElementRef);
  private readonly zone = inject(NgZone);
  private readonly viewport = inject(ChartViewportStore);
  private readonly yAxisController = inject(ChartYAxisViewportController);
  private readonly lifecycleFacade = inject(ChartLifecycleFacade);
  private readonly dataAdapter = inject(ChartDataAdapter);
  private readonly axisLabels = inject(ChartAxisLabelService);
  private resizeObserver: ResizeObserver | null = null;

  private readonly chart = viewChild<SfChartComponent>('chart');

  // Cached DOM refs for the hovered crosshair lines and price label. Caching avoids
  // relying on viewChild signal updates when running outside Angular zone.
  private hoverVLineEl: HTMLElement | null = null;
  private hoverHLineEl: HTMLElement | null = null;
  private priceLabelEl: HTMLElement | null = null;
  private dateLabelEl: HTMLElement | null = null;

  // Raf handles for smooth hovered crosshair positioning outside Angular change detection
  private pendingPriceLabelRaf: number | null = null;
  private pendingDateLabelRaf: number | null = null;
  private pendingHoverCrosshairRaf: number | null = null;
  private pendingResizeRaf: number | null = null;
  private lastObservedWidth = -1;
  private lastObservedHeight = -1;

  // Narrow viewChild Syncfusion component to the runtime properties we actually touch.
  // This is the only place an assertion crosses from SfChartComponent to our facade.
  private readonly typedChart = computed<SfChartInstance | null>(() => {
    const chart = this.chart();
    return chart ? (chart as unknown as SfChartInstance) : null;
  });

  // Throttle crosshair store/broadcast updates to bar-index or rounded-price changes
  private lastCrosshairIdx = -1;
  private lastCrosshairPriceRounded: number | null = null;
  /** Scatter marker currently carrying `.flex-dot-hovered` (dotHover input). */
  private hoveredDotEl: Element | null = null;
  /** Markers currently carrying `.flex-dot-date-hit` (highlightDate input). */
  private highlightedDotEls: Element[] = [];
  /** Last bar index emitted through `barSnap` (snapToBar input); -1 = none. */
  private lastSnappedIdx = -1;
  /** Last paging bounds emitted through `pagingStateChange` (#1802) —
   *  dedupes repeats: chartMouseUp recaptures axis state on every click,
   *  so an unchanged window must not re-emit into host change detection. */
  private lastPagingState: FlexChartPagingState | null = null;

  // Inputs
  chartData = input.required<FlexChartDataset | null>();
  config = input<FlexChartConfig>({ indicators: [] });

  /** Effective config merges the defaults (`logScale: true`,
   *  `appearance: 'dark'`, `mainPanePercent: 60`) with the parent-supplied
   *  config. A parent can still opt out by passing `logScale: false`,
   *  `appearance: 'light'`, or a different pane split.
   */
  readonly effectiveConfig = computed<FlexChartConfig>(() => {
    const c = this.config();
    return {
      ...c,
      // Dev-mode gate — this computed is the single funnel into the adapter,
      // lifecycle facade and axis labels, so stripping dev-typed configs here
      // covers every render path. Prod callers leave `dev` unset.
      indicators: c.dev
        ? c.indicators
        : c.indicators.filter((i) => !DEV_INDICATOR_TYPES.has(i.type)),
      logScale: c.logScale ?? true,
      appearance: c.appearance ?? 'dark',
      mainPanePercent: c.mainPanePercent ?? MAIN_PANE_PERCENT_DEFAULT,
    };
  });

  /** Selected appearance — always resolved (never undefined). */
  readonly appearance = computed<ChartAppearance>(
    () => this.effectiveConfig().appearance ?? 'dark',
  );

  /** Active theme palette — drives Syncfusion chrome colors and the
   *  `--fc-*` CSS custom properties on the wrapper. */
  readonly palette = computed<ChartPalette>(() => resolveChartPalette(this.appearance()));

  height = input<string>('400px');
  syncCrosshairDate = input<Date | null>(null);
  syncCrosshairPrice = input<number | null>(null);
  /** Opt-in scatter-dot hover affordance — pointer cursor + `.flex-dot-hovered`
   *  emphasis on the marker under the pointer (symbol-review pane, #1751). */
  dotHover = input(false);
  /** Opt-in snap-to-bar cursor mode — the vertical crosshair locks to the
   *  nearest bar instead of tracking the pointer freely, and `barSnap`
   *  emits the snapped bar's identity (symbol-review pane, #1761). */
  snapToBar = input(false);
  /** #1805 — ring every scatter dot whose point `d` matches this bar
   *  date. Applied as a DOM class on the marker elements — NOT a config
   *  sibling — because the feed changes per cursor bar (snappedBarDate)
   *  and a config rebuild would rebind every series on each sweep. */
  highlightDate = input<string | null>(null);

  // Outputs
  crosshairDateChange = output<Date | null>();
  crosshairPriceChange = output<number | null>();
  /** Snapped-bar identity while snapToBar is on — emits on every bar
   *  change, `null` when the pointer leaves the chart or no bar resolves. */
  barSnap = output<FlexChartBarSnap | null>();
  /** Scatter-marker click — `{seriesIndex, pointIndex, datum}` parsed off
   *  the same `_Series_{N}_Point_{M}` marker id the hover path uses
   *  (symbol-review dot→occurrence clicks, #1802). Non-dot clicks emit
   *  nothing — always live; hosts that don't consume it ignore it. */
  dotClick = output<FlexChartDotClick>();
  /** X-window bounds for host paging controls (#1802) — re-emitted every
   *  time the facade recaptures axis state (load, zoom, scroll, page), so
   *  back/forward buttons track the window's real edges. */
  pagingStateChange = output<FlexChartPagingState>();
  /** Debug/testing seam — emits whenever the computed viewport or captured
   *  axis state changes, so host pages can inspect axis extents. */
  debugStateChange = output<ChartDebugSnapshot>();

  // Disable all series animations
  noAnimation = { enable: false };

  // Rect-type series (candles, column histograms) sharing a pane must overlap
  // at the bar center. Syncfusion's default side-by-side placement splits each
  // category slot into per-series slices, so 5 candle series draw as 5 narrow
  // vertical strips per day instead of a single candle + band overlays.
  readonly seriesPlacement = { enableSideBySidePlacement: false };

  // Log-mode gutter labels — owned by ChartAxisLabelService (exact-position
  // divs matching the stripLine gridlines).
  logAxisLabels = this.axisLabels.logAxisLabels;

  // Store-derived helpers (kept as aliases for readability inside the component)
  hoveredDate = this.viewport.crosshairDateLabel;
  hoveredPrice = this.viewport.crosshairPriceLabel;
  hoveredPriceTop = this.viewport.hoveredPriceTop;

  // Data transformation delegated to ChartDataAdapter
  categoryBars = this.dataAdapter.categoryBars;
  computedSeries = this.dataAdapter.computedSeries;
  mainPaneSeries = this.dataAdapter.mainPaneSeries;
  trendBandSeries = this.dataAdapter.trendBandSeries;
  stdDevLineSeries = this.dataAdapter.stdDevLineSeries;
  zigZagSeries = this.dataAdapter.zigZagSeries;
  anchoredVwapSeries = this.dataAdapter.anchoredVwapSeries;
  triggerBandSeries = this.dataAdapter.triggerBandSeries;
  /** #1799 — iv30 overlay points bound to the dedicated left-side axis
   *  (`iv30YAxis` — the right is the price axis's). */
  ivOverlaySeries = this.dataAdapter.ivOverlaySeries;
  readonly iv30AxisName = IV30_AXIS_NAME;
  // #1800 — earnings markers: scatter on the hidden bottom-edge axis.
  earningsMarkerSeries = this.dataAdapter.earningsMarkerSeries;
  readonly earningsAxisName = EARNINGS_AXIS_NAME;
  lowerPanes = this.dataAdapter.lowerPanes;
  chartAxes = this.dataAdapter.chartAxes;
  chartRows = this.dataAdapter.chartRows;


  // Chart configuration - Category axis removes gaps (like TradingView)
  // NOTE: zoomFactor/zoomPosition are NOT included here — they are imperative state
  // applied once by applyInitialZoom(). Including them would cause Syncfusion to
  // reset the user's scroll position whenever this computed re-fires.
  primaryXAxis = computed(() => {
    // Re-evaluate when the dataset changes so Syncfusion rebuilds the category axis
    // for a new symbol/interval. The axis config itself is constant.
    const barCount = this.chartData()?.bars.length ?? 0;

    const palette = this.palette();
    return {
      valueType: 'Category',
      minimum: 0,
      maximum: barCount > 0 ? barCount - 1 : undefined,
      labelStyle: { color: palette.axisText },
      lineStyle: { color: palette.axisLine },
      majorGridLines: { width: 0 },
      edgeLabelPlacement: 'Shift',
    };
  });

  onAxisLabelRender(args: SfAxisLabelRenderArgs): void {
    this.axisLabels.renderAxisLabel(args);
  }

  onTooltipRender(args: ITooltipRenderEventArgs): void {
    this.axisLabels.renderTooltip(args);
  }

  // primaryYAxis declarative config. The actual min/max are applied imperatively
  // by the lifecycle facade so the component does not mutate the chart.
  primaryYAxis = computed(() =>
    this.yAxisController.buildAxisConfig(
      !!this.effectiveConfig().logScale,
      this.lowerPanes().length,
      this.palette(),
    ),
  );

  /** Unique key that changes whenever chartData identity changes — used to key the
   *  ejs-chart element so Syncfusion is fully destroyed and recreated on new symbol load
   *  rather than receiving concurrent binding updates mid-initialization.
   */
  chartKey = computed(() => {
    const data = this.chartData();
    if (!data) return null;
    return `${data.symbol}-${data.interval}-${data.bars.length}`;
  });

  zoomSettings = computed(() => {
    const showToolbar = this.config().showZoomToolbar !== false;
    return {
      enableSelectionZooming: showToolbar,
      enableScrollbar: this.config().enableScrollbar !== false,
      enableMouseWheelZooming: false,
      mode: 'X',
      enablePan: showToolbar,
      showToolbar,
      toolbarItems: ['Zoom', 'ZoomIn', 'ZoomOut', 'Pan', 'Reset'],
      toolbarPosition: { horizontalAlignment: 'Near', verticalAlignment: 'Top' },
    };
  });

  // Disable Syncfusion's built-in crosshair — we draw our own lines so we control
  // the render path and can sync the same position across sibling charts.
  crosshair = {
    enable: false,
  };

  constructor() {
    afterNextRender(() => {
      const native = this.el.nativeElement;
      this.hoverVLineEl = native.querySelector('.crosshair-line-v');
      this.hoverHLineEl = native.querySelector('.crosshair-line-h');
      this.priceLabelEl = native.querySelector('.crosshair-price-label');
      this.dateLabelEl = native.querySelector('.crosshair-date-label');
    });

    this.lifecycleFacade.connectAndActivate(this.typedChart, this.chartData, this.effectiveConfig, this.dataAdapter.computedSeries, this.dataAdapter.ivOverlaySeries);
    this.dataAdapter.connect(this.chartData, this.effectiveConfig, this.viewport.ivYAxisViewport);
    this.axisLabels.connect(this.chartData, this.effectiveConfig);

    // Sync incoming crosshair values (from parent input/output binding) into the store
    // so the overlay component can render them. Skip when this chart is hovered.
    // Updating on null is required so crosshair lines clear when the mouse leaves the source chart.
    effect(() => {
      const syncDate = this.syncCrosshairDate();
      const syncPrice = this.syncCrosshairPrice();
      if (!this.viewport.hovered()) {
        this.viewport.setCrosshair(syncDate, syncPrice);
      }
    });

    // #1805 — apply/clear the date-hit ring without touching config
    // (cursor-snap fires per bar — a config sibling would rebind every
    // series per bar). The RAF re-apply covers marker replacement on
    // data refresh: Syncfusion rebuilds its marker DOM in its own pass.
    effect(() => {
      this.highlightDate();
      this.chartData();
      this.applyDateHighlight();
      this.zone.runOutsideAngular(() =>
        requestAnimationFrame(() => this.applyDateHighlight()));
    });

    effect(() => {
      const data = this.chartData();
      if (data && data.bars.length > 0) {
        this.viewport.resetViewport();
        this.lastCrosshairIdx = -1;
        this.lastCrosshairPriceRounded = null;
        // A new dataset invalidates any snapped identity — tell the host
        // to clear rather than carry a stale bar's highlight.
        this.clearBarSnap();
        this.clearDotHover();
      }
    });

    // Debug seam for host pages — emits on every viewport/axis-state change.
    effect(() => {
      this.debugStateChange.emit({
        viewport: this.viewport.yAxisViewport(),
        axis: this.lifecycleFacade.chartState(),
        logTicks: this.viewport.logTicks(),
      });
    });

    // Paging bounds (#1802): the facade's chartState recapture fires on
    // every window move — load (onChartLoaded), scrollbar (onScrollEnd),
    // zoom (onZoomComplete), toolbar pan (chartMouseUp — pan mutates the
    // axis then refreshAxis/refreshBound with no scrollEnd trigger), and
    // page/jumpTo (applyZoomProps → snap → recapture). The axis read is
    // imperative Syncfusion state (not a signal — it can't be tracked);
    // chartState()'s recapture is the tracked dep that fires the read.
    // Emits are deduped — chartMouseUp recaptures on every click too, so
    // unchanged bounds must not re-emit into host CD cycles.
    effect(() => {
      this.lifecycleFacade.chartState();
      const axis = this.typedChart()?.primaryXAxis;
      const pos = axis?.zoomPosition ?? 0;
      const fac = axis?.zoomFactor ?? 1;
      const EPS = 1e-6;
      const next: FlexChartPagingState = {
        canBack: pos > EPS,
        canForward: pos < 1 - fac - EPS,
        interval: this.chartData()?.interval,
      };
      const last = this.lastPagingState;
      if (
        last &&
        last.canBack === next.canBack &&
        last.canForward === next.canForward &&
        last.interval === next.interval
      ) {
        return;
      }
      this.lastPagingState = next;
      this.pagingStateChange.emit(next);
    });

    // Watch for container resize (e.g. fullscreen toggle) and refresh chart.
    // Throttle with requestAnimationFrame so multiple consecutive resize events
    // do not trigger repeated Syncfusion refreshes. Dedupe on measured size —
    // Syncfusion's scrollbar pins/restores element height during scroll
    // gestures, which would otherwise fire a full refresh on every scrollEnd.
    this.zone.runOutsideAngular(() => {
      this.resizeObserver = new ResizeObserver(() => {
        const { clientWidth, clientHeight } = this.el.nativeElement as HTMLElement;
        if (clientWidth === this.lastObservedWidth && clientHeight === this.lastObservedHeight) return;
        this.lastObservedWidth = clientWidth;
        this.lastObservedHeight = clientHeight;
        if (this.pendingResizeRaf) cancelAnimationFrame(this.pendingResizeRaf);
        this.pendingResizeRaf = requestAnimationFrame(() => {
          this.pendingResizeRaf = null;
          this.lifecycleFacade.refresh();
        });
      });
      this.resizeObserver.observe(this.el.nativeElement);
    });
  }

  ngOnDestroy(): void {
    this.clearDotHover();
    if (this.pendingResizeRaf) cancelAnimationFrame(this.pendingResizeRaf);
    this.resizeObserver?.disconnect();
  }

  onChartMouseMove(event: IMouseEventArgs): void {
    // Run the fast path outside Angular change detection. Only re-enter the zone
    // when a store value actually changes.
    this.zone.runOutsideAngular(() => {
      this.updateDotHover(event);
      const data = this.chartData();
      const state = this.lifecycleFacade.chartState();
      if (!data || data.bars.length === 0 || !state) return;

      let crosshairIdx = -1;
      let crosshairDate: Date | null = null;
      let crosshairPrice: number | null = null;

      // Map mouse X to the nearest bar index using the facade-captured axis snapshot.
      // Clamp to the actual bar range so a Syncfusion-visible-range that was stretched
      // by out-of-range series points cannot return an off-by-N date.
      const xAxis = state.xAxis;
      const pixelX = event.x - xAxis.rect.x;
      if (pixelX >= 0 && pixelX <= xAxis.rect.width) {
        const { min, delta } = xAxis.visibleRange;
        const rawIdx = Math.round(min + (pixelX / xAxis.rect.width) * delta);
        const idx = Math.max(0, Math.min(data.bars.length - 1, rawIdx));
        crosshairIdx = idx;
        crosshairDate = new Date(data.bars[idx].x);
      }

      // Compute price from primary Y-axis under the mouse pointer, or fall back to the
      // hovered bar's close price when the cursor is in a lower indicator pane. This gives
      // a meaningful price to sync to the other charts so the horizontal crosshair can
      // propagate even when the mouse is not in the primary price pane.
      const yAxis = state.yAxis;
      const pixelY = event.y - yAxis.rect.y;
      const insidePrimaryY = pixelY >= 0 && pixelY <= yAxis.rect.height;
      if (insidePrimaryY) {
        crosshairPrice = this.yAxisController.priceFromPixel(
          !!this.effectiveConfig().logScale,
          pixelY,
          yAxis.rect,
          yAxis.visibleRange,
        );
      } else if (crosshairIdx !== -1) {
        const bar = data.bars[crosshairIdx];
        if (bar) crosshairPrice = bar.close;
      }

      // Move the hovered crosshair lines whenever the cursor is inside the chart's
      // X bounds — this includes the lower indicator panes.
      // The price label only follows when the cursor is inside the primary Y-axis.
      const insideX = pixelX >= 0 && pixelX <= xAxis.rect.width;
      if (insideX) {
        // Snap mode (#1761): the V-line locks to the snapped bar's position —
        // the inverse of the index mapping above, so the line sits at the
        // center of the round-catchment that produced crosshairIdx. The
        // delta>0 guard keeps a single-bar view from dividing by zero.
        const lineX =
          this.snapToBar() && xAxis.visibleRange.delta > 0
            ? xAxis.rect.x +
              ((crosshairIdx - xAxis.visibleRange.min) / xAxis.visibleRange.delta) *
                xAxis.rect.width
            : event.x;
        this.positionHoverCrosshair(lineX, event.y);
        // The date label rides the V-line (same x the line lands on, so
        // snapToBar centers it on the bar). The sync overlay positions it
        // on sibling charts instead.
        this.positionDateLabel(lineX);
        if (insidePrimaryY) {
          this.positionPriceLabel(event.y);
        } else {
          this.hidePriceLabel();
        }
      } else {
        this.hideHoverCrosshair();
        this.hideDateLabel();
        this.hidePriceLabel();
      }

      // Sync to other charts whenever the hovered bar or rounded price changes.
      const priceRounded = crosshairPrice !== null ? Math.round(crosshairPrice) : null;
      const crosshairChanged =
        crosshairIdx !== -1 &&
        (crosshairIdx !== this.lastCrosshairIdx || priceRounded !== this.lastCrosshairPriceRounded);

      // Snap emission (#1761): the resolved bar index while snapToBar is on;
      // -1 (→ null emit) when the pointer is outside the X plot bounds.
      const snappedIdx = this.snapToBar() && insideX ? crosshairIdx : -1;
      const snapChanged = snappedIdx !== this.lastSnappedIdx;

      if (crosshairChanged || !this.viewport.hovered() || snapChanged) {
        this.zone.run(() => {
          if (!this.viewport.hovered()) {
            this.viewport.setHovered(true);
          }
          if (crosshairChanged) {
            this.lastCrosshairIdx = crosshairIdx;
            this.lastCrosshairPriceRounded = priceRounded;
            this.viewport.setHoveredPriceTop(event.y);
            if (crosshairDate) this.viewport.setCrosshairDate(crosshairDate);
            if (crosshairPrice !== null) this.viewport.setCrosshairPrice(crosshairPrice);
            this.broadcastCrosshair(crosshairDate, crosshairPrice);
          }
          if (snapChanged) {
            this.lastSnappedIdx = snappedIdx;
            this.barSnap.emit(
              snappedIdx === -1
                ? null
                : {
                    index: snappedIdx,
                    date: data.bars[snappedIdx].date,
                    interval: data.interval,
                  },
            );
          }
        });
      }
    });
  }

  /** Scatter-marker hit resolve: `event.target` is the DOM id Syncfusion
   *  stamps on the element under the pointer — `{chartId}_Series_{s}_Point_{p}`
   *  for scatter markers (scatter-series.js). `chart.series` is sorted in
   *  place by zOrder before `series.index` is assigned (chart.js
   *  calculateVisibleSeries), so the id's series index addresses
   *  `chart.series` directly. Internal-but-stable format — version-pinned
   *  to this Syncfusion release; an upgrade should smoke-test hover.
   *  Same idiom as options-contract-chart. Line/band/price hits and
   *  non-marker targets resolve null. */
  private scatterHit(target: string): { seriesIndex: number; pointIndex: number } | null {
    const m = /_Series_(\d+)_Point_(\d+)/.exec(target ?? '');
    if (!m) return null;
    const seriesIndex = Number(m[1]);
    if (this.typedChart()?.series?.[seriesIndex]?.type !== 'Scatter') return null;
    return { seriesIndex, pointIndex: Number(m[2]) };
  }

  private updateDotHover(event: IMouseEventArgs): void {
    if (!this.dotHover()) {
      this.clearDotHover();
      return;
    }
    const target = event.target ?? '';
    const el = this.scatterHit(target)
      ? this.el.nativeElement.querySelector(`[id="${target}"]`)
      : null;
    if (el === this.hoveredDotEl) return;
    this.hoveredDotEl?.classList.remove('flex-dot-hovered');
    this.hoveredDotEl = el;
    el?.classList.add('flex-dot-hovered');
    this.el.nativeElement.style.cursor = el ? 'pointer' : '';
  }

  /** Scatter-dot click resolution (#1802): the same marker-id parse as
   *  the hover path (`scatterHit`), re-verified against
   *  `series[s].type === 'Scatter'` before emitting. The bound datum
   *  rides along so hosts resolve identity without re-indexing the
   *  series config (`series.dataSource[p]` is the scatter point in draw
   *  order — Syncfusion renders scatter unaggregated, so the marker's
   *  Point index addresses dataSource directly). Emission is gated on a
   *  live dataset so `interval` stays non-optional on the payload. */
  /** #1805 — `IMouseEventArgs` carries no modifier keys, so the native
   *  mousedown (always ordered before `chartMouseClick`) snapshots
   *  `shiftKey` for the dotClick payload. */
  private lastMouseShift = false;

  onChartMouseDown(event: MouseEvent): void {
    this.lastMouseShift = event.shiftKey;
  }

  onChartMouseClick(event: IMouseEventArgs): void {
    const hit = this.scatterHit(event.target ?? '');
    const data = this.chartData();
    if (!hit || !data) return;
    this.dotClick.emit({
      seriesIndex: hit.seriesIndex,
      pointIndex: hit.pointIndex,
      datum: this.typedChart()?.series?.[hit.seriesIndex]?.dataSource?.[hit.pointIndex],
      interval: data.interval,
      shiftKey: this.lastMouseShift,
    });
  }

  private clearDotHover(): void {
    this.hoveredDotEl?.classList.remove('flex-dot-hovered');
    this.hoveredDotEl = null;
    this.el.nativeElement.style.cursor = '';
  }

  /** #1805 — date-focus ring: every scatter marker whose bound point
   *  carries `d === highlightDate` gets `.flex-dot-date-hit`. Marker
   *  elements are found by the same `_Series_{N}_Point_{M}` id the
   *  hover/click paths parse — `series[s].dataSource[p]` is the same
   *  index space (suffix match, scoped to this chart's DOM, so the
   *  generated id prefix doesn't need reconstructing). */
  private applyDateHighlight(): void {
    for (const el of this.highlightedDotEls) el.classList.remove('flex-dot-date-hit');
    this.highlightedDotEls = [];
    const date = this.highlightDate();
    if (!date) return;
    const series = this.typedChart()?.series ?? [];
    for (let si = 0; si < series.length; si++) {
      if (series[si].type !== 'Scatter') continue;
      const pts = series[si].dataSource as { d?: string }[] | undefined;
      pts?.forEach((p, pi) => {
        if (p?.d === date) {
          const el: Element | null = this.el.nativeElement.querySelector(`[id$="_Series_${si}_Point_${pi}"]`);
          if (el) {
            el.classList.add('flex-dot-date-hit');
            this.highlightedDotEls.push(el);
          }
        }
      });
    }
  }

  onChartMouseLeave(): void {
    this.clearDotHover();
    this.cancelPriceLabelRaf();
    this.cancelDateLabelRaf();
    this.cancelHoverCrosshairRaf();
    this.hideHoverCrosshair();
    this.hideDateLabel();
    this.viewport.setHovered(false);
    this.viewport.clearCrosshair();
    this.viewport.setHoveredPriceTop(null);
    this.lastCrosshairIdx = -1;
    this.lastCrosshairPriceRounded = null;
    this.clearBarSnap();
    this.broadcastCrosshair(null, null);
  }

  /** Emit the null-snap once when a snap is active — unguarded by the
   *  snapToBar input so a flip-off or leave can't strand a stale
   *  highlight on the host. */
  private clearBarSnap(): void {
    if (this.lastSnappedIdx === -1) return;
    this.lastSnappedIdx = -1;
    this.barSnap.emit(null);
  }

  private positionHoverCrosshair(x: number, y: number): void {
    if (this.pendingHoverCrosshairRaf) {
      cancelAnimationFrame(this.pendingHoverCrosshairRaf);
    }
    this.pendingHoverCrosshairRaf = requestAnimationFrame(() => {
      this.pendingHoverCrosshairRaf = null;
      const vLine = this.hoverVLineEl;
      const hLine = this.hoverHLineEl;
      if (vLine && hLine) {
        vLine.style.display = 'block';
        hLine.style.display = 'block';
        vLine.style.left = `${x}px`;
        hLine.style.top = `${y}px`;
      }
    });
  }

  private hideHoverCrosshair(): void {
    if (this.hoverVLineEl) this.hoverVLineEl.style.display = 'none';
    if (this.hoverHLineEl) this.hoverHLineEl.style.display = 'none';
  }

  private cancelHoverCrosshairRaf(): void {
    if (this.pendingHoverCrosshairRaf) {
      cancelAnimationFrame(this.pendingHoverCrosshairRaf);
      this.pendingHoverCrosshairRaf = null;
    }
  }

  private positionPriceLabel(y: number): void {
    if (this.pendingPriceLabelRaf) {
      cancelAnimationFrame(this.pendingPriceLabelRaf);
    }
    this.pendingPriceLabelRaf = requestAnimationFrame(() => {
      this.pendingPriceLabelRaf = null;
      const label = this.priceLabelEl;
      if (label) {
        label.style.display = 'block';
        label.style.top = `${y}px`;
      }
    });
  }

  private hidePriceLabel(): void {
    if (this.priceLabelEl) {
      this.priceLabelEl.style.display = 'none';
    }
  }

  private cancelPriceLabelRaf(): void {
    if (this.pendingPriceLabelRaf) {
      cancelAnimationFrame(this.pendingPriceLabelRaf);
      this.pendingPriceLabelRaf = null;
    }
  }

  /** Date-label x placement — centers the label on the V-line but clamps
   *  inside the wrapper so it can't slide half off-chart at the left and
   *  right edges. Display is set before measuring: offsetWidth reads 0
   *  while the element is display:none. */
  private positionDateLabel(x: number): void {
    if (this.pendingDateLabelRaf) {
      cancelAnimationFrame(this.pendingDateLabelRaf);
    }
    this.pendingDateLabelRaf = requestAnimationFrame(() => {
      this.pendingDateLabelRaf = null;
      const label = this.dateLabelEl;
      if (!label || !this.hoveredDate()) return;
      label.style.display = 'block';
      const half = label.offsetWidth / 2;
      const max = this.el.nativeElement.clientWidth - half;
      label.style.left = `${Math.min(Math.max(x, half), Math.max(half, max))}px`;
    });
  }

  private hideDateLabel(): void {
    if (this.dateLabelEl) {
      this.dateLabelEl.style.display = 'none';
    }
  }

  private cancelDateLabelRaf(): void {
    if (this.pendingDateLabelRaf) {
      cancelAnimationFrame(this.pendingDateLabelRaf);
      this.pendingDateLabelRaf = null;
    }
  }

  private broadcastCrosshair(date: Date | null, price: number | null): void {
    this.crosshairDateChange.emit(date);
    this.crosshairPriceChange.emit(price);
  }

  onChartLoaded(): void {
    // Refresh the captured axis state now that the chart has finished rendering
    // and the axis rects are available. This is required before mouse-move can
    // position the custom crosshair overlay.
    this.lifecycleFacade.refreshChartState();
  }

  onChartMouseUp(): void {
    // Toolbar pan mutates the axis then calls refreshAxis/refreshBound
    // internally — no zoomComplete or scrollEnd trigger (zooming.js
    // panComplete). Mouse-up is the gesture end, so recapture the axis
    // state here or pager bounds + the debug seam go stale after a pan.
    // Deduped downstream (lastPagingState / same-object signal sets are
    // cheap), so plain clicks recapturing too is harmless.
    this.lifecycleFacade.refreshChartState();
  }

  onZoomComplete(event: IZoomCompleteEventArgs): void {
    if (!event.currentVisibleRange) return;
    this.lifecycleFacade.snapYAxisToVisibleRange(
      event.currentVisibleRange.min ?? 0,
      event.currentVisibleRange.max ?? 0,
    );
    // snapYAxisToVisibleRange doesn't recapture chart state — without
    // this the pager bounds + crosshair overlay anchors go stale on zoom.
    this.lifecycleFacade.refreshChartState();
  }

  onScrollEnd(): void {
    this.lifecycleFacade.snapYAxisToCurrentVisibleRange();
  }

  /** Page the X window one screen in `direction` (+1 forward, -1 back) —
   *  #1802 host controls. No-op at the data bounds. */
  page(direction: -1 | 1): void {
    this.lifecycleFacade.pageX(direction);
  }

  /** Jump the X window to a data bound — `start` earliest, `end` latest. */
  jumpTo(edge: 'start' | 'end'): void {
    this.lifecycleFacade.jumpToX(edge);
  }

  /** Center the X window on bar `index` (#1805 go-to-date + row→chart
   *  nav) — resolves to a zoomPosition through the same pan path the
   *  pager controls ride. Out-of-range indices clamp to the bounds. */
  goToIndex(index: number): void {
    this.lifecycleFacade.goToXIndex(index);
  }

  /** Navigate to the bar dated `date` (#1805) — an exact date match
   *  resolves to its bar; a date between bars resolves to the first
   *  later bar (a weekend/holiday lands on the next session), and a
   *  date off either end clamps to the bound bar. No-op on an empty
   *  dataset. */
  goToDate(date: string): void {
    const bars = this.chartData()?.bars;
    if (!bars?.length) return;
    const idx = bars.findIndex((b) => b.date >= date);
    this.goToIndex(idx === -1 ? bars.length - 1 : idx);
  }
}
