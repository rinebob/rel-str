/**
 * Signal Detail Component
 *
 * Detail panel for the review interface.
 *
 * Supports two chart layouts:
 * - Single: one D/2D/W/M chart controlled by `selectedInterval`.
 * - Triple: D/W/M charts stacked, with a shared crosshair for visual alignment.
 *
 * HTF-derived indicators (weekly zone windows on daily, monthly zone windows on weekly,
 * signal dots, and ST Trend Rider dots) are computed from the chart store data and injected
 * into the base indicator list before being passed to the flex chart component.
 */
import { Component, inject, ChangeDetectionStrategy, output, computed, signal, input, effect, viewChildren, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';


import { ChartStore } from '../../stores/chart.store';
import {
  DEFAULT_CHART_INTERVALS,
  DEFAULT_CHART_INDICATORS,
  DEFAULT_CHART_STRATEGIES,
} from '../../stores/chart.store';
import type { ChartDataset } from '../../../heatmap-chart/heatmap-chart.types';
import { FlexChartComponent } from '../../../shared/components/flex-chart/flex-chart.component';
import { BarsInterval } from '../../../../core/models/partner.types';
import { UiStateService, ChartLayout } from '../../../../core/services/ui-state.service';
import type { FlexChartConfig, FlexChartBarSnap, FlexChartDotClick, FlexChartInterval, FlexChartPagingState, IndicatorConfig, PriceBar, ChartRange } from '../../../shared/components/flex-chart/flex-chart.types';
import { ChartIntervalKey } from '../../../shared/components/flex-chart/flex-chart.types';
import { ST_SIGNAL_DOTS_INDICATOR } from '../../../shared/components/flex-chart/indicators/st-signal-dots.indicator';
import {
  ST_TRIGGER_BANDS_DOTS_INDICATOR,
  ST_TRIGGER_BANDS_INDICATOR,
} from '../../../shared/components/flex-chart/indicators/st-trigger-bands.indicator';
import { ChartToolbarComponent } from '../chart-toolbar/chart-toolbar.component';
import { SymbolListActionsComponent } from '../symbol-list-actions/symbol-list-actions.component';
import {
  buildBaseIndicators,
  buildConfigForId,
  addChartExtras,
  createExtrasSignals,
  ST_ZONE_WINDOW_MONTHLY_INDICATOR,
  ST_ZONE_WINDOW_WEEKLY_INDICATOR,
  ST_ZONE_V1_UPTICK_DOTS_INDICATOR,
  ST_ZONE_V2_UPTICK_DOTS_INDICATOR,
  injectCallableIndicatorData,
  injectTriggerBandsData,
  RESPONSE_INTERVAL_KEY,
  convertTriggerBandsDotMarkers,
  bindTriggerBandsRequest,
  chartIntervalKey,
  earningsMarkerInputs,
  iv30Points,
  ST_IV30_OVERLAY_INDICATOR,
} from '../../utils/chart-indicators';
import type { DotDisposition } from '../../utils/chart-indicators';
import { aggregateDailyPriceBarsToTwoDay } from '../../../shared/components/flex-chart/two-day-bars';
import { ChartToolbarStateService } from '../../services/chart-toolbar-state.service';
import { IvSeriesStore } from '../../stores/iv-series.store';
import { SymbolHistoryStore } from '../../stores/symbol-history.store';
import { IndicatorSeriesStore } from '../../stores/indicator-series.store';
import type { IntervalData, SymbolIndicatorSeriesResponse } from '../../common/indicator.types';
import type { SymbolListDef } from '../../common/symbol-list-defs';

/** Approximate trading-bar counts used by {@link SignalDetailComponent.rangeBarsFor}. */
const TRADING_DAYS_PER_YEAR = 252;   /** ~252 trading sessions per calendar year. */
const WEEKS_PER_YEAR = 52;           /** Calendar weeks per year. */
const MONTHS_PER_YEAR = 12;          /** Calendar months per year. */
const TRADING_DAYS_PER_MONTH = 21;   /** ~21 trading sessions per calendar month. */
const WEEKS_PER_MONTH = 4.33;        /** Average calendar weeks per month (52/12). */
const TWO_DAY_BARS_PER_YEAR = 126;   /** ~126 2-trading-day pairs per calendar year (#1826). */
const TWO_DAY_BARS_PER_MONTH = 10.5; /** ~10.5 2-trading-day pairs per calendar month (#1826). */
const ALL_BARS_MAX = 99999;          /** Sentinel passed to visibleBars to show all available bars. */

/** #1827 — the FE `ChartIntervalKey` spellings vs the callable's
 *  `intervals` block keys — hoisted to chart-indicators
 *  (`RESPONSE_INTERVAL_KEY`) so every surface shares the one bridge. */

@Component({
  selector: 'app-signal-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FlexChartComponent, ChartToolbarComponent, SymbolListActionsComponent],
  templateUrl: './signal-detail.component.html',
  styleUrl: './signal-detail.component.scss',
})
export class SignalDetailComponent {

  // ==========================================================================
  // Static constants and pure functions
  // ==========================================================================

  /** Pure function: converts a range preset to an approximate bar count for the given interval.
   *  Numeric members ('25'|'50'|'100') are literal bar counts on every interval;
   *  calendar presets multiply calendar units by the average bars-per-period.
   */
  private static rangeBarsFor(interval: FlexChartInterval, range: ChartRange): number {
    const literalBars = Number(range);
    if (!Number.isNaN(literalBars)) return literalBars;

    const barsPerYear = interval === 'TWO_DAY' ? TWO_DAY_BARS_PER_YEAR
      : interval === BarsInterval.WEEKLY ? WEEKS_PER_YEAR
      : interval === BarsInterval.MONTHLY ? MONTHS_PER_YEAR
      : TRADING_DAYS_PER_YEAR;
    const barsPerMonth = interval === 'TWO_DAY' ? TWO_DAY_BARS_PER_MONTH
      : interval === BarsInterval.WEEKLY ? WEEKS_PER_MONTH
      : interval === BarsInterval.MONTHLY ? 1
      : TRADING_DAYS_PER_MONTH;

    switch (range) {
      case '6m': return Math.round(6 * barsPerMonth);
      case '1y': return barsPerYear;
      case '5y': return Math.round(5 * barsPerYear);
      default:   return ALL_BARS_MAX;
    }
  }

  /** Pure function: builds the filtered indicator config list for one interval.
   *  Starts from the registered base configs, keeps only IDs in `ids`, then overlays
   *  any callable-response data (zone values, band data) from `response` when available.
   *  Returns the base-filtered list unchanged when bars or response are absent.
   */
  private static baseIndicatorsFor(
    key: ChartIntervalKey,
    ids: Set<string>,
    response: SymbolIndicatorSeriesResponse | undefined,
    bars: PriceBar[] | undefined,
    triggerBandsIntervalData?: IntervalData,
  ): IndicatorConfig[] {
    const base = buildBaseIndicators(key).filter(cfg => ids.has(cfg.type));
    // Add configs for selected non-default indicators (e.g. STD_DEV_LINES)
    const defaultIds = new Set(base.map(cfg => cfg.type as string));
    const extras = [...ids]
      .filter(id => !defaultIds.has(id))
      .map(id => buildConfigForId(id))
      .filter((cfg): cfg is IndicatorConfig => cfg !== undefined);
    const all = [...base, ...extras];
    // #1827 — the FE key ('two-day') differs from the response key ('twoDay');
    // without the bridge every 2D data read silently resolves undefined.
    const intervalData = response?.intervals[RESPONSE_INTERVAL_KEY[key]];
    const injected = !intervalData || !bars || bars.length === 0
      ? all
      : injectCallableIndicatorData(all, intervalData, bars, `signal-detail:${key}`);
    // Trigger Bands arrive on a separate opt-in response — its own injector so
    // the default path neither blanks nor is invalidated by it.
    return injectTriggerBandsData(injected, triggerBandsIntervalData, bars, `signal-detail:${key}`);
  }

  /** Pure function: assembles a `FlexChartConfig` for one chart in triple mode.
   *  Accepts all reactive values as explicit parameters so computed call sites
   *  control dependency tracking — no hidden signal reads inside this function.
   */
  private static tripleChartConfig(
    interval: FlexChartInterval,
    indicators: IndicatorConfig[],
    rangeBars: number,
    showZoomToolbar: boolean,
    logScale: boolean,
  ): FlexChartConfig {
    return {
      indicators,
      showCrosshair: true,
      showZoomToolbar,
      enableScrollbar: true,
      visibleBars: rangeBars,
      interval: chartIntervalKey(interval),
      logScale,
    };
  }

  // ==========================================================================
  // Injected services
  // ==========================================================================

  /** @internal */
  readonly chartStore = inject(ChartStore);
  /** @internal */
  readonly uiStateService = inject(UiStateService);
  /** @internal */
  readonly historyStore = inject(SymbolHistoryStore);
  /** @internal */
  readonly indicatorStore = inject(IndicatorSeriesStore);
  /** Page-scoped toolbar state — hoisted (#1232/#1255) so the page-level
   *  merged toolbar and this component's charts share one source. Provided
   *  by the hosting page component. */
  readonly toolbarState = inject(ChartToolbarStateService);
  /** Session-cached `iv30` series for the IV overlay (#1799). */
  private readonly ivSeriesStore = inject(IvSeriesStore);

  // ==========================================================================
  // Enum re-exports, inputs, outputs
  // ==========================================================================

  /** Exposed for template comparisons — Angular templates cannot reference imported enums directly. */
  readonly BarsInterval = BarsInterval;
  readonly ChartLayout = ChartLayout;

  /** Symbol to display. When non-null the chart panel renders; null collapses it. */
  manualSymbol = input<string | null>(null);
  listCatalog = input.required<SymbolListDef[]>();
  /** 0-based index of this symbol within the review queue, or -1 when not in queue. */
  symbolIndex = input<number>(-1);
  /** Total number of symbols in the review queue. */
  symbolCount = input<number>(0);
  /** When false, the in-template toolbar is suppressed — the host page renders
   *  its own merged toolbar bound to the same `ChartToolbarStateService`
   *  (chart-view, #1232/#1255). Charts are unaffected. */
  showToolbar = input(true);
  /** Enables the scatter-dot hover affordance on the hosted charts —
   *  pointer cursor + marker emphasis while the pointer is over a dot
   *  (symbol-review pane, #1751). Off elsewhere. */
  dotHover = input(false);
  /** Enables snap-to-bar cursor mode on the hosted charts — the vertical
   *  crosshair locks to the nearest bar and `barSnap` carries the snapped
   *  bar's identity (symbol-review pane, #1761). Off elsewhere. */
  snapToBar = input(false);
  /** Enables the chart pager — start/back/forward/end buttons floating
   *  top-right of the chart area (symbol-review pane, #1802). Off
   *  elsewhere. Paging is PER-CHART: the buttons move whichever chart is
   *  active (single layout's one chart, or the clicked cell in triple —
   *  the same `activeChartInterval` the toolbar's indicator options
   *  target). Not synced across cells: W/M/D share no common bar grid,
   *  so moving all three by one screen couldn't align dates anyway. */
  pager = input(false);
  /** #1805 — curation dispositions for the daily zone dots, keyed
   *  `${d}|${signalType}` (the identity #1802 stamps on each point).
   *  Accepted dots gain a backing ring; rejected dots leave the emitted
   *  series and render as cross ghosts. Daily-grain joins only — a W/M
   *  dot's `d` is the week/month anchor and can't join a daily row,
   *  same gate as `onDotClick`; a 2D dot's `d` is the pair END-date (a
   *  real trading day), so 2D dots DO join daily-grain rows (#1827).
   *  Absent → all dots undecided (chart-view, quick-charts — no review
   *  state). */
  dotDispositions = input<ReadonlyMap<string, DotDisposition> | null>(null);
  /** #1805 — the bar date to ring on the daily chart: the review pane
   *  feeds its snapped-bar date (chart cursor) or a hovered row's date.
   *  Bound straight to the daily flex-chart's `highlightDate` — a DOM
   *  class on the markers, not a config rebuild. W/M dots carry their
   *  own anchor dates so a daily-grain date can't ring them. */
  highlightBarDate = input<string | null>(null);
  /** Emits when the user toggles the active symbol's list membership. */
  toggleList = output<{ symbol: string; listKey: string }>();
  /** Emits when the user clicks the previous-symbol nav button. */
  prevSymbol = output<void>();
  /** Emits when the user clicks the next-symbol nav button. */
  nextSymbol = output<void>();
  /** Snapped-bar identity from whichever chart the pointer is over —
   *  `{index, date, interval}` or `null` when the pointer leaves. */
  barSnap = output<FlexChartBarSnap | null>();
  /** Scatter-dot click passthrough from whichever chart it lands on —
   *  `{seriesIndex, pointIndex, datum}` (#1802 dot→occurrence toggle). */
  dotClick = output<FlexChartDotClick>();

  /** The hosted flex-chart instances — DOM order (W, M, D in triple;
   *  the one chart in single). */
  private readonly flexCharts = viewChildren(FlexChartComponent);

  /** Latest X-window bounds per interval, emitted by each chart's
   *  `pagingStateChange` (#1802). Keyed by the emitting chart's own
   *  `chartData().interval` — stamped on the payload — so the map and
   *  `activeChart()` can never disagree on which chart the bounds
   *  describe. */
  private readonly pagingStates = signal<Partial<Record<FlexChartInterval, FlexChartPagingState>>>({});

  /** Bounds of the chart the pager acts on — single layout's one chart,
   *  or the active cell's chart in triple (see `pager` input doc). */
  readonly pagingState = computed<FlexChartPagingState>(() => {
    const charts = this.flexCharts();
    const target =
      charts.length === 1
        ? charts[0]?.chartData()?.interval
        : this.activeChartInterval();
    return (
      (target !== undefined && this.pagingStates()[target]) || {
        canBack: false,
        canForward: false,
      }
    );
  });

  /** Record a chart's bounds — keyed off the `interval` the chart
   *  stamps on its own `pagingStateChange` payload (single key source;
   *  the template passes no interval literal). */
  onChartPagingState(state: FlexChartPagingState): void {
    if (state.interval === undefined) return;
    this.pagingStates.update((m) => ({ ...m, [state.interval!]: state }));
  }

  /** Pager button handlers — route to the pageable chart. */
  pageActive(direction: -1 | 1): void {
    this.activeChart()?.page(direction);
  }

  jumpToActive(edge: 'start' | 'end'): void {
    this.activeChart()?.jumpTo(edge);
  }

  /** The chart the pager moves — the only chart in single layout, else
   *  the active cell's (matching `activeChartInterval`, same targeting
   *  the toolbar's indicator options use). */
  private activeChart(): FlexChartComponent | undefined {
    const charts = this.flexCharts();
    if (charts.length <= 1) return charts[0];
    const active = this.activeChartInterval();
    return charts.find((c) => c.chartData()?.interval === active) ?? charts[0];
  }

  /** The daily cell's chart — the only chart in single layout, else the
   *  chart whose dataset interval is DAILY. Row→chart nav targets this
   *  one: the occurrence rows are daily-grain, so the daily pane is the
   *  chart whose bars join a row's `signalBarDate` exactly. */
  private dailyChart(): FlexChartComponent | undefined {
    const charts = this.flexCharts();
    if (charts.length <= 1) return charts[0];
    return (
      charts.find((c) => c.chartData()?.interval === BarsInterval.DAILY) ?? charts[0]
    );
  }

  /** #1805 — row→chart nav: pan the DAILY chart's window so the bar
   *  dated `date` sits mid-window. Documented target choice (AC5):
   *  always the daily cell in triple (the row grain), the single chart
   *  otherwise — never the active cell, which may be W/M where a daily
   *  bar date can't land exactly. `goToDate` resolves between-bars
   *  dates to the first later bar. No-ops while no chart is mounted
   *  (viewChildren empty during the initial bars fetch) — the row's
   *  `.bar-hit` ring still lands via snappedBarDate; the window is
   *  brief enough that queuing the target isn't worth the state. */
  navigateToBarDate(date: string): void {
    this.dailyChart()?.goToDate(date);
  }

  /** #1805 — go-to-date pane control: pan whichever chart the pager
   *  would move (single layout's chart, or the active cell in triple).
   *  Same `goToDate` resolution — a between-bars or weekend date lands
   *  on the next session's bar. */
  goToActiveChartDate(date: string): void {
    this.activeChart()?.goToDate(date);
  }

  // ==========================================================================
  // UI state signals
  // ==========================================================================

  /** True while `manualSymbol` is set — drives `@if (showChart())` in the template. */
  showChart = computed(() => !!this.manualSymbol());

  /** Crosshair date shared across all three charts in triple layout for visual alignment. */
  crosshairDate = signal<Date | null>(null);
  /** Crosshair price shared across all three charts in triple layout for visual alignment. */
  crosshairPrice = signal<number | null>(null);

  // Toolbar view state lives in the page-scoped ChartToolbarStateService —
  // aliased here so template bindings and local computeds stay unchanged.
  readonly selectedInterval = this.toolbarState.selectedInterval;
  readonly activeRange = this.toolbarState.activeRange;
  readonly showZoomToolbar = this.toolbarState.showZoomToolbar;
  readonly activeChartInterval = this.toolbarState.activeChartInterval;
  readonly activeInterval = this.toolbarState.activeInterval;
  readonly logScale = this.toolbarState.logScale;
  private readonly selectedIdsByInterval = this.toolbarState.selectedIdsByInterval;
  private readonly indicatorScope = this.toolbarState.indicatorScope;
  readonly activeChartIndicatorOptions = this.toolbarState.activeChartIndicatorOptions;
  readonly activeSelectedIndicatorIds = this.toolbarState.activeSelectedIndicatorIds;

  // ==========================================================================
  // Chart store data aliases
  // ==========================================================================

  /** Daily price bars from the chart store, re-exposed for local computed use. */
  readonly chartData = computed(() => this.chartStore.dailyData());
  /** Weekly price bars from the chart store, re-exposed for local computed use. */
  readonly chartDataWeekly = computed(() => this.chartStore.weeklyData());
  /** Monthly price bars from the chart store, re-exposed for local computed use. */
  readonly chartDataMonthly = computed(() => this.chartStore.monthlyData());
  /** True while the chart store is fetching bars for the current symbol. */
  readonly chartLoading = computed(() => this.chartStore.loading());

  // ==========================================================================
  // Range bars
  // ==========================================================================

  /** The given chart's own range selection — per-chart state lives in the
   *  toolbar service keyed by `ChartIntervalKey`. */
  private rangeFor(key: ChartIntervalKey): ChartRange {
    return this.toolbarState.rangesByInterval()[key];
  }

  /** Bar count for the active single-mode interval + that chart's range. Passed to `chartConfig`. */
  rangeBars        = computed(() => SignalDetailComponent.rangeBarsFor(this.selectedInterval(), this.rangeFor(chartIntervalKey(this.selectedInterval()))));
  /** Bar count for the daily chart in triple mode. */
  private rangeBarsDaily   = computed(() => SignalDetailComponent.rangeBarsFor(BarsInterval.DAILY,   this.rangeFor(ChartIntervalKey.DAILY)));
  /** Bar count for the weekly chart in triple mode. */
  private rangeBarsWeekly  = computed(() => SignalDetailComponent.rangeBarsFor(BarsInterval.WEEKLY,  this.rangeFor(ChartIntervalKey.WEEKLY)));
  /** Bar count for the monthly chart in triple mode. */
  private rangeBarsMonthly = computed(() => SignalDetailComponent.rangeBarsFor(BarsInterval.MONTHLY, this.rangeFor(ChartIntervalKey.MONTHLY)));

  // ==========================================================================
  // Active chart data and single-mode config
  // ==========================================================================

  /** Dataset for the single-chart view — switches between daily/weekly/monthly bars
   *  as `selectedInterval` changes. Not used in triple mode (each chart has its own input).
   *  'TWO_DAY' folds the FULL loaded daily series via the shared fold (#1826) —
   *  never a viewport slice — and stamps 'TWO_DAY' so payloads carry the real
   *  interval. */
  activeChartData = computed<ChartDataset | null>(() => {
    const interval = this.selectedInterval();
    if (interval === BarsInterval.WEEKLY) return this.chartDataWeekly();
    if (interval === BarsInterval.MONTHLY) return this.chartDataMonthly();
    if (interval === 'TWO_DAY') {
      const daily = this.chartData();
      return daily ? { ...daily, interval: 'TWO_DAY', bars: aggregateDailyPriceBarsToTwoDay(daily.bars) } : null;
    }
    return this.chartData();
  });

  /** Chart config for single-chart mode. Switches indicators and interval key with
   *  `selectedInterval`. For triple mode use `chartConfigDaily/Weekly/Monthly`.
   */
  chartConfig = computed<FlexChartConfig>(() => {
    const interval = this.selectedInterval();
    const indicators = {
      [BarsInterval.DAILY]: () => this.dailyIndicators(),
      [BarsInterval.WEEKLY]: () => this.weeklyIndicators(),
      TWO_DAY: () => this.twoDayIndicators(),
      [BarsInterval.MONTHLY]: () => this.monthlyIndicators(),
    }[interval]();
    return {
      ...SignalDetailComponent.tripleChartConfig(
        interval, indicators, this.rangeBars(), this.showZoomToolbar(), this.logScale(),
      ),
      // #1800 — tooltip infra is opt-in; enable it while the IV overlay is
      // active (daily only — the option never exists on W/M) so the
      // earnings-marker and IV-line labels actually render.
      showTooltips: interval === BarsInterval.DAILY && this.ivOverlaySelected(),
    };
  });

  // ==========================================================================
  // Backend callable response + HTF extras
  // (dailyIntervalData / weeklyIntervalData must be declared before extras)
  // ==========================================================================

  /** Cached callable response containing backend-computed indicator series, signal dots,
   *  and HTF window data. Keyed by symbol + bars version + filter sets so stale data is
   *  never returned after a symbol change or bars refresh.
   */
  indicatorResponse = computed(() => {
    const symbol = this.manualSymbol();
    const version = this.chartStore.symbolDataVersion();
    if (!symbol || !version) return undefined;
    return this.indicatorStore.responseFor()(
      symbol,
      version,
      DEFAULT_CHART_INTERVALS,
      DEFAULT_CHART_INDICATORS,
      DEFAULT_CHART_STRATEGIES,
    );
  });

  /** Daily interval slice of the callable response — fed into `createExtrasSignals`. */
  private dailyIntervalData = computed(() => this.indicatorResponse()?.intervals?.daily);
  /** Weekly interval slice of the callable response — fed into `createExtrasSignals`. */
  private weeklyIntervalData = computed(() => this.indicatorResponse()?.intervals?.weekly);
  /** 2D interval slice of the callable response (#1827). Absent until the
   *  deployed callable serves the block AND the request opts in — every
   *  2D extras arm degrades to empty series in the meantime. */
  private twoDayIntervalData = computed(() => this.indicatorResponse()?.intervals?.twoDay);

  /** Folded 2D bars — the FULL loaded daily series through the shared
   *  adapter (#1826: start-anchored pairs, end-dated). The injector's
   *  band/zone joins index on these `d`s — never a viewport slice. */
  private twoDayBars = computed(() =>
    aggregateDailyPriceBarsToTwoDay(this.chartData()?.bars ?? []));

  /** True while a Trigger Bands option (bands or dots) is enabled on a
   *  supported (D/W) interval that is also in scope — the opt-in gate for the
   *  lean request. A monthly-only view doesn't fetch D/W data it won't draw. */
  private readonly triggerBandsSelected = computed(() => {
    const sel = this.selectedIdsByInterval();
    const scope = new Set(this.indicatorScope());
    return [ChartIntervalKey.DAILY, ChartIntervalKey.WEEKLY].some(
      (k) =>
        scope.has(k) &&
        (sel[k].has(ST_TRIGGER_BANDS_INDICATOR.id) || sel[k].has(ST_TRIGGER_BANDS_DOTS_INDICATOR.id)),
    );
  });

  /** Opt-in Trigger Bands response — a separate, lean callable result cached
   *  under its own IndicatorSeriesStore key; the default response is never
   *  refetched or invalidated. The binding also owns the request effect. */
  private readonly triggerBandsResponse = bindTriggerBandsRequest({
    enabled: this.triggerBandsSelected,
    symbol: this.manualSymbol,
    version: this.chartStore.symbolDataVersion,
    store: this.indicatorStore,
  });

  private readonly tbDailyIntervalData = computed(() => this.triggerBandsResponse()?.intervals?.daily);
  private readonly tbWeeklyIntervalData = computed(() => this.triggerBandsResponse()?.intervals?.weekly);

  /** #1799 — true while the IV overlay option is enabled. The option is
   *  only offered on DAILY (the spec-pinned non-daily decision: hide), so
   *  the daily selection set is the whole gate. */
  private readonly ivOverlaySelected = computed(
    () => this.selectedIdsByInterval()[ChartIntervalKey.DAILY].has(ST_IV30_OVERLAY_INDICATOR.id),
  );

  /** Opt-in IV series fetch — one `getIvMetrics` call per symbol per
   *  session (IvSeriesStore dedupes + caches); fires only while the
   *  overlay is enabled, mirroring `bindTriggerBandsRequest`. */
  private readonly ivSeriesFetchGate = effect(() => {
    if (!this.ivOverlaySelected()) return;
    const symbol = this.manualSymbol();
    if (!symbol) return;
    untracked(() => {
      this.ivSeriesStore.ensure(symbol);
      // #1800 — the earnings-marker leg rides the same opt-in gate: one
      // `getEarningsResults` per symbol, session-cached like the IV leg.
      this.ivSeriesStore.ensureEarnings(symbol);
    });
  });

  /** Derived computed signals for all backend-supplied extras (HTF windows, signal dots,
   *  uptick dots). Centralised here so daily and weekly charts share the same conversions.
   *  Must be declared after `dailyIntervalData` and `weeklyIntervalData`.
   */
  private readonly extras = createExtrasSignals(
    this.dailyIntervalData, this.weeklyIntervalData, this.twoDayIntervalData,
  );

  // ==========================================================================
  // Per-interval indicator config computeds (daily / weekly / monthly)
  // ==========================================================================

  /** Full daily indicator config list: base ST indicators filtered by user selection,
   *  plus HTF weekly zone window, signal dots, and uptick dot overlays when enabled.
   */
  private dailyIndicators = computed<IndicatorConfig[]>(() => {
    const sel = this.selectedIdsByInterval()[ChartIntervalKey.DAILY];
    return addChartExtras(SignalDetailComponent.baseIndicatorsFor(
      ChartIntervalKey.DAILY, sel, this.indicatorResponse(), this.chartData()?.bars,
      this.tbDailyIntervalData(),
    ), {
      htfWindow: sel.has(ST_ZONE_WINDOW_WEEKLY_INDICATOR.id)
        ? { option: ST_ZONE_WINDOW_WEEKLY_INDICATOR, data: this.extras.windowDataWeeklyOnDaily() }
        : undefined,
      signalDots: sel.has(ST_SIGNAL_DOTS_INDICATOR.id) ? this.extras.dailySignalDots() : undefined,
      uptickDotsV1: sel.has(ST_ZONE_V1_UPTICK_DOTS_INDICATOR.id)
        ? this.extras.dailyUptickDotsV1() : undefined,
      uptickDotsV2: sel.has(ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id)
        ? this.extras.dailyUptickDotsV2() : undefined,
      uptickDotsV1Suppressed: sel.has(ST_ZONE_V1_UPTICK_DOTS_INDICATOR.id)
        ? this.extras.dailyUptickDotsV1Suppressed() : undefined,
      uptickDotsV2Suppressed: sel.has(ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id)
        ? this.extras.dailyUptickDotsV2Suppressed() : undefined,
      zoneVisibility: this.toolbarState.zoneMarkerVisibility(),
      triggerBandsDots: sel.has(ST_TRIGGER_BANDS_DOTS_INDICATOR.id)
        ? convertTriggerBandsDotMarkers(this.tbDailyIntervalData())
        : undefined,
      dotDispositions: this.dotDispositions() ?? undefined,
      // #1799 — empty points leave the config untouched; the overlay
      // appears when the session-cached series lands (signal-driven).
      ivOverlay: sel.has(ST_IV30_OVERLAY_INDICATOR.id)
        ? iv30Points(this.ivSeriesStore.seriesFor(this.manualSymbol() ?? '') ?? [])
        : undefined,
      // #1800 — earnings markers ride the same gate; the converter builds
      // the finished tooltip label (date · AM/PM · quarter) wire-side.
      ivEarnings: sel.has(ST_IV30_OVERLAY_INDICATOR.id)
        ? earningsMarkerInputs(this.ivSeriesStore.earningsFor(this.manualSymbol() ?? '') ?? [])
        : undefined,
    });
  });

  /** Full weekly indicator config list: base ST indicators filtered by user selection,
   *  plus HTF monthly zone window, signal dots, and uptick dot overlays when enabled.
   */
  private weeklyIndicators = computed<IndicatorConfig[]>(() => {
    const sel = this.selectedIdsByInterval()[ChartIntervalKey.WEEKLY];
    return addChartExtras(SignalDetailComponent.baseIndicatorsFor(
      ChartIntervalKey.WEEKLY, sel, this.indicatorResponse(), this.chartDataWeekly()?.bars,
      this.tbWeeklyIntervalData(),
    ), {
      htfWindow: sel.has(ST_ZONE_WINDOW_MONTHLY_INDICATOR.id)
        ? { option: ST_ZONE_WINDOW_MONTHLY_INDICATOR, data: this.extras.windowDataMonthlyOnWeekly() }
        : undefined,
      signalDots: sel.has(ST_SIGNAL_DOTS_INDICATOR.id) ? this.extras.weeklySignalDots() : undefined,
      uptickDotsV1: sel.has(ST_ZONE_V1_UPTICK_DOTS_INDICATOR.id)
        ? this.extras.weeklyUptickDotsV1() : undefined,
      uptickDotsV2: sel.has(ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id)
        ? this.extras.weeklyUptickDotsV2() : undefined,
      uptickDotsV1Suppressed: sel.has(ST_ZONE_V1_UPTICK_DOTS_INDICATOR.id)
        ? this.extras.weeklyUptickDotsV1Suppressed() : undefined,
      uptickDotsV2Suppressed: sel.has(ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id)
        ? this.extras.weeklyUptickDotsV2Suppressed() : undefined,
      zoneVisibility: this.toolbarState.zoneMarkerVisibility(),
      triggerBandsDots: sel.has(ST_TRIGGER_BANDS_DOTS_INDICATOR.id)
        ? convertTriggerBandsDotMarkers(this.tbWeeklyIntervalData())
        : undefined,
    });
  });

  /** #1827 — 2D indicator configs: daily-parity extras on the folded
   *  full-series bars. Zone/band series inject from `intervals.twoDay`;
   *  emitted + suppressed dot families join on pair end-dates; the HTF
   *  window is weekly (`twoDay.htfWindows.weekly`). */
  private twoDayIndicators = computed<IndicatorConfig[]>(() => {
    const sel = this.selectedIdsByInterval()[ChartIntervalKey.TWO_DAY];
    // The last arg is the TRIGGER-BANDS lane's IntervalData — the lean TB
    // response, not the main response's 2D block. 2D has no TB request
    // today; passing twoDayIntervalData would silently feed main-response
    // zone/band fields into TB's injector if a TB option ever lands.
    return addChartExtras(SignalDetailComponent.baseIndicatorsFor(
      ChartIntervalKey.TWO_DAY, sel, this.indicatorResponse(), this.twoDayBars(),
      undefined,
    ), {
      htfWindow: sel.has(ST_ZONE_WINDOW_WEEKLY_INDICATOR.id)
        ? { option: ST_ZONE_WINDOW_WEEKLY_INDICATOR, data: this.extras.windowDataWeeklyOnTwoDay() }
        : undefined,
      signalDots: sel.has(ST_SIGNAL_DOTS_INDICATOR.id) ? this.extras.twoDaySignalDots() : undefined,
      uptickDotsV1: sel.has(ST_ZONE_V1_UPTICK_DOTS_INDICATOR.id)
        ? this.extras.twoDayUptickDotsV1() : undefined,
      uptickDotsV2: sel.has(ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id)
        ? this.extras.twoDayUptickDotsV2() : undefined,
      uptickDotsV1Suppressed: sel.has(ST_ZONE_V1_UPTICK_DOTS_INDICATOR.id)
        ? this.extras.twoDayUptickDotsV1Suppressed() : undefined,
      uptickDotsV2Suppressed: sel.has(ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id)
        ? this.extras.twoDayUptickDotsV2Suppressed() : undefined,
      zoneVisibility: this.toolbarState.zoneMarkerVisibility(),
      dotDispositions: this.dotDispositions() ?? undefined,
    });
  });

  /** Monthly chart indicator configs — base only, no HTF extras (monthly is the highest timeframe). */
  private monthlyIndicators = computed<IndicatorConfig[]>(() =>
    SignalDetailComponent.baseIndicatorsFor(
      ChartIntervalKey.MONTHLY,
      this.selectedIdsByInterval()[ChartIntervalKey.MONTHLY],
      this.indicatorResponse(),
      this.chartDataMonthly()?.bars,
    )
  );

  // ==========================================================================
  // Triple-mode chart configs
  // ==========================================================================

  /** Chart config for daily chart in triple mode */
  chartConfigDaily = computed<FlexChartConfig>(() => ({
    ...SignalDetailComponent.tripleChartConfig(
      BarsInterval.DAILY, this.dailyIndicators(), this.rangeBarsDaily(),
      this.showZoomToolbar(), this.logScale(),
    ),
    // #1800 — same opt-in gate as the single-mode path.
    showTooltips: this.ivOverlaySelected(),
  }));

  /** Chart config for weekly chart in triple mode */
  chartConfigWeekly = computed<FlexChartConfig>(() =>
    SignalDetailComponent.tripleChartConfig(
      BarsInterval.WEEKLY, this.weeklyIndicators(), this.rangeBarsWeekly(),
      this.showZoomToolbar(), this.logScale(),
    )
  );

  /** Chart config for monthly chart in triple mode */
  chartConfigMonthly = computed<FlexChartConfig>(() =>
    SignalDetailComponent.tripleChartConfig(
      BarsInterval.MONTHLY, this.monthlyIndicators(), this.rangeBarsMonthly(),
      this.showZoomToolbar(), this.logScale(),
    )
  );

  // ==========================================================================
  // Constructor
  // ==========================================================================

  /**
   * Triggers chart and signal history loads whenever `manualSymbol` changes.
   * Clears all charts when the symbol is cleared. The chart store handles
   * in-flight cancellation and coordinates the indicator series callable trigger.
   */
  constructor() {
    effect(() => {
      const symbol = this.manualSymbol();
      if (!symbol) {
        this.chartStore.clearCharts();
        return;
      }
      this.historyStore.loadSignalHistory(symbol);
      this.chartStore.loadCharts(symbol);
    });
  }

  // ==========================================================================
  // Public methods
  // ==========================================================================

  /** Receives a crosshair date change from any chart and broadcasts it to all others
   *  via `crosshairDate` for synchronized hover lines in triple layout.
   */
  onCrosshairChange(date: Date | null): void {
    this.crosshairDate.set(date);
  }

  /** Receives a crosshair price change from any chart and broadcasts it to all others
   *  via `crosshairPrice` for synchronized price labels in triple layout.
   */
  onCrosshairPriceChange(price: number | null): void {
    this.crosshairPrice.set(price);
  }
}
