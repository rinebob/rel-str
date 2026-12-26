/**
 * SignalHistogramComponent specs (#1923, TEST-BACKTEST-FE dumb-view level) —
 * the real ejs-chart needs browser SVG APIs jsdom lacks, so ChartModule is
 * swapped for ejs-chart/e-series-collection/e-series stubs and assertions
 * land on the stubbed series inputs + component derived state (config
 * objects, not canvas pixels — per the options-contract-chart precedent).
 */
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import {
  Component,
  EventEmitter,
  Input,
  Output,
  signal,
} from '@angular/core';
import { ChartModule } from '@syncfusion/ej2-angular-charts';

import { SignalHistogramComponent } from './signal-histogram.component';
import {
  SignalHistogramStore,
  type SignalHistogramFilterOptions,
  type SignalHistogramSelectedDetail,
} from '../../stores/signal-histogram.store';
import { MatSelect } from '@angular/material/select';
import type { SignalHistogramBucket } from '@st/signal-histogram-aggregate';
import type { OhlcBar } from '../../../../core/services/local-bar-read.service';

interface FakeAxis {
  name?: string;
  rect?: { x: number; y: number; width: number; height: number };
  visibleRange?: { min: number; max: number };
  minimum?: number;
  maximum?: number;
}
/** Seeded per-spec BEFORE create() — the scrollEnd handler reads
 *  axisCollections[0].visibleRange off the live chart instance. */
let stubAxisCollections: FakeAxis[] = [];

@Component({ selector: 'ejs-chart', standalone: true, template: '<ng-content />' })
class EjsChartStub {
  @Input() primaryXAxis?: Record<string, unknown>;
  @Input() primaryYAxis?: Record<string, unknown>;
  @Input() axes?: unknown[];
  @Input() tooltip?: Record<string, unknown>;
  @Input() legendSettings?: Record<string, unknown>;
  @Input() zoomSettings?: Record<string, unknown>;
  @Input() enableSideBySidePlacement?: boolean;
  @Input() crosshair?: Record<string, unknown>;
  @Output() pointClick = new EventEmitter<unknown>();
  @Output() zoomComplete = new EventEmitter<unknown>();
  @Output() scrollEnd = new EventEmitter<unknown>();
  @Output() chartMouseMove = new EventEmitter<unknown>();
  @Output() chartMouseLeave = new EventEmitter<unknown>();
  /** Real chart's mutable axis registry — index 0 is the x-axis; the
   *  opposed overlay axis is found by name and gets minimum/maximum
   *  written onto it. Captures the spec-seeded array at construction. */
  axisCollections: FakeAxis[] = stubAxisCollections;
  animateSeries?: boolean;
  /** The real chart's mutable series registry — populated imperatively
   *  by the component through clearSeries/addSeries (no e-series children:
   *  the wrapper's length-only collection diff ghosts same-count swaps). */
  series: Record<string, unknown>[] = [];
  clearSeries(): void {
    this.series = [];
  }
  addSeries(models: Record<string, unknown>[]): void {
    this.series.push(...models);
  }
  refresh(): void {}
  refreshAxis(): void {}
  refreshBound(): void {}
  dataBind(): void {}
}

/** A rendered series model as pushed through addSeries. */
interface SeriesLike {
  type?: string;
  name?: string;
  dataSource?: unknown;
  xName?: string;
  yName?: string;
  yAxisName?: string;
  fill?: string;
  stackingGroup?: string;
}

function bucket(
  date: string,
  longs: string[],
  shorts: string[],
): SignalHistogramBucket {
  return { date, longs: longs.length, shorts: shorts.length, longSymbols: longs, shortSymbols: shorts };
}

const BUCKETS: SignalHistogramBucket[] = [
  bucket('2026-08-14', ['AAA', 'BBB'], ['QQQ']),
  bucket('2026-08-17', ['CCC'], ['DDD', 'EEE']),
  bucket('2026-08-20', ['FFF', 'GGG', 'HHH'], []),
];

const FILTER_OPTIONS: SignalHistogramFilterOptions = {
  sectors: ['FINANCIAL SERVICES', 'TECHNOLOGY', 'unclassified'],
  industries: ['Banks', 'Semiconductors', 'unclassified'],
  marketCapTiers: ['LARGE', 'MEGA', 'unclassified'],
  lists: ['PRIMARY', 'SECONDARY'],
  signalTypes: [
    { id: 'D_ST_TREND_RIDER_V1', label: 'Trend Rider V1' },
    { id: 'D_ST_TREND_RIDER_V2', label: 'Trend Rider V2' },
  ],
};

function makeStoreStub() {
  return {
    artifact: signal({ version: 1 }),
    loading: signal(false),
    loadError: signal<string | null>(null),
    filters: signal({}),
    overlaySymbol: signal('SPY'),
    overlayBars: signal<OhlcBar[]>([]),
    overlayLoading: signal(false),
    selectedDate: signal<string | null>(null),
    generatedAt: signal<string | null>('2026-12-10T18:54:13.929Z'),
    filterOptions: signal<SignalHistogramFilterOptions>(FILTER_OPTIONS),
    buckets: signal<SignalHistogramBucket[]>(BUCKETS),
    categories: signal<string[]>(BUCKETS.map((b) => b.date)),
    stacking: signal<{ dim: string; members: string[] } | null>(null),
    segments: signal<{ date: string; member: string; longs: number; shorts: number }[]>([]),
    overlayByDate: signal<Record<string, number>>({}),
    selectedDateDetail: signal<SignalHistogramSelectedDetail | null>(null),
    ensureLoaded: jest.fn(async () => {}),
    setFilters: jest.fn(),
    setOverlaySymbol: jest.fn(),
    selectDate: jest.fn(),
  };
}

type StoreStub = ReturnType<typeof makeStoreStub>;

describe('SignalHistogramComponent', () => {
  let fixture: ComponentFixture<SignalHistogramComponent>;
  let component: SignalHistogramComponent;
  let store: StoreStub;

  const series = (): SeriesLike[] => {
    const c = fixture.debugElement.query(By.directive(EjsChartStub));
    return c ? (c.componentInstance.series as SeriesLike[]) : [];
  };
  const seriesByName = (name: string): SeriesLike | undefined =>
    series().find((s) => s.name === name);
  const el = (testid: string): HTMLElement | null =>
    fixture.nativeElement.querySelector(`[data-testid="${testid}"]`);
  /** The real MatSelect under a testid — selectionChange carries the
   *  picked value(s); jsdom can't drive the overlay panel directly. */
  const matSelectAt = (testid: string): MatSelect =>
    fixture.debugElement.query(By.css(`[data-testid="${testid}"]`))
      .componentInstance as MatSelect;
  const chart = (): EjsChartStub =>
    fixture.debugElement.query(By.directive(EjsChartStub)).componentInstance;

  const create = async (): Promise<void> => {
    await TestBed.configureTestingModule({
      imports: [SignalHistogramComponent],
      providers: [{ provide: SignalHistogramStore, useValue: store }],
    })
      .overrideComponent(SignalHistogramComponent, {
        remove: { imports: [ChartModule] },
        add: { imports: [EjsChartStub] },
      })
      .compileComponents();
    fixture = TestBed.createComponent(SignalHistogramComponent);
    component = fixture.componentRef.instance;
    fixture.detectChanges();
  };

  /** Flush the deferred imperative write — applyViewports pushes series
   *  + axis bounds one macrotask out (past Angular's input push). */
  const flushAxisWrite = () => new Promise<void>((r) => setTimeout(r, 0));

  beforeEach(() => {
    store = makeStoreStub();
    stubAxisCollections = [];
  });

  it('loads the artifact on mount (Signals-mode entry — deduped by the store)', async () => {
    await create();
    expect(store.ensureLoaded).toHaveBeenCalled();
  });

  it('maps buckets to signed column series: longs +N, shorts −N at the right category', async () => {
    await create();
    await flushAxisWrite();
    expect(seriesByName('longs')!.dataSource).toEqual([
      { d: '2026-08-14', n: 2 },
      { d: '2026-08-17', n: 1 },
      { d: '2026-08-20', n: 3 },
    ]);
    expect(seriesByName('shorts')!.dataSource).toEqual([
      { d: '2026-08-14', n: -1 },
      { d: '2026-08-17', n: -2 },
      { d: '2026-08-20', n: 0 },
    ]);
    for (const s of ['longs', 'shorts']) {
      expect(seriesByName(s)!.type).toBe('StackingColumn');
      expect(seriesByName(s)!.stackingGroup).toBe('signals');
      expect(seriesByName(s)!.xName).toBe('d');
    }
  });

  // #2058 — flat series dense-map over the full trading-day axis: a
  // category with no bucket emits an explicit 0 point so the day stays
  // visible on the axis.
  it('zero-fills flat series across the trading-day axis — non-signal categories emit 0', async () => {
    store.categories.set(['2026-08-14', '2026-08-15', '2026-08-17', '2026-08-20']);
    await create();
    await flushAxisWrite();
    expect(seriesByName('longs')!.dataSource).toEqual([
      { d: '2026-08-14', n: 2 },
      { d: '2026-08-15', n: 0 },
      { d: '2026-08-17', n: 1 },
      { d: '2026-08-20', n: 3 },
    ]);
    expect(seriesByName('shorts')!.dataSource).toEqual([
      { d: '2026-08-14', n: -1 },
      { d: '2026-08-15', n: 0 },
      { d: '2026-08-17', n: -2 },
      { d: '2026-08-20', n: 0 },
    ]);
  });

  it('renders a Category x-axis in bucket order with scrolling enabled', async () => {
    await create();
    const x = chart().primaryXAxis!;
    expect(x['valueType']).toBe('Category');
    expect(chart().zoomSettings?.['enableScrollbar']).toBe(true);
  });

  it('hides the zoom toolbar — the scrollbar carries navigation (#2073 QA: EJ2 Zoom toggle disarms on toolbar interaction, #2083)', async () => {
    await create();
    const z = chart().zoomSettings!;
    expect(z['showToolbar']).toBe(false);
    // Selection zoom + pan + scrollbar remain.
    expect(z['enableSelectionZooming']).toBe(true);
    expect(z['enablePan']).toBe(true);
    expect(z['enableScrollbar']).toBe(true);
  });

  it('positions the DOM crosshair + edge labels on chartMouseMove, hides on leave', async () => {
    stubAxisCollections = [
      { rect: { x: 100, y: 0, width: 600, height: 300 }, visibleRange: { min: 0, max: 2 } },
    ];
    await create();
    const c = chart();
    // Live-chart geometry the handler reads off primaryYAxis.
    Object.assign(c.primaryYAxis!, {
      rect: { x: 0, y: 0, width: 50, height: 300 },
      visibleRange: { min: -3, max: 3 },
    });

    c.chartMouseMove.emit({ x: 400, y: 150 });
    // RAF-positioned — flush past jsdom's ~16ms raf polyfill.
    await new Promise<void>((r) => setTimeout(r, 50));

    const v = fixture.nativeElement.querySelector('.crosshair-line-v') as HTMLElement;
    const h = fixture.nativeElement.querySelector('.crosshair-line-h') as HTMLElement;
    const dateEl = fixture.nativeElement.querySelector('.crosshair-date-label') as HTMLElement;
    const countEl = fixture.nativeElement.querySelector('.crosshair-count-label') as HTMLElement;
    // px = 300/600 of span 0..2 → idx 1 → snapped lineX = 100 + 300 = 400.
    expect(v.style.display).toBe('block');
    expect(v.style.left).toBe('400px');
    expect(h.style.display).toBe('block');
    expect(h.style.top).toBe('150px');
    expect(dateEl.style.display).toBe('block');
    expect(dateEl.textContent).toBe('2026-08-17');
    // py = 150/300 of range -3..3 → count = round(3 - 3) = 0.
    expect(countEl.style.display).toBe('block');
    expect(countEl.textContent).toBe('0');
    expect(countEl.style.top).toBe('150px');

    c.chartMouseLeave.emit();
    expect(v.style.display).toBe('none');
    expect(dateEl.style.display).toBe('none');
    expect(countEl.style.display).toBe('none');
  });

  it('pins the shared tooltip upper-left, clear of the axis-label gutter', async () => {
    await create();
    expect(chart().tooltip).toMatchObject({ shared: true, location: { x: 70, y: 8 } });
  });

  it('overlays long/short columns at the same category x (side-by-side placement off)', async () => {
    await create();
    expect(chart().enableSideBySidePlacement).toBe(false);
  });

  it('anchors the initial zoom window at the newest ~90 categories — scrollbar exists at load', async () => {
    const many = Array.from({ length: 300 }, (_, i) => `2026-01-${String((i % 28) + 1).padStart(2, '0')}-${i}`);
    store.categories.set(many);
    await create();
    const x = chart().primaryXAxis!;
    expect(x['zoomFactor']).toBeCloseTo(90 / 300, 5);
    expect(x['zoomPosition']).toBeCloseTo(1 - 90 / 300, 5);
  });

  it('overlay axis is born snapped to the zoom-props window, then follows zoomComplete', async () => {
    store.overlayByDate.set({ '2026-08-14': 100, '2026-08-17': 300, '2026-08-20': 50 });
    await create();
    const c = chart();
    // #1799 refit at load: window covers all 3 categories → closes
    // {100,300,50} → log-space min log10(50) max log10(300), 3% pad of
    // the log spread. Manual log transform (#2073 QA): the axis is a
    // plain Double over log units — native `Logarithmic` ignores the
    // imperative window min/max (flex-chart precedent).
    await flushAxisWrite();
    const lo = Math.log10(50);
    const hi = Math.log10(300);
    const pad = (hi - lo) * 0.03;
    expect((c.axes![0] as { minimum?: number }).minimum).toBeCloseTo(lo - pad);
    expect((c.axes![0] as { maximum?: number }).maximum).toBeCloseTo(hi + pad);
    expect((c.axes![0] as { valueType?: string }).valueType).not.toBe('Logarithmic');
    expect(c.primaryYAxis!['valueType']).not.toBe('Logarithmic');
    // Signals axis refits at load (zoom-props window): max|count| = 3 →
    // symmetric ±3 integer, interval 1 → all ticks whole numbers.
    expect(c.primaryYAxis!['minimum']).toBe(-3);
    expect(c.primaryYAxis!['maximum']).toBe(3);
    expect(c.primaryYAxis!['interval']).toBe(1);

    c.zoomComplete.emit({ currentVisibleRange: { min: 0, max: 1 } });
    fixture.detectChanges();
    await flushAxisWrite();
    const lo01 = Math.log10(100);
    const hi01 = Math.log10(300);
    const pad01 = (hi01 - lo01) * 0.03;
    expect((c.axes![0] as { minimum?: number }).minimum).toBeCloseTo(lo01 - pad01);
    expect((c.axes![0] as { maximum?: number }).maximum).toBeCloseTo(hi01 + pad01);
    // Days 0-1 → max|count| 2 → ±2 integer.
    expect(c.primaryYAxis!['minimum']).toBe(-2);
    expect(c.primaryYAxis!['maximum']).toBe(2);
  });

  it('snaps the overlay axis on scrollbar scrollEnd (single-value window pads)', async () => {
    store.overlayByDate.set({ '2026-08-14': 100, '2026-08-17': 300, '2026-08-20': 50 });
    stubAxisCollections = [
      { visibleRange: { min: 0, max: 0 } },
      // The live internal Axis — config write AND internal write both land.
      { name: 'overlayYAxis', visibleRange: { min: 0, max: 0 } },
    ];
    await create();
    const c = chart();
    c.scrollEnd.emit();
    fixture.detectChanges();
    await flushAxisWrite();
    // Window = only 2026-08-14 (close 100) → flat log range pads by
    // lo*0.03: log10(100) ± 0.06.
    expect((c.axes![0] as { minimum?: number }).minimum).toBeCloseTo(2 - 0.06);
    expect((c.axes![0] as { maximum?: number }).maximum).toBeCloseTo(2 + 0.06);
    // Internal axisCollections entry gets the same bounds + visibleRange.
    expect(c.axisCollections[1].minimum).toBeCloseTo(2 - 0.06);
    expect(c.axisCollections[1].maximum).toBeCloseTo(2 + 0.06);
    expect(c.axisCollections[1].visibleRange!.min).toBeCloseTo(2 - 0.06);
    expect(c.axisCollections[1].visibleRange!.max).toBeCloseTo(2 + 0.06);
    // Day 0: max(|2|,|1|) = 2 → ±2 integer.
    expect(c.primaryYAxis!['minimum']).toBe(-2);
    expect(c.primaryYAxis!['maximum']).toBe(2);
  });

  it('a categories change refits the window from zoom props', async () => {
    store.overlayByDate.set({ '2026-08-14': 100, '2026-08-17': 300, '2026-08-20': 50 });
    await create();
    const c = chart();
    c.zoomComplete.emit({ currentVisibleRange: { min: 0, max: 0 } });
    fixture.detectChanges();
    await flushAxisWrite();
    expect((c.axes![0] as { minimum?: number }).minimum).toBeCloseTo(2 - 0.06);

    store.categories.set(['2026-08-17', '2026-08-20']);
    store.buckets.set(BUCKETS.slice(1));
    fixture.detectChanges();
    await flushAxisWrite();
    // Category-domain change → #1799 refit recomputes over the new
    // domain's zoom-props window: closes {300,50} → log-space pad.
    const loR = Math.log10(50);
    const hiR = Math.log10(300);
    const padR = (hiR - loR) * 0.03;
    expect((c.axes![0] as { minimum?: number }).minimum).toBeCloseTo(loR - padR);
    expect((c.axes![0] as { maximum?: number }).maximum).toBeCloseTo(hiR + padR);
    // Signals axis refits over the new domain: max 3 → ±3 integer.
    expect(c.primaryYAxis!['minimum']).toBe(-3);
    expect(c.primaryYAxis!['maximum']).toBe(3);
  });

  it('renders a StackingColumn pair per filter-group member when stacking is active', async () => {
    store.stacking.set({ dim: 'sectors', members: ['FINANCIAL', 'TECHNOLOGY'] });
    store.segments.set([
      { date: '2026-08-14', member: 'TECHNOLOGY', longs: 2, shorts: 0 },
      { date: '2026-08-14', member: 'FINANCIAL', longs: 0, shorts: 1 },
      { date: '2026-08-17', member: 'TECHNOLOGY', longs: 1, shorts: 1 },
      { date: '2026-08-17', member: 'FINANCIAL', longs: 0, shorts: 1 },
      { date: '2026-08-20', member: 'TECHNOLOGY', longs: 3, shorts: 0 },
    ]);
    await create();
    await flushAxisWrite();

    const cols = series().filter((s) => s.type === 'StackingColumn');
    // 2 members × 2 directions; flat longs/shorts are stacking too.
    expect(cols).toHaveLength(4);
    expect(series().filter((s) => s.type === 'Column')).toHaveLength(0);
    expect(cols.map((s) => [s.name, s.stackingGroup])).toEqual([
      ['FINANCIAL', 'signals'],
      ['FINANCIAL (short)', 'signals'],
      ['TECHNOLOGY', 'signals'],
      ['TECHNOLOGY (short)', 'signals'],
    ]);
    // A member's long/short stacks share its palette hue.
    expect(cols[0].fill).toBe(cols[1].fill);
    expect(cols[2].fill).toBe(cols[3].fill);
    expect(cols[0].fill).not.toBe(cols[2].fill);
    // Shorts stack downward — negative n. Dense emission: every member
    // covers every category (zeros where absent) so EJ2's stack alignment
    // by category stays consistent across all series.
    const finShort = cols[1].dataSource as { d: string; n: number }[];
    expect(finShort).toEqual([
      { d: '2026-08-14', n: -1 },
      { d: '2026-08-17', n: -1 },
      { d: '2026-08-20', n: 0 },
    ]);
    const techLong = cols[2].dataSource as { d: string; n: number }[];
    expect(techLong.map((p) => p.n)).toEqual([2, 1, 3]);
  });

  it('a member keeps its hue across selection changes — hash-assigned, not position-assigned (#2073 QA)', async () => {
    // Solo render: TECHNOLOGY claims its hash slot.
    store.stacking.set({ dim: 'sectors', members: ['TECHNOLOGY'] });
    store.segments.set([
      { date: '2026-08-14', member: 'TECHNOLOGY', longs: 2, shorts: 0 },
    ]);
    await create();
    await flushAxisWrite();
    const soloFill = seriesByName('TECHNOLOGY')!.fill;
    expect(soloFill).toBeTruthy();
    expect(soloFill).not.toBe('#2e7d32'); // member hues ≠ flat LONG_FILL

    // Add a co-member + render again — TECHNOLOGY's hue must not move
    // (these names hash to different slots, so no collision-bump noise).
    store.stacking.set({ dim: 'sectors', members: ['FINANCIAL', 'TECHNOLOGY'] });
    store.segments.set([
      { date: '2026-08-14', member: 'TECHNOLOGY', longs: 2, shorts: 0 },
      { date: '2026-08-14', member: 'FINANCIAL', longs: 0, shorts: 1 },
    ]);
    fixture.detectChanges();
    await flushAxisWrite();
    expect(seriesByName('TECHNOLOGY')!.fill).toBe(soloFill);
    expect(seriesByName('FINANCIAL')!.fill).not.toBe(soloFill);
  });

  it('preserves bucket order on the axis — the store emits (d,s)-sorted buckets', async () => {
    // The sorting guarantee is the store's aggregation contract; the view
    // must not re-order or re-derive it.
    const shuffled = [BUCKETS[1], BUCKETS[2], BUCKETS[0]];
    store.buckets.set(shuffled);
    store.categories.set(shuffled.map((b) => b.date));
    await create();
    await flushAxisWrite();
    expect(
      (seriesByName('longs')!.dataSource as { d: string }[]).map((p) => p.d),
    ).toEqual(['2026-08-17', '2026-08-20', '2026-08-14']);
  });

  it('joins overlay bars onto categories — non-category dates drop', async () => {
    store.overlayByDate.set({
      '2026-08-14': 640.5,
      '2026-08-17': 641.25,
      '2026-08-19': 642.0, // no bucket this date — must not render
      '2026-08-20': 643.0,
    });
    await create();
    await flushAxisWrite();
    const overlay = seriesByName('SPY')!;
    expect(overlay.type).toBe('Line');
    expect(overlay.yAxisName).toBe('overlayYAxis');
    // c is log10-space (manual log axis, #2073 QA); r carries the raw
    // close for the shared tooltip.
    expect(overlay.dataSource).toEqual([
      { d: '2026-08-14', c: Math.log10(640.5), r: 640.5 },
      { d: '2026-08-17', c: Math.log10(641.25), r: 641.25 },
      { d: '2026-08-20', c: Math.log10(643.0), r: 643.0 },
    ]);
  });

  it('omits the overlay series entirely when no overlay dates match', async () => {
    store.overlayByDate.set({ '2026-09-01': 650 });
    await create();
    await flushAxisWrite();
    expect(seriesByName('SPY')).toBeUndefined();
  });

  it('shows the loading state while the artifact fetches', async () => {
    store.loading.set(true);
    await create();
    expect(el('histogram-loading')).not.toBeNull();
    expect(series().length).toBe(0);
  });

  it('renders the instructive error message on load/version failure', async () => {
    store.loading.set(false);
    store.loadError.set(
      'signal-histogram artifact version 999 ≠ contract v1 — regenerate the asset',
    );
    await create();
    expect(el('histogram-error')!.textContent).toContain('regenerate the asset');
    expect(series().length).toBe(0);
  });

  it('renders an empty-state (not a broken chart) when buckets are empty', async () => {
    store.buckets.set([]);
    store.categories.set([]);
    await create();
    expect(el('histogram-empty')).not.toBeNull();
    expect(series().length).toBe(0);
    // controls stay live — filters and overlay picker still render
    expect(el('filter-sectors')).not.toBeNull();
    expect(el('overlay-input')).not.toBeNull();
  });

  // #2058 — an empty filter result keeps the trading-day axis mounted:
  // the chart renders zeroed series with the empty message overlaid,
  // rather than unmounting the chart (and the axis) entirely.
  it('keeps the axis mounted on an empty filter result — zeroed series + empty overlay', async () => {
    store.buckets.set([]);
    await create();
    await flushAxisWrite();
    expect(el('signal-histogram-chart')).not.toBeNull();
    expect(el('histogram-empty-overlay')).not.toBeNull();
    expect(seriesByName('longs')!.dataSource).toEqual([
      { d: '2026-08-14', n: 0 },
      { d: '2026-08-17', n: 0 },
      { d: '2026-08-20', n: 0 },
    ]);
  });

  it('wires the filter multi-selects to setFilters with a Set', async () => {
    await create();
    const sel = matSelectAt('filter-sectors');
    sel.selectionChange.emit({ value: ['TECHNOLOGY'], source: sel });
    expect(store.setFilters).toHaveBeenCalledWith({
      sectors: new Set(['TECHNOLOGY']),
    });
    // an empty selection → empty set → unconstrained
    sel.selectionChange.emit({ value: [], source: sel });
    expect(store.setFilters).toHaveBeenLastCalledWith({ sectors: new Set() });
    // [value] reflects the store's Set back into the picker
    store.filters.set({ sectors: new Set(['FINANCIAL SERVICES']) });
    fixture.detectChanges();
    expect(sel.value).toEqual(['FINANCIAL SERVICES']);
  });

  it('renders the signal-type select with artifact-sourced labels (id values)', async () => {
    await create();
    const sel = matSelectAt('filter-signaltypes');
    expect(sel.options.map((o) => [o.value, o.viewValue])).toEqual([
      ['D_ST_TREND_RIDER_V1', 'Trend Rider V1'],
      ['D_ST_TREND_RIDER_V2', 'Trend Rider V2'],
    ]);
  });

  it('wires the signal-type select to setFilters — ids into a Set, empty clears', async () => {
    await create();
    const sel = matSelectAt('filter-signaltypes');
    sel.selectionChange.emit({ value: ['D_ST_TREND_RIDER_V1'], source: sel });
    expect(store.setFilters).toHaveBeenCalledWith({
      signalTypes: new Set(['D_ST_TREND_RIDER_V1']),
    });
    sel.selectionChange.emit({ value: [], source: sel });
    expect(store.setFilters).toHaveBeenLastCalledWith({ signalTypes: new Set() });
    // [value] reflects the store's Set back into the picker
    store.filters.set({ signalTypes: new Set(['D_ST_TREND_RIDER_V2']) });
    fixture.detectChanges();
    expect(sel.value).toEqual(['D_ST_TREND_RIDER_V2']);
  });

  it('wires the overlay picker to setOverlaySymbol', async () => {
    await create();
    const sel = matSelectAt('overlay-input');
    expect(sel.value).toBe('SPY');
    sel.selectionChange.emit({ value: 'QQQ', source: sel });
    expect(store.setOverlaySymbol).toHaveBeenCalledWith('QQQ');
  });

  it('click → selectDate; re-click the same date clears', async () => {
    await create();
    chart().pointClick.emit({ point: { x: '2026-08-17' } });
    expect(store.selectDate).toHaveBeenCalledWith('2026-08-17');
    store.selectedDate.set('2026-08-17');
    fixture.detectChanges();
    chart().pointClick.emit({ point: { x: '2026-08-17' } });
    expect(store.selectDate).toHaveBeenLastCalledWith(null);
  });

  it('drill-down panel lists contributing symbols; clear button deselects', async () => {
    store.selectedDateDetail.set({
      date: '2026-08-17',
      longSymbols: ['CCC'],
      shortSymbols: ['DDD', 'EEE'],
    });
    store.selectedDate.set('2026-08-17');
    await create();
    expect(el('drilldown-panel')).not.toBeNull();
    expect(el('drilldown-longs')!.textContent).toContain('CCC');
    expect(el('drilldown-shorts')!.textContent).toContain('EEE');
    (el('drilldown-clear') as HTMLButtonElement).click();
    expect(store.selectDate).toHaveBeenCalledWith(null);
  });

  it('displays generatedAt so a stale asset is visible', async () => {
    await create();
    expect(el('generated-at')!.textContent).toContain('2026-12-10');
  });
});
