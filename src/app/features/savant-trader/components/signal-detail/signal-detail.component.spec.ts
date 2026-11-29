import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, signal, input, output } from '@angular/core';
import { By } from '@angular/platform-browser';

import { SignalDetailComponent } from './signal-detail.component';
import { FlexChartComponent } from '../../../shared/components/flex-chart/flex-chart.component';
import { ChartToolbarComponent } from '../chart-toolbar/chart-toolbar.component';
import { SymbolListActionsComponent } from '../symbol-list-actions/symbol-list-actions.component';
import type { FlexChartConfig, ChartRange, FlexChartBarSnap, FlexChartDotClick, FlexChartPager, FlexChartPagingState } from '../../../shared/components/flex-chart/flex-chart.types';
import { ChartStore } from '../../stores/chart.store';
import { SymbolHistoryStore } from '../../stores/symbol-history.store';
import { IndicatorSeriesStore } from '../../stores/indicator-series.store';
import { UiStateService, ChartLayout } from '../../../../core/services/ui-state.service';
import { ChartToolbarStateService } from '../../services/chart-toolbar-state.service';
import { BarsInterval } from '../../../../core/models/partner.types';
import type { SymbolListDef } from '../../common/symbol-list-defs';
import type { ZoneMarkerVisibility } from '../../utils/chart-indicators';
import { StIndicator } from '../../../shared/components/flex-chart/flex-chart.types';
import {
  ST_TRIGGER_BANDS_DOTS_INDICATOR,
  ST_TRIGGER_BANDS_INDICATOR,
} from '../../../shared/components/flex-chart/indicators/st-trigger-bands.indicator';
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

const bar = { x: new Date(), open: 1, high: 1, low: 1, close: 1, volume: 1 };

@Component({
  selector: 'app-flex-chart',
  standalone: true,
  template: '',
})
class MockFlexChartComponent implements FlexChartPager {
  chartData = input<unknown>(null);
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
  // jest.fn() satisfies FlexChartPager — the interface pins the method
  // names/signatures so a rename on the real component can't hide here.
  page = jest.fn();
  jumpTo = jest.fn();
}

@Component({
  selector: 'app-chart-toolbar',
  standalone: true,
  template: `<ng-content />`,
})
class MockChartToolbarComponent {
  selectedInterval = input<BarsInterval>(BarsInterval.DAILY);
  selectedRange = input<ChartRange>('50');
  showZoomToolbar = input<boolean>(false);
  activeChartInterval = input<BarsInterval>(BarsInterval.DAILY);
  layout = input<ChartLayout>(ChartLayout.TRIPLE);
  fullscreen = input<boolean>(false);
  logScale = input<boolean>(false);
  indicatorOptions = input<unknown[]>([]);
  selectedIndicatorIds = input<Set<string>>(new Set());
  symbolIndex = input<number>(-1);
  symbolCount = input<number>(0);
  zoneVisibility = input<ZoneMarkerVisibility | null>(null);
  intervalChange = output<BarsInterval>();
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

    const click: FlexChartDotClick = { seriesIndex: 2, pointIndex: 5, datum: { d: '2026-01-04' }, interval: BarsInterval.DAILY };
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
