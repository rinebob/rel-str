import { ComponentFixture, TestBed } from '@angular/core/testing';

import { FlexChartComponent } from './flex-chart.component';
import { CHART_PALETTES } from '@flex-chart/theme';
import { StIndicator } from './flex-chart.types';
import {
  ST_INDICATOR_OPTIONS,
  ST_DEV_INDICATOR_OPTIONS,
  DEV_INDICATOR_TYPES,
  buildDefaultConfig,
} from './indicators/indicator-registry';
import { ST_TREND_BANDS_INDICATOR } from './indicators/st-trend-bands.indicator';
import { IV30_AXIS_NAME } from './indicators/iv30-overlay.indicator';
import { EARNINGS_AXIS_NAME } from './indicators/earnings-markers.indicator';
import { ChartDataAdapter } from './services/chart-data-adapter.service';
import {
  ST_TRIGGER_BANDS_INDICATOR,
  ST_TRIGGER_BANDS_DOTS_INDICATOR,
} from './indicators/st-trigger-bands.indicator';

describe('FlexChartComponent logScale default', () => {
  let fixture: ComponentFixture<FlexChartComponent>;
  let component: FlexChartComponent;
  let originalResizeObserver: unknown;

  beforeAll(() => {
    originalResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver;
    (globalThis as Record<string, unknown>).ResizeObserver = class {
      observe = jest.fn();
      disconnect = jest.fn();
      unobserve = jest.fn();
    };
  });

  afterAll(() => {
    (globalThis as Record<string, unknown>).ResizeObserver = originalResizeObserver;
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FlexChartComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(FlexChartComponent);
    component = fixture.componentRef.instance;
  });

  it('defaults logScale to true when the parent omits it', () => {
    fixture.componentRef.setInput('chartData', null);
    fixture.componentRef.setInput('config', { indicators: [] });
    expect(component.effectiveConfig().logScale).toBe(true);
    // Observable effect: log mode hides generated gridlines via the strategy.
    expect(component.primaryYAxis().majorGridLines?.width).toBe(0);
  });

  it('respects logScale: false when the parent supplies it', () => {
    fixture.componentRef.setInput('chartData', null);
    fixture.componentRef.setInput('config', { indicators: [], logScale: false });
    expect(component.effectiveConfig().logScale).toBe(false);
    expect(component.primaryYAxis().majorGridLines?.width).not.toBe(0);
  });

  it('defaults logScale to true when the parent passes undefined', () => {
    fixture.componentRef.setInput('chartData', null);
    fixture.componentRef.setInput('config', { indicators: [], logScale: undefined });
    expect(component.effectiveConfig().logScale).toBe(true);
  });
});

// =============================================================================
// Appearance theming — Topic #213 / Task #733
//
// `appearance` selects the chart palette; dark is the product default and
// light must preserve the pre-theme chrome values.
// =============================================================================

describe('FlexChartComponent appearance', () => {
  let fixture: ComponentFixture<FlexChartComponent>;
  let component: FlexChartComponent;
  let originalResizeObserver: unknown;

  beforeAll(() => {
    originalResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver;
    (globalThis as Record<string, unknown>).ResizeObserver = class {
      observe = jest.fn();
      disconnect = jest.fn();
      unobserve = jest.fn();
    };
  });

  afterAll(() => {
    (globalThis as Record<string, unknown>).ResizeObserver = originalResizeObserver;
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FlexChartComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(FlexChartComponent);
    component = fixture.componentRef.instance;
    fixture.componentRef.setInput('chartData', null);
  });

  it('defaults appearance to dark when the parent omits it', () => {
    fixture.componentRef.setInput('config', { indicators: [] });
    expect(component.effectiveConfig().appearance).toBe('dark');
    expect(component.palette()).toBe(CHART_PALETTES.dark);
  });

  it('selects the light palette when appearance is light', () => {
    fixture.componentRef.setInput('config', { indicators: [], appearance: 'light' });
    expect(component.effectiveConfig().appearance).toBe('light');
    expect(component.palette()).toBe(CHART_PALETTES.light);
  });

  it('paints primary axis labels with the palette axis text color', () => {
    fixture.componentRef.setInput('config', { indicators: [] });
    expect(component.primaryXAxis().labelStyle?.color).toBe(CHART_PALETTES.dark.axisText);
    expect(component.primaryYAxis().labelStyle?.color).toBe(CHART_PALETTES.dark.axisText);
  });

  it('paints primary axis labels light-appearance colors under light', () => {
    fixture.componentRef.setInput('config', { indicators: [], appearance: 'light' });
    expect(component.primaryXAxis().labelStyle?.color).toBe(CHART_PALETTES.light.axisText);
    expect(component.primaryYAxis().labelStyle?.color).toBe(CHART_PALETTES.light.axisText);
  });

  it('tags the chart wrapper with the appearance class and theme vars', () => {
    fixture.componentRef.setInput('config', { indicators: [] });
    fixture.detectChanges();
    const wrapper = fixture.nativeElement.querySelector('.flex-chart-wrapper') as HTMLElement;
    expect(wrapper.classList.contains('fc-dark')).toBe(true);
    expect(wrapper.classList.contains('fc-light')).toBe(false);
    expect(wrapper.style.getPropertyValue('--fc-bg')).toBe(CHART_PALETTES.dark.background);
    expect(wrapper.style.getPropertyValue('--fc-crosshair-line')).toBe(CHART_PALETTES.dark.crosshairLine);
  });

  it('switches the wrapper class and vars for the light appearance', () => {
    fixture.componentRef.setInput('config', { indicators: [], appearance: 'light' });
    fixture.detectChanges();
    const wrapper = fixture.nativeElement.querySelector('.flex-chart-wrapper') as HTMLElement;
    expect(wrapper.classList.contains('fc-light')).toBe(true);
    expect(wrapper.classList.contains('fc-dark')).toBe(false);
    expect(wrapper.style.getPropertyValue('--fc-bg')).toBe(CHART_PALETTES.light.background);
  });
});

// =============================================================================
// Zoom-toolbar hide — Topic #553 / Task #1802 QA F3
//
// Syncfusion never removes the once-rendered _Zooming_KitCollection group;
// showToolbar=false only dims its icons. The component tags the wrapper so
// CSS can hide the persistent toolkit outright.
// =============================================================================

describe('FlexChartComponent zoom toolbar hide', () => {
  let fixture: ComponentFixture<FlexChartComponent>;
  let originalResizeObserver: unknown;

  beforeAll(() => {
    originalResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver;
    (globalThis as Record<string, unknown>).ResizeObserver = class {
      observe = jest.fn();
      disconnect = jest.fn();
      unobserve = jest.fn();
    };
  });

  afterAll(() => {
    (globalThis as Record<string, unknown>).ResizeObserver = originalResizeObserver;
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FlexChartComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(FlexChartComponent);
    fixture.componentRef.setInput('chartData', null);
  });

  it('tags the wrapper with .zoom-toolbar-hidden when showZoomToolbar is false', () => {
    fixture.componentRef.setInput('config', { indicators: [], showZoomToolbar: false });
    fixture.detectChanges();
    const wrapper = fixture.nativeElement.querySelector('.flex-chart-wrapper') as HTMLElement;
    expect(wrapper.classList.contains('zoom-toolbar-hidden')).toBe(true);
  });

  it('leaves the wrapper untagged when the toolbar is shown (or the flag omitted)', () => {
    fixture.componentRef.setInput('config', { indicators: [], showZoomToolbar: true });
    fixture.detectChanges();
    let wrapper = fixture.nativeElement.querySelector('.flex-chart-wrapper') as HTMLElement;
    expect(wrapper.classList.contains('zoom-toolbar-hidden')).toBe(false);

    fixture.componentRef.setInput('config', { indicators: [] });
    fixture.detectChanges();
    wrapper = fixture.nativeElement.querySelector('.flex-chart-wrapper') as HTMLElement;
    expect(wrapper.classList.contains('zoom-toolbar-hidden')).toBe(false);
  });
});

// =============================================================================
// Rect-series overlap — Topic #213 / Task #739
//
// Syncfusion places every rect-type series (Candle, Column) in the same pane
// side-by-side within the category slot — 5 candle series carve each day into
// 5 strips. The chart opts out so all rect series overlap at the bar center.
// =============================================================================

describe('FlexChartComponent rect-series overlap', () => {
  let fixture: ComponentFixture<FlexChartComponent>;
  let component: FlexChartComponent;
  let originalResizeObserver: unknown;

  beforeAll(() => {
    originalResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver;
    (globalThis as Record<string, unknown>).ResizeObserver = class {
      observe = jest.fn();
      disconnect = jest.fn();
      unobserve = jest.fn();
    };
  });

  afterAll(() => {
    (globalThis as Record<string, unknown>).ResizeObserver = originalResizeObserver;
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FlexChartComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(FlexChartComponent);
    component = fixture.componentRef.instance;
    fixture.componentRef.setInput('chartData', null);
    fixture.componentRef.setInput('config', { indicators: [] });
  });

  it('disables side-by-side placement so candles and histograms share the bar center', () => {
    expect(component.seriesPlacement.enableSideBySidePlacement).toBe(false);
  });
});

// =============================================================================
// mainPanePercent — Topic #213 / Task #735
//
// The main price pane's vertical share defaults to 60%; lower panes split the
// remainder. The pane-split math itself lives in ChartDataAdapter specs.
// =============================================================================

describe('FlexChartComponent mainPanePercent', () => {
  let fixture: ComponentFixture<FlexChartComponent>;
  let component: FlexChartComponent;
  let originalResizeObserver: unknown;

  beforeAll(() => {
    originalResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver;
    (globalThis as Record<string, unknown>).ResizeObserver = class {
      observe = jest.fn();
      disconnect = jest.fn();
      unobserve = jest.fn();
    };
  });

  afterAll(() => {
    (globalThis as Record<string, unknown>).ResizeObserver = originalResizeObserver;
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FlexChartComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(FlexChartComponent);
    component = fixture.componentRef.instance;
    fixture.componentRef.setInput('chartData', null);
  });

  it('defaults mainPanePercent to 60 when the parent omits it', () => {
    fixture.componentRef.setInput('config', { indicators: [] });
    expect(component.effectiveConfig().mainPanePercent).toBe(60);
  });

  it('honors an explicit mainPanePercent', () => {
    fixture.componentRef.setInput('config', { indicators: [], mainPanePercent: 80 });
    expect(component.effectiveConfig().mainPanePercent).toBe(80);
  });
});

// =============================================================================
// Crosshair clamping regression
//
// If a series (e.g. ST Trend Bands from a larger bar set) stretches the captured
// visible range beyond the current dataset, the crosshair must not return a date
// past the last real bar.
// =============================================================================

describe('FlexChartComponent crosshair clamping', () => {
  let fixture: ComponentFixture<FlexChartComponent>;
  let component: FlexChartComponent;
  let originalResizeObserver: unknown;

  beforeAll(() => {
    originalResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver;
    (globalThis as Record<string, unknown>).ResizeObserver = class {
      observe = jest.fn();
      disconnect = jest.fn();
      unobserve = jest.fn();
    };
  });

  afterAll(() => {
    (globalThis as Record<string, unknown>).ResizeObserver = originalResizeObserver;
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FlexChartComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(FlexChartComponent);
    component = fixture.componentRef.instance;
  });

  it('clamps crosshair index to the last bar when the axis visible range is wider than the dataset', () => {
    const bars = Array.from({ length: 10 }, (_, i) => ({
      date: `2026-01-${String(i + 1).padStart(2, '0')}`,
      x: new Date(2026, 0, i + 1),
      open: 1,
      high: 2,
      low: 0.5,
      close: 1.5,
      volume: 1,
    }));
    fixture.componentRef.setInput('chartData', { bars, interval: 'DAILY' } as any);
    fixture.componentRef.setInput('config', { indicators: [] });
    fixture.detectChanges();

    const facade = (component as any)['lifecycleFacade'];
    facade['chartStateSignal'].set({
      xAxis: {
        rect: { x: 0, y: 0, width: 100, height: 0 },
        visibleRange: { min: 0, max: 18, delta: 18 },
      },
      yAxis: {
        rect: { x: 0, y: 0, width: 100, height: 100 },
        visibleRange: { min: 0, max: 2, delta: 2 },
      },
    });

    // Cursor at the far right edge; raw index would be 18, but only 10 bars exist.
    component.onChartMouseMove({ x: 100, y: 200 } as any);

    expect(component.hoveredDate()).toBe('Jan 10, 2026');
    expect((component as any)['lastCrosshairIdx']).toBe(9);
  });
});

// =============================================================================
// Dev-mode gate — Topic #261 / Tasks #880, #932
//
// `FlexChartConfig.dev` opts a chart into dev-typed indicator configs
// (DEV_INDICATOR_TYPES). effectiveConfig is the single funnel into the
// adapter/lifecycle/axis services, so stripping here covers every render path.
// The set is empty since Trigger Bands promoted to prod in #932 — the
// mechanism stays in place for the next in-development indicator.
// =============================================================================

describe('FlexChartComponent dev-mode gate', () => {
  let fixture: ComponentFixture<FlexChartComponent>;
  let component: FlexChartComponent;
  let originalResizeObserver: unknown;

  beforeAll(() => {
    originalResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver;
    (globalThis as Record<string, unknown>).ResizeObserver = class {
      observe = jest.fn();
      disconnect = jest.fn();
      unobserve = jest.fn();
    };
  });

  afterAll(() => {
    (globalThis as Record<string, unknown>).ResizeObserver = originalResizeObserver;
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FlexChartComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(FlexChartComponent);
    component = fixture.componentRef.instance;
    fixture.componentRef.setInput('chartData', null);
  });

  const tbCfg = (type: StIndicator) =>
    buildDefaultConfig(type === StIndicator.ST_TRIGGER_BANDS
      ? ST_TRIGGER_BANDS_INDICATOR
      : ST_TRIGGER_BANDS_DOTS_INDICATOR);
  const prodCfg = () => buildDefaultConfig(ST_TREND_BANDS_INDICATOR);

  it('renders Trigger Bands configs for prod callers — #932 promotion removed them from the strip set', () => {
    fixture.componentRef.setInput('config', {
      indicators: [prodCfg(), tbCfg(StIndicator.ST_TRIGGER_BANDS), tbCfg(StIndicator.ST_TRIGGER_BANDS_DOTS)],
    });
    const types = component.effectiveConfig().indicators.map((i) => i.type);
    expect(types).toEqual([
      StIndicator.TREND_BANDS,
      StIndicator.ST_TRIGGER_BANDS,
      StIndicator.ST_TRIGGER_BANDS_DOTS,
    ]);
  });

  it('dev flag remains a no-op until the next dev indicator registers', () => {
    fixture.componentRef.setInput('config', {
      dev: true,
      indicators: [prodCfg(), tbCfg(StIndicator.ST_TRIGGER_BANDS)],
    });
    expect(component.effectiveConfig().indicators).toHaveLength(2);
  });

  it('keeps the dev-gate machinery with empty sets after promotion', () => {
    expect(DEV_INDICATOR_TYPES.size).toBe(0);
    expect(ST_DEV_INDICATOR_OPTIONS).toEqual([]);
    // Bands joined the prod menu; dots stay a companion attached per-surface.
    expect(ST_INDICATOR_OPTIONS.map((o) => o.id)).toContain(ST_TRIGGER_BANDS_INDICATOR.id);
    expect(ST_INDICATOR_OPTIONS.some((o) => DEV_INDICATOR_TYPES.has(o.type))).toBe(false);
  });
});

// =============================================================================
// Dot-hover affordance — Topic #553 / Task #1751
//
// `dotHover` opts a chart into scatter-point hit-testing on chartMouseMove:
// the hovered marker gets `.flex-dot-hovered` and the container a pointer
// cursor. Off by default — symbol-review pane opts in for its occurrence dots.
// =============================================================================

describe('FlexChartComponent dot-hover affordance (#1751)', () => {
  let fixture: ComponentFixture<FlexChartComponent>;
  let component: FlexChartComponent;
  let originalResizeObserver: unknown;

  const bars = Array.from({ length: 5 }, (_, i) => ({
    date: `2026-01-${String(i + 1).padStart(2, '0')}`,
    x: new Date(2026, 0, i + 1),
    open: 1,
    high: 2,
    low: 0.5,
    close: 1.5,
    volume: 1,
  }));

  beforeAll(() => {
    originalResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver;
    (globalThis as Record<string, unknown>).ResizeObserver = class {
      observe = jest.fn();
      disconnect = jest.fn();
      unobserve = jest.fn();
    };
  });

  afterAll(() => {
    (globalThis as Record<string, unknown>).ResizeObserver = originalResizeObserver;
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FlexChartComponent],
    }).compileComponents();
  });

  function mount(dotHover: boolean): void {
    fixture = TestBed.createComponent(FlexChartComponent);
    component = fixture.componentRef.instance;
    fixture.componentRef.setInput('chartData', { bars, interval: 'DAILY' } as any);
    fixture.componentRef.setInput('config', { indicators: [] });
    fixture.componentRef.setInput('dotHover', dotHover);
    fixture.detectChanges();

    const facade = (component as any)['lifecycleFacade'];
    facade['chartStateSignal'].set({
      xAxis: { rect: { x: 0, y: 0, width: 100, height: 0 }, visibleRange: { min: 0, max: 4, delta: 4 } },
      yAxis: { rect: { x: 0, y: 0, width: 100, height: 100 }, visibleRange: { min: 0, max: 2, delta: 2 } },
    });
    // Series 0 = price candle, series 1 = scatter dots.
    (component as any)['typedChart'] = () => ({
      series: [{ type: 'Candlestick' }, { type: 'Scatter' }],
    });
  }

  function addDot(id: string): SVGCircleElement {
    // Appended inside the host element — the lookup is component-scoped.
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    el.id = id;
    fixture.nativeElement.appendChild(el);
    return el as SVGCircleElement;
  }

  afterEach(() => {
    (fixture?.nativeElement.querySelectorAll('.flex-dot-hovered') as NodeListOf<Element>)
      .forEach((el) => el.classList.remove('flex-dot-hovered'));
  });

  it('marks a hovered scatter point and shows a pointer cursor', () => {
    mount(true);
    const dot = addDot('chart_Series_1_Point_2');

    component.onChartMouseMove({ x: 10, y: 10, target: 'chart_Series_1_Point_2' } as any);

    expect(dot.classList.contains('flex-dot-hovered')).toBe(true);
    expect((component as any)['el'].nativeElement.style.cursor).toBe('pointer');

    component.onChartMouseMove({ x: 10, y: 10, target: 'chart_axislabel_0' } as any);

    expect(dot.classList.contains('flex-dot-hovered')).toBe(false);
    expect((component as any)['el'].nativeElement.style.cursor).toBe('');
  });

  it('ignores points on non-scatter series', () => {
    mount(true);
    const dot = addDot('chart_Series_0_Point_0');

    component.onChartMouseMove({ x: 10, y: 10, target: 'chart_Series_0_Point_0' } as any);

    expect(dot.classList.contains('flex-dot-hovered')).toBe(false);
    expect((component as any)['el'].nativeElement.style.cursor).toBe('');
  });

  it('does nothing when dotHover is off', () => {
    mount(false);
    const dot = addDot('chart_Series_1_Point_2');

    component.onChartMouseMove({ x: 10, y: 10, target: 'chart_Series_1_Point_2' } as any);

    expect(dot.classList.contains('flex-dot-hovered')).toBe(false);
  });

  it('chartMouseLeave clears the emphasis and cursor', () => {
    mount(true);
    const dot = addDot('chart_Series_1_Point_2');
    component.onChartMouseMove({ x: 10, y: 10, target: 'chart_Series_1_Point_2' } as any);
    expect(dot.classList.contains('flex-dot-hovered')).toBe(true);

    component.onChartMouseLeave();

    expect(dot.classList.contains('flex-dot-hovered')).toBe(false);
    expect((component as any)['el'].nativeElement.style.cursor).toBe('');
  });

  it('chartMouseLeave with no prior hover is a no-op', () => {
    mount(true);
    component.onChartMouseLeave();
    expect((component as any)['el'].nativeElement.style.cursor).toBe('');
  });

  it('flipping dotHover off mid-hover clears emphasis and cursor', () => {
    mount(true);
    const dot = addDot('chart_Series_1_Point_2');
    component.onChartMouseMove({ x: 10, y: 10, target: 'chart_Series_1_Point_2' } as any);
    expect(dot.classList.contains('flex-dot-hovered')).toBe(true);

    fixture.componentRef.setInput('dotHover', false);
    fixture.detectChanges();
    component.onChartMouseMove({ x: 10, y: 10, target: 'chart_Series_1_Point_2' } as any);

    expect(dot.classList.contains('flex-dot-hovered')).toBe(false);
    expect((component as any)['el'].nativeElement.style.cursor).toBe('');
  });

  it('a _Symbol-suffixed line marker id is rejected by the series-type gate', () => {
    mount(true);
    // Line-series marker ids carry a _Symbol suffix; the regex matches the
    // _Series_N_Point_M prefix — the Scatter gate is what rejects it.
    const marker = addDot('chart_Series_0_Point_0_Symbol');

    component.onChartMouseMove({ x: 10, y: 10, target: 'chart_Series_0_Point_0_Symbol' } as any);

    expect(marker.classList.contains('flex-dot-hovered')).toBe(false);
  });

  it('a ghost (suppressed) scatter series dot is emphasised like a solid one', () => {
    mount(true);
    // Series 2 = the suppressed-dot family — still Scatter-typed.
    (component as any)['typedChart'] = () => ({
      series: [{ type: 'Candlestick' }, { type: 'Scatter' }, { type: 'Scatter' }],
    });
    const dot = addDot('chart_Series_2_Point_1');

    component.onChartMouseMove({ x: 10, y: 10, target: 'chart_Series_2_Point_1' } as any);

    expect(dot.classList.contains('flex-dot-hovered')).toBe(true);
  });
});

// =============================================================================
// Snap-to-bar cursor mode — Topic #553 / Task #1761
//
// Opt-in (`snapToBar`): the vertical crosshair snaps to the nearest bar center
// and `barSnap` emits the snapped bar's identity ({index, date, interval}) so
// hosts can link cursor position to bar-grain entities — symbol-review's
// occurrence rows. Off by default; free crosshair elsewhere.
// =============================================================================

describe('FlexChartComponent snap-to-bar (#1761)', () => {
  let fixture: ComponentFixture<FlexChartComponent>;
  let component: FlexChartComponent;
  let originalResizeObserver: unknown;

  const bars = Array.from({ length: 5 }, (_, i) => ({
    date: `2026-01-0${i + 1}`,
    x: new Date(2026, 0, i + 1),
    open: 1,
    high: 2,
    low: 0.5,
    close: 1.5,
    volume: 1,
  }));

  beforeAll(() => {
    originalResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver;
    (globalThis as Record<string, unknown>).ResizeObserver = class {
      observe = jest.fn();
      disconnect = jest.fn();
      unobserve = jest.fn();
    };
  });

  afterAll(() => {
    (globalThis as Record<string, unknown>).ResizeObserver = originalResizeObserver;
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FlexChartComponent],
    }).compileComponents();
  });

  function mount(snapToBar: boolean): void {
    fixture = TestBed.createComponent(FlexChartComponent);
    component = fixture.componentRef.instance;
    fixture.componentRef.setInput('chartData', { symbol: 'TEST', bars, interval: 'DAILY' } as any);
    fixture.componentRef.setInput('config', { indicators: [] });
    fixture.componentRef.setInput('snapToBar', snapToBar);
    fixture.detectChanges();

    const facade = (component as any)['lifecycleFacade'];
    facade['chartStateSignal'].set({
      xAxis: { rect: { x: 0, y: 0, width: 100, height: 0 }, visibleRange: { min: 0, max: 4, delta: 4 } },
      yAxis: { rect: { x: 0, y: 0, width: 100, height: 100 }, visibleRange: { min: 0, max: 2, delta: 2 } },
    });
  }

  it('emits the snapped bar identity ({index, date, interval}) as the pointer crosses bars', () => {
    mount(true);
    const emitted: unknown[] = [];
    component.barSnap.subscribe((v) => emitted.push(v));

    // x=62 → raw idx round(62/100*4)=round(2.48)=2 → bar '2026-01-03'.
    component.onChartMouseMove({ x: 62, y: 10 } as any);
    expect(emitted).toEqual([{ index: 2, date: '2026-01-03', interval: 'DAILY' }]);

    // Moving within the same bar's catchment re-snaps silently (dedupe).
    component.onChartMouseMove({ x: 55, y: 10 } as any);
    expect(emitted.length).toBe(1);

    // x=78 → idx 3 → new emission.
    component.onChartMouseMove({ x: 78, y: 10 } as any);
    expect(emitted[1]).toEqual({ index: 3, date: '2026-01-04', interval: 'DAILY' });
  });

  it('emits null when the pointer leaves the chart', () => {
    mount(true);
    const emitted: unknown[] = [];
    component.barSnap.subscribe((v) => emitted.push(v));

    component.onChartMouseMove({ x: 62, y: 10 } as any);
    expect(emitted.length).toBe(1);

    component.onChartMouseLeave();
    expect(emitted[1]).toBeNull();
  });

  it('emits nothing when snapToBar is off', () => {
    mount(false);
    const emitted: unknown[] = [];
    component.barSnap.subscribe((v) => emitted.push(v));

    component.onChartMouseMove({ x: 62, y: 10 } as any);
    component.onChartMouseMove({ x: 78, y: 10 } as any);

    expect(emitted).toEqual([]);
  });

  it('positions the vertical crosshair at the snapped bar, not the raw pointer X', async () => {
    mount(true);
    const vLine = document.createElement('div');
    vLine.className = 'crosshair-line-v';
    const hLine = document.createElement('div');
    hLine.className = 'crosshair-line-h';
    fixture.nativeElement.appendChild(vLine);
    fixture.nativeElement.appendChild(hLine);
    // afterNextRender already ran in mount() — re-prime the cached refs.
    (component as any)['hoverVLineEl'] = vLine;
    (component as any)['hoverHLineEl'] = hLine;

    // x=62 inside bar 2's catchment — snapped X is the catchment center
    // (2 - 0) / 4 * 100 = 50, not 62.
    component.onChartMouseMove({ x: 62, y: 10 } as any);
    await new Promise<void>((r) => requestAnimationFrame(() => r()));

    expect(vLine.style.left).toBe('50px');
  });

  it('emits null when the pointer exits the X plot bounds mid-snap', () => {
    mount(true);
    const emitted: unknown[] = [];
    component.barSnap.subscribe((v) => emitted.push(v));

    component.onChartMouseMove({ x: 62, y: 10 } as any);
    expect(emitted.length).toBe(1);

    // Still over the chart element, but past the 100px plot width —
    // the snap identity clears without a leave.
    component.onChartMouseMove({ x: 140, y: 10 } as any);
    expect(emitted[1]).toBeNull();
  });

  // The dataset-swap null emit (chartData reset effect → clearBarSnap)
  // is intentionally unspecced: a second detectChanges/tick re-enters
  // the mounted ejs-chart's ngAfterContentChecked → dataBind, which
  // jsdom cannot survive. The path shares clearBarSnap() with the
  // leave path covered above — mechanically identical.
});

// =============================================================================
// Dot-click affordance — Topic #553 / Task #1802
//
// `chartMouseClick` reuses the #1751 marker-id parse: a click landing on a
// Scatter series' `_Series_{N}_Point_{M}` element emits `dotClick` with the
// indices plus the bound datum (zone dots carry `d` + `signalType` so hosts
// resolve the occurrence without hit-testing). Non-dot clicks emit nothing.
// =============================================================================

describe('FlexChartComponent dot-click (#1802)', () => {
  let fixture: ComponentFixture<FlexChartComponent>;
  let component: FlexChartComponent;
  let originalResizeObserver: unknown;

  const bars = Array.from({ length: 5 }, (_, i) => ({
    date: `2026-01-0${i + 1}`,
    x: new Date(2026, 0, i + 1),
    open: 1,
    high: 2,
    low: 0.5,
    close: 1.5,
    volume: 1,
  }));

  const dotDatum = { x: new Date(2026, 0, 3), y: 1.9, index: 2, d: '2026-01-03', signalType: 'D_ST_TR_ZONE_V1_UPTICK' };

  beforeAll(() => {
    originalResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver;
    (globalThis as Record<string, unknown>).ResizeObserver = class {
      observe = jest.fn();
      disconnect = jest.fn();
      unobserve = jest.fn();
    };
  });

  afterAll(() => {
    (globalThis as Record<string, unknown>).ResizeObserver = originalResizeObserver;
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FlexChartComponent],
    }).compileComponents();
  });

  function mount(): void {
    fixture = TestBed.createComponent(FlexChartComponent);
    component = fixture.componentRef.instance;
    fixture.componentRef.setInput('chartData', { symbol: 'TEST', bars, interval: 'DAILY' } as any);
    fixture.componentRef.setInput('config', { indicators: [] });
    fixture.detectChanges();

    // Series 0 = price candle, series 1 = zone-dot scatter carrying the
    // enriched datum (d + signalType ride along for occurrence resolution).
    (component as any)['typedChart'] = () => ({
      series: [
        { type: 'Candlestick', dataSource: bars },
        { type: 'Scatter', dataSource: [dotDatum, dotDatum, dotDatum] },
      ],
    });
  }

  it('emits series/point indices plus the bound datum + interval on a scatter-marker click', () => {
    mount();
    const emitted: { seriesIndex: number; pointIndex: number; datum: unknown; interval?: string }[] = [];
    component.dotClick.subscribe((v) => emitted.push(v));

    component.onChartMouseClick({ x: 10, y: 10, target: 'chart_Series_1_Point_2' } as any);

    expect(emitted).toEqual([{ seriesIndex: 1, pointIndex: 2, datum: dotDatum, interval: 'DAILY', shiftKey: false }]);
  });

  it('carries the mousedown-snapshotted shiftKey for the reject gesture (#1805)', () => {
    mount();
    const emitted: { shiftKey: boolean }[] = [];
    component.dotClick.subscribe((v) => emitted.push(v));

    component.onChartMouseDown({ shiftKey: true } as MouseEvent);
    component.onChartMouseClick({ x: 10, y: 10, target: 'chart_Series_1_Point_2' } as any);

    component.onChartMouseDown({ shiftKey: false } as MouseEvent);
    component.onChartMouseClick({ x: 10, y: 10, target: 'chart_Series_1_Point_2' } as any);

    expect(emitted.map((e) => e.shiftKey)).toEqual([true, false]);
  });

  it('emits nothing when the click lands on a non-scatter series point', () => {
    mount();
    const emitted: unknown[] = [];
    component.dotClick.subscribe((v) => emitted.push(v));

    component.onChartMouseClick({ x: 10, y: 10, target: 'chart_Series_0_Point_2' } as any);

    expect(emitted).toEqual([]);
  });

  it('emits nothing when the click lands off a marker entirely', () => {
    mount();
    const emitted: unknown[] = [];
    component.dotClick.subscribe((v) => emitted.push(v));

    component.onChartMouseClick({ x: 10, y: 10, target: 'chart_axislabel_0' } as any);
    component.onChartMouseClick({ x: 10, y: 10, target: '' } as any);

    expect(emitted).toEqual([]);
  });
});

// =============================================================================
// Date-focus dot ring — Topic #553 / #1805 QA
//
// `highlightDate` rings scatter markers whose bound point carries the bar
// date — applied as a DOM class by `_Series_{N}_Point_{M}` id lookup, NOT a
// config sibling: the feed is per-cursor-bar and a rebuild would rebind
// every series per bar.
// =============================================================================

describe('FlexChartComponent date-hit highlight (#1805)', () => {
  let fixture: ComponentFixture<FlexChartComponent>;
  let component: FlexChartComponent;
  let originalResizeObserver: unknown;

  const bars = Array.from({ length: 5 }, (_, i) => ({
    date: `2026-01-0${i + 1}`,
    x: new Date(2026, 0, i + 1),
    open: 1,
    high: 2,
    low: 0.5,
    close: 1.5,
    volume: 1,
  }));

  const dots = [
    { x: new Date(2026, 0, 3), y: 1.9, index: 2, d: '2026-01-03', signalType: 'T1' },
    { x: new Date(2026, 0, 4), y: 1.9, index: 3, d: '2026-01-04', signalType: 'T1' },
    { x: new Date(2026, 0, 3), y: 0.9, index: 2, d: '2026-01-03', signalType: 'T2' },
  ];

  beforeAll(() => {
    originalResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver;
    (globalThis as Record<string, unknown>).ResizeObserver = class {
      observe = jest.fn();
      disconnect = jest.fn();
      unobserve = jest.fn();
    };
  });

  afterAll(() => {
    (globalThis as Record<string, unknown>).ResizeObserver = originalResizeObserver;
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FlexChartComponent],
    }).compileComponents();
  });

  function mount(): void {
    fixture = TestBed.createComponent(FlexChartComponent);
    component = fixture.componentRef.instance;
    fixture.componentRef.setInput('chartData', { symbol: 'TEST', bars, interval: 'DAILY' } as any);
    fixture.componentRef.setInput('config', { indicators: [] });
    fixture.detectChanges();

    (component as any)['typedChart'] = () => ({
      series: [
        { type: 'Candlestick', dataSource: bars },
        { type: 'Scatter', dataSource: dots },
      ],
    });
  }

  const fakeMarkers = (si: number, count: number): HTMLElement[] =>
    Array.from({ length: count }, (_, pi) => {
      const el = document.createElement('div');
      el.id = `chart_Series_${si}_Point_${pi}`;
      fixture.nativeElement.appendChild(el);
      return el;
    });

  it('rings every marker whose point carries the focused date, and clears on unset', () => {
    mount();
    const markers = fakeMarkers(1, 3);

    fixture.componentRef.setInput('highlightDate', '2026-01-03');
    fixture.detectChanges();

    // Points 0 and 2 carry 01-03; point 1 (01-04) does not.
    expect(markers[0].classList.contains('flex-dot-date-hit')).toBe(true);
    expect(markers[1].classList.contains('flex-dot-date-hit')).toBe(false);
    expect(markers[2].classList.contains('flex-dot-date-hit')).toBe(true);

    fixture.componentRef.setInput('highlightDate', null);
    fixture.detectChanges();
    markers.forEach((el) => expect(el.classList.contains('flex-dot-date-hit')).toBe(false));
  });

  it('skips non-scatter series — a candle point at the date never rings', () => {
    mount();
    const candleMarkers = fakeMarkers(0, 3);

    fixture.componentRef.setInput('highlightDate', '2026-01-03');
    fixture.detectChanges();

    candleMarkers.forEach((el) => expect(el.classList.contains('flex-dot-date-hit')).toBe(false));
  });
});

// =============================================================================
// Chart paging — Topic #553 / Task #1802
//
// `page`/`jumpTo` move the X window by one visible range (or to the data
// bounds) by mutating the axis's zoomPosition and re-applying it through the
// same refreshAxis+refreshBound path Syncfusion's own pan uses. Bounds emit
// through `pagingStateChange` so hosts can disable controls at the edges.
// =============================================================================

describe('FlexChartComponent paging (#1802)', () => {
  let fixture: ComponentFixture<FlexChartComponent>;
  let component: FlexChartComponent;
  let originalResizeObserver: unknown;

  const bars = Array.from({ length: 10 }, (_, i) => ({
    date: `2026-01-${String(i + 1).padStart(2, '0')}`,
    x: new Date(2026, 0, i + 1),
    open: 1,
    high: 2,
    low: 0.5,
    close: 1.5,
    volume: 1,
  }));

  beforeAll(() => {
    originalResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver;
    (globalThis as Record<string, unknown>).ResizeObserver = class {
      observe = jest.fn();
      disconnect = jest.fn();
      unobserve = jest.fn();
    };
  });

  afterAll(() => {
    (globalThis as Record<string, unknown>).ResizeObserver = originalResizeObserver;
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FlexChartComponent],
    }).compileComponents();
  });

  interface FakeChart {
    primaryXAxis: { zoomPosition: number; zoomFactor: number };
    primaryYAxis: { visibleRange: { min: number; max: number; delta: number }; rect: { x: number; y: number; width: number; height: number } };
    axisCollections: { visibleRange: { min: number; max: number; delta: number }; rect: { x: number; y: number; width: number; height: number } }[];
    series: unknown[];
    refreshAxis: jest.Mock;
    refreshBound: jest.Mock;
  }

  function fakeChart(pos: number, fac: number): FakeChart {
    const min = pos * 10;
    const delta = fac * 10;
    return {
      primaryXAxis: { zoomPosition: pos, zoomFactor: fac },
      primaryYAxis: { visibleRange: { min: 0, max: 2, delta: 2 }, rect: { x: 0, y: 0, width: 100, height: 100 } },
      axisCollections: [{ visibleRange: { min, max: min + delta, delta }, rect: { x: 0, y: 0, width: 100, height: 0 } }],
      series: [],
      refreshAxis: jest.fn(),
      refreshBound: jest.fn(),
    };
  }

  function mount(fake: FakeChart): void {
    fixture = TestBed.createComponent(FlexChartComponent);
    component = fixture.componentRef.instance;
    fixture.componentRef.setInput('chartData', { symbol: 'TEST', bars, interval: 'DAILY' } as any);
    fixture.componentRef.setInput('config', { indicators: [] });
    fixture.detectChanges();

    // Bind the facade's chart reference to the fake — the private signal
    // was seeded by connectAndActivate from the real (jsdom) viewChild.
    const facade = (component as any)['lifecycleFacade'];
    facade['chartSignal'] = () => fake;
    (component as any)['typedChart'] = () => fake;
  }

  it('page(+1) advances the window by one visible range and re-renders', () => {
    const fake = fakeChart(0.2, 0.3);
    mount(fake);
    component.page(1);
    expect(fake.primaryXAxis.zoomPosition).toBeCloseTo(0.5);
    expect(fake.refreshAxis).toHaveBeenCalled();
    expect(fake.refreshBound).toHaveBeenCalled();
  });

  it('page(-1) walks the window backward by one visible range', () => {
    const fake = fakeChart(0.5, 0.3);
    mount(fake);
    component.page(-1);
    expect(fake.primaryXAxis.zoomPosition).toBeCloseTo(0.2);
  });

  it('page clamps at both bounds — no-op + no re-render at the edges', () => {
    const fake = fakeChart(0, 0.3);
    mount(fake);
    component.page(-1);
    expect(fake.primaryXAxis.zoomPosition).toBe(0);
    expect(fake.refreshBound).not.toHaveBeenCalled();

    component.page(1);
    component.page(1);
    component.page(1);
    component.page(1); // past the end — clamps, then no-ops
    expect(fake.primaryXAxis.zoomPosition).toBeCloseTo(0.7);
  });

  it('jumpTo lands on the data bounds', () => {
    const fake = fakeChart(0.5, 0.3);
    mount(fake);
    component.jumpTo('start');
    expect(fake.primaryXAxis.zoomPosition).toBe(0);
    component.jumpTo('end');
    expect(fake.primaryXAxis.zoomPosition).toBeCloseTo(0.7);
  });

  it('a fully-visible range pages nothing', () => {
    const fake = fakeChart(0, 1);
    mount(fake);
    component.page(1);
    component.jumpTo('end');
    expect(fake.primaryXAxis.zoomPosition).toBe(0);
    expect(fake.refreshBound).not.toHaveBeenCalled();
  });

  it('pagingStateChange carries the bounds + the chart’s interval after each recapture', () => {
    const fake = fakeChart(0, 0.3);
    mount(fake);
    const emitted: { canBack: boolean; canForward: boolean; interval?: string }[] = [];
    component.pagingStateChange.subscribe((s) => emitted.push(s));

    const facade = (component as any)['lifecycleFacade'];
    facade.refreshChartState();
    fixture.detectChanges();
    expect(emitted.at(-1)).toEqual({ canBack: false, canForward: true, interval: 'DAILY' });

    fake.primaryXAxis.zoomPosition = 0.7;
    facade.refreshChartState();
    fixture.detectChanges();
    expect(emitted.at(-1)).toEqual({ canBack: true, canForward: false, interval: 'DAILY' });
  });

  it('dedupes unchanged bounds — every mouse-up recaptures state', () => {
    const fake = fakeChart(0, 0.3);
    mount(fake);
    const emitted: unknown[] = [];
    component.pagingStateChange.subscribe((s) => emitted.push(s));

    const facade = (component as any)['lifecycleFacade'];
    facade.refreshChartState();
    fixture.detectChanges();
    facade.refreshChartState();
    fixture.detectChanges();
    facade.refreshChartState();
    fixture.detectChanges();
    // Unchanged bounds emit once; the repeats are deduped so
    // click-driven mouse-ups don't churn host change detection.
    expect(emitted).toHaveLength(1);
  });

  // #1805 — goToIndex centers the window on a bar index (index/n − fac/2);
  // goToDate resolves a YYYY-MM-DD to the first bar on/after it.
  it('goToIndex centers the window on the target bar', () => {
    const fake = fakeChart(0, 0.3);
    mount(fake);
    component.goToIndex(5); // 5/10 − 0.15 = 0.35
    expect(fake.primaryXAxis.zoomPosition).toBeCloseTo(0.35);
    expect(fake.refreshAxis).toHaveBeenCalled();
  });

  it('goToIndex clamps to the bounds — out-of-range lands on the edge', () => {
    const fake = fakeChart(0.2, 0.3);
    mount(fake);
    component.goToIndex(0); // 0 − 0.15 → clamps to 0
    expect(fake.primaryXAxis.zoomPosition).toBe(0);
    component.goToIndex(50); // past the end → clamps to 1 − fac
    expect(fake.primaryXAxis.zoomPosition).toBeCloseTo(0.7);
  });

  it('goToDate resolves the exact bar date', () => {
    const fake = fakeChart(0, 0.3);
    mount(fake);
    component.goToDate('2026-01-05'); // index 4 → 0.4 − 0.15 = 0.25
    expect(fake.primaryXAxis.zoomPosition).toBeCloseTo(0.25);
  });

  it('goToDate lands a between-bars date on the first later bar', () => {
    const fake = fakeChart(0, 0.3);
    mount(fake);
    // No 2026-01-05T-later dates exist as strings — a weekend-shaped date
    // between 01-03 and 01-04 resolves to the 01-04 bar (index 3).
    component.goToDate('2026-01-03T12:00:00');
    expect(fake.primaryXAxis.zoomPosition).toBeCloseTo(0.15); // 0.3 − 0.15
  });

  it('goToDate clamps off-range dates to the bound bars', () => {
    const fake = fakeChart(0.4, 0.3);
    mount(fake);
    component.goToDate('2020-01-01'); // before all bars → index 0
    expect(fake.primaryXAxis.zoomPosition).toBe(0);
    component.goToDate('2030-01-01'); // after all bars → last bar
    expect(fake.primaryXAxis.zoomPosition).toBeCloseTo(0.7);
  });
});

describe('FlexChartComponent — IV30 overlay binding (#1799)', () => {
  let fixture: ComponentFixture<FlexChartComponent>;
  let component: FlexChartComponent;
  let originalResizeObserver: unknown;

  beforeAll(() => {
    originalResizeObserver = (globalThis as Record<string, unknown>).ResizeObserver;
    (globalThis as Record<string, unknown>).ResizeObserver = class {
      observe = jest.fn();
      disconnect = jest.fn();
      unobserve = jest.fn();
    };
  });

  afterAll(() => {
    (globalThis as Record<string, unknown>).ResizeObserver = originalResizeObserver;
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FlexChartComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(FlexChartComponent);
    component = fixture.componentRef.instance;
  });

  it('the series yAxisName and the adapter-emitted axis name can never drift apart', () => {
    // Template pin (TEST doc): the rendered e-series binds [yAxisName] to
    // component.iv30AxisName; the adapter's chartAxes entry must carry the
    // same name or the series would silently orphan on the price axis.
    fixture.componentRef.setInput('chartData', null);
    fixture.componentRef.setInput('config', { indicators: [] });
    expect(component.iv30AxisName).toBe(IV30_AXIS_NAME);
    const adapter = fixture.debugElement.injector.get(ChartDataAdapter);
    expect(adapter.chartAxes().some((a) => a.name === component.iv30AxisName)).toBe(true);
  });

  it('the earnings-marker series yAxisName and the adapter-emitted hidden axis can never drift apart (#1800)', () => {
    fixture.componentRef.setInput('chartData', null);
    fixture.componentRef.setInput('config', { indicators: [] });
    expect(component.earningsAxisName).toBe(EARNINGS_AXIS_NAME);
    const adapter = fixture.debugElement.injector.get(ChartDataAdapter);
    const ax = adapter.chartAxes().find((a) => a.name === component.earningsAxisName);
    expect(ax).toBeDefined();
    expect(ax!.visible).toBe(false); // anchor only — never chrome
  });

  // QA #1834 — named-axis series bind x to the BAR INDEX, so Syncfusion's
  // default tooltip rendered the raw index ("1651 / 0.05"). renderTooltip
  // re-dates the header from the bound bar and formats text per series.
  describe('tooltipRender for named-axis series (#1800 QA)', () => {
    const tipBars = Array.from({ length: 5 }, (_, i) => ({
      date: `2026-01-0${i + 1}`, x: new Date(2026, 0, i + 1),
      open: 1, high: 2, low: 0.5, close: 1.5, volume: 1,
    }));
    // Real args shape: pointIndex is a POSITION in series.dataSource (not
    // the bar index), args.point is the internal Points object (no datum
    // fields); the datum comes from series.dataSource[pointIndex].
    const argsFor = (name: string, dataSource: Record<string, unknown>[], pointIndex: number) => ({
      series: { name, type: 'Scatter', dataSource },
      point: { index: pointIndex },
      data: { pointIndex, pointY: dataSource[pointIndex].y },
      text: '', headerText: '',
    });

    it('earnings marker → header is the bar date, text is the finished label', () => {
      fixture.componentRef.setInput('chartData', { symbol: 'AAPL', interval: 'D', bars: tipBars });
      fixture.componentRef.setInput('config', { indicators: [] });
      const args = argsFor('Earnings', [{ index: 2, y: 0.05, label: '2026-01-28 · PM · Q4 2025' }], 0);
      component.onTooltipRender(args as never);
      expect(args.text).toBe('2026-01-28 · PM · Q4 2025');
      expect(args.headerText).toBe('Jan 3, 2026'); // the crush bar, not the report date
    });

    it('iv30 line → header is the bar date, text is a formatted percent', () => {
      fixture.componentRef.setInput('chartData', { symbol: 'AAPL', interval: 'D', bars: tipBars });
      fixture.componentRef.setInput('config', { indicators: [] });
      const args = argsFor('IV30', [{ index: 1, y: 0.30 }], 0);
      component.onTooltipRender(args as never);
      expect(args.text).toBe('IV30: 30.0%');
      expect(args.headerText).toBe('Jan 2, 2026');
    });

    it('dataSource position ≠ bar index — a marker mid-array resolves its own bar', () => {
      fixture.componentRef.setInput('chartData', { symbol: 'AAPL', interval: 'D', bars: tipBars });
      fixture.componentRef.setInput('config', { indicators: [] });
      // Two dataSource entries; the second sits on bar 4.
      const args = argsFor('Earnings', [
        { index: 0, y: 0.05, label: 'early' },
        { index: 4, y: 0.05, label: 'late' },
      ], 1);
      component.onTooltipRender(args as never);
      expect(args.text).toBe('late');
      expect(args.headerText).toBe('Jan 5, 2026'); // bars[4], not bars[1]
    });
  });

  // #1799 QA — the named IV axis gets the same visible-window fit the price
  // axis gets: snapYAxisToVisibleRange → computeIvAxisViewport → imperative
  // min/max write on chart.axes[name=iv30YAxis]. Without it the axis
  // auto-ranges the whole dataSource once and never tracks the window.
  const ivBars = Array.from({ length: 10 }, (_, i) => ({
    date: `2026-01-${String(i + 1).padStart(2, '0')}`,
    x: new Date(2026, 0, i + 1),
    open: 1, high: 2, low: 0.5, close: 1.5, volume: 1,
  }));
  const ivCfg = () => ({
    id: 'st-iv30-overlay-default',
    type: StIndicator.IV30_OVERLAY,
    pane: 'overlay' as const,
    seriesType: 'line' as const,
    params: {},
    options: { name: 'IV30' },
    iv30Data: [
      { x: ivBars[0].x, y: 0.9 },  // outside the window — must not stretch the fit
      { x: ivBars[5].x, y: 0.2 },
      { x: ivBars[7].x, y: 0.4 },
    ],
  });
  const fakeWithIvAxis = () => ({
    primaryXAxis: { zoomPosition: 0.5, zoomFactor: 0.3 },
    primaryYAxis: { visibleRange: { min: 0, max: 2, delta: 2 }, rect: { x: 0, y: 0, width: 100, height: 100 } },
    axisCollections: [{ visibleRange: { min: 5, max: 8, delta: 3 }, rect: { x: 0, y: 0, width: 100, height: 0 } }],
    axes: [{ name: IV30_AXIS_NAME } as { name: string; minimum?: number; maximum?: number }],
    series: [],
    refreshAxis: jest.fn(),
    refreshBound: jest.fn(),
  });
  const bindFake = (fake: ReturnType<typeof fakeWithIvAxis>) => {
    const facade = (component as any)['lifecycleFacade'];
    facade['chartSignal'] = () => fake;
    (component as any)['typedChart'] = () => fake;
    return facade;
  };

  it('snapYAxisToVisibleRange writes the windowed IV fit onto the iv30YAxis axis', () => {
    const fake = fakeWithIvAxis();
    fixture.componentRef.setInput('chartData', { symbol: 'TEST', bars: ivBars, interval: 'DAILY' } as any);
    fixture.componentRef.setInput('config', { indicators: [ivCfg()] });
    fixture.detectChanges();
    const facade = bindFake(fake);

    facade.snapYAxisToVisibleRange(5, 8);
    fixture.detectChanges();

    // Window points 0.2–0.4 → 3% pad = 0.006 each side.
    expect(fake.axes[0].minimum).toBeCloseTo(0.194);
    expect(fake.axes[0].maximum).toBeCloseTo(0.406);
  });

  it('clears the IV bounds to auto-range when the window holds no covered points', () => {
    const fake = fakeWithIvAxis();
    fixture.componentRef.setInput('chartData', { symbol: 'TEST', bars: ivBars, interval: 'DAILY' } as any);
    fixture.componentRef.setInput('config', { indicators: [ivCfg()] });
    fixture.detectChanges();
    const facade = bindFake(fake);

    facade.snapYAxisToVisibleRange(5, 8);
    fixture.detectChanges();
    expect(fake.axes[0].minimum).toBeCloseTo(0.194);

    facade.snapYAxisToVisibleRange(8, 9); // no IV points in this window
    fixture.detectChanges();
    expect(fake.axes[0].minimum).toBeUndefined();
    expect(fake.axes[0].maximum).toBeUndefined();
  });
});
