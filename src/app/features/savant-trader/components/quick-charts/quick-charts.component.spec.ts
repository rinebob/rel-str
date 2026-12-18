import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Component, signal, input, output } from '@angular/core';
import { By } from '@angular/platform-browser';

import { QuickChartsComponent } from './quick-charts.component';
import { FlexChartComponent } from '../../../shared/components/flex-chart/flex-chart.component';
import type { FlexChartDataset, FlexChartConfig } from '../../../shared/components/flex-chart/flex-chart.types';
import { ChartIntervalKey } from '../../../shared/components/flex-chart/flex-chart.types';
import { toDatePt } from '../../utils/utils';
import { ChartStore } from '../../stores/chart.store';
import { IndicatorSeriesStore } from '../../stores/indicator-series.store';

const bar = { x: new Date(), open: 1, high: 1, low: 1, close: 1, volume: 1 };

@Component({
  selector: 'app-flex-chart',
  standalone: true,
  template: '',
})
class MockFlexChartComponent {
  chartData = input.required<FlexChartDataset | null>();
  config = input<FlexChartConfig>({ indicators: [] });
  syncCrosshairDate = input<Date | null>(null);
  syncCrosshairPrice = input<number | null>(null);
  crosshairDateChange = output<Date | null>();
  crosshairPriceChange = output<number | null>();
}

describe('QuickChartsComponent', () => {
  let fixture: ComponentFixture<QuickChartsComponent>;
  let component: QuickChartsComponent;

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

  const mockIndicatorStore = {
    responseFor: () => () => undefined,
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [QuickChartsComponent],
      providers: [
        { provide: ChartStore, useValue: mockChartStore },
        { provide: IndicatorSeriesStore, useValue: mockIndicatorStore },
      ],
    })
      .overrideComponent(QuickChartsComponent, {
        remove: { imports: [FlexChartComponent] },
        add: { imports: [MockFlexChartComponent] },
      })
      .compileComponents();

    mockChartStore.dailyData.set({ bars: [bar] });

    fixture = TestBed.createComponent(QuickChartsComponent);
    component = fixture.componentRef.instance;
    fixture.componentRef.setInput('symbol', 'AAPL');
    fixture.detectChanges();
  });

  function chartConfigs(): FlexChartConfig[] {
    return fixture.debugElement
      .queryAll(By.directive(MockFlexChartComponent))
      .map((el) => el.componentInstance.config());
  }

  it('defaults each chart config to logScale: true', () => {
    expect(chartConfigs().map((c) => c.logScale)).toEqual([true, true, true, true]);
  });

  it('updates every chart config when the page-level input flips to linear', () => {
    fixture.componentRef.setInput('logScale', false);
    fixture.detectChanges();

    expect(chartConfigs().map((c) => c.logScale)).toEqual([false, false, false, false]);
  });

  // ── #736: visibleBars windows + cellHeight ─────────────────────────────

  it('sets per-interval visibleBars — daily 30, 2D 30, weekly 30, monthly 100', () => {
    // Template order is Daily, 2-Day, Weekly, Monthly (#1827).
    expect(chartConfigs().map((c) => c.visibleBars)).toEqual([30, 30, 30, 100]);
  });

  it('sizes chart cells to the 560px default cellHeight', () => {
    const cells = fixture.debugElement.queryAll(By.css('.qc-chart-cell'));
    expect(cells.map((el) => (el.nativeElement as HTMLElement).style.flexBasis))
      .toEqual(['560px', '560px', '560px', '560px']);
  });

  it('honors a cellHeight override', () => {
    fixture.componentRef.setInput('cellHeight', 700);
    fixture.detectChanges();

    const cells = fixture.debugElement.queryAll(By.css('.qc-chart-cell'));
    expect((cells[0].nativeElement as HTMLElement).style.flexBasis).toBe('700px');
  });

  // ── #736: daily +/-50 bar buttons ────────────────────────────────────────

  it('widens only the daily window by 50 bars per +50 click', () => {
    mockChartStore.dailyData.set({ bars: Array(500).fill(bar) });
    fixture.detectChanges();

    component.adjustDailyBars(50);
    fixture.detectChanges();

    expect(chartConfigs().map((c) => c.visibleBars)).toEqual([80, 30, 30, 100]);
  });

  it('floors the daily window at 30 and the dataset length on the high end', () => {
    mockChartStore.dailyData.set({ bars: Array(100).fill(bar) });
    fixture.detectChanges();

    component.adjustDailyBars(-50);
    expect(component.dailyVisibleBars()).toBe(30);

    component.adjustDailyBars(50);
    component.adjustDailyBars(50);
    component.adjustDailyBars(50);
    expect(component.dailyVisibleBars()).toBe(100);
  });
});

// =============================================================================
// #1827 — the 2-Day cell: the stack is Daily → 2-Day → Weekly → Monthly.
// The 2D dataset folds the FULL loaded daily series via @st/two-day-bars
// (never a viewport slice) and stamps interval 'TWO_DAY'; its config carries
// the callable's intervals.twoDay extras — zone dots emitted+suppressed join
// on pair end-dates, HTF window is weekly.
// =============================================================================

describe('QuickChartsComponent — 2-Day cell (#1827)', () => {
  let fixture: ComponentFixture<QuickChartsComponent>;
  let component: QuickChartsComponent;

  const dBars = [
    { date: '2026-01-05', x: new Date('2026-01-05T00:00:00Z'), open: 10, high: 12, low: 9, close: 11, volume: 100 },
    { date: '2026-01-06', x: new Date('2026-01-06T00:00:00Z'), open: 11, high: 13, low: 10, close: 12, volume: 200 },
    { date: '2026-01-07', x: new Date('2026-01-07T00:00:00Z'), open: 12, high: 14, low: 11, close: 13, volume: 300 },
    { date: '2026-01-08', x: new Date('2026-01-08T00:00:00Z'), open: 13, high: 15, low: 12, close: 14, volume: 400 },
    { date: '2026-01-09', x: new Date('2026-01-09T00:00:00Z'), open: 14, high: 16, low: 13, close: 15, volume: 500 },
  ];

  const TWO_DAY_RESPONSE = {
    symbol: 'AAPL',
    marketDate: '2026-01-10',
    computedAt: '2026-01-10T00:00:00Z',
    intervals: {
      twoDay: {
        indicators: { zoneV1: [{ d: '2026-01-08', zone: 2 }] },
        signals: {},
        dotMarkers: {
          zoneV2: {
            emitted: [{ d: '2026-01-08', index: 1, direction: 'long', y: 88, version: 'V2', signalType: '2D_ST_TREND_RIDER_V2_LONG' }],
            suppressed: [{ d: '2026-01-06', index: 0, direction: 'short', y: 80, version: 'V2', signalType: '2D_ST_TREND_RIDER_V2_SHORT' }],
          },
        },
        htfWindows: { weekly: [{ d: '2026-01-08', y: 5, color: '#f00' }] },
      },
    },
  };

  const mockChartStore = {
    symbolDataVersion: signal('v1'),
    dailyData: signal({ bars: dBars, interval: 'DAILY' }),
    weeklyData: signal({ bars: [bar], interval: 'WEEKLY' }),
    monthlyData: signal({ bars: [bar], interval: 'MONTHLY' }),
    loading: signal(false),
    error: signal(null),
    clearCharts: jest.fn(),
    loadCharts: jest.fn(),
  };

  const mockIndicatorStore = {
    responseFor: () => () => TWO_DAY_RESPONSE,
  };

  function charts(): MockFlexChartComponent[] {
    return fixture.debugElement
      .queryAll(By.directive(MockFlexChartComponent))
      .map((el) => el.componentInstance as MockFlexChartComponent);
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [QuickChartsComponent],
      providers: [
        { provide: ChartStore, useValue: mockChartStore },
        { provide: IndicatorSeriesStore, useValue: mockIndicatorStore },
      ],
    })
      .overrideComponent(QuickChartsComponent, {
        remove: { imports: [FlexChartComponent] },
        add: { imports: [MockFlexChartComponent] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(QuickChartsComponent);
    component = fixture.componentRef.instance;
    fixture.componentRef.setInput('symbol', 'AAPL');
    fixture.detectChanges();
  });

  it('mounts a 2-Day cell between Daily and Weekly', () => {
    const labels = fixture.debugElement
      .queryAll(By.css('.qc-tf-name, .qc-tf-label'))
      .map((el) => (el.nativeElement as HTMLElement).textContent?.trim());
    expect(labels.join(' ')).toContain('2-Day');
    expect(charts()).toHaveLength(4);
  });

  it('2D dataset folds the full daily series — end-dated pairs, honest TWO_DAY stamp', () => {
    const twoDay = charts()[1];
    const data = twoDay.chartData();
    expect(data?.interval).toBe('TWO_DAY');
    expect(data?.bars).toHaveLength(3); // ceil(5 / 2)
    expect(data?.bars[0]).toMatchObject({
      date: '2026-01-06', open: 10, high: 13, low: 9, close: 12, volume: 300,
    });
    // Fold consumes the FULL series — the trailing odd bar is the in-progress pair.
    expect(data?.bars[2]).toMatchObject({ date: '2026-01-09', close: 15 });
  });

  it('2D config carries the intervals.twoDay extras — zone series, dots, weekly window', () => {
    const cfg = charts()[1].config();
    expect(cfg.interval).toBe(ChartIntervalKey.TWO_DAY);

    const zone = cfg.indicators.find((i) => i.type === 'st-zone');
    expect(zone?.data).toHaveLength(1);

    // Emitted + suppressed dot families both land under 'both' visibility.
    fixture.componentRef.setInput('zoneMarkerVisibility', 'both');
    fixture.detectChanges();
    const cfg2 = charts()[1].config();
    expect(cfg2.indicators.some((i) => i.id === 'st-zone-v2-uptick-dots-default')).toBe(true);
    expect(cfg2.indicators.some((i) => i.id === 'st-zone-v2-uptick-dots-default-suppressed')).toBe(true);
    expect(cfg2.indicators.some((i) => i.id === 'st-zone-window-weekly-default')).toBe(true);
  });

  it('2D suppressed ghosts stay hidden under the default emitted visibility', () => {
    // 'emitted' default (no input): suppressed family never renders — the
    // 'both' leg above only passes because the host opts in.
    expect(
      charts()[1].config().indicators.some((i) => i.id === 'st-zone-v2-uptick-dots-default-suppressed'),
    ).toBe(false);
  });

  it('2D dots join on pair end-dates — x maps to the END bar of the pair', () => {
    const dot = charts()[1].config().indicators
      .find((i) => i.id === 'st-zone-v2-uptick-dots-default');
    expect(dot?.data?.[0]?.x).toEqual(toDatePt('2026-01-08'));
  });

  it('2D cell participates in shared crosshair sync like every other cell', () => {
    const twoDay = charts()[1];
    twoDay.crosshairDateChange.emit(new Date('2026-01-08T00:00:00Z'));
    fixture.detectChanges();
    expect(charts()[0].syncCrosshairDate()).toEqual(new Date('2026-01-08T00:00:00Z'));
  });
});
