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
import type { SignalHistogramBucket } from '@st/signal-histogram-aggregate';
import type { OhlcBar } from '../../../../core/services/local-bar-read.service';

@Component({ selector: 'ejs-chart', standalone: true, template: '<ng-content />' })
class EjsChartStub {
  @Input() primaryXAxis?: Record<string, unknown>;
  @Input() primaryYAxis?: Record<string, unknown>;
  @Input() axes?: unknown[];
  @Input() tooltip?: Record<string, unknown>;
  @Input() legendSettings?: Record<string, unknown>;
  @Input() zoomSettings?: Record<string, unknown>;
  @Output() pointClick = new EventEmitter<unknown>();
}

@Component({ selector: 'e-series-collection', standalone: true, template: '<ng-content />' })
class ESeriesCollectionStub {}

@Component({ selector: 'e-series', standalone: true, template: '' })
class ESeriesStub {
  @Input() type?: string;
  @Input() name?: string;
  @Input() dataSource?: unknown[];
  @Input() xName?: string;
  @Input() yName?: string;
  @Input() yAxisName?: string;
  @Input() fill?: string;
  @Input() marker?: Record<string, unknown>;
  @Input() width?: number;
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

  const series = (): ESeriesStub[] =>
    fixture.debugElement
      .queryAll(By.directive(ESeriesStub))
      .map((d) => d.componentInstance as ESeriesStub);
  const seriesByName = (name: string): ESeriesStub | undefined =>
    series().find((s) => s.name === name);
  const el = (testid: string): HTMLElement | null =>
    fixture.nativeElement.querySelector(`[data-testid="${testid}"]`);
  const chart = (): EjsChartStub =>
    fixture.debugElement.query(By.directive(EjsChartStub)).componentInstance;

  const create = async (): Promise<void> => {
    await TestBed.configureTestingModule({
      imports: [SignalHistogramComponent],
      providers: [{ provide: SignalHistogramStore, useValue: store }],
    })
      .overrideComponent(SignalHistogramComponent, {
        remove: { imports: [ChartModule] },
        add: { imports: [EjsChartStub, ESeriesCollectionStub, ESeriesStub] },
      })
      .compileComponents();
    fixture = TestBed.createComponent(SignalHistogramComponent);
    component = fixture.componentRef.instance;
    fixture.detectChanges();
  };

  beforeEach(() => {
    store = makeStoreStub();
  });

  it('loads the artifact on mount (Signals-mode entry — deduped by the store)', async () => {
    await create();
    expect(store.ensureLoaded).toHaveBeenCalled();
  });

  it('maps buckets to signed column series: longs +N, shorts −N at the right category', async () => {
    await create();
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
      expect(seriesByName(s)!.type).toBe('Column');
      expect(seriesByName(s)!.xName).toBe('d');
    }
  });

  it('renders a Category x-axis in bucket order with scrolling enabled', async () => {
    await create();
    const x = chart().primaryXAxis!;
    expect(x['valueType']).toBe('Category');
    expect(chart().zoomSettings?.['enableScrollbar']).toBe(true);
  });

  it('preserves bucket order on the axis — the store emits (d,s)-sorted buckets', async () => {
    // The sorting guarantee is the store's aggregation contract; the view
    // must not re-order or re-derive it.
    const shuffled = [BUCKETS[1], BUCKETS[2], BUCKETS[0]];
    store.buckets.set(shuffled);
    store.categories.set(shuffled.map((b) => b.date));
    await create();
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
    const overlay = seriesByName('SPY')!;
    expect(overlay.type).toBe('Line');
    expect(overlay.yAxisName).toBe('overlayYAxis');
    expect(overlay.dataSource).toEqual([
      { d: '2026-08-14', c: 640.5 },
      { d: '2026-08-17', c: 641.25 },
      { d: '2026-08-20', c: 643.0 },
    ]);
  });

  it('omits the overlay series entirely when no overlay dates match', async () => {
    store.overlayByDate.set({ '2026-09-01': 650 });
    await create();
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

  it('wires the filter multi-selects to setFilters with a Set', async () => {
    await create();
    const sel = el('filter-sectors') as HTMLSelectElement;
    const opts = Array.from(sel.options);
    opts.find((o) => o.value === 'TECHNOLOGY')!.selected = true;
    sel.dispatchEvent(new Event('change'));
    expect(store.setFilters).toHaveBeenCalledWith({
      sectors: new Set(['TECHNOLOGY']),
    });
    // an empty selection → empty set → unconstrained
    opts.find((o) => o.value === 'TECHNOLOGY')!.selected = false;
    sel.dispatchEvent(new Event('change'));
    expect(store.setFilters).toHaveBeenLastCalledWith({ sectors: new Set() });
  });

  it('wires the overlay picker to setOverlaySymbol', async () => {
    await create();
    const input = el('overlay-input') as HTMLInputElement;
    input.value = 'QQQ';
    input.dispatchEvent(new Event('change'));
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
