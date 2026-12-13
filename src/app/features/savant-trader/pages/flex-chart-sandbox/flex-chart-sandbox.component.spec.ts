/// <reference types="jest" />
/**
 * Tests for FlexChartSandboxComponent — the dev sandbox page hosting a single
 * FlexChartComponent. Log-axis coverage: Topic #468, task #477. Persisted
 * sandbox settings: Topic #213, task #934.
 *
 * FlexChartComponent is mocked so the page's own wiring is the unit under test.
 * The real ChartStore is provided with a mocked ChartService; IndicatorSeriesStore
 * is stubbed so no callable fires.
 */
jest.mock('@angular/fire/firestore', () => ({
  Firestore: class {},
  collection: jest.fn(),
  collectionData: jest.fn(),
  doc: jest.fn(),
  setDoc: jest.fn(),
  getDoc: jest.fn(),
  getDocs: jest.fn(),
}));
jest.mock('@angular/fire/functions', () => ({
  Functions: class {},
  httpsCallable: jest.fn(),
}));
jest.mock('@angular/fire/auth', () => ({
  Auth: class {},
  authState: jest.fn(() => of({ uid: 'user-123' })),
}));
// #1679/#1726 — the 2D detection seam is mocked so the params-strip →
// suppressed-series plumbing is pinned without fabricating zone fixtures.
jest.mock('../../../shared/components/flex-chart/indicators/st-trend-rider-dots.indicator', () => {
  const actual = jest.requireActual('../../../shared/components/flex-chart/indicators/st-trend-rider-dots.indicator');
  return { ...actual, detectZoneSignalDots: jest.fn(actual.detectZoneSignalDots) };
});

import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { of } from 'rxjs';

import { FlexChartSandboxComponent } from './flex-chart-sandbox.component';
import { SignalHistogramComponent } from '../../components/signal-histogram/signal-histogram.component';
import { ChartStore } from '../../stores/chart.store';
import { RhChartService } from '../../services/rh-chart.service';
import { SymbolListStore } from '../../stores/symbol-list.store';
import { ChartService } from '../../services/chart.service';
import { IndicatorSeriesStore } from '../../stores/indicator-series.store';
import { FlexChartComponent } from '../../../shared/components/flex-chart/flex-chart.component';
import {
  ChartIntervalKey,
  StIndicator,
  type FlexChartConfig,
  type FlexChartDataset,
  type PriceBar,
} from '../../../shared/components/flex-chart/flex-chart.types';
import type { ChartAxisState, ChartDebugSnapshot } from '../../../shared/components/flex-chart/services/chart-instance.types';
import { BarsInterval } from '../../../../core/models/partner.types';
import { ChartInterval, IndicatorFamily, StrategyFamily } from '../../common/indicator.types';
import type { SymbolIndicatorSeriesResponse } from '../../common/indicator.types';
import {
  TRIGGER_BANDS_CHART_INTERVALS,
  TRIGGER_BANDS_CHART_INDICATORS,
  TRIGGER_BANDS_CHART_STRATEGIES,
} from '../../stores/chart.store';
import { ST_TRIGGER_BANDS_INDICATOR } from '../../../shared/components/flex-chart/indicators/st-trigger-bands.indicator';
import { DsDialogService } from '../../../../shared/ds/ds-dialog';
import {
  AvwapSettingsDialogComponent,
  type AvwapSettingsDialogData,
} from './avwap-settings-dialog.component';
import { SANDBOX_SETTINGS_KEY, SANDBOX_SETTINGS_VERSION } from './sandbox-settings';
import { SYNTHETIC_BAR_COUNT } from './synthetic-data';
import { detectZoneSignalDots } from '../../../shared/components/flex-chart/indicators/st-trend-rider-dots.indicator';
import { ST_SUPPRESSED_DOT_COLORS, ST_SUPPRESSED_DOT_MARKER_SHAPE, ST_UPTICK_DOT_COLORS } from '@flex-chart/indicator-visuals';
import CORE_ROUTES from '../../../../core/core-routes';
import { AppRoutes } from '../../../../core/common/interfaces';
import { authGuard } from '../../../../core/auth/auth.guard';

// =============================================================================
// Mock child component
// =============================================================================

@Component({
  selector: 'app-flex-chart',
  standalone: true,
  template: `<div data-testid="mock-chart"></div>`,
})
class MockFlexChartComponent {
  @Input() chartData: FlexChartDataset | null = null;
  @Input() config: FlexChartConfig | undefined;
  @Input() height = '400px';
  @Input() syncCrosshairDate: Date | null = null;
  @Input() syncCrosshairPrice: number | null = null;
  @Output() crosshairDateChange = new EventEmitter<Date | null>();
  @Output() crosshairPriceChange = new EventEmitter<number | null>();
  @Output() debugStateChange = new EventEmitter<ChartDebugSnapshot>();
}

/** Stub for the Signals-mode surface — the real component injects the
 *  root-provided SignalHistogramStore (which would fetch the committed
 *  asset); the view-mode swap is the unit under test, not the histogram. */
@Component({
  selector: 'app-signal-histogram',
  standalone: true,
  template: `<div data-testid="mock-signal-histogram"></div>`,
})
class MockSignalHistogramComponent {}

// =============================================================================
// Fixtures
// =============================================================================

/** Ten bars: high = 100 + i, low = 90 + i, so full-range hi/lo = 109/90. */
function makeBars(n = 10): PriceBar[] {
  const bars: PriceBar[] = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(2026, 0, i + 1);
    bars.push({
      date: d.toISOString().slice(0, 10),
      x: d,
      open: 95 + i,
      high: 100 + i,
      low: 90 + i,
      close: 95 + i,
      volume: 1000,
    });
  }
  return bars;
}

function makeDataset(interval: BarsInterval, bars: PriceBar[]) {
  return {
    baseline: 'SPY',
    symbol: 'QQQ',
    interval,
    bars,
    dateRange: { from: bars[0]?.date ?? '', to: bars[bars.length - 1]?.date ?? '' },
  };
}

function mockChartService(bars: PriceBar[]): Partial<ChartService> {
  return {
    loadBars$: jest.fn(() =>
      of({
        daily: makeDataset(BarsInterval.DAILY, bars),
        weekly: makeDataset(BarsInterval.WEEKLY, bars),
        monthly: makeDataset(BarsInterval.MONTHLY, bars),
        version: 'v1',
      }),
    ),
  };
}

type ResponseLookup = (
  symbol: string,
  version: string,
  intervals: ChartInterval[],
  indicators: IndicatorFamily[],
  strategies: StrategyFamily[],
) => SymbolIndicatorSeriesResponse | undefined;

const mockIndicatorStore: {
  responseFor: () => ResponseLookup;
  loadIfNeeded: jest.Mock;
  loadingFor: () => () => boolean;
  errorFor: () => () => null;
} = {
  responseFor: () => () => undefined,
  loadIfNeeded: jest.fn(),
  loadingFor: () => () => false,
  errorFor: () => () => null,
};

function mockAxisState(xMax: number, yMin: number, yMax: number): ChartAxisState {
  const rect = { x: 0, y: 0, width: 800, height: 400 };
  return {
    xAxis: { visibleRange: { min: 0, max: xMax, delta: xMax }, rect },
    yAxis: { visibleRange: { min: yMin, max: yMax, delta: yMax - yMin }, rect, valueType: 'Double' },
  };
}

interface Setup {
  fixture: ComponentFixture<FlexChartSandboxComponent>;
  chartService: Partial<ChartService>;
  chart: MockFlexChartComponent;
}

/** Shared DsDialogService stub — records every open; the ref it returns never
 *  closes (afterClosed never emits), matching "still open" for the
 *  single-instance guard. Cleared per-test via jest.restoreAllMocks-free
 *  mockClear() in the suites that use it. */
const dsDialogOpen = jest.fn((_component: unknown, _config?: unknown) => ({
  afterClosed: () => of(),
  close: jest.fn(),
}));

async function setup(
  bars: PriceBar[] = makeBars(),
  opts?: { startMode?: 'chart' | 'signals' },
): Promise<Setup> {
  const chartService = mockChartService(bars);
  TestBed.configureTestingModule({
    providers: [
      { provide: ChartService, useValue: chartService },
      { provide: IndicatorSeriesStore, useValue: mockIndicatorStore },
      // #1259 — ChartStore's tracked/untracked fork consults these; keep the
      // sandbox on the symbol-data path (suite symbols tracked, RH never consulted).
      { provide: RhChartService, useValue: { loadBars$: jest.fn() } },
      { provide: SymbolListStore, useValue: { trackedSymbols: () => ['QQQ', 'MSFT'], trackedStatus: () => 'ready' } },
      { provide: DsDialogService, useValue: { open: dsDialogOpen } },
      ChartStore,
    ],
  });
  TestBed.overrideComponent(FlexChartSandboxComponent, {
    remove: { imports: [FlexChartComponent, SignalHistogramComponent] },
    add: { imports: [MockFlexChartComponent, MockSignalHistogramComponent] },
  });
  await TestBed.compileComponents();
  const fixture = TestBed.createComponent(FlexChartSandboxComponent);
  fixture.detectChanges();
  // Signals is the product default; the existing suite exercises the
  // chart region — flip to chart mode unless a spec opts into 'signals'.
  if (opts?.startMode !== 'signals') {
    fixture.componentRef.instance.setViewMode('chart');
    fixture.detectChanges();
  }
  const chart = fixture.debugElement.query(By.directive(MockFlexChartComponent))
    ?.componentInstance as MockFlexChartComponent;
  return { fixture, chartService, chart };
}

// =============================================================================
// Tests
// =============================================================================

// The auto-save effect writes settings on every component — clear between
// tests so persisted state can't leak across specs.
afterEach(() => localStorage.clear());

/** A real 'change' Event with `target` populated — dispatching on a
 *  detached input sets it, so `onParam` reads value/checked as usual. */
const fakeInput = (value: string) => {
  const input = document.createElement('input');
  input.value = value;
  const event = new Event('change');
  input.dispatchEvent(event);
  return event;
};
const fakeCheck = (checked: boolean) => {
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = checked;
  const event = new Event('change');
  input.dispatchEvent(event);
  return event;
};

describe('FlexChartSandboxComponent', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('creates and auto-loads the default symbol', async () => {
    const { fixture, chartService } = await setup();
    expect(fixture.componentInstance).toBeTruthy();
    expect(chartService.loadBars$).toHaveBeenCalledWith('QQQ');
  });

  it('symbol input change loads that symbol', async () => {
    const { fixture, chartService } = await setup();
    const input = fixture.nativeElement.querySelector('[data-testid="symbol-input"]') as HTMLInputElement;
    input.value = 'MSFT';
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(chartService.loadBars$).toHaveBeenCalledWith('MSFT');
  });

  it('passes the daily dataset to the chart by default', async () => {
    const { chart } = await setup();
    expect(chart.chartData?.interval).toBe(BarsInterval.DAILY);
    expect(chart.chartData?.bars.length).toBe(10);
  });

  it('interval buttons switch the chart dataset', async () => {
    const { fixture, chart } = await setup();
    const weeklyBtn = fixture.nativeElement.querySelector('[data-testid="interval-weekly"]') as HTMLButtonElement;
    weeklyBtn.click();
    fixture.detectChanges();
    expect(chart.chartData?.interval).toBe(BarsInterval.WEEKLY);
  });

  it('signals is the default view — histogram shows, chart region hidden', async () => {
    const { fixture } = await setup(makeBars(), { startMode: 'signals' });
    expect(fixture.nativeElement.querySelector('[data-testid="mock-signal-histogram"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="mock-chart"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="debug-readout"]')).toBeNull();
  });

  it('view-chart swaps the histogram for the chart region', async () => {
    const { fixture } = await setup(makeBars(), { startMode: 'signals' });
    fixture.nativeElement.querySelector('[data-testid="view-chart"]').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="mock-chart"]')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('[data-testid="mock-signal-histogram"]')).toBeNull();
  });

  it('view-mode buttons toggle the active class like the dataMode group', async () => {
    const { fixture } = await setup(makeBars(), { startMode: 'signals' });
    const chartBtn = fixture.nativeElement.querySelector('[data-testid="view-chart"]') as HTMLButtonElement;
    const signalsBtn = fixture.nativeElement.querySelector('[data-testid="view-signals"]') as HTMLButtonElement;
    expect(signalsBtn.classList.contains('active')).toBe(true);
    expect(chartBtn.classList.contains('active')).toBe(false);
    chartBtn.click();
    fixture.detectChanges();
    expect(chartBtn.classList.contains('active')).toBe(true);
    expect(signalsBtn.classList.contains('active')).toBe(false);
  });

  it('2D real-data dataset stamps interval TWO_DAY, never DAILY (#1820)', async () => {
    const { fixture, chart } = await setup();
    fixture.nativeElement.querySelector('[data-testid="interval-two-day"]').click();
    fixture.detectChanges();
    // The real-mode branch spreads the daily dataset — without the
    // re-stamp every emitted payload would claim a daily row.
    expect(chart.chartData?.interval).toBe('TWO_DAY');
  });

  it('log toggle flips config.logScale on the chart (log is the default)', async () => {
    const { fixture, chart } = await setup();
    expect(chart.config?.logScale).toBe(true);
    const toggle = fixture.nativeElement.querySelector('[data-testid="log-toggle"]') as HTMLInputElement;
    toggle.click();
    fixture.detectChanges();
    expect(chart.config?.logScale).toBe(false);
    toggle.click();
    fixture.detectChanges();
    expect(chart.config?.logScale).toBe(true);
  });

  it('feeds backend dotMarkers into the signal-dot and Trend Rider indicators', async () => {
    const dot = (d: string, index: number) => ({
      d, index, direction: 'long' as const, y: 1, version: 'TS' as const, signalType: 'X',
    });
    const response: SymbolIndicatorSeriesResponse = {
      symbol: 'QQQ',
      marketDate: '2026-01-10',
      computedAt: '',
      intervals: {
        daily: {
          indicators: {},
          signals: {},
          dotMarkers: {
            trendStrength: [dot('2026-01-03', 2)],
            zoneV1: { emitted: [dot('2026-01-04', 3)], suppressed: [] },
            zoneV2: { emitted: [dot('2026-01-05', 4)], suppressed: [] },
          },
        },
      },
    };
    const original = mockIndicatorStore.responseFor;
    mockIndicatorStore.responseFor = () => () => response;
    try {
      const { chart } = await setup();
      const byId = (id: string) => chart.config?.indicators.find((i) => i.id === `${id}-default`);
      expect((byId('st-signal-dots')?.data as unknown[])?.length).toBe(1);
      expect((byId('st-zone-v1-uptick-dots')?.data as unknown[])?.length).toBe(1);
      expect((byId('st-zone-v2-uptick-dots')?.data as unknown[])?.length).toBe(1);
    } finally {
      mockIndicatorStore.responseFor = original;
    }
  });

  it('debug readout shows viewport, axis range, and visible data hi/lo', async () => {
    const { fixture, chart } = await setup();
    chart.debugStateChange.emit({
      viewport: { min: 94.5, max: 105.5 },
      axis: mockAxisState(9, 89, 110),
      logTicks: [],
    });
    fixture.detectChanges();

    const vp = fixture.nativeElement.querySelector('[data-testid="dbg-viewport"]').textContent;
    expect(vp).toContain('94.50');
    expect(vp).toContain('105.50');

    const axis = fixture.nativeElement.querySelector('[data-testid="dbg-axis"]').textContent;
    expect(axis).toContain('89.00');
    expect(axis).toContain('110.00');

    // Full 10-bar range visible: high 109, low 90.
    const vis = fixture.nativeElement.querySelector('[data-testid="dbg-visible"]').textContent;
    expect(vis).toContain('90.00');
    expect(vis).toContain('109.00');
  });

  it('debug readout updates when the chart reports a new axis state', async () => {
    const { fixture, chart } = await setup();
    chart.debugStateChange.emit({
      viewport: { min: 94.5, max: 105.5 },
      axis: mockAxisState(9, 89, 110),
      logTicks: [],
    });
    fixture.detectChanges();
    chart.debugStateChange.emit({
      viewport: { min: 100, max: 102 },
      axis: mockAxisState(4, 99, 103),
      logTicks: [],
    });
    fixture.detectChanges();
    const axis = fixture.nativeElement.querySelector('[data-testid="dbg-axis"]').textContent;
    expect(axis).toContain('99.00');
    expect(axis).toContain('103.00');
    // Visible window is now bars 0-4: low 90, high 104.
    const vis = fixture.nativeElement.querySelector('[data-testid="dbg-visible"]').textContent;
    expect(vis).toContain('104.00');
  });

  it('synthetic mode feeds generated bars through the same chart input — no backend call', async () => {
    const { fixture, chart, chartService } = await setup();
    (chartService.loadBars$ as jest.Mock).mockClear();

    fixture.nativeElement.querySelector('[data-testid="mode-synthetic"]').click();
    fixture.detectChanges();

    expect(chartService.loadBars$).not.toHaveBeenCalled();
    expect(chart.chartData?.symbol).toBe('SYN-WIDE-RATIO');
    expect(chart.chartData?.bars.length).toBe(SYNTHETIC_BAR_COUNT);

    const src = fixture.nativeElement.querySelector('[data-testid="dbg-source"]').textContent;
    expect(src).toContain('synthetic:wide-ratio');
  });

  it('preset select swaps the synthetic dataset', async () => {
    const { fixture, chart } = await setup();
    fixture.nativeElement.querySelector('[data-testid="mode-synthetic"]').click();
    fixture.detectChanges();

    const select = fixture.nativeElement.querySelector('[data-testid="preset-select"]') as HTMLSelectElement;
    select.value = 'penny';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(chart.chartData?.symbol).toBe('SYN-PENNY');
  });

  it('switching back to real restores the store dataset', async () => {
    const { fixture, chart } = await setup();
    fixture.nativeElement.querySelector('[data-testid="mode-synthetic"]').click();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('[data-testid="mode-real"]').click();
    fixture.detectChanges();

    expect(chart.chartData?.symbol).toBe('QQQ');
    expect(chart.chartData?.bars.length).toBe(10);
  });

  it('indicator picker closes on outside click and Escape', async () => {
    const { fixture } = await setup();
    const details = fixture.nativeElement.querySelector('details.indicator-picker') as HTMLDetailsElement;
    details.open = true;

    // Click inside the open picker does not close it.
    details.open = true;
    details.querySelector('.indicator-list')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(details.open).toBe(true);

    document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(details.open).toBe(false);

    details.open = true;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(details.open).toBe(false);
  });

  it('indicator checkboxes add default-config ST indicators to the chart config', async () => {
    const { fixture, chart } = await setup();
    // Sandbox now defaults to the core ST suite plus signal dots and trend riders.
    const defaultIds = [
      'st-trend-bands-default',
      'st-trend-strength-default',
      'st-zone-default',
      'st-zone-v2-default',
      'st-signal-dots-default',
      'st-zone-v1-uptick-dots-default',
      'st-zone-v2-uptick-dots-default',
    ];
    expect(chart.config?.indicators.map((i) => i.id)).toEqual(defaultIds);

    const box = fixture.nativeElement.querySelector('[data-testid="ind-st-zigzag"]') as HTMLInputElement;
    box.click();
    fixture.detectChanges();
    expect(chart.config?.indicators).toHaveLength(8);
    expect(chart.config?.indicators[chart.config!.indicators.length - 1].type).toBe(StIndicator.ST_ZIGZAG);

    box.click();
    fixture.detectChanges();
    expect(chart.config?.indicators.map((i) => i.id)).toEqual(defaultIds);
  });
});

// =============================================================================
// Trigger Bands wiring — Topic #261 / Tasks #880, #932
//
// TB promoted to prod in #932 — the picker entry now comes through
// ST_INDICATOR_OPTIONS — but the sandbox still exercises the same wiring:
// enabling the toggle issues the lean bands+dots callable request under its
// own cache key, bands inject onto the config, and the sandbox-only "TB dots"
// sub-toggle stays off by default.
// =============================================================================

describe('Trigger Bands sandbox wiring (#880/#932)', () => {
  afterEach(() => TestBed.resetTestingModule());

  const TB_ID = ST_TRIGGER_BANDS_INDICATOR.id; // 'st-trigger-bands'
  const tbPoint = (d: string) => ({
    d, upper: 10, lower: 8,
    longPullback: false, longPullbackState: false, longBreakout: false,
    shortPullback: false, shortPullbackState: false, shortBreakout: false,
  });
  const tbDot = (d: string, index: number, signalType: string) => ({
    d, index, direction: 'long' as const, y: 7, version: 'TB' as const, signalType,
  });
  const tbResponse: SymbolIndicatorSeriesResponse = {
    symbol: 'QQQ',
    marketDate: '2026-01-10',
    computedAt: '',
    intervals: {
      daily: {
        indicators: { triggerBands: [tbPoint('2026-01-01'), tbPoint('2026-01-02')] },
        signals: {},
        dotMarkers: {
          triggerBands: [tbDot('2026-01-01', 0, 'TRIGGER_BANDS_LONG_BREAKOUT')],
        },
      },
    },
  };

  /** responseFor serves tbResponse only for the lean Trigger Bands filter set. */
  function withLeanResponse(): typeof mockIndicatorStore.responseFor {
    const original = mockIndicatorStore.responseFor;
    mockIndicatorStore.responseFor = () => (
      _symbol,
      _version,
      _intervals,
      indicators,
    ) => (indicators.includes(IndicatorFamily.TRIGGER_BANDS) ? tbResponse : undefined);
    return original;
  }

  function enableTriggerBands(fixture: ComponentFixture<FlexChartSandboxComponent>): void {
    const box = fixture.nativeElement.querySelector(`[data-testid="ind-${TB_ID}"]`) as HTMLInputElement;
    box.click();
    fixture.detectChanges();
  }

  it('keeps the chart config dev:true — the sandbox is where the next dev indicator lands', async () => {
    const { chart } = await setup();
    expect(chart.config?.dev).toBe(true);
  });

  it('offers Trigger Bands in the picker and issues the lean request only when enabled', async () => {
    const { fixture } = await setup();
    mockIndicatorStore.loadIfNeeded.mockClear();

    const box = fixture.nativeElement.querySelector(`[data-testid="ind-${TB_ID}"]`) as HTMLInputElement;
    expect(box).toBeTruthy();
    expect(mockIndicatorStore.loadIfNeeded).not.toHaveBeenCalledWith(
      'QQQ', 'v1',
      TRIGGER_BANDS_CHART_INTERVALS,
      TRIGGER_BANDS_CHART_INDICATORS,
      TRIGGER_BANDS_CHART_STRATEGIES,
    );

    box.click();
    fixture.detectChanges();

    expect(mockIndicatorStore.loadIfNeeded).toHaveBeenCalledWith(
      'QQQ', 'v1',
      [ChartInterval.DAILY, ChartInterval.WEEKLY],
      [IndicatorFamily.TRIGGER_BANDS],
      [StrategyFamily.TRIGGER_BANDS],
    );
  });

  it('merges bands onto the indicator config; dots ride a separate dev toggle (off by default)', async () => {
    const original = withLeanResponse();
    try {
      const { fixture, chart } = await setup();
      enableTriggerBands(fixture);

      const bands = chart.config?.indicators.find((i) => i.id === `${TB_ID}-default`);
      expect(bands).toBeTruthy();
      expect(bands?.triggerBandData).toHaveLength(2);

      // Dots are filtered behind the "TB dots" dev toggle — off by default.
      expect(chart.config?.indicators.find((i) => i.id === 'st-trigger-bands-dots-default')).toBeUndefined();

      fixture.nativeElement.querySelector('[data-testid="tb-dots-toggle"]').click();
      fixture.detectChanges();

      const dots = chart.config?.indicators.find((i) => i.id === 'st-trigger-bands-dots-default');
      expect(dots).toBeTruthy();
      expect(dots?.data).toHaveLength(1);
    } finally {
      mockIndicatorStore.responseFor = original;
    }
  });

  it('draws nothing for an older backend that returns no triggerBands', async () => {
    const { fixture, chart } = await setup();
    enableTriggerBands(fixture);

    const bands = chart.config?.indicators.find((i) => i.id === `${TB_ID}-default`);
    expect(bands?.triggerBandData).toEqual([]);
    expect(chart.config?.indicators.find((i) => i.id === 'st-trigger-bands-dots-default')).toBeUndefined();
  });

  it('disables the dev checkbox and issues no request in synthetic mode', async () => {
    const { fixture } = await setup();
    fixture.nativeElement.querySelector('[data-testid="mode-synthetic"]').click();
    fixture.detectChanges();
    mockIndicatorStore.loadIfNeeded.mockClear();

    const box = fixture.nativeElement.querySelector(`[data-testid="ind-${TB_ID}"]`) as HTMLInputElement;
    expect(box.disabled).toBe(true);

    // Even a programmatic enable cannot fire the request — the effect guards on dataMode.
    fixture.componentInstance.toggleIndicator(TB_ID, fakeCheck(true));
    fixture.detectChanges();
    expect(mockIndicatorStore.loadIfNeeded).not.toHaveBeenCalled();
  });
});

// =============================================================================
// Anchored VWAP settings dialog — Topic #261 / Task #1459 (was the #872 strip)
//
// The params moved out of the inline strip into a DsDialogService dialog
// opened from the toolbar. The dialog receives live values + commit callbacks
// through DS_DIALOG_DATA; invoking data.onParam exercises the exact same
// override → config path the strip drove — these tests keep the #872
// behavioural coverage against that seam.
// =============================================================================

describe('Anchored VWAP settings dialog (#1459)', () => {
  afterEach(() => TestBed.resetTestingModule());
  beforeEach(() => dsDialogOpen.mockClear());

  const AVWAP_ID = 'st-anchored-vwap';

  function enableAvwap(fixture: ComponentFixture<FlexChartSandboxComponent>): void {
    (fixture.nativeElement.querySelector(`[data-testid="ind-${AVWAP_ID}"]`) as HTMLInputElement).click();
    fixture.detectChanges();
  }

  const avwapConfig = (chart: MockFlexChartComponent) =>
    chart.config!.indicators.find((i) => i.type === StIndicator.ST_ANCHORED_VWAP);

  /** Click the toolbar button and return the data handed to the dialog. */
  function openSettings(fixture: ComponentFixture<FlexChartSandboxComponent>): AvwapSettingsDialogData {
    fixture.nativeElement.querySelector('[data-testid="avwap-settings-button"]').click();
    fixture.detectChanges();
    const [, cfg] = dsDialogOpen.mock.calls.at(-1)!;
    return (cfg as { data: AvwapSettingsDialogData }).data;
  }

  const param = (data: AvwapSettingsDialogData, key: string) => data.params.find((p) => p.key === key)!;

  it('the toolbar button is always present and opens the settings dialog once', async () => {
    const { fixture } = await setup();
    // No inline strip — the controls live in the dialog now.
    expect(fixture.nativeElement.querySelector('[data-testid="avwap-params"]')).toBeNull();
    const btn = fixture.nativeElement.querySelector('[data-testid="avwap-settings-button"]') as HTMLButtonElement;
    expect(btn).toBeTruthy();

    btn.click();
    fixture.detectChanges();
    expect(dsDialogOpen).toHaveBeenCalledTimes(1);
    const [component] = dsDialogOpen.mock.calls.at(-1)!;
    expect(component).toBe(AvwapSettingsDialogComponent);

    // Second click while open is a no-op — one settings instance at a time.
    btn.click();
    fixture.detectChanges();
    expect(dsDialogOpen).toHaveBeenCalledTimes(1);
  });

  it('enabling the indicator does not resurrect the strip', async () => {
    const { fixture, chart } = await setup();
    enableAvwap(fixture);
    expect(fixture.nativeElement.querySelector('[data-testid="avwap-params"]')).toBeNull();
    expect(avwapConfig(chart)).toBeTruthy();
  });

  it('dialog data exposes every editable param, the history param, and live merged values', async () => {
    const { fixture } = await setup();
    const data = openSettings(fixture);
    const keys = data.params.map((p) => p.key);
    for (const key of [
      'line1RetracementPct', 'line2RetracementPct',
      'line1LeftDepth', 'line1RightDepth', 'line2LeftDepth', 'line2RightDepth',
      'line1HighColor', 'line1LowColor', 'line2HighColor', 'line2LowColor',
      'line1Weight', 'line2Weight', 'line1ZigZagColor', 'line2ZigZagColor',
      'showLine1High', 'showLine1Low', 'showLine2High', 'showLine2Low',
      'showLine1ZigZag', 'showLine2ZigZag', 'maxHistory', 'historyStart',
    ]) {
      expect(keys).toContain(key);
    }
    expect(data.historyParam.key).toBe('historyStart');
    expect(data.values()['line1RetracementPct']).toBe(2);
    expect(data.values()['showLine1ZigZag']).toBe(true);
  });

  it('numeric commits merge onto the defaults; untouched params stay at theirs', async () => {
    const { fixture, chart } = await setup();
    enableAvwap(fixture);
    const data = openSettings(fixture);
    expect(avwapConfig(chart)!.params['line1RetracementPct']).toBe(2);

    data.onParam(param(data, 'line1RetracementPct'), fakeInput('3.5'));
    fixture.detectChanges();
    const params = avwapConfig(chart)!.params;
    expect(params['line1RetracementPct']).toBe(3.5);
    expect(params['line2RetracementPct']).toBe(5);
    expect(params['maxHistory']).toBe(100);
  });

  it('a boolean toggle writes an override and re-checking clears it', async () => {
    const { fixture, chart } = await setup();
    enableAvwap(fixture);
    const data = openSettings(fixture);
    expect(avwapConfig(chart)!.params['showLine1ZigZag']).toBe(true);

    data.onParam(param(data, 'showLine1ZigZag'), fakeCheck(false));
    fixture.detectChanges();
    expect(avwapConfig(chart)!.params['showLine1ZigZag']).toBe(false);

    data.onParam(param(data, 'showLine1ZigZag'), fakeCheck(true));
    fixture.detectChanges();
    expect(avwapConfig(chart)!.params['showLine1ZigZag']).toBe(true);
  });

  it('emptying a control reverts that param to its default', async () => {
    const { fixture, chart } = await setup();
    enableAvwap(fixture);
    const data = openSettings(fixture);
    data.onParam(param(data, 'maxHistory'), fakeInput('20'));
    fixture.detectChanges();
    expect(avwapConfig(chart)!.params['maxHistory']).toBe(20);

    data.onParam(param(data, 'maxHistory'), fakeInput(''));
    fixture.detectChanges();
    expect(avwapConfig(chart)!.params['maxHistory']).toBe(100);
  });

  it('a colour override lands as its hex string', async () => {
    const { fixture, chart } = await setup();
    enableAvwap(fixture);
    const data = openSettings(fixture);
    data.onParam(param(data, 'line1HighColor'), fakeInput('#123456'));
    fixture.detectChanges();
    expect(avwapConfig(chart)!.params['line1HighColor']).toBe('#123456');
  });

  it('each control change produces a fresh config so the chart recomputes', async () => {
    const { fixture, chart } = await setup();
    enableAvwap(fixture);
    const data = openSettings(fixture);
    const before = chart.config;
    data.onParam(param(data, 'line1RetracementPct'), fakeInput('4'));
    fixture.detectChanges();
    expect(chart.config).not.toBe(before);
  });

  it('historyStart commits through onParam; onClearHistory unsets it', async () => {
    const { fixture, chart } = await setup();
    enableAvwap(fixture);
    const data = openSettings(fixture);

    data.onParam(data.historyParam, fakeInput('2025-06-15'));
    fixture.detectChanges();
    expect(avwapConfig(chart)!.params['historyStart']).toBe('2025-06-15');

    data.onClearHistory();
    fixture.detectChanges();
    expect(avwapConfig(chart)!.params['historyStart']).toBe('');
  });

  it('overrides survive an enable→disable→enable round-trip and never leak into other indicators', async () => {
    const { fixture, chart } = await setup();
    enableAvwap(fixture);
    const data = openSettings(fixture);
    data.onParam(param(data, 'maxHistory'), fakeInput('7'));
    fixture.detectChanges();

    enableAvwap(fixture); // off
    expect(avwapConfig(chart)).toBeUndefined();
    for (const i of chart.config!.indicators) {
      expect(Object.keys(i.params)).not.toContain('line1RetracementPct');
    }

    enableAvwap(fixture); // on again — tuning preserved
    expect(avwapConfig(chart)!.params['maxHistory']).toBe(7);
  });
});

// =============================================================================
// ZigZag bespoke params — Topic #213 / Task #935
//
// Same strip as AVWAP minus the appearance/date concerns: number fields for
// the math params, checkboxes for the toggles. `lineColor` is deliberately
// not exposed. Commits flow through the shared paramOverrides map.
// =============================================================================

describe('ZigZag bespoke params (#935)', () => {
  afterEach(() => TestBed.resetTestingModule());

  const ZZ_ID = 'st-zigzag';

  function enableZigzag(fixture: ComponentFixture<FlexChartSandboxComponent>): void {
    (fixture.nativeElement.querySelector(`[data-testid="ind-${ZZ_ID}"]`) as HTMLInputElement).click();
    fixture.detectChanges();
  }

  const zigzagConfig = (chart: MockFlexChartComponent) =>
    chart.config!.indicators.find((i) => i.type === StIndicator.ST_ZIGZAG);

  function setInput(fixture: ComponentFixture<FlexChartSandboxComponent>, testid: string, value: string): void {
    const input = fixture.nativeElement.querySelector(`[data-testid="${testid}"]`) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  it('shows the params strip only while the indicator is enabled', async () => {
    const { fixture, chart } = await setup();
    expect(fixture.nativeElement.querySelector('[data-testid="zigzag-params"]')).toBeNull();
    expect(zigzagConfig(chart)).toBeUndefined();

    enableZigzag(fixture);
    expect(fixture.nativeElement.querySelector('[data-testid="zigzag-params"]')).toBeTruthy();
    expect(zigzagConfig(chart)).toBeTruthy();

    enableZigzag(fixture); // uncheck
    expect(fixture.nativeElement.querySelector('[data-testid="zigzag-params"]')).toBeNull();
    expect(zigzagConfig(chart)).toBeUndefined();
  });

  it('exposes a control per editable param — math and toggles, but no lineColor', async () => {
    const { fixture } = await setup();
    enableZigzag(fixture);
    for (const key of [
      'devThreshold', 'leftDepth', 'rightDepth',
      'allowZigZagOnOneBar', 'projectionPivots', 'showTriggerDots',
    ]) {
      expect(fixture.nativeElement.querySelector(`[data-testid="zigzag-${key}"]`)).toBeTruthy();
    }
    expect(fixture.nativeElement.querySelector('[data-testid="zigzag-lineColor"]')).toBeNull();
  });

  it('merges numeric overrides onto the defaults; untouched params stay at theirs', async () => {
    const { fixture, chart } = await setup();
    enableZigzag(fixture);
    expect(zigzagConfig(chart)!.params['devThreshold']).toBe(5);

    setInput(fixture, 'zigzag-devThreshold', '9');
    const params = zigzagConfig(chart)!.params;
    expect(params['devThreshold']).toBe(9);
    expect(params['leftDepth']).toBe(5);
    expect(params['rightDepth']).toBe(5);
  });

  it('the depth fields clamp to their declared min on commit', async () => {
    const { fixture, chart } = await setup();
    enableZigzag(fixture);
    setInput(fixture, 'zigzag-leftDepth', '0');
    expect(zigzagConfig(chart)!.params['leftDepth']).toBe(2);
  });

  it('a boolean toggle writes an override and re-checking clears it', async () => {
    const { fixture, chart } = await setup();
    enableZigzag(fixture);
    const box = fixture.nativeElement.querySelector('[data-testid="zigzag-showTriggerDots"]') as HTMLInputElement;
    expect(box.type).toBe('checkbox');
    expect(box.checked).toBe(true); // declared default

    box.click();
    fixture.detectChanges();
    expect(zigzagConfig(chart)!.params['showTriggerDots']).toBe(false);

    box.click();
    fixture.detectChanges();
    expect(zigzagConfig(chart)!.params['showTriggerDots']).toBe(true);
  });

  it('emptying a control reverts that param to its default', async () => {
    const { fixture, chart } = await setup();
    enableZigzag(fixture);
    setInput(fixture, 'zigzag-rightDepth', '8');
    expect(zigzagConfig(chart)!.params['rightDepth']).toBe(8);

    setInput(fixture, 'zigzag-rightDepth', '');
    expect(zigzagConfig(chart)!.params['rightDepth']).toBe(5);
  });
});

// =============================================================================
// Trend Rider dots params strip + suppressed ghosts — Topic #261 / Tasks #1679/#1680
//
// Same strip pattern as ZigZag: one params strip per enabled dots option,
// committing through the shared paramOverrides map. `markerVisibility` is a
// 3-state select (emitted|suppressed|both, #1680) gating zone dots on every
// interval; the IBS detection + ghost sets only run on the TWO_DAY path —
// the mocked detectZoneSignalDots pins that seam without zone fixtures.
// =============================================================================

describe('Trend Rider dots params + suppressed ghosts (#1679/#1680)', () => {
  afterEach(() => TestBed.resetTestingModule());

  const V1 = 'st-zone-v1-uptick-dots';
  const detectMock = detectZoneSignalDots as jest.Mock;

  // The module-level jest.fn wraps the real detection; mockReturnValue in
  // a spec would otherwise leak into every later test in the file.
  beforeEach(() => {
    detectMock.mockClear();
    detectMock.mockImplementation(
      jest.requireActual('../../../shared/components/flex-chart/indicators/st-trend-rider-dots.indicator')
        .detectZoneSignalDots,
    );
  });

  const SUPPRESSED_V1 = `${V1}-default-suppressed`;

  /** The dots option ships enabled in the default suite — drive the picker
   *  checkbox to a known state instead of blindly clicking. */
  function setDots(fixture: ComponentFixture<FlexChartSandboxComponent>, on: boolean): void {
    const box = fixture.nativeElement.querySelector(`[data-testid="ind-${V1}"]`) as HTMLInputElement;
    if (box.checked !== on) {
      box.click();
      fixture.detectChanges();
    }
  }

  function toTwoDay(fixture: ComponentFixture<FlexChartSandboxComponent>): void {
    fixture.nativeElement.querySelector('[data-testid="interval-two-day"]').click();
    fixture.detectChanges();
  }

  it('shows the params strip only while the dots indicator is enabled', async () => {
    const { fixture } = await setup();
    const strip = () => fixture.nativeElement.querySelector(`[data-testid="dots-params-${V1}"]`);
    setDots(fixture, true);
    expect(strip()).toBeTruthy();
    setDots(fixture, false);
    expect(strip()).toBeNull();
    setDots(fixture, true);
    expect(strip()).toBeTruthy();
  });

  it('markerVisibility select commits through paramOverrides (#1680)', async () => {
    const { fixture } = await setup();
    setDots(fixture, true);
    const sel = fixture.nativeElement.querySelector(
      `[data-testid="dots-${V1}-markerVisibility"]`,
    ) as HTMLSelectElement;
    expect(sel.tagName).toBe('SELECT');
    expect(Array.from(sel.options).map((o) => o.value)).toEqual(['emitted', 'suppressed', 'both']);
    expect(sel.value).toBe('emitted'); // declared default

    sel.value = 'suppressed';
    sel.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(fixture.componentInstance.paramOverrides()[V1]?.['markerVisibility']).toBe('suppressed');

    sel.value = 'both';
    sel.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(fixture.componentInstance.paramOverrides()[V1]?.['markerVisibility']).toBe('both');
  });

  it('the threshold field clamps to [0,1] and reaches the detection call', async () => {
    const { fixture } = await setup();
    setDots(fixture, true);
    toTwoDay(fixture);
    const input = fixture.nativeElement.querySelector(
      `[data-testid="dots-${V1}-ibsThreshold"]`,
    ) as HTMLInputElement;
    input.value = '0.7';
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(fixture.componentInstance.paramOverrides()[V1]?.['ibsThreshold']).toBe(0.7);
    // V1's call carries the override; V2's stays at its default (undefined).
    expect(detectMock.mock.calls.map((c) => c[5]?.threshold)).toContain(0.7);

    input.value = '2'; // over max → clamps to 1
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(detectMock.mock.calls.map((c) => c[5]?.threshold)).toContain(1);
  });

  it('2D markerVisibility: both renders ghosts+solids, suppressed ghosts-only, emitted solids-only', async () => {
    const emitted = { x: new Date('2026-01-09T00:00:00Z'), y: 88, color: ST_UPTICK_DOT_COLORS.v1Long };
    const suppressed = { x: new Date('2026-01-11T00:00:00Z'), y: 87, color: ST_UPTICK_DOT_COLORS.v1Long };
    detectMock.mockReturnValue({ emitted: [emitted], suppressed: [suppressed] });
    const { fixture, chart } = await setup();
    setDots(fixture, true);
    toTwoDay(fixture);
    const EMITTED_V1 = `${V1}-default`;
    const pick = (v: string) => {
      const sel = fixture.nativeElement.querySelector(
        `[data-testid="dots-${V1}-markerVisibility"]`,
      ) as HTMLSelectElement;
      sel.value = v;
      sel.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    const ids = () => chart.config!.indicators.map((i) => i.id);

    // Default 'emitted' — solids only, no ghost series.
    expect(ids()).toContain(EMITTED_V1);
    expect(ids()).not.toContain(SUPPRESSED_V1);

    // 'both' — ghost series appears alongside the solid one.
    pick('both');
    expect(ids()).toContain(EMITTED_V1);
    const ghost = chart.config!.indicators.find((i) => i.id === SUPPRESSED_V1);
    expect(ghost).toBeTruthy();
    const data = ghost!.data as { x: Date; y: number; color: string }[];
    expect(data).toHaveLength(1);
    expect(data[0].x).toEqual(suppressed.x);
    expect(data[0].y).toBe(suppressed.y);
    // Ghost distinction: plus glyph + brightened family hue (QA #1770 —
    // the alpha-dimmed variant was illegible, the identity-hue cross
    // read as an 'X' and too dim).
    expect(ghost!.options.markerShape).toBe(ST_SUPPRESSED_DOT_MARKER_SHAPE);
    expect(data[0].color).toBe(ST_SUPPRESSED_DOT_COLORS[ST_UPTICK_DOT_COLORS.v1Long]);

    // 'suppressed' — ghosts only; the emitted series stays in the config
    // (it's an enabled option) but carries no data, so nothing renders.
    pick('suppressed');
    expect(ids()).toContain(SUPPRESSED_V1);
    const emittedCfg = chart.config!.indicators.find((i) => i.id === EMITTED_V1);
    expect(emittedCfg?.data ?? []).toHaveLength(0);
  });
});

// =============================================================================
// Persisted sandbox settings — Topic #213 / Task #934
//
// Every control state lives in a versioned localStorage blob: it seeds the
// signals at construction (restore-on-load) and an auto-save effect rewrites
// it on every change. Reset to defaults clears it.
// =============================================================================

describe('Sandbox settings persistence (#934)', () => {
  afterEach(() => TestBed.resetTestingModule());

  const seed = (partial: Record<string, unknown>) =>
    localStorage.setItem(SANDBOX_SETTINGS_KEY, JSON.stringify({
      version: SANDBOX_SETTINGS_VERSION,
      ...partial,
    }));
  const stored = () => JSON.parse(localStorage.getItem(SANDBOX_SETTINGS_KEY) ?? 'null');

  /** Angular effects flush on change detection; a macrotask drains any stragglers. */
  const flush = () => new Promise<void>((r) => setTimeout(r, 0));

  it('restores persisted controls on load', async () => {
    seed({
      symbol: 'MSFT',
      interval: 'weekly',
      logScale: false,
      dataMode: 'synthetic',
      preset: 'penny',
      triggerBandsDots: true,
      enabledIndicators: ['st-zigzag', 'st-anchored-vwap'],
      paramOverrides: { 'st-anchored-vwap': { maxHistory: 7 } },
    });
    const { fixture, chart } = await setup();
    const c = fixture.componentInstance;
    expect(c.symbol()).toBe('MSFT');
    expect(c.interval()).toBe(ChartIntervalKey.WEEKLY);
    expect(c.logScale()).toBe(false);
    expect(c.dataMode()).toBe('synthetic');
    expect(c.preset()).toBe('penny');
    expect(c.triggerBandsDots()).toBe(true);
    expect(c.enabledIndicators().has('st-zigzag')).toBe(true);

    const avwap = chart.config!.indicators.find((i) => i.type === StIndicator.ST_ANCHORED_VWAP);
    expect(avwap!.params['maxHistory']).toBe(7);
    expect(avwap!.params['line1RetracementPct']).toBe(2); // unset params keep defaults
  });

  it('a persisted override reaches any indicator\'s config params — not just AVWAP', async () => {
    // The generic merge path the ZigZag params strip (#935) will write through.
    seed({
      enabledIndicators: ['st-zigzag'],
      paramOverrides: { 'st-zigzag': { devThreshold: 9 } },
    });
    const { chart } = await setup();
    const zz = chart.config!.indicators.find((i) => i.type === StIndicator.ST_ZIGZAG);
    expect(zz!.params['devThreshold']).toBe(9);
    expect(zz!.params['showTriggerDots']).toBe(true); // untouched params keep declared defaults
  });

  it('still renders with factory defaults when localStorage is unavailable', async () => {
    const getSpy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    const setSpy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    const { fixture } = await setup();
    expect(fixture.componentInstance.symbol()).toBe('QQQ');
    expect(fixture.componentInstance.enabledIndicators().size).toBeGreaterThan(0);
    getSpy.mockRestore();
    setSpy.mockRestore();
  });

  it('ignores a stale blob — unknown ids and wrong version fall back', async () => {
    localStorage.setItem(SANDBOX_SETTINGS_KEY, JSON.stringify({
      version: 999,
      symbol: 'MSFT',
      enabledIndicators: ['ghost-indicator'],
    }));
    const { fixture } = await setup();
    const c = fixture.componentInstance;
    expect(c.symbol()).toBe('QQQ');
    expect(c.enabledIndicators().has('st-trend-bands')).toBe(true);
  });

  it('auto-saves every control change to the blob', async () => {
    const { fixture } = await setup();
    fixture.nativeElement.querySelector('[data-testid="interval-weekly"]').click();
    fixture.detectChanges();
    await flush();
    expect(stored().interval).toBe('weekly');

    fixture.nativeElement.querySelector('[data-testid="ind-st-zigzag"]').click();
    fixture.detectChanges();
    await flush();
    expect(stored().enabledIndicators).toContain('st-zigzag');
  });

  it('persists param overrides committed through the AVWAP settings dialog', async () => {
    const { fixture } = await setup();
    fixture.nativeElement.querySelector('[data-testid="avwap-settings-button"]').click();
    fixture.detectChanges();
    const data = (dsDialogOpen.mock.calls.at(-1)![1] as { data: AvwapSettingsDialogData }).data;
    const maxHistory = data.params.find((p) => p.key === 'maxHistory')!;
    data.onParam(maxHistory, fakeInput('42'));
    fixture.detectChanges();
    await flush();
    expect(stored().paramOverrides['st-anchored-vwap'].maxHistory).toBe(42);
  });

  it('reset-to-defaults restores factory state and clears the blob', async () => {
    seed({ symbol: 'MSFT', enabledIndicators: ['st-zigzag'], logScale: false });
    const { fixture } = await setup();
    expect(fixture.componentInstance.symbol()).toBe('MSFT');

    fixture.nativeElement.querySelector('[data-testid="reset-settings"]').click();
    fixture.detectChanges();
    await flush();

    const c = fixture.componentInstance;
    expect(c.symbol()).toBe('QQQ');
    expect(c.logScale()).toBe(true);
    expect(c.enabledIndicators().has('st-zigzag')).toBe(false);
    // The auto-save effect rewrote defaults — next reload sees factory state.
    expect(stored().symbol).toBe('QQQ');
    expect(stored().enabledIndicators).not.toContain('st-zigzag');
  });
});

describe('sandbox route', () => {
  it('registers an auth-guarded flex-chart-sandbox route', () => {
    const root = CORE_ROUTES[0];
    const route = (root.children ?? []).find((r) => r.path === AppRoutes.FLEX_CHART_SANDBOX);
    expect(route).toBeTruthy();
    expect(route?.canActivate).toContain(authGuard);
    expect(AppRoutes.FLEX_CHART_SANDBOX).toBe('dev/flex-chart');
  });
});
