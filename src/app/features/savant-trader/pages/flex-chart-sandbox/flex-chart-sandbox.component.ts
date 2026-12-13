/**
 * Flex Chart Sandbox Page
 *
 * Dev playground for flex-chart experiments — currently the proving ground for
 * the manual log-scale Y-axis work (Topic #468 / Thread #469). Auth-guarded
 * URL-only route; intentionally not in the nav menu.
 *
 * Hosts one FlexChartComponent fed by the real ChartStore path (same as
 * quick-charts) or by a deterministic synthetic generator (mode toggle) for
 * axis-stressing presets: 100x ranges, sub-$1 prices, corrupt ≤0 prints.
 * Plus a D/W/M interval switcher, a linear/log toggle, and a debug readout
 * comparing the computed Y-axis viewport against the visible-range high/low.
 */
import {
  Component,
  computed,
  effect,
  ElementRef,
  HostListener,
  inject,
  signal,
  viewChild,
  ChangeDetectionStrategy,
  OnDestroy,

  ViewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';

import { UiStateService } from '../../../../core/services/ui-state.service';

import {
  ChartStore,
  DEFAULT_CHART_INDICATORS,
  DEFAULT_CHART_INTERVALS,
  DEFAULT_CHART_STRATEGIES,
} from '../../stores/chart.store';
import { IndicatorSeriesStore } from '../../stores/indicator-series.store';
import {
  addChartExtras,
  bindTriggerBandsRequest,
  createExtrasSignals,
  injectTriggerBandsData,
  convertTriggerBandsDotMarkers,
  UptickDotColors,
  zoneMarkerVisibilityFromParams,
  type ZoneMarkerVisibility,
} from '../../utils/chart-indicators';
import { FlexChartComponent } from '../../../shared/components/flex-chart/flex-chart.component';
import { SignalHistogramComponent } from '../../components/signal-histogram/signal-histogram.component';
import type {
  FlexChartConfig,
  FlexChartDataset,
  IndicatorParamDef,
  PriceBar,
} from '../../../shared/components/flex-chart/flex-chart.types';
import { ChartIntervalKey, FlexChartInterval, StIndicator } from '../../../shared/components/flex-chart/flex-chart.types';
import type { ChartDebugSnapshot } from '../../../shared/components/flex-chart/services/chart-instance.types';
import { BarsInterval } from '../../../../core/models/partner.types';
import {
  ST_INDICATOR_OPTIONS,
  ST_DEV_INDICATOR_OPTIONS,
  buildDefaultConfig,
  ST_ANCHORED_VWAP_INDICATOR,
  ST_ZIGZAG_INDICATOR,
  calculateStZone,
  calculateStZoneV2,
} from '../../../shared/components/flex-chart/indicators/indicator-registry';
import { ST_SIGNAL_DOTS_INDICATOR } from '../../../shared/components/flex-chart/indicators/st-signal-dots.indicator';
import { ST_TRIGGER_BANDS_INDICATOR } from '../../../shared/components/flex-chart/indicators/st-trigger-bands.indicator';
import {
  ST_ZONE_V1_UPTICK_DOTS_INDICATOR,
  ST_ZONE_V2_UPTICK_DOTS_INDICATOR,
  detectZoneSignalDots,
  type UptickDotResult,
} from '../../../shared/components/flex-chart/indicators/st-trend-rider-dots.indicator';
import { aggregateDailyToTwoDay } from './two-day-bars';
import {
  generateSyntheticBars,
  SYNTHETIC_PRESETS,
  type SyntheticPreset,
} from './synthetic-data';
import {
  clearSandboxSettings,
  defaultSandboxSettings,
  readSandboxSettings,
  saveSandboxSettings,
  SANDBOX_SETTINGS_VERSION,
  type SandboxDataMode,
  type SandboxSettings,
} from './sandbox-settings';
import { computeTriggerBandsIntervalData } from './trigger-bands-local';
import { DsDialogRef, DsDialogService } from '../../../../shared/ds/ds-dialog';
import {
  AvwapSettingsDialogComponent,
  type AvwapSettingsDialogData,
} from './avwap-settings-dialog.component';

/** Sentinel — clamped to the loaded bar count, so "all of history". */
const SHOW_ALL_BARS = 1_000_000;

/** Roughly two years of bars per interval (trading days for daily). */
const TWO_YEAR_BARS: Record<ChartIntervalKey, number> = {
  [ChartIntervalKey.DAILY]: 504,
  [ChartIntervalKey.WEEKLY]: 104,
  [ChartIntervalKey.MONTHLY]: 24,
  [ChartIntervalKey.TWO_DAY]: 252,
};

const INTERVAL_TO_BARS: Record<ChartIntervalKey, FlexChartInterval> = {
  [ChartIntervalKey.DAILY]: BarsInterval.DAILY,
  [ChartIntervalKey.WEEKLY]: BarsInterval.WEEKLY,
  [ChartIntervalKey.MONTHLY]: BarsInterval.MONTHLY,
  // #1820 decision: BarsInterval stays data-source-pure (stored
  // symbol-data intervals); the emitters widen to FlexChartInterval and
  // 2D stamps 'TWO_DAY' honestly — hosts gating on DAILY must not
  // resolve a pair-bar as a daily row.
  [ChartIntervalKey.TWO_DAY]: 'TWO_DAY',
};

@Component({
  selector: 'app-flex-chart-sandbox',
  standalone: true,
  imports: [CommonModule, FlexChartComponent, SignalHistogramComponent],
  templateUrl: './flex-chart-sandbox.component.html',
  styleUrl: './flex-chart-sandbox.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FlexChartSandboxComponent implements OnDestroy {
  readonly ChartIntervalKey = ChartIntervalKey;
  readonly chartStore = inject(ChartStore);
  private readonly indicatorStore = inject(IndicatorSeriesStore);
  private readonly ui = inject(UiStateService);
  private readonly dialog = inject(DsDialogService);

  readonly presets = SYNTHETIC_PRESETS;
  /** Picker list: the prod ST options (Trigger Bands joined in #932) plus any
   *  dev-only options — dev indicators are offered here and nowhere else. */
  readonly indicatorOptions = [...ST_INDICATOR_OPTIONS, ...ST_DEV_INDICATOR_OPTIONS];
  /** Settings restored from localStorage — every persisted control seeds its
   *  signal from this (./sandbox-settings). Defaults when absent or stale. */
  private readonly stored = readSandboxSettings(this.indicatorOptions);
  readonly symbol = signal(this.stored.symbol);
  readonly interval = signal<ChartIntervalKey>(this.stored.interval);
  readonly logScale = signal(this.stored.logScale);
  readonly dataMode = signal<SandboxDataMode>(this.stored.dataMode);
  /** Top-level surface switch — Chart mode is the existing symbol sandbox;
   *  Signals mode swaps the chart region for the signal-date histogram
   *  (#1924). Session-only by plan: not part of the persisted settings blob. */
  readonly viewMode = signal<'chart' | 'signals'>('signals');
  readonly preset = signal<SyntheticPreset>(this.stored.preset);
  /** ST indicator option ids currently enabled — the stored set, or the
   *  default core ST suite (trend bands + trend strength + zones V1/V2). */
  readonly enabledIndicators = signal<ReadonlySet<string>>(new Set(this.stored.enabledIndicators));
  /** Callable-fed option ids — their checkboxes are disabled in synthetic mode
   *  because generated bars have no backend response to draw from. */
  readonly callableOnlyOptionIds = new Set<string>([
    ...ST_DEV_INDICATOR_OPTIONS.map((o) => o.id),
    ST_TRIGGER_BANDS_INDICATOR.id,
  ]);
  /** Sandbox sub-toggle: Trigger Bands pullback/breakout dots. Off by default —
   *  the band state transitions are inspected without the marker noise; flip on
   *  to check the dots themselves. On prod surfaces the dots are a separate
   *  menu option (ST Trigger Bands Signals); here they stay a debug toggle. */
  readonly triggerBandsDots = signal(this.stored.triggerBandsDots);
  /** Dev toggle: compute Trigger Bands client-side from the loaded bars via
   *  the local port (./trigger-bands-local) — no callable request, works in
   *  synthetic mode and on monthly/TWO_DAY where the lean request can't go.
   *  Not persisted: a session-scoped iteration aid, not a sandbox setting. */
  readonly localTb = signal(false);
  readonly tbIndicatorId = ST_TRIGGER_BANDS_INDICATOR.id;
  readonly debugState = signal<ChartDebugSnapshot>({ viewport: null, axis: null, logTicks: [] });

  // ── ST Anchored VWAP params (#872) ───────────────────────────────────────
  // Sandbox-local overrides merged over the indicator's declared defaults in
  // `config()`. Kept across enable/disable so toggling off to compare doesn't
  // lose tuning. `historyStart` is an ISO 'YYYY-MM-DD' string passed through
  // to the engine, which compares it against each pivot bar's session `date`.
  readonly avwapIndicatorId = ST_ANCHORED_VWAP_INDICATOR.id;
  readonly avwapParams = ST_ANCHORED_VWAP_INDICATOR.params;
  readonly avwapHistoryParam = this.avwapParams.find((p) => p.key === 'historyStart')!;
  readonly avwapEnabled = computed(() => this.enabledIndicators().has(this.avwapIndicatorId));
  /** Per-option param overrides — generic map so any indicator (AVWAP today,
   *  ZigZag next) can deviate from its declared defaults and persist. */
  readonly paramOverrides = signal<SandboxSettings['paramOverrides']>(this.stored.paramOverrides);
  readonly avwapValues = computed<Record<string, number | string | boolean>>(() => ({
    ...Object.fromEntries(this.avwapParams.map((p) => [p.key, p.default])),
    ...this.paramOverrides()[this.avwapIndicatorId],
  }));

  // ── ST ZigZag params (#935) ──────────────────────────────────────────────
  // Same strip as AVWAP minus the appearance concerns — `input: 'color'`
  // params (lineColor) are filtered out; there are no date/history params.
  readonly zigzagIndicatorId = ST_ZIGZAG_INDICATOR.id;
  readonly zigzagParams = ST_ZIGZAG_INDICATOR.params.filter((p) => p.input !== 'color');
  readonly zigzagEnabled = computed(() => this.enabledIndicators().has(this.zigzagIndicatorId));
  readonly zigzagValues = computed<Record<string, number | string | boolean>>(() => ({
    ...Object.fromEntries(this.zigzagParams.map((p) => [p.key, p.default])),
    ...this.paramOverrides()[this.zigzagIndicatorId],
  }));

  // ── Trend Rider dots params (#1679) ──────────────────────────────────────
  // Dots params on the two options: `markerVisibility` gates the zone-dot
  // series on EVERY interval (display control — doc-fed D/W and locally
  // detected 2D alike, #1680); `ibsThreshold` only affects the TWO_DAY
  // path (client-side detection — D/W suppression arrives pre-computed
  // in dotMarkers). One compact inline group per enabled dots option —
  //  folded into the header toolbar (#1726 QA).
  readonly dotsParams = ST_ZONE_V1_UPTICK_DOTS_INDICATOR.params;
  readonly dotsParamIndicators = computed(() =>
    [ST_ZONE_V1_UPTICK_DOTS_INDICATOR, ST_ZONE_V2_UPTICK_DOTS_INDICATOR]
      .filter((o) => this.enabledIndicators().has(o.id)),
  );
  readonly dotsValues = computed(() =>
    Object.fromEntries(
      [ST_ZONE_V1_UPTICK_DOTS_INDICATOR.id, ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id].map((id) => [
        id,
        {
          ...Object.fromEntries(this.dotsParams.map((p) => [p.key, p.default])),
          ...this.paramOverrides()[id],
        },
      ]),
    ),
  );

  @ViewChild('indicatorPicker') private indicatorPicker?: ElementRef<HTMLDetailsElement>;
  private readonly flexChart = viewChild(FlexChartComponent);

  /** Live palette/band colors as the adapter actually emits them — debug aid
   *  for verifying theme remapping reaches the rendered series. */
  readonly debugThemeText = computed(() => {
    const fc = this.flexChart();
    if (!fc) return '—';
    const bands = fc.trendBandSeries();
    const bandTxt = bands.length
      ? bands.map((b) => `b${b.bandIndex}:${b.bullColor}/${b.bearColor}`).join(' ')
      : 'none';
    return `${fc.appearance()} | ${bandTxt}`;
  });

  /** Memoized by the computed — bars regenerate only when the preset changes,
   *  so an unrelated signal flip doesn't produce a fresh array identity. */
  private readonly syntheticBars = computed(() => generateSyntheticBars(this.preset()));

  /** 2-trading-day bars aggregated from the loaded daily series — the eval
   *  interval has no Firestore feed, daily bars are the source. */
  private readonly twoDayBars = computed<PriceBar[]>(() => {
    const daily = this.chartStore.dailyData();
    return daily ? aggregateDailyToTwoDay(daily.bars) : [];
  });

  /** Trend Rider dots computed on the 2D bars — zones come from the
   *  client-side engines and the zone series doubles as its own window
   *  context, mirroring the backend detection call (windowV2 = zone).
   *  #1679: the IBS filter partitions emitted vs suppressed; the threshold
   *  + ghost toggle come from the indicator's paramOverrides.
   *  #1726: the merged emitter (uptick + zero-cross) closes the sandbox↔D/W
   *  signal-set gap — `dotMarkers.zoneV*` carries both families, so the 2D
   *  series must too. */
  private readonly twoDaySignalDotsV1 = computed(() => this.twoDaySignalDots(true));
  private readonly twoDaySignalDotsV2 = computed(() => this.twoDaySignalDots(false));

  private twoDaySignalDots(v1: boolean): UptickDotResult {
    const bars = this.twoDayBars();
    if (bars.length === 0) return { emitted: [], suppressed: [] };
    const zone = (v1 ? calculateStZone : calculateStZoneV2)(bars, {});
    const id = v1 ? ST_ZONE_V1_UPTICK_DOTS_INDICATOR.id : ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id;
    const ov = this.paramOverrides()[id];
    return detectZoneSignalDots(
      zone, zone, bars,
      v1 ? UptickDotColors.v1Long : UptickDotColors.v2Long,
      v1 ? UptickDotColors.v1Short : UptickDotColors.v2Short,
      { threshold: typeof ov?.['ibsThreshold'] === 'number' ? ov['ibsThreshold'] : undefined },
      v1 ? 'V1' : 'V2',
    );
  }

  /** Per-version zone-marker visibility for the extras gate (#1680) —
   *  resolves each option's `markerVisibility` override (prod surfaces
   *  share one state; here it's per-option). Applies on every interval —
   *  the selector is a display control, not a detection input. */
  private zoneVisibility(): { v1: ZoneMarkerVisibility; v2: ZoneMarkerVisibility } {
    return {
      v1: zoneMarkerVisibilityFromParams(this.paramOverrides()[ST_ZONE_V1_UPTICK_DOTS_INDICATOR.id]),
      v2: zoneMarkerVisibilityFromParams(this.paramOverrides()[ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id]),
    };
  }

  readonly chartData = computed<FlexChartDataset | null>(() => {
    if (this.dataMode() === 'synthetic') {
      // Synthetic mode bypasses ChartStore entirely — same FlexChartDataset
      // shape, so the chart exercises the identical config/adapter path.
      // Bars are daily cadence; the interval label stays honest by disabling
      // the D/W/M buttons in synthetic mode.
      return {
        symbol: `SYN-${this.preset().toUpperCase()}`,
        interval: INTERVAL_TO_BARS[this.interval()],
        bars: this.syntheticBars(),
      };
    }
    switch (this.interval()) {
      case ChartIntervalKey.WEEKLY: return this.chartStore.weeklyData();
      case ChartIntervalKey.MONTHLY: return this.chartStore.monthlyData();
      case ChartIntervalKey.TWO_DAY: {
        const daily = this.chartStore.dailyData();
        // `...daily` carries interval: DAILY — re-stamp 'TWO_DAY' or every
        // emitted payload claims a daily row for a pair-bar (#1820).
        return daily ? { ...daily, interval: 'TWO_DAY', bars: this.twoDayBars() } : null;
      }
      default: return this.chartStore.dailyData();
    }
  });

  /** Clamp the sandbox chart to the last two years of bars per interval. */
  readonly clippedData = computed<FlexChartDataset | null>(() => {
    const data = this.chartData();
    if (!data) return null;
    const maxBars = TWO_YEAR_BARS[this.interval()];
    if (data.bars.length <= maxBars) return data;
    return { ...data, bars: data.bars.slice(-maxBars) };
  });

  /** Cached indicator series response for the loaded symbol (real mode only) —
   *  same lookup quick-charts and signal-detail use. */
  private readonly indicatorResponse = computed(() => {
    const symbol = this.symbol();
    const version = this.chartStore.symbolDataVersion();
    if (this.dataMode() === 'synthetic' || !symbol || !version) return undefined;
    return this.indicatorStore.responseFor()(
      symbol,
      version,
      DEFAULT_CHART_INTERVALS,
      DEFAULT_CHART_INDICATORS,
      DEFAULT_CHART_STRATEGIES,
    );
  });

  private readonly dailyIntervalData = computed(() => this.indicatorResponse()?.intervals?.daily);
  private readonly weeklyIntervalData = computed(() => this.indicatorResponse()?.intervals?.weekly);

  /** Opt-in gate for the lean request — real mode + a drawn interval only
   *  (generated bars have no backend response to draw from; the lean request
   *  is daily+weekly only, so monthly would fetch data nothing renders).
   *  Off while `localTb` computes client-side. */
  private readonly triggerBandsEnabled = computed(
    () =>
      !this.localTb() &&
      this.dataMode() !== 'synthetic' &&
      (this.interval() === ChartIntervalKey.DAILY ||
        this.interval() === ChartIntervalKey.WEEKLY) &&
      this.enabledIndicators().has(ST_TRIGGER_BANDS_INDICATOR.id),
  );

  /** Opt-in Trigger Bands response — a separate, lean callable result cached
   *  under its own IndicatorSeriesStore key (same binding signal-detail uses
   *  in prod). Undefined until the indicator is enabled and the request lands
   *  (an older backend that ignores the family returns data without
   *  `triggerBands`: nothing draws). */
  private readonly triggerBandsResponse = bindTriggerBandsRequest({
    enabled: this.triggerBandsEnabled,
    symbol: this.symbol,
    version: this.chartStore.symbolDataVersion,
    store: this.indicatorStore,
  });

  private readonly tbDaily = computed(() => this.triggerBandsResponse()?.intervals?.daily);
  private readonly tbWeekly = computed(() => this.triggerBandsResponse()?.intervals?.weekly);

  /** Client-side TB data (dev iteration path) — computed on the full bar
   *  history so the state machine sees the same path the callable does;
   *  off-window points are dropped by the existing date-mapped injection. */
  private readonly localTbData = computed(() =>
    this.localTb() ? computeTriggerBandsIntervalData(this.chartData()?.bars ?? []) : undefined,
  );

  /** Backend signal dots / Trend Rider dots, converted by the shared helper. */
  private readonly extras = createExtrasSignals(this.dailyIntervalData, this.weeklyIntervalData);

  readonly config = computed<FlexChartConfig>(() => {
    const enabled = this.enabledIndicators();
    const interval = this.interval();
    const has = (id: string) => enabled.has(id);
    // Trigger Bands merge: bands ride on the config's triggerBandData; the
    // pullback/breakout dots come from the same source (lean response, or
    // the client-side port when `localTb` is on — which also works on
    // monthly/TWO_DAY and synthetic bars where the request can't go).
    const tbData = has(ST_TRIGGER_BANDS_INDICATOR.id)
      ? this.localTb()
        ? this.localTbData()
        : interval === ChartIntervalKey.DAILY
          ? this.tbDaily()
          : interval === ChartIntervalKey.WEEKLY
            ? this.tbWeekly()
            : undefined
      : undefined;
    const tbDots = tbData && this.triggerBandsDots() ? convertTriggerBandsDotMarkers(tbData) : undefined;
    const overrides = this.paramOverrides();
    const base = injectTriggerBandsData(
      this.indicatorOptions.filter((o) => enabled.has(o.id)).map((o) => {
        const cfg = buildDefaultConfig(o);
        const ov = overrides[o.id];
        return ov ? { ...cfg, params: { ...cfg.params, ...ov } } : cfg;
      }),
      tbData,
      this.chartData()?.bars,
      'flex-chart-sandbox',
    );
    const indicators =
      interval === ChartIntervalKey.DAILY
        ? addChartExtras(base, {
            signalDots: has(ST_SIGNAL_DOTS_INDICATOR.id) ? this.extras.dailySignalDots() : undefined,
            uptickDotsV1: has(ST_ZONE_V1_UPTICK_DOTS_INDICATOR.id)
              ? this.extras.dailyUptickDotsV1() : undefined,
            uptickDotsV2: has(ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id)
              ? this.extras.dailyUptickDotsV2() : undefined,
            uptickDotsV1Suppressed: has(ST_ZONE_V1_UPTICK_DOTS_INDICATOR.id)
              ? this.extras.dailyUptickDotsV1Suppressed() : undefined,
            uptickDotsV2Suppressed: has(ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id)
              ? this.extras.dailyUptickDotsV2Suppressed() : undefined,
            zoneVisibility: this.zoneVisibility(),
            triggerBandsDots: tbDots,
          })
        : interval === ChartIntervalKey.WEEKLY
          ? addChartExtras(base, {
              signalDots: has(ST_SIGNAL_DOTS_INDICATOR.id) ? this.extras.weeklySignalDots() : undefined,
              uptickDotsV1: has(ST_ZONE_V1_UPTICK_DOTS_INDICATOR.id)
                ? this.extras.weeklyUptickDotsV1() : undefined,
              uptickDotsV2: has(ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id)
                ? this.extras.weeklyUptickDotsV2() : undefined,
              uptickDotsV1Suppressed: has(ST_ZONE_V1_UPTICK_DOTS_INDICATOR.id)
                ? this.extras.weeklyUptickDotsV1Suppressed() : undefined,
              uptickDotsV2Suppressed: has(ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id)
                ? this.extras.weeklyUptickDotsV2Suppressed() : undefined,
              zoneVisibility: this.zoneVisibility(),
              triggerBandsDots: tbDots,
            })
          : interval === ChartIntervalKey.TWO_DAY
            ? addChartExtras(base, {
                // No backend-fed extras exist for 2D — trend-rider dots are
                // computed locally on the aggregated bars.
                uptickDotsV1: has(ST_ZONE_V1_UPTICK_DOTS_INDICATOR.id)
                  ? this.twoDaySignalDotsV1().emitted : undefined,
                uptickDotsV2: has(ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id)
                  ? this.twoDaySignalDotsV2().emitted : undefined,
                uptickDotsV1Suppressed: has(ST_ZONE_V1_UPTICK_DOTS_INDICATOR.id)
                  ? this.twoDaySignalDotsV1().suppressed : undefined,
                uptickDotsV2Suppressed: has(ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id)
                  ? this.twoDaySignalDotsV2().suppressed : undefined,
                zoneVisibility: this.zoneVisibility(),
                triggerBandsDots: tbDots,
              })
            : interval === ChartIntervalKey.MONTHLY
              ? addChartExtras(base, { triggerBandsDots: tbDots })
              : base;
    return {
      indicators,
      showCrosshair: true,
      showZoomToolbar: true,
      enableScrollbar: true,
      showTooltips: false,
      visibleBars: SHOW_ALL_BARS,
      interval,
      logScale: this.logScale(),
      // Dev-mode gate — the sandbox is where in-development indicators run.
      dev: true,
    };
  });

  // ── Debug readout ──────────────────────────────────────────────────────

  readonly debugViewportText = computed(() => {
    const vp = this.debugState().viewport;
    if (!vp) return '—';
    return `${vp.min.toFixed(2)} – ${vp.max.toFixed(2)}`;
  });

  readonly debugAxisText = computed(() => {
    const axis = this.debugState().axis;
    if (!axis) return '—';
    const { min, max } = axis.yAxis.visibleRange;
    const base = `${min.toFixed(2)} – ${max.toFixed(2)} [${axis.yAxis.valueType}]`;
    return this.logScale() ? `${base} ≈ $${Math.pow(10, min).toFixed(2)} – $${Math.pow(10, max).toFixed(2)}` : base;
  });

  readonly debugTicksText = computed(() => {
    const ticks = this.debugState().logTicks;
    return ticks.length ? ticks.join(', ') : '—';
  });

  readonly debugVisibleText = computed(() => {
    const axis = this.debugState().axis;
    const bars = this.chartData()?.bars ?? [];
    if (!axis || bars.length === 0) return '—';
    const { min, max } = axis.xAxis.visibleRange;
    const lo = Math.max(0, Math.floor(min));
    const hi = Math.min(bars.length - 1, Math.ceil(max));
    if (lo > hi) return '—';
    let visibleHigh = -Infinity;
    let visibleLow = Infinity;
    for (let i = lo; i <= hi; i++) {
      const bar = bars[i];
      if (bar.high > visibleHigh) visibleHigh = bar.high;
      if (bar.low < visibleLow) visibleLow = bar.low;
    }
    return `${visibleLow.toFixed(2)} – ${visibleHigh.toFixed(2)}`;
  });

  /** Temporary diagnostic — shows whether the X-axis range matches the data. */
  readonly debugXRangeText = computed(() => {
    const axis = this.debugState().axis;
    const bars = this.clippedData()?.bars ?? [];
    if (!axis || bars.length === 0) return '—';
    const { min, max } = axis.xAxis.visibleRange;
    const lastIdx = bars.length - 1;
    return `bars=${bars.length} lastIdx=${lastIdx} visibleMin=${min.toFixed(2)} visibleMax=${max.toFixed(2)}`;
  });

  readonly debugSourceText = computed(() =>
    this.dataMode() === 'synthetic' ? `synthetic:${this.preset()}` : `real:${this.symbol()}`,
  );

  ngOnDestroy(): void {
    this.ui.setFullscreen(false);
    this.avwapDialogRef?.close();
  }

  constructor() {
    effect(() => {
      const sym = this.symbol();
      if (this.dataMode() === 'synthetic' || !sym) {
        this.chartStore.clearCharts();
        return;
      }
      this.chartStore.loadCharts(sym);
    });

    // Auto-save (#934): any persisted control change rewrites the blob.
    effect(() => saveSandboxSettings(this.settingsSnapshot()));
  }

  /** Current state of every persisted control — the single place the blob's
   *  field list is enumerated for a write. */
  private settingsSnapshot(): SandboxSettings {
    return {
      version: SANDBOX_SETTINGS_VERSION,
      symbol: this.symbol(),
      interval: this.interval(),
      logScale: this.logScale(),
      dataMode: this.dataMode(),
      preset: this.preset(),
      triggerBandsDots: this.triggerBandsDots(),
      enabledIndicators: [...this.enabledIndicators()],
      paramOverrides: this.paramOverrides(),
    };
  }

  setDataMode(mode: SandboxDataMode): void {
    this.dataMode.set(mode);
  }

  setViewMode(mode: 'chart' | 'signals'): void {
    this.viewMode.set(mode);
  }

  /** Clear the stored blob and restore every control to factory defaults.
   *  `clearSandboxSettings` covers the destroy-before-flush window — if the
   *  page tears down before the auto-save effect re-runs, the cleared key
   *  guarantees the next load still sees defaults. */
  resetSettings(): void {
    const d = defaultSandboxSettings();
    this.symbol.set(d.symbol);
    this.interval.set(d.interval);
    this.logScale.set(d.logScale);
    this.dataMode.set(d.dataMode);
    this.preset.set(d.preset);
    this.triggerBandsDots.set(d.triggerBandsDots);
    this.enabledIndicators.set(new Set(d.enabledIndicators));
    this.paramOverrides.set(d.paramOverrides);
    clearSandboxSettings();
  }

  onPresetChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value as SyntheticPreset;
    this.preset.set(value);
  }

  onSymbolChange(event: Event): void {
    const value = (event.target as HTMLInputElement).value.trim().toUpperCase();
    if (value && value !== this.symbol()) this.symbol.set(value);
  }

  setInterval(interval: ChartIntervalKey): void {
    this.interval.set(interval);
  }

  onLogToggle(event: Event): void {
    this.logScale.set((event.target as HTMLInputElement).checked);
  }

  onTriggerBandsDotsToggle(event: Event): void {
    this.triggerBandsDots.set((event.target as HTMLInputElement).checked);
  }

  onLocalTbToggle(event: Event): void {
    this.localTb.set((event.target as HTMLInputElement).checked);
  }

  toggleIndicator(id: string, event: Event): void {
    const next = new Set(this.enabledIndicators());
    if ((event.target as HTMLInputElement).checked) next.add(id);
    else next.delete(id);
    this.enabledIndicators.set(next);
  }

  /** Single override-mutation seam — `undefined` removes the key so the param
   *  falls back to its declared default. An emptied option entry is pruned so
   *  the persisted blob stays minimal. */
  private setParamOverride(optionId: string, key: string, value: number | string | boolean | undefined): void {
    const all = { ...this.paramOverrides() };
    const next = { ...(all[optionId] ?? {}) };
    if (value === undefined) delete next[key];
    else next[key] = value;
    if (Object.keys(next).length === 0) delete all[optionId];
    else all[optionId] = next;
    this.paramOverrides.set(all);
  }

  /** Commit a params-strip control — an empty or non-numeric input deletes
   *  the override so the param falls back to its declared default. (Check the
   *  raw string: Number('') is 0, which would silently pin the param.) The
   *  number branch keys on the default's type, not the declared `input`, so
   *  defs that omit the hint still commit numbers. */
  onParam(optionId: string, p: IndicatorParamDef, event: Event): void {
    if (typeof p.default === 'boolean') {
      const checked = (event.target as HTMLInputElement).checked;
      // Matching the default clears the override — the persisted blob stays minimal.
      this.setParamOverride(optionId, p.key, checked === p.default ? undefined : checked);
      return;
    }
    const raw = (event.target as HTMLInputElement).value.trim();
    if (typeof p.default === 'number') {
      const n = Number(raw);
      // Clamp on commit so in-session state matches what the reload-time
      // sanitizer would restore — no unclamped drift between the two.
      const clamped = Math.min(p.max ?? n, Math.max(p.min ?? n, n));
      this.setParamOverride(optionId, p.key, raw === '' || !Number.isFinite(n) ? undefined : clamped);
    } else {
      // Same default-prune as the boolean branch — an explicit pick of the
      // declared default clears the override rather than pinning it.
      this.setParamOverride(optionId, p.key, raw === '' || raw === p.default ? undefined : raw);
    }
  }

  clearAvwapHistory(): void {
    this.setParamOverride(this.avwapIndicatorId, 'historyStart', undefined);
  }

  /** AVWAP settings dialog (#1459) — the params strip moved here so the
   *  toolbar stays clean while visibility controls grow. One instance at a
   *  time; edits commit through the same paramOverrides path the strip used. */
  private avwapDialogRef?: DsDialogRef<AvwapSettingsDialogComponent>;

  openAvwapSettings(): void {
    if (this.avwapDialogRef) return;
    const ref = this.dialog.open<AvwapSettingsDialogComponent, AvwapSettingsDialogData>(
      AvwapSettingsDialogComponent,
      {
        data: {
          params: this.avwapParams,
          historyParam: this.avwapHistoryParam,
          values: () => this.avwapValues(),
          onParam: (p, event) => this.onParam(this.avwapIndicatorId, p, event),
          onClearHistory: () => this.clearAvwapHistory(),
        },
        width: '480px',
      },
    );
    this.avwapDialogRef = ref;
    ref.afterClosed().subscribe(() => (this.avwapDialogRef = undefined));
  }

  onDebugStateChange(snapshot: ChartDebugSnapshot): void {
    this.debugState.set(snapshot);
  }

  /** Native <details> doesn't close on outside click or Escape — do both. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const picker = this.indicatorPicker?.nativeElement;
    if (picker?.open && !picker.contains(event.target as Node)) picker.open = false;
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    const picker = this.indicatorPicker?.nativeElement;
    if (picker?.open) picker.open = false;
  }
}
