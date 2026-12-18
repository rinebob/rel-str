import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, signal, input, output } from '@angular/core';
import { By } from '@angular/platform-browser';

import { SignalDetailComponent } from './signal-detail.component';
import { FlexChartComponent } from '../../../shared/components/flex-chart/flex-chart.component';
import { ChartToolbarComponent } from '../chart-toolbar/chart-toolbar.component';
import { SymbolListActionsComponent } from '../symbol-list-actions/symbol-list-actions.component';
import type { FlexChartConfig, ChartRange, FlexChartBarSnap, FlexChartDataset, FlexChartDotClick, FlexChartInterval, FlexChartPager, FlexChartPagingState } from '../../../shared/components/flex-chart/flex-chart.types';
import { ChartIntervalKey } from '../../../shared/components/flex-chart/flex-chart.types';
import { ChartStore } from '../../stores/chart.store';
import { SymbolHistoryStore } from '../../stores/symbol-history.store';
import { IndicatorSeriesStore } from '../../stores/indicator-series.store';
import { IvSeriesStore } from '../../stores/iv-series.store';
import type { EarningsResult } from '../../../../core/robinhood-mcp/types/robinhood-mcp.types';
import { UiStateService, ChartLayout } from '../../../../core/services/ui-state.service';
import { ChartToolbarStateService } from '../../services/chart-toolbar-state.service';
import { BarsInterval } from '../../../../core/models/partner.types';
import type { SymbolListDef } from '../../common/symbol-list-defs';
import type { ZoneMarkerVisibility } from '../../utils/chart-indicators';
import { dotDispositionKey, type DotDisposition } from '../../utils/chart-indicators';
import { ST_ZONE_V1_UPTICK_DOTS_INDICATOR, ST_ZONE_V2_UPTICK_DOTS_INDICATOR } from '../../../shared/components/flex-chart/indicators/st-trend-rider-dots.indicator';
import { ST_SIGNAL_DOTS_INDICATOR } from '../../../shared/components/flex-chart/indicators/st-signal-dots.indicator';
import { ST_ZONE_WINDOW_WEEKLY_INDICATOR } from '../../../shared/components/flex-chart/indicators/st-zone-window.indicator';
import { StIndicator } from '../../../shared/components/flex-chart/flex-chart.types';
import {
  ST_TRIGGER_BANDS_DOTS_INDICATOR,
  ST_TRIGGER_BANDS_INDICATOR,
} from '../../../shared/components/flex-chart/indicators/st-trigger-bands.indicator';
import { ST_IV30_OVERLAY_INDICATOR } from '../../../shared/components/flex-chart/indicators/iv30-overlay.indicator';
import {
  TRIGGER_BANDS_CHART_INDICATORS,
  TRIGGER_BANDS_CHART_INTERVALS,
  TRIGGER_BANDS_CHART_STRATEGIES,
} from '../../stores/chart.store';
import {
  IndicatorFamily,
  type SymbolIndicatorSeriesResponse,
} from '../../common/indicator.types';
import { TRIGGER_BANDS_SIGNAL_TYPES } from '@flex-chart/indicator-visuals';
import { toDatePt } from '../../utils/utils';

const bar = { x: new Date(), open: 1, high: 1, low: 1, close: 1, volume: 1 };

@Component({
  selector: 'app-flex-chart',
  standalone: true,
  template: '',
})
class MockFlexChartComponent implements FlexChartPager {
  chartData = input<FlexChartDataset | null>(null);
  config = input<FlexChartConfig>({ indicators: [] });
  syncCrosshairDate = input<Date | null>(null);
  syncCrosshairPrice = input<number | null>(null);
  crosshairDateChange = output<Date | null>();
  crosshairPriceChange = output<number | null>();
  height = input<string>('400px');
  dotHover = input<boolean>(false);
  snapToBar = input<boolean>(false);
  barSnap = output<FlexChartBarSnap | null>();
  dotClick = output<FlexChartDotClick>();
  pagingStateChange = output<FlexChartPagingState>();
  highlightDate = input<string | null>(null);
  // jest.fn() satisfies FlexChartPager — the interface pins the method
  // names/signatures so a rename on the real component can't hide here.
  page = jest.fn();
  jumpTo = jest.fn();
  goToIndex = jest.fn();
  goToDate = jest.fn();
}

@Component({
  selector: 'app-chart-toolbar',
  standalone: true,
  template: `<ng-content />`,
})
class MockChartToolbarComponent {
  activeInterval = input<FlexChartInterval>(BarsInterval.DAILY);
  selectedRange = input<ChartRange>('50');
  showZoomToolbar = input<boolean>(false);
  layout = input<ChartLayout>(ChartLayout.TRIPLE);
  fullscreen = input<boolean>(false);
  logScale = input<boolean>(false);
  indicatorOptions = input<unknown[]>([]);
  selectedIndicatorIds = input<Set<string>>(new Set());
  symbolIndex = input<number>(-1);
  symbolCount = input<number>(0);
  zoneVisibility = input<ZoneMarkerVisibility | null>(null);
  intervalChange = output<FlexChartInterval>();
  rangeChange = output<ChartRange>();
  zoomToggle = output<void>();
  layoutToggle = output<void>();
  fullscreenToggle = output<void>();
  logScaleToggle = output<void>();
  indicatorToggle = output<string[]>();
  zoneVisibilityChange = output<ZoneMarkerVisibility>();
  prevSymbol = output<void>();
  nextSymbol = output<void>();
}

@Component({
  selector: 'app-symbol-list-actions',
  standalone: true,
  template: '',
})
class MockSymbolListActionsComponent {
  symbol = input<string | null>(null);
  listCatalog = input<SymbolListDef[]>([]);
  toggleList = output<unknown>();
}

describe('SignalDetailComponent — log scale toggle', () => {
  let fixture: ComponentFixture<SignalDetailComponent>;
  let component: SignalDetailComponent;

  const mockChartStore = {
    symbolDataVersion: signal('v1'),
    dailyData: signal({ bars: [bar], interval: BarsInterval.DAILY }),
    weeklyData: signal({ bars: [bar], interval: BarsInterval.WEEKLY }),
    monthlyData: signal({ bars: [bar], interval: BarsInterval.MONTHLY }),
    loading: signal(false),
    error: signal(null),
    clearCharts: jest.fn(),
    loadCharts: jest.fn(),
  };

  const mockHistoryStore = {
    loadSignalHistory: jest.fn(),
  };

  const mockIndicatorStore = {
    responseFor: () => () => undefined,
  };

  const mockUiState = {
    chartLayout: signal(ChartLayout.TRIPLE),
    fullscreen: signal(false),
    toggleChartLayout: jest.fn(),
    toggleFullscreen: jest.fn(),
  };

  beforeEach(async () => {
    // Module-level mock signals are shared across tests — reset the ones
    // tests mutate so later tests never inherit a layout/data state.
    mockUiState.chartLayout.set(ChartLayout.TRIPLE);
    await TestBed.configureTestingModule({
      imports: [SignalDetailComponent],
      providers: [
        ChartToolbarStateService,
        { provide: ChartStore, useValue: mockChartStore },
        { provide: SymbolHistoryStore, useValue: mockHistoryStore },
        { provide: IndicatorSeriesStore, useValue: mockIndicatorStore },
        { provide: IvSeriesStore, useValue: { ensure: jest.fn(), seriesFor: () => undefined, statusFor: () => undefined, ensureEarnings: jest.fn(), earningsFor: () => undefined, earningsStatusFor: () => undefined } },
        { provide: UiStateService, useValue: mockUiState },
      ],
    })
      .overrideComponent(SignalDetailComponent, {
        remove: { imports: [FlexChartComponent, ChartToolbarComponent, SymbolListActionsComponent] },
        add: { imports: [MockFlexChartComponent, MockChartToolbarComponent, MockSymbolListActionsComponent] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(SignalDetailComponent);
    component = fixture.componentRef.instance;
    fixture.componentRef.setInput('manualSymbol', 'QQQ');
    fixture.componentRef.setInput('listCatalog', []);
    fixture.detectChanges();
  });

  function chartConfigs(): FlexChartConfig[] {
    return fixture.debugElement
      .queryAll(By.directive(MockFlexChartComponent))
      .map((el) => el.componentInstance.config());
  }

  function toolbar(): MockChartToolbarComponent {
    return fixture.debugElement.query(By.directive(MockChartToolbarComponent)).componentInstance;
  }

  it('defaults all three triple-mode charts to logScale: true', () => {
    expect(chartConfigs().map((c) => c.logScale)).toEqual([true, true, true]);
  });

  it('binds the toolbar pill to the page-level logScale signal', () => {
    expect(toolbar().logScale()).toBe(true);
  });

  it('emitting logScaleToggle from the toolbar flips every chart config', () => {
    toolbar().logScaleToggle.emit();
    fixture.detectChanges();

    expect(chartConfigs().map((c) => c.logScale)).toEqual([false, false, false]);
    expect(toolbar().logScale()).toBe(false);

    toolbar().logScaleToggle.emit();
    fixture.detectChanges();

    expect(chartConfigs().map((c) => c.logScale)).toEqual([true, true, true]);
    expect(toolbar().logScale()).toBe(true);
  });

  it('single-mode chart config follows the same signal', () => {
    mockUiState.chartLayout.set(ChartLayout.SINGLE);
    fixture.detectChanges();

    expect(chartConfigs().map((c) => c.logScale)).toEqual([true]);

    toolbar().logScaleToggle.emit();
    fixture.detectChanges();
    expect(chartConfigs().map((c) => c.logScale)).toEqual([false]);
  });

  it('forwards dotHover to every chart instance in triple and single', () => {
    fixture.componentRef.setInput('dotHover', true);
    fixture.detectChanges();
    let charts = fixture.debugElement.queryAll(By.directive(MockFlexChartComponent));
    expect(charts.map((c) => c.componentInstance.dotHover())).toEqual([true, true, true]);

    mockUiState.chartLayout.set(ChartLayout.SINGLE);
    fixture.detectChanges();
    charts = fixture.debugElement.queryAll(By.directive(MockFlexChartComponent));
    expect(charts.map((c) => c.componentInstance.dotHover())).toEqual([true]);
  });

  // #1761 — snap mode + snapped-bar identity pass through to every chart
  // so the host pane sees bar-snaps regardless of layout.
  it('forwards snapToBar + barSnap to every chart instance (#1761)', () => {
    fixture.componentRef.setInput('snapToBar', true);
    fixture.detectChanges();
    const charts = fixture.debugElement.queryAll(By.directive(MockFlexChartComponent));
    expect(charts.map((c) => c.componentInstance.snapToBar())).toEqual([true, true, true]);

    const emitted: unknown[] = [];
    component.barSnap.subscribe((v: unknown) => emitted.push(v));
    const snap: FlexChartBarSnap = { index: 3, date: '2026-01-04', interval: BarsInterval.DAILY };
    charts[0].componentInstance.barSnap.emit(snap);
    expect(emitted).toEqual([snap]);

    charts[0].componentInstance.barSnap.emit(null);
    expect(emitted[1]).toBeNull();
  });

  // #1802 — dot clicks pass through from whichever chart they land on so
  // the page can resolve the clicked dot to an occurrence and toggle it.
  it('forwards dotClick from whichever chart emits it (#1802)', () => {
    const charts = fixture.debugElement.queryAll(By.directive(MockFlexChartComponent));
    const emitted: unknown[] = [];
    component.dotClick.subscribe((v: unknown) => emitted.push(v));

    const click: FlexChartDotClick = { seriesIndex: 2, pointIndex: 5, datum: { d: '2026-01-04' }, interval: BarsInterval.DAILY, shiftKey: false };
    charts[2].componentInstance.dotClick.emit(click); // daily cell
    expect(emitted).toEqual([click]);

    charts[0].componentInstance.dotClick.emit(click); // weekly cell
    expect(emitted).toEqual([click, click]);
  });

  // #1802 — the pager moves the ACTIVE chart: single layout's one chart,
  // or the clicked cell's chart in triple (same `activeChartInterval`
  // targeting the toolbar's indicator options use). Not synced — W/M/D
  // share no common bar grid so a synced move couldn't align dates.
  describe('chart pager (#1802)', () => {
    function charts(): MockFlexChartComponent[] {
      return fixture.debugElement
        .queryAll(By.directive(MockFlexChartComponent))
        .map((el) => el.componentInstance);
    }
    const state = () => TestBed.inject(ChartToolbarStateService);

    /** viewChildren(FlexChartComponent) can't see the spec mocks (they're a
     *  different class after overrideComponent) — swap the private query
     *  for one returning them, same seam the flex-chart spec uses for
     *  typedChart. */
    function bindCharts(): MockFlexChartComponent[] {
      const mocks = charts();
      (component as any)['flexCharts'] = () => mocks;
      return mocks;
    }

    it('routes page/jumpTo to the active cell’s chart in triple', () => {
      const mocks = bindCharts();
      component.pageActive(1);
      expect(mocks[2].page).toHaveBeenCalledWith(1); // DAILY is default active
      expect(mocks[0].page).not.toHaveBeenCalled();
      expect(mocks[1].page).not.toHaveBeenCalled();

      state().setActiveChart(BarsInterval.WEEKLY);
      component.pageActive(-1);
      expect(mocks[0].page).toHaveBeenCalledWith(-1);

      component.jumpToActive('end');
      expect(mocks[0].jumpTo).toHaveBeenCalledWith('end');
    });

    it('routes to the single chart in single layout', () => {
      mockUiState.chartLayout.set(ChartLayout.SINGLE);
      fixture.detectChanges();
      const mocks = bindCharts();
      expect(mocks.length).toBe(1);
      component.pageActive(1);
      component.jumpToActive('start');
      expect(mocks[0].page).toHaveBeenCalledWith(1);
      expect(mocks[0].jumpTo).toHaveBeenCalledWith('start');
    });

    it('pagingState reflects the active chart’s emitted bounds — keyed by the payload’s own interval', () => {
      const mocks = bindCharts();
      const fwd: FlexChartPagingState = { canBack: true, canForward: true, interval: BarsInterval.DAILY };
      const edge: FlexChartPagingState = { canBack: true, canForward: false, interval: BarsInterval.WEEKLY };
      mocks[2].pagingStateChange.emit(fwd);
      expect(component.pagingState()).toEqual(fwd); // DAILY active
      mocks[0].pagingStateChange.emit(edge); // WEEKLY — not active
      expect(component.pagingState()).toEqual(fwd);
      state().setActiveChart(BarsInterval.WEEKLY);
      expect(component.pagingState()).toEqual(edge);
    });

    it('renders the pager buttons only when the pager input is on', () => {
      let pager = fixture.debugElement.query(By.css('.chart-pager'));
      expect(pager).toBeNull();
      fixture.componentRef.setInput('pager', true);
      fixture.detectChanges();
      pager = fixture.debugElement.query(By.css('.chart-pager'));
      expect(pager).not.toBeNull();
      expect(pager.queryAll(By.css('.chart-pager-btn')).length).toBe(4);
    });
  });

  // #1805 — nav targets differ by call site: row→chart nav always lands
  // on the DAILY cell (the row grain), the go-to-date control pans the
  // ACTIVE chart like the pager buttons.
  describe('go-to-date nav (#1805)', () => {
    function charts(): MockFlexChartComponent[] {
      return fixture.debugElement
        .queryAll(By.directive(MockFlexChartComponent))
        .map((el) => el.componentInstance);
    }
    const state = () => TestBed.inject(ChartToolbarStateService);
    function bindCharts(): MockFlexChartComponent[] {
      const mocks = charts();
      (component as any)['flexCharts'] = () => mocks;
      return mocks;
    }

    it('navigateToBarDate always routes to the daily cell — even when another cell is active', () => {
      const mocks = bindCharts();
      state().setActiveChart(BarsInterval.WEEKLY);
      component.navigateToBarDate('2026-01-05');
      expect(mocks[2].goToDate).toHaveBeenCalledWith('2026-01-05'); // DAILY
      expect(mocks[0].goToDate).not.toHaveBeenCalled();
      expect(mocks[1].goToDate).not.toHaveBeenCalled();
    });

    it('navigateToBarDate routes to the only chart in single layout', () => {
      mockUiState.chartLayout.set(ChartLayout.SINGLE);
      fixture.detectChanges();
      const mocks = bindCharts();
      component.navigateToBarDate('2026-01-05');
      expect(mocks[0].goToDate).toHaveBeenCalledWith('2026-01-05');
    });

    it('goToActiveChartDate follows the active cell like the pager', () => {
      const mocks = bindCharts();
      component.goToActiveChartDate('2026-01-05');
      expect(mocks[2].goToDate).toHaveBeenCalledWith('2026-01-05'); // DAILY default
      state().setActiveChart(BarsInterval.WEEKLY);
      component.goToActiveChartDate('2026-02-01');
      expect(mocks[0].goToDate).toHaveBeenCalledWith('2026-02-01');
    });
  });

  // Per-chart range state (#1622): each chart owns its ChartRange; setRange
  // writes the active chart only. Triple DOM order is weekly, monthly, daily.
  describe('per-chart range bars', () => {
    const visibleBars = () => chartConfigs().map((c) => c.visibleBars);
    const state = () => TestBed.inject(ChartToolbarStateService);

    it('defaults to 50 bars on every chart', () => {
      expect(visibleBars()).toEqual([50, 50, 50]);
    });

    it('setRange writes only the active chart — the others keep their range', () => {
      state().setRange('25'); // daily is the default active chart
      fixture.detectChanges();
      expect(visibleBars()).toEqual([50, 50, 25]);
    });

    it('a 100-bar selection yields 100 bars regardless of data length', () => {
      state().setRange('100');
      fixture.detectChanges();
      expect(visibleBars()).toEqual([50, 50, 100]);
    });

    it('a triple-cell click retargets the pills to that chart', () => {
      state().setActiveChart(BarsInterval.MONTHLY);
      state().setRange('all');
      fixture.detectChanges();
      expect(visibleBars()).toEqual([50, 99999, 50]);

      // Non-default marker — every slot defaults to '50', so an unmarked
      // read can't prove it followed the active chart.
      state().setActiveChart(BarsInterval.WEEKLY);
      state().setRange('6m');
      expect(state().activeRange()).toBe('6m');
    });

    it('single mode binds the active interval’s own range', () => {
      mockUiState.chartLayout.set(ChartLayout.SINGLE);
      state().setInterval(BarsInterval.WEEKLY);
      state().setRange('25');
      fixture.detectChanges();
      expect(chartConfigs()).toHaveLength(1);
      expect(chartConfigs()[0].visibleBars).toBe(25);

      // Daily keeps its own selection when the active interval moves back.
      state().setInterval(BarsInterval.DAILY);
      fixture.detectChanges();
      expect(chartConfigs()[0].visibleBars).toBe(50);
    });

    it('calendar presets still resolve per interval', () => {
      state().setActiveChart(BarsInterval.DAILY);
      state().setRange('6m');   // ~126 trading days
      state().setActiveChart(BarsInterval.WEEKLY);
      state().setRange('1y');   // 52 weekly bars
      state().setActiveChart(BarsInterval.MONTHLY);
      state().setRange('5y');   // 60 monthly bars
      fixture.detectChanges();
      expect(visibleBars()).toEqual([52, 60, 126]);
    });

    it('passes the active chart’s range into the toolbar [selectedRange] input', () => {
      state().setActiveChart(BarsInterval.MONTHLY);
      state().setRange('1y'); // non-default so the read can't pass on coincidence
      fixture.detectChanges();
      expect(toolbar().selectedRange()).toBe('1y');
    });
  });
});

// =============================================================================
// Trigger Bands prod promotion — Task #932
// The bands and dots are opt-in menu entries; enabling either fires the lean
// TRIGGER_BANDS callable under its own IndicatorSeriesStore cache key (the
// default response is never refetched or invalidated). Daily + weekly only —
// monthly never carries the series.
// =============================================================================

const tbPoint = (d: string) => ({
  d,
  upper: 110,
  lower: 90,
  longPullback: false,
  longPullbackState: false,
  longBreakout: false,
  shortPullback: false,
  shortPullbackState: false,
  shortBreakout: false,
});

const tbDot = (d: string) => ({
  d,
  index: 0,
  direction: 'long' as const,
  y: 88,
  version: 'TB' as const,
  signalType: TRIGGER_BANDS_SIGNAL_TYPES.LONG_PULLBACK,
});

const TB_RESPONSE: SymbolIndicatorSeriesResponse = {
  symbol: 'QQQ',
  marketDate: '2026-01-10',
  computedAt: '2026-01-10T00:00:00Z',
  intervals: {
    daily: {
      indicators: { triggerBands: [tbPoint('2026-01-02'), tbPoint('2026-01-05')] },
      signals: {},
      dotMarkers: { triggerBands: [tbDot('2026-01-05')] },
    },
    weekly: {
      indicators: { triggerBands: [tbPoint('2026-01-05')] },
      signals: {},
      dotMarkers: { triggerBands: [tbDot('2026-01-05')] },
    },
  },
};

describe('SignalDetailComponent — Trigger Bands promotion (#932)', () => {
  let fixture: ComponentFixture<SignalDetailComponent>;
  let component: SignalDetailComponent;
  let toolbarState: ChartToolbarStateService;
  let loadIfNeeded: jest.Mock;

  const mockChartStore = {
    symbolDataVersion: signal('v1'),
    dailyData: signal({ bars: [bar] }),
    weeklyData: signal({ bars: [bar] }),
    monthlyData: signal({ bars: [bar] }),
    loading: signal(false),
    error: signal(null),
    clearCharts: jest.fn(),
    loadCharts: jest.fn(),
  };

  const mockUiState = {
    chartLayout: signal(ChartLayout.TRIPLE),
    fullscreen: signal(false),
    toggleChartLayout: jest.fn(),
    toggleFullscreen: jest.fn(),
  };

  beforeEach(async () => {
    mockUiState.chartLayout.set(ChartLayout.TRIPLE);
    loadIfNeeded = jest.fn();
    // The lean lookup is keyed by the request's indicator families — only the
    // TRIGGER_BANDS filter set returns the fixture response.
    const mockIndicatorStore = {
      loadIfNeeded,
      responseFor: () => (
        _symbol: string,
        _version: string,
        _intervals: unknown,
        indicators: IndicatorFamily[] | undefined,
      ) => (indicators?.includes(IndicatorFamily.TRIGGER_BANDS) ? TB_RESPONSE : undefined),
    };
    await TestBed.configureTestingModule({
      imports: [SignalDetailComponent],
      providers: [
        ChartToolbarStateService,
        { provide: ChartStore, useValue: mockChartStore },
        { provide: SymbolHistoryStore, useValue: { loadSignalHistory: jest.fn() } },
        { provide: IndicatorSeriesStore, useValue: mockIndicatorStore },
        { provide: IvSeriesStore, useValue: { ensure: jest.fn(), seriesFor: () => undefined, statusFor: () => undefined, ensureEarnings: jest.fn(), earningsFor: () => undefined, earningsStatusFor: () => undefined } },
        { provide: UiStateService, useValue: mockUiState },
      ],
    })
      .overrideComponent(SignalDetailComponent, {
        remove: { imports: [FlexChartComponent, ChartToolbarComponent, SymbolListActionsComponent] },
        add: { imports: [MockFlexChartComponent, MockChartToolbarComponent, MockSymbolListActionsComponent] },
      })
      .compileComponents();

    toolbarState = TestBed.inject(ChartToolbarStateService);
    fixture = TestBed.createComponent(SignalDetailComponent);
    component = fixture.componentRef.instance;
    fixture.componentRef.setInput('manualSymbol', 'QQQ');
    fixture.componentRef.setInput('listCatalog', []);
    fixture.detectChanges();
  });

  function chartConfigs(): FlexChartConfig[] {
    return fixture.debugElement
      .queryAll(By.directive(MockFlexChartComponent))
      .map((el) => el.componentInstance.config());
  }

  // Template order in triple mode: weekly, monthly, daily.
  const weeklyConfig = () => chartConfigs()[0];
  const monthlyConfig = () => chartConfigs()[1];
  const dailyConfig = () => chartConfigs()[2];

  it('offers the bands and dots options in the D/W-scoped menu, unchecked by default', () => {
    const optionIds = component.activeChartIndicatorOptions().map((o) => o.id);
    expect(optionIds).toContain(ST_TRIGGER_BANDS_INDICATOR.id);
    expect(optionIds).toContain(ST_TRIGGER_BANDS_DOTS_INDICATOR.id);
    // Opt-in: not enabled until the user picks them — the lean request must
    // not fire before then.
    expect(component.activeSelectedIndicatorIds().has(ST_TRIGGER_BANDS_INDICATOR.id)).toBe(false);
    expect(component.activeSelectedIndicatorIds().has(ST_TRIGGER_BANDS_DOTS_INDICATOR.id)).toBe(false);
    expect(loadIfNeeded).not.toHaveBeenCalled();
  });

  it('fires the lean callable under its own filter args when the bands option is enabled', () => {
    toolbarState.applyIndicatorToggle([ST_TRIGGER_BANDS_INDICATOR.id]);
    fixture.detectChanges();
    expect(loadIfNeeded).toHaveBeenCalledWith(
      'QQQ',
      'v1',
      TRIGGER_BANDS_CHART_INTERVALS,
      TRIGGER_BANDS_CHART_INDICATORS,
      TRIGGER_BANDS_CHART_STRATEGIES,
    );
  });

  it('injects band data onto daily and weekly configs; monthly carries no TB config', () => {
    toolbarState.applyIndicatorToggle([ST_TRIGGER_BANDS_INDICATOR.id]);
    fixture.detectChanges();

    const dailyTb = dailyConfig().indicators.find((i) => i.type === StIndicator.ST_TRIGGER_BANDS);
    expect(dailyTb?.triggerBandData).toHaveLength(2);
    const weeklyTb = weeklyConfig().indicators.find((i) => i.type === StIndicator.ST_TRIGGER_BANDS);
    expect(weeklyTb?.triggerBandData).toHaveLength(1);
    expect(monthlyConfig().indicators.some((i) => i.type === StIndicator.ST_TRIGGER_BANDS)).toBe(false);
  });

  it('attaches dot markers only when the dots option is enabled — bands not required', () => {
    toolbarState.applyIndicatorToggle([ST_TRIGGER_BANDS_DOTS_INDICATOR.id]);
    fixture.detectChanges();

    // Dots alone still fire the lean request (they ride the same response).
    expect(loadIfNeeded).toHaveBeenCalled();
    const daily = dailyConfig();
    expect(daily.indicators.some((i) => i.type === StIndicator.ST_TRIGGER_BANDS)).toBe(false);
    const dots = daily.indicators.find((i) => i.type === StIndicator.ST_TRIGGER_BANDS_DOTS);
    expect(dots?.data).toHaveLength(1);
  });

  it('hides both TB options when only monthly is in scope', () => {
    mockUiState.chartLayout.set(ChartLayout.SINGLE);
    toolbarState.setInterval(BarsInterval.MONTHLY);
    fixture.detectChanges();
    const optionIds = component.activeChartIndicatorOptions().map((o) => o.id);
    expect(optionIds).not.toContain(ST_TRIGGER_BANDS_INDICATOR.id);
    expect(optionIds).not.toContain(ST_TRIGGER_BANDS_DOTS_INDICATOR.id);
  });
});

// =============================================================================
// #1805 — curation dispositions: the page's dotDispositions map reaches the
// daily chart config through the extras seam; rejected dots (emitted or
// suppressed stream) both render as the shared 'X' ghost sibling.
// =============================================================================

const zoneDot = (d: string, over: Record<string, unknown> = {}) => ({
  d,
  index: 0,
  direction: 'long' as const,
  y: 88,
  version: 'V2' as const,
  signalType: 'D_ST_TREND_RIDER_V2_LONG',
  ibs: 0.4,
  ...over,
});

const ZONE_RESPONSE: SymbolIndicatorSeriesResponse = {
  symbol: 'QQQ',
  marketDate: '2026-01-10',
  computedAt: '2026-01-10T00:00:00Z',
  intervals: {
    daily: {
      indicators: {},
      signals: {},
      dotMarkers: {
        zoneV2: {
          emitted: [
            zoneDot('2026-01-05'),
            zoneDot('2026-01-06', { signalType: 'D_ST_TREND_RIDER_V2_SHORT', direction: 'short' }),
          ],
          suppressed: [zoneDot('2026-01-07')],
        },
      },
    },
  },
};

describe('SignalDetailComponent — curation dispositions (#1805)', () => {
  let fixture: ComponentFixture<SignalDetailComponent>;
  let component: SignalDetailComponent;
  let toolbarState: ChartToolbarStateService;

  const mockChartStore = {
    symbolDataVersion: signal('v1'),
    dailyData: signal({ bars: [bar] }),
    weeklyData: signal({ bars: [bar] }),
    monthlyData: signal({ bars: [bar] }),
    loading: signal(false),
    error: signal(null),
    clearCharts: jest.fn(),
    loadCharts: jest.fn(),
  };

  const mockUiState = {
    chartLayout: signal(ChartLayout.TRIPLE),
    fullscreen: signal(false),
    toggleChartLayout: jest.fn(),
    toggleFullscreen: jest.fn(),
  };

  beforeEach(async () => {
    mockUiState.chartLayout.set(ChartLayout.TRIPLE);
    const mockIndicatorStore = {
      loadIfNeeded: jest.fn(),
      responseFor: () => () => ZONE_RESPONSE,
    };
    await TestBed.configureTestingModule({
      imports: [SignalDetailComponent],
      providers: [
        ChartToolbarStateService,
        { provide: ChartStore, useValue: mockChartStore },
        { provide: SymbolHistoryStore, useValue: { loadSignalHistory: jest.fn() } },
        { provide: IndicatorSeriesStore, useValue: mockIndicatorStore },
        { provide: IvSeriesStore, useValue: { ensure: jest.fn(), seriesFor: () => undefined, statusFor: () => undefined, ensureEarnings: jest.fn(), earningsFor: () => undefined, earningsStatusFor: () => undefined } },
        { provide: UiStateService, useValue: mockUiState },
      ],
    })
      .overrideComponent(SignalDetailComponent, {
        remove: { imports: [FlexChartComponent, ChartToolbarComponent, SymbolListActionsComponent] },
        add: { imports: [MockFlexChartComponent, MockChartToolbarComponent, MockSymbolListActionsComponent] },
      })
      .compileComponents();

    toolbarState = TestBed.inject(ChartToolbarStateService);
    fixture = TestBed.createComponent(SignalDetailComponent);
    component = fixture.componentRef.instance;
    fixture.componentRef.setInput('manualSymbol', 'QQQ');
    fixture.componentRef.setInput('listCatalog', []);
    fixture.detectChanges();
  });

  function chartConfigs(): FlexChartConfig[] {
    return fixture.debugElement
      .queryAll(By.directive(MockFlexChartComponent))
      .map((el) => el.componentInstance.config());
  }

  // Template order in triple mode: weekly, monthly, daily.
  const dailyConfig = () => chartConfigs()[2];

  it('rejected dots leave the emitted series for the shared ghost — suppressed stream included', () => {
    // V2 dots are default-on — only the visibility needs widening so the
    // suppressed stream joins the render.
    toolbarState.setZoneMarkerVisibility('both');
    fixture.componentRef.setInput('dotDispositions', new Map<string, DotDisposition>([
      [dotDispositionKey('2026-01-05', 'D_ST_TREND_RIDER_V2_LONG'), 'rejected'],
      [dotDispositionKey('2026-01-07', 'D_ST_TREND_RIDER_V2_LONG'), 'rejected'],
    ]));
    fixture.detectChanges();

    const inds = dailyConfig().indicators;
    const emitted = inds.find((i) => i.id === `${ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id}-default`);
    expect(emitted?.data).toHaveLength(1); // only the undecided short dot remains
    const rejected = inds.find((i) => i.id === `${ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id}-default-rejected`);
    // Both streams' rejected dots land in the one 'X' ghost sibling —
    // the suppressed dot must NOT also appear in the Plus-ghost series.
    expect(rejected?.data).toHaveLength(2);
    expect(inds.some((i) => i.id === `${ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id}-default-suppressed`)).toBe(false);
  });

  it('undecided dots render unchanged when the map has no entry for them', () => {
    fixture.componentRef.setInput('dotDispositions', new Map<string, DotDisposition>());
    fixture.detectChanges();

    const emitted = dailyConfig().indicators.find((i) => i.id === `${ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id}-default`);
    expect(emitted?.data).toHaveLength(2);
  });

  // #1805 QA — cursor/row-hover focus: highlightBarDate binds straight
  // to the daily flex-chart's highlightDate input (a DOM-class ring —
  // NOT a config sibling; a per-bar snap feed must never rebind series).
  it('highlightBarDate feeds the daily cell — and not the W/M cells', () => {
    fixture.componentRef.setInput('highlightBarDate', '2026-01-06');
    fixture.detectChanges();

    const charts = fixture.debugElement
      .queryAll(By.directive(MockFlexChartComponent))
      .map((el) => el.componentInstance as MockFlexChartComponent);
    // Template order in triple: weekly, monthly, daily.
    expect(charts[2].highlightDate()).toBe('2026-01-06');
    expect(charts[0].highlightDate()).toBeNull();
    expect(charts[1].highlightDate()).toBeNull();
  });

  it('clears the daily feed when highlightBarDate unsets', () => {
    fixture.componentRef.setInput('highlightBarDate', '2026-01-06');
    fixture.detectChanges();
    fixture.componentRef.setInput('highlightBarDate', null);
    fixture.detectChanges();
    const charts = fixture.debugElement.queryAll(By.directive(MockFlexChartComponent));
    expect((charts[2].componentInstance as MockFlexChartComponent).highlightDate()).toBeNull();
  });
});

// =============================================================================
// Hoisted toolbar state (#1232/#1255) — the merged page toolbar and the
// detail component share the page-scoped ChartToolbarStateService; the
// in-template toolbar is suppressible via the showToolbar input.
// =============================================================================

describe('SignalDetailComponent — hoisted toolbar state (#1255)', () => {
  let fixture: ComponentFixture<SignalDetailComponent>;
  let component: SignalDetailComponent;
  let toolbarState: ChartToolbarStateService;

  const mockChartStore = {
    symbolDataVersion: signal('v1'),
    dailyData: signal({ bars: [bar] }),
    weeklyData: signal({ bars: [bar] }),
    monthlyData: signal({ bars: [bar] }),
    loading: signal(false),
    error: signal(null),
    clearCharts: jest.fn(),
    loadCharts: jest.fn(),
  };

  const mockUiState = {
    chartLayout: signal(ChartLayout.TRIPLE),
    fullscreen: signal(false),
    toggleChartLayout: jest.fn(),
    toggleFullscreen: jest.fn(),
  };

  beforeEach(async () => {
    mockUiState.chartLayout.set(ChartLayout.TRIPLE);
    await TestBed.configureTestingModule({
      imports: [SignalDetailComponent],
      providers: [
        ChartToolbarStateService,
        { provide: ChartStore, useValue: mockChartStore },
        { provide: SymbolHistoryStore, useValue: { loadSignalHistory: jest.fn() } },
        { provide: IndicatorSeriesStore, useValue: { responseFor: () => () => undefined, loadIfNeeded: jest.fn() } },
        { provide: IvSeriesStore, useValue: { ensure: jest.fn(), seriesFor: () => undefined, statusFor: () => undefined, ensureEarnings: jest.fn(), earningsFor: () => undefined, earningsStatusFor: () => undefined } },
        { provide: UiStateService, useValue: mockUiState },
      ],
    })
      .overrideComponent(SignalDetailComponent, {
        remove: { imports: [FlexChartComponent, ChartToolbarComponent, SymbolListActionsComponent] },
        add: { imports: [MockFlexChartComponent, MockChartToolbarComponent, MockSymbolListActionsComponent] },
      })
      .compileComponents();

    toolbarState = TestBed.inject(ChartToolbarStateService);
    fixture = TestBed.createComponent(SignalDetailComponent);
    component = fixture.componentRef.instance;
    fixture.componentRef.setInput('manualSymbol', 'QQQ');
    fixture.componentRef.setInput('listCatalog', []);
    fixture.detectChanges();
  });

  it('renders its toolbar by default', () => {
    expect(fixture.debugElement.query(By.directive(MockChartToolbarComponent))).not.toBeNull();
  });

  it('suppresses the in-template toolbar when showToolbar is false — charts still render', () => {
    fixture.componentRef.setInput('showToolbar', false);
    fixture.detectChanges();

    expect(fixture.debugElement.query(By.directive(MockChartToolbarComponent))).toBeNull();
    expect(fixture.debugElement.queryAll(By.directive(MockFlexChartComponent))).toHaveLength(3);
  });

  it('drives single-mode chart data from the shared service, not local state', () => {
    mockUiState.chartLayout.set(ChartLayout.SINGLE);
    toolbarState.setInterval(BarsInterval.WEEKLY);
    fixture.detectChanges();

    const configs = fixture.debugElement
      .queryAll(By.directive(MockFlexChartComponent))
      .map((el) => el.componentInstance.config());
    // Single mode renders the active interval's chart — weekly dataset bound.
    expect(component.activeChartData()).toBe(mockChartStore.weeklyData());
    expect(configs).toHaveLength(1);
  });

  it('toolbar outputs mutate the shared service', () => {
    const toolbar = fixture.debugElement.query(By.directive(MockChartToolbarComponent)).componentInstance as MockChartToolbarComponent;
    toolbar.intervalChange.emit(BarsInterval.MONTHLY);
    expect(toolbarState.selectedInterval()).toBe(BarsInterval.MONTHLY);
    expect(toolbarState.activeChartInterval()).toBe(BarsInterval.MONTHLY);
  });
});

// =============================================================================
// TWO_DAY interval (#1826) — the 'TWO_DAY' selection folds the FULL loaded
// daily series via @st/two-day-bars (never a viewport slice) and stamps the
// dataset honestly so payloads carry 'TWO_DAY'. #1827 grew the default set
// to daily-parity (dots + window + std-dev); data-path pins live below.
// =============================================================================

describe('SignalDetailComponent — TWO_DAY interval (#1826)', () => {
  let fixture: ComponentFixture<SignalDetailComponent>;
  let component: SignalDetailComponent;
  let toolbarState: ChartToolbarStateService;

  const dBars = [
    { date: '2026-01-05', x: new Date('2026-01-05T00:00:00Z'), open: 10, high: 12, low: 9, close: 11, volume: 100 },
    { date: '2026-01-06', x: new Date('2026-01-06T00:00:00Z'), open: 11, high: 13, low: 10, close: 12, volume: 200 },
    { date: '2026-01-07', x: new Date('2026-01-07T00:00:00Z'), open: 12, high: 14, low: 11, close: 13, volume: 300 },
    { date: '2026-01-08', x: new Date('2026-01-08T00:00:00Z'), open: 13, high: 15, low: 12, close: 14, volume: 400 },
    { date: '2026-01-09', x: new Date('2026-01-09T00:00:00Z'), open: 14, high: 16, low: 13, close: 15, volume: 500 },
  ];

  const mockChartStore = {
    symbolDataVersion: signal('v1'),
    dailyData: signal({ bars: dBars, interval: BarsInterval.DAILY }),
    weeklyData: signal({ bars: [bar], interval: BarsInterval.WEEKLY }),
    monthlyData: signal({ bars: [bar], interval: BarsInterval.MONTHLY }),
    loading: signal(false),
    error: signal(null),
    clearCharts: jest.fn(),
    loadCharts: jest.fn(),
  };

  const mockUiState = {
    chartLayout: signal(ChartLayout.TRIPLE),
    fullscreen: signal(false),
    toggleChartLayout: jest.fn(),
    toggleFullscreen: jest.fn(),
  };

  beforeEach(async () => {
    mockUiState.chartLayout.set(ChartLayout.TRIPLE);
    await TestBed.configureTestingModule({
      imports: [SignalDetailComponent],
      providers: [
        ChartToolbarStateService,
        { provide: ChartStore, useValue: mockChartStore },
        { provide: SymbolHistoryStore, useValue: { loadSignalHistory: jest.fn() } },
        { provide: IndicatorSeriesStore, useValue: { responseFor: () => () => undefined, loadIfNeeded: jest.fn() } },
        { provide: IvSeriesStore, useValue: { ensure: jest.fn(), seriesFor: () => undefined, statusFor: () => undefined, ensureEarnings: jest.fn(), earningsFor: () => undefined, earningsStatusFor: () => undefined } },
        { provide: UiStateService, useValue: mockUiState },
      ],
    })
      .overrideComponent(SignalDetailComponent, {
        remove: { imports: [FlexChartComponent, ChartToolbarComponent, SymbolListActionsComponent] },
        add: { imports: [MockFlexChartComponent, MockChartToolbarComponent, MockSymbolListActionsComponent] },
      })
      .compileComponents();

    toolbarState = TestBed.inject(ChartToolbarStateService);
    fixture = TestBed.createComponent(SignalDetailComponent);
    component = fixture.componentRef.instance;
    fixture.componentRef.setInput('manualSymbol', 'QQQ');
    fixture.componentRef.setInput('listCatalog', []);
    fixture.detectChanges();
  });

  function charts(): MockFlexChartComponent[] {
    return fixture.debugElement
      .queryAll(By.directive(MockFlexChartComponent))
      .map((el) => el.componentInstance as MockFlexChartComponent);
  }

  it('2D single-mode binds the folded daily series — end-dated pairs, honest TWO_DAY stamp', () => {
    mockUiState.chartLayout.set(ChartLayout.SINGLE);
    toolbarState.setInterval('TWO_DAY');
    fixture.detectChanges();

    const data = component.activeChartData();
    expect(data?.interval).toBe('TWO_DAY');
    expect(data?.bars).toHaveLength(3); // ceil(5 daily / 2)
    expect(data?.bars[0]).toMatchObject({
      date: '2026-01-06', open: 10, high: 13, low: 9, close: 12, volume: 300,
    });
    // Trailing odd bar is the in-progress pair — a 1-day bar dated to itself.
    expect(data?.bars[2]).toMatchObject({ date: '2026-01-09', open: 14, close: 15 });
  });

  it('2D single-mode config carries the TWO_DAY key and the daily-parity default set (#1827)', () => {
    mockUiState.chartLayout.set(ChartLayout.SINGLE);
    toolbarState.setInterval('TWO_DAY');
    fixture.detectChanges();

    const cfgs = charts().map((c) => c.config());
    expect(cfgs).toHaveLength(1);
    expect(cfgs[0].interval).toBe(ChartIntervalKey.TWO_DAY);
    // #1827 — the default selection mirrors daily (dots + std-dev lines land
    // enabled; opt-in TB/IV stay off the 2D menu). The weekly window is in the
    // menu but has no registered placeholder — it renders only when
    // htfWindows.weekly data lands, which this fixture doesn't carry.
    expect(cfgs[0].indicators.map((i) => i.type).sort()).toEqual([
      StIndicator.TREND_BANDS, StIndicator.TREND_STRENGTH, StIndicator.ZONE, StIndicator.ZONE_V2,
      StIndicator.SIGNAL_DOTS, StIndicator.ZONE_UPTICK_DOTS, StIndicator.ZONE_UPTICK_DOTS,
      StIndicator.ST_STD_DEV_LINES,
    ].sort());
  });

  it('calendar range presets count 2D bars (~126/year)', () => {
    mockUiState.chartLayout.set(ChartLayout.SINGLE);
    toolbarState.setInterval('TWO_DAY');
    toolbarState.setRange('1y');
    fixture.detectChanges();
    expect(charts()[0].config().visibleBars).toBe(126);

    toolbarState.setRange('5y');
    fixture.detectChanges();
    expect(charts()[0].config().visibleBars).toBe(630);
  });

  it('2D click in triple flips to single — 2D has no triple cell, the click must show what was picked', () => {
    mockUiState.chartLayout.set(ChartLayout.TRIPLE);
    toolbarState.setInterval('TWO_DAY');
    fixture.detectChanges();
    expect(mockUiState.chartLayout()).toBe(ChartLayout.SINGLE);
    expect(charts()).toHaveLength(1);
    expect(charts()[0].chartData()?.interval).toBe('TWO_DAY');
  });
});

// =============================================================================
// TWO_DAY data path (#1827) — the 2D interval consumes the callable's
// `intervals.twoDay` block: zone/band series inject against the folded
// full-series bars, emitted + suppressed dot families join on pair END dates,
// and the weekly HTF window rides `twoDay.htfWindows.weekly`. The response-key
// bridge ('two-day' ChartIntervalKey → 'twoDay' response key) is pinned here —
// without it every 2D extras arm silently reads `undefined`.
// =============================================================================

const twoDayDot = (d: string, over: Record<string, unknown> = {}) => ({
  d,
  index: 0,
  direction: 'long' as const,
  y: 88,
  version: 'V2' as const,
  signalType: '2D_ST_TREND_RIDER_V2_LONG',
  ibs: 0.4,
  ...over,
});

const TWO_DAY_RESPONSE: SymbolIndicatorSeriesResponse = {
  symbol: 'QQQ',
  marketDate: '2026-01-10',
  computedAt: '2026-01-10T00:00:00Z',
  intervals: {
    twoDay: {
      indicators: {
        zoneV1: [
          { d: '2026-01-06', zone: 1 },
          { d: '2026-01-08', zone: 2 },
        ],
      },
      signals: {},
      dotMarkers: {
        zoneV2: {
          emitted: [twoDayDot('2026-01-08')],
          suppressed: [twoDayDot('2026-01-06', { direction: 'short' })],
        },
        trendStrength: [
          { d: '2026-01-08', index: 0, direction: 'long', y: 50, version: 'TS', signalType: '2D_TS_LONG' },
        ],
      },
      htfWindows: { weekly: [{ d: '2026-01-08', y: 5, color: '#f00' }] },
    },
  },
};

describe('SignalDetailComponent — TWO_DAY data path (#1827)', () => {
  let fixture: ComponentFixture<SignalDetailComponent>;
  let component: SignalDetailComponent;
  let toolbarState: ChartToolbarStateService;

  const dBars = [
    { date: '2026-01-05', x: new Date('2026-01-05T00:00:00Z'), open: 10, high: 12, low: 9, close: 11, volume: 100 },
    { date: '2026-01-06', x: new Date('2026-01-06T00:00:00Z'), open: 11, high: 13, low: 10, close: 12, volume: 200 },
    { date: '2026-01-07', x: new Date('2026-01-07T00:00:00Z'), open: 12, high: 14, low: 11, close: 13, volume: 300 },
    { date: '2026-01-08', x: new Date('2026-01-08T00:00:00Z'), open: 13, high: 15, low: 12, close: 14, volume: 400 },
  ];

  const mockChartStore = {
    symbolDataVersion: signal('v1'),
    dailyData: signal({ bars: dBars, interval: BarsInterval.DAILY }),
    weeklyData: signal({ bars: [bar], interval: BarsInterval.WEEKLY }),
    monthlyData: signal({ bars: [bar], interval: BarsInterval.MONTHLY }),
    loading: signal(false),
    error: signal(null),
    clearCharts: jest.fn(),
    loadCharts: jest.fn(),
  };

  const mockUiState = {
    chartLayout: signal(ChartLayout.TRIPLE),
    fullscreen: signal(false),
    toggleChartLayout: jest.fn(),
    toggleFullscreen: jest.fn(),
  };

  function mount2D(): void {
    mockUiState.chartLayout.set(ChartLayout.SINGLE);
    toolbarState.setInterval('TWO_DAY');
    fixture.detectChanges();
  }

  // Signal-backed so the degrade leg can swap the response post-mount and the
  // component's indicatorResponse computed re-evaluates (spyOn can't — the
  // outer responseFor() call isn't a reactive dep).
  const indicatorResponse = signal<SymbolIndicatorSeriesResponse>(TWO_DAY_RESPONSE);

  function onlyConfig(): FlexChartConfig {
    const charts = fixture.debugElement
      .queryAll(By.directive(MockFlexChartComponent))
      .map((el) => el.componentInstance as MockFlexChartComponent);
    expect(charts).toHaveLength(1);
    return charts[0].config();
  }

  beforeEach(async () => {
    mockUiState.chartLayout.set(ChartLayout.TRIPLE);
    indicatorResponse.set(TWO_DAY_RESPONSE);
    await TestBed.configureTestingModule({
      imports: [SignalDetailComponent],
      providers: [
        ChartToolbarStateService,
        { provide: ChartStore, useValue: mockChartStore },
        { provide: SymbolHistoryStore, useValue: { loadSignalHistory: jest.fn() } },
        { provide: IndicatorSeriesStore, useValue: { responseFor: () => () => indicatorResponse(), loadIfNeeded: jest.fn() } },
        { provide: IvSeriesStore, useValue: { ensure: jest.fn(), seriesFor: () => undefined, statusFor: () => undefined, ensureEarnings: jest.fn(), earningsFor: () => undefined, earningsStatusFor: () => undefined } },
        { provide: UiStateService, useValue: mockUiState },
      ],
    })
      .overrideComponent(SignalDetailComponent, {
        remove: { imports: [FlexChartComponent, ChartToolbarComponent, SymbolListActionsComponent] },
        add: { imports: [MockFlexChartComponent, MockChartToolbarComponent, MockSymbolListActionsComponent] },
      })
      .compileComponents();

    toolbarState = TestBed.inject(ChartToolbarStateService);
    fixture = TestBed.createComponent(SignalDetailComponent);
    component = fixture.componentRef.instance;
    fixture.componentRef.setInput('manualSymbol', 'QQQ');
    fixture.componentRef.setInput('listCatalog', []);
    fixture.detectChanges();
  });

  it('menu offers the 2D extras: signal dots, zone-dot pairs, and the weekly window', () => {
    toolbarState.setInterval('TWO_DAY');
    fixture.detectChanges();
    const optionIds = component.activeChartIndicatorOptions().map((o) => o.id);
    expect(optionIds).toContain(ST_SIGNAL_DOTS_INDICATOR.id);
    expect(optionIds).toContain(ST_ZONE_V1_UPTICK_DOTS_INDICATOR.id);
    expect(optionIds).toContain(ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id);
    expect(optionIds).toContain(ST_ZONE_WINDOW_WEEKLY_INDICATOR.id);
  });

  it('injects the intervals.twoDay zone series — response key is twoDay, not two-day', () => {
    mount2D();
    const zone = onlyConfig().indicators.find((i) => i.type === StIndicator.ZONE);
    expect(zone?.data).toHaveLength(2);
    expect(zone?.data![0].y).toBe(1);
  });

  it('emitted 2D zone dots join on the pair END date', () => {
    mount2D();
    const dots = onlyConfig().indicators.find(
      (i) => i.id === `${ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id}-default`,
    );
    expect(dots?.data).toHaveLength(1);
    // The dot's x must map to '2026-01-08' — the END bar of the second pair —
    // not the pair start ('2026-01-07').
    expect(dots?.data![0].x).toEqual(toDatePt('2026-01-08'));
  });

  it('suppressed 2D zone dots render as ghosts when visibility is both', () => {
    mount2D();
    toolbarState.setZoneMarkerVisibility('both');
    fixture.detectChanges();
    const ghosts = onlyConfig().indicators.find(
      (i) => i.id === `${ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id}-default-suppressed`,
    );
    expect(ghosts?.data).toHaveLength(1);
    expect(ghosts?.data![0].x).toEqual(toDatePt('2026-01-06'));
  });

  it('suppresses the emitted 2D dot series when visibility is suppressed', () => {
    mount2D();
    toolbarState.setZoneMarkerVisibility('suppressed');
    fixture.detectChanges();
    const cfg = onlyConfig();
    // The emitted placeholder may exist (menu selection) but carries no
    // points — 'suppressed' visibility withholds the solid series entirely.
    const emitted = cfg.indicators.find(
      (i) => i.id === `${ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id}-default`,
    );
    expect(emitted?.data?.length ?? 0).toBe(0);
    expect(cfg.indicators.some((i) => i.id === `${ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id}-default-suppressed`)).toBe(true);
  });

  it('rides the weekly HTF window from twoDay.htfWindows.weekly', () => {
    mount2D();
    const win = onlyConfig().indicators.find(
      (i) => i.id === `${ST_ZONE_WINDOW_WEEKLY_INDICATOR.id}-default`,
    );
    expect(win?.data).toHaveLength(1);
    expect(win?.data![0].x).toEqual(toDatePt('2026-01-08'));
  });

  it('renders 2D signal dots on the histogram pane', () => {
    mount2D();
    const dots = onlyConfig().indicators.find((i) => i.id === `${ST_SIGNAL_DOTS_INDICATOR.id}-default`);
    expect(dots?.data).toHaveLength(1);
    expect(dots?.data![0].x).toEqual(toDatePt('2026-01-08'));
  });

  it('degrades gracefully while intervals.twoDay is absent (pre-deploy response)', () => {
    // Older callable / unrequested intervals → no twoDay block: the chart
    // must still render the base set on folded bars instead of erroring.
    const noTwoDay: SymbolIndicatorSeriesResponse = {
      symbol: 'QQQ', marketDate: '2026-01-10', computedAt: '2026-01-10T00:00:00Z',
      intervals: { daily: { indicators: {}, signals: {} } },
    };
    indicatorResponse.set(noTwoDay);
    mount2D();
    const cfg = onlyConfig();
    expect(cfg.interval).toBe(ChartIntervalKey.TWO_DAY);
    const types = cfg.indicators.map((i) => i.type).sort();
    expect(types).toEqual([
      StIndicator.TREND_BANDS, StIndicator.TREND_STRENGTH, StIndicator.ZONE, StIndicator.ZONE_V2,
      StIndicator.SIGNAL_DOTS, StIndicator.ZONE_UPTICK_DOTS, StIndicator.ZONE_UPTICK_DOTS,
      StIndicator.ST_STD_DEV_LINES,
    ].sort());
    // Every menu-selected extra stays an empty placeholder — the chart renders
    // folded bars regardless of the missing block. (The window option has no
    // registered placeholder; it only exists when htfWindows data lands.)
    expect(cfg.indicators.every((i) => (i.data?.length ?? 0) === 0 && (i.bandData?.length ?? 0) === 0)).toBe(true);
  });
});

// =============================================================================
// IV30 overlay (#1799) — opt-in menu entry on DAILY only; enabling it fires
// one getIvMetrics per symbol via IvSeriesStore (session-cached, in-flight
// dedupe); the series rides `iv30Data` on the overlay config. Weekly/monthly
// never carry it — the option is never offered there (spec-pinned "hide").
// =============================================================================

describe('SignalDetailComponent — IV30 overlay (#1799)', () => {
  let fixture: ComponentFixture<SignalDetailComponent>;
  let component: SignalDetailComponent;
  let toolbarState: ChartToolbarStateService;
  let ivRows: ReturnType<typeof signal<Record<string, { date: string; iv30: number }[]>>>;
  let earnRows: ReturnType<typeof signal<Record<string, EarningsResult[]>>>;
  let ivEnsure: jest.Mock;
  let earnEnsure: jest.Mock;

  const mockChartStore = {
    symbolDataVersion: signal('v1'),
    dailyData: signal({ bars: [bar] }),
    weeklyData: signal({ bars: [bar] }),
    monthlyData: signal({ bars: [bar] }),
    loading: signal(false),
    error: signal(null),
    clearCharts: jest.fn(),
    loadCharts: jest.fn(),
  };

  const mockUiState = {
    chartLayout: signal(ChartLayout.TRIPLE),
    fullscreen: signal(false),
    toggleChartLayout: jest.fn(),
    toggleFullscreen: jest.fn(),
  };

  beforeEach(async () => {
    mockUiState.chartLayout.set(ChartLayout.TRIPLE);
    ivRows = signal<Record<string, { date: string; iv30: number }[]>>({});
    earnRows = signal<Record<string, EarningsResult[]>>({});
    ivEnsure = jest.fn();
    earnEnsure = jest.fn();
    await TestBed.configureTestingModule({
      imports: [SignalDetailComponent],
      providers: [
        ChartToolbarStateService,
        { provide: ChartStore, useValue: mockChartStore },
        { provide: SymbolHistoryStore, useValue: { loadSignalHistory: jest.fn() } },
        { provide: IndicatorSeriesStore, useValue: { responseFor: () => () => undefined, loadIfNeeded: jest.fn() } },
        {
          provide: IvSeriesStore,
          useValue: {
            ensure: ivEnsure,
            seriesFor: (symbol: string) => ivRows()[symbol],
            statusFor: () => undefined,
            ensureEarnings: earnEnsure,
            earningsFor: (symbol: string) => earnRows()[symbol],
            earningsStatusFor: () => undefined,
          },
        },
        { provide: UiStateService, useValue: mockUiState },
      ],
    })
      .overrideComponent(SignalDetailComponent, {
        remove: { imports: [FlexChartComponent, ChartToolbarComponent, SymbolListActionsComponent] },
        add: { imports: [MockFlexChartComponent, MockChartToolbarComponent, MockSymbolListActionsComponent] },
      })
      .compileComponents();

    toolbarState = TestBed.inject(ChartToolbarStateService);
    fixture = TestBed.createComponent(SignalDetailComponent);
    component = fixture.componentRef.instance;
    fixture.componentRef.setInput('manualSymbol', 'QQQ');
    fixture.componentRef.setInput('listCatalog', []);
    fixture.detectChanges();
  });

  function chartConfigs(): FlexChartConfig[] {
    return fixture.debugElement
      .queryAll(By.directive(MockFlexChartComponent))
      .map((el) => el.componentInstance.config());
  }
  const dailyConfig = () => chartConfigs()[2]; // template order: weekly, monthly, daily
  const weeklyConfig = () => chartConfigs()[0];
  const monthlyConfig = () => chartConfigs()[1];
  const hasIv = (cfg: FlexChartConfig) =>
    cfg.indicators.some((i) => i.type === StIndicator.IV30_OVERLAY);

  it('does not fetch while the option is off', () => {
    expect(ivEnsure).not.toHaveBeenCalled();
    expect(hasIv(dailyConfig())).toBe(false);
  });

  it('toggling the IV option fires the ensure gate per activation — the store dedupes the callable', () => {
    toolbarState.applyIndicatorToggle([ST_IV30_OVERLAY_INDICATOR.id]);
    fixture.detectChanges();
    expect(ivEnsure).toHaveBeenCalledTimes(1);
    expect(ivEnsure).toHaveBeenCalledWith('QQQ');

    toolbarState.applyIndicatorToggle([ST_IV30_OVERLAY_INDICATOR.id]); // off
    fixture.detectChanges();
    toolbarState.applyIndicatorToggle([ST_IV30_OVERLAY_INDICATOR.id]); // on again
    fixture.detectChanges();
    expect(ivEnsure).toHaveBeenCalledTimes(2); // gate re-fires; the STORE dedupes
  });

  it('lands the iv30 overlay on the daily chart config once the series resolves — never on W/M', () => {
    toolbarState.applyIndicatorToggle([ST_IV30_OVERLAY_INDICATOR.id]);
    ivRows.set({ QQQ: [{ date: '2026-01-02', iv30: 0.3 }] });
    fixture.detectChanges();

    const iv = dailyConfig().indicators.find((i) => i.type === StIndicator.IV30_OVERLAY);
    expect(iv).toBeDefined();
    expect(iv!.pane).toBe('overlay');
    expect(iv!.iv30Data).toHaveLength(1);
    expect(weeklyConfig().indicators.some((i) => i.type === StIndicator.IV30_OVERLAY)).toBe(false);
    expect(monthlyConfig().indicators.some((i) => i.type === StIndicator.IV30_OVERLAY)).toBe(false);
  });

  // #1800 — earnings markers ride the same opt-in gate and land on the
  // same overlay config via `earningsData` (converter-built labels).
  it('the IV gate fires ensureEarnings too — one call per activation', () => {
    toolbarState.applyIndicatorToggle([ST_IV30_OVERLAY_INDICATOR.id]);
    fixture.detectChanges();
    expect(earnEnsure).toHaveBeenCalledTimes(1);
    expect(earnEnsure).toHaveBeenCalledWith('QQQ');
  });

  it('the tooltip master switch rides the IV toggle — off by default, on while the overlay is active (#1800)', () => {
    expect(dailyConfig().showTooltips).toBeFalsy();
    toolbarState.applyIndicatorToggle([ST_IV30_OVERLAY_INDICATOR.id]);
    fixture.detectChanges();
    expect(dailyConfig().showTooltips).toBe(true);
    expect(weeklyConfig().showTooltips).toBeFalsy();
    expect(monthlyConfig().showTooltips).toBeFalsy();
  });

  it('earnings rows land as earningsData on the daily overlay config — date, timing, label', () => {
    toolbarState.applyIndicatorToggle([ST_IV30_OVERLAY_INDICATOR.id]);
    earnRows.set({
      QQQ: [{
        symbol: 'QQQ', year: 2025, quarter: 4,
        eps: { estimate: 1, actual: 1 },
        report: { date: '2026-01-28', timing: 'pm', verified: true },
      }],
    });
    fixture.detectChanges();

    const iv = dailyConfig().indicators.find((i) => i.type === StIndicator.IV30_OVERLAY);
    expect(iv!.earningsData).toEqual([
      { x: expect.any(Date), timing: 'pm',
        label: '2026-01-28 · PM · Q4 2025 · EPS $1.00 (est $1.00)' },
    ]);
  });
});
