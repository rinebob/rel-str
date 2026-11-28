/**
 * Unit tests for SymbolReviewComponent — picker renders queue rows with
 * the new-signal dot, row clicks call selectSymbol, the empty states gate
 * on queue/selection/open, and the page derives detector candidates from
 * the shared indicator response and pushes them into the store (#1759).
 */

import { TestBed, ComponentFixture } from '@angular/core/testing';
import { Component, EventEmitter, Input, Output, signal } from '@angular/core';
import { By } from '@angular/platform-browser';

import { SymbolReviewComponent } from './symbol-review.component';
import { SignalReviewStore } from '../../stores/signal-review.store';
import { ChartStore } from '../../stores/chart.store';
import { IndicatorSeriesStore } from '../../stores/indicator-series.store';
import { SignalDetailComponent } from '../../components/signal-detail/signal-detail.component';
import type { SymbolListDef } from '../../common/symbol-list-defs';
import type {
  SignalReviewComputedOccurrence,
  SignalReviewQueueRow,
} from '@paper-trading/contracts';
import type { DotMarker, SymbolIndicatorSeriesResponse } from '../../common/indicator.types';
import type { SignalReviewCandidate } from '../../stores/signal-review.store';

/** Decorator-based mock (AGENTS.md — signal input()/output() breaks
 *  jest-preset-angular mock hoisting). Declares the inputs the page
 *  binds plus the nav/list members the real component requires. */
@Component({ selector: 'app-signal-detail', standalone: true, template: '' })
class MockSignalDetailComponent {
  @Input() manualSymbol: string | null = null;
  @Input() listCatalog: SymbolListDef[] = [];
  @Input() symbolIndex = -1;
  @Input() symbolCount = 0;
  @Input() showToolbar = true;
  @Output() toggleList = new EventEmitter<unknown>();
  @Output() prevSymbol = new EventEmitter<void>();
  @Output() nextSymbol = new EventEmitter<void>();
}

interface OpenStub {
  symbol: string;
  previousOpenedAt: string | null;
  openedAt: string;
  claims: Record<string, unknown>;
}

const occ = (over: Partial<SignalReviewComputedOccurrence> = {}): SignalReviewComputedOccurrence => ({
  occurrenceId: 'AAPL_2026-11-14_D_ST_TREND_RIDER_V2_LONG',
  symbol: 'AAPL',
  signalType: 'D_ST_TREND_RIDER_V2_LONG',
  signalBarDate: '2026-11-14',
  direction: 'long',
  version: 'V2',
  suppressed: false,
  mintable: true,
  checked: false,
  ...over,
});

const marker = (over: Partial<DotMarker> = {}): DotMarker => ({
  d: '2026-11-14',
  index: 10,
  direction: 'long',
  y: 350,
  version: 'V2',
  signalType: 'D_ST_TREND_RIDER_V2_LONG',
  ibs: 0.4,
  ...over,
});

const resp = (symbol: string, dotMarkers: NonNullable<SymbolIndicatorSeriesResponse['intervals']['daily']>['dotMarkers']): SymbolIndicatorSeriesResponse => ({
  symbol,
  marketDate: '2026-11-25',
  computedAt: '2026-11-25T00:00:00Z',
  intervals: { daily: { indicators: {}, signals: {}, dotMarkers } },
});

const row = (over: Partial<SignalReviewQueueRow> & { hasNewSignal?: boolean } = {}) => {
  const { hasNewSignal = false, ...rest } = over;
  return {
    symbol: 'AAPL',
    lastDailySignalDate: '2026-11-14',
    hasNewSignal,
    ...rest,
  };
};

const openOf = (symbol: string): OpenStub => ({
  symbol,
  previousOpenedAt: null,
  openedAt: '2026-11-17T15:00:00.000Z',
  claims: {},
});

describe('SymbolReviewComponent', () => {
  let fixture: ComponentFixture<SymbolReviewComponent>;
  let queueRows: ReturnType<typeof signal<SignalReviewQueueRow[]>>;
  let pickerRows: ReturnType<typeof signal<ReturnType<typeof row>[]>>;
  let selectedSymbol: ReturnType<typeof signal<string | null>>;
  let open: ReturnType<typeof signal<OpenStub | null>>;
  let openLoading: ReturnType<typeof signal<boolean>>;
  let openError: ReturnType<typeof signal<string | null>>;
  let occurrences: ReturnType<typeof signal<SignalReviewComputedOccurrence[]>>;
  let queueLoading: ReturnType<typeof signal<boolean>>;
  let queueError: ReturnType<typeof signal<string | null>>;
  let dividerIndex: ReturnType<typeof signal<number>>;
  let togglePending: ReturnType<typeof signal<Record<string, true>>>;
  let rowErrors: ReturnType<typeof signal<Record<string, string>>>;
  let symbolDataVersion: ReturnType<typeof signal<string | null>>;
  let indicatorResponse: ReturnType<typeof signal<SymbolIndicatorSeriesResponse | undefined>>;
  let indicatorLoading: ReturnType<typeof signal<boolean>>;
  let store: Record<string, unknown>;

  async function setup(): Promise<void> {
    store = {
      queueRows,
      pickerRows,
      selectedSymbol,
      open,
      openLoading,
      openError,
      occurrences,
      queueLoading,
      queueError,
      dividerIndex,
      togglePending,
      rowErrors,
      loadQueue: jest.fn(),
      selectSymbol: jest.fn(),
      toggle: jest.fn(),
      setCandidates: jest.fn(),
    };
    await TestBed.configureTestingModule({
      imports: [SymbolReviewComponent],
      providers: [
        { provide: SignalReviewStore, useValue: store },
        { provide: ChartStore, useValue: { symbolDataVersion } },
        {
          provide: IndicatorSeriesStore,
          useValue: {
            responseFor: () => () => indicatorResponse(),
            loadingFor: () => () => indicatorLoading(),
          },
        },
      ],
    })
      .overrideComponent(SymbolReviewComponent, {
        remove: { imports: [SignalDetailComponent] },
        add: { imports: [MockSignalDetailComponent] },
      })
      .compileComponents();
    fixture = TestBed.createComponent(SymbolReviewComponent);
  }

  beforeEach(() => {
    queueRows = signal<SignalReviewQueueRow[]>([]);
    pickerRows = signal<ReturnType<typeof row>[]>([]);
    selectedSymbol = signal<string | null>(null);
    open = signal<OpenStub | null>(null);
    openLoading = signal(false);
    openError = signal<string | null>(null);
    occurrences = signal<SignalReviewComputedOccurrence[]>([]);
    queueLoading = signal(false);
    queueError = signal<string | null>(null);
    dividerIndex = signal(0);
    togglePending = signal<Record<string, true>>({});
    rowErrors = signal<Record<string, string>>({});
    symbolDataVersion = signal<string | null>(null);
    indicatorResponse = signal<SymbolIndicatorSeriesResponse | undefined>(undefined);
    indicatorLoading = signal(false);
  });

  const detail = () =>
    fixture.debugElement.query(By.directive(MockSignalDetailComponent))
      ?.componentInstance as MockSignalDetailComponent | undefined;

  it('loads the queue on init', async () => {
    await setup();
    fixture.detectChanges();
    expect(store.loadQueue).toHaveBeenCalled();
  });

  it('re-opens a retained selection on init — re-fetch re-stamps the ledger', async () => {
    selectedSymbol.set('MSFT');
    await setup();
    fixture.detectChanges();
    expect(store.selectSymbol).toHaveBeenCalledWith('MSFT');
  });

  it('renders a row per queue symbol with the new-signal dot when flagged', async () => {
    pickerRows.set([
      row({ symbol: 'AAPL', hasNewSignal: true }),
      row({ symbol: 'MSFT', hasNewSignal: false }),
    ]);
    queueRows.set([{ symbol: 'AAPL' }, { symbol: 'MSFT' }]);
    await setup();
    fixture.detectChanges();

    const rows = fixture.debugElement.queryAll(By.css('.symbol-row'));
    expect(rows).toHaveLength(2);
    expect(rows[0].nativeElement.textContent).toContain('AAPL');
    expect(rows[0].query(By.css('.new-dot'))).toBeTruthy();
    expect(rows[1].query(By.css('.new-dot'))).toBeNull();
  });

  it('calls selectSymbol when a row is clicked', async () => {
    pickerRows.set([row({ symbol: 'MSFT' })]);
    queueRows.set([{ symbol: 'MSFT' }]);
    await setup();
    fixture.detectChanges();
    fixture.debugElement.query(By.css('.symbol-row')).nativeElement.click();
    expect(store.selectSymbol).toHaveBeenCalledWith('MSFT');
  });

  it('shows the empty-queue state when there are no rows', async () => {
    await setup();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No symbols with un-groomed signals');
  });

  it('shows the queue error, not the empty state, when the first load fails', async () => {
    queueError.set('queue blew up');
    await setup();
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Could not load the symbol queue');
    expect(text).not.toContain('No symbols with un-groomed signals');
  });

  it('shows the select-a-symbol empty state when nothing is selected', async () => {
    queueRows.set([{ symbol: 'AAPL' }]);
    pickerRows.set([row()]);
    await setup();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Select a symbol');
  });

  it('shows the loading state while the open or the indicator payload is in flight', async () => {
    selectedSymbol.set('AAPL');
    openLoading.set(true);
    await setup();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Loading AAPL');

    openLoading.set(false);
    open.set(openOf('AAPL'));
    symbolDataVersion.set('v1');
    indicatorLoading.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Loading AAPL');
  });

  it('shows the empty-symbol state when no candidates derive', async () => {
    selectedSymbol.set('AAPL');
    open.set(openOf('AAPL'));
    occurrences.set([]);
    await setup();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No detected signals for AAPL');
  });

  it('never renders a kept open record under a different selection', async () => {
    selectedSymbol.set('MSFT');
    open.set(openOf('AAPL')); // kept record keyed to another symbol
    occurrences.set([occ()]);
    await setup();
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Could not load MSFT');
    expect(fixture.debugElement.queryAll(By.css('.occ-row'))).toHaveLength(0);
  });

  it('renders the occurrence list and forwards toggles to the store', async () => {
    selectedSymbol.set('AAPL');
    open.set(openOf('AAPL'));
    occurrences.set([occ({ occurrenceId: 'o-0' }), occ({ occurrenceId: 'o-1' })]);
    dividerIndex.set(1);
    await setup();
    fixture.detectChanges();

    const rows = fixture.debugElement.queryAll(By.css('.occ-row'));
    expect(rows).toHaveLength(2);
    expect(fixture.debugElement.queryAll(By.css('.visit-divider'))).toHaveLength(1);

    const box = rows[0].query(By.css('input[type=checkbox]')).nativeElement as HTMLInputElement;
    box.click();
    expect(store.toggle).toHaveBeenCalledWith('o-0');
  });

  it('shows the open error banner', async () => {
    selectedSymbol.set('AAPL');
    openError.set('open blew up');
    await setup();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('open blew up');
  });

  // ── Chart mount + candidates derivation (#1759) ──────────────────────
  // The detail column mounts chart-view's signal-detail stack once a
  // symbol is selected; the list's rows derive from the same dotMarkers
  // payload the chart draws — pushed into the store per selection.

  it('does not mount the chart stack until a symbol is selected', async () => {
    await setup();
    fixture.detectChanges();
    expect(detail()).toBeUndefined();
  });

  it('mounts the chart stack bound to the selected symbol, toolbar suppressed', async () => {
    selectedSymbol.set('AAPL');
    open.set(openOf('AAPL'));
    await setup();
    fixture.detectChanges();

    const d = detail();
    expect(d).toBeTruthy();
    expect(d!.manualSymbol).toBe('AAPL');
    expect(d!.showToolbar).toBe(false);
  });

  it('pushes derived candidates into the store keyed to the selection', async () => {
    selectedSymbol.set('AAPL');
    symbolDataVersion.set('v1');
    indicatorResponse.set(resp('AAPL', {
      zoneV2: { emitted: [marker()], suppressed: [] },
    }));
    await setup();
    fixture.detectChanges();

    const calls = (store.setCandidates as jest.Mock).mock.calls;
    const last = calls[calls.length - 1] as [string, SignalReviewCandidate[]];
    expect(last[0]).toBe('AAPL');
    expect(last[1]).toHaveLength(1);
    expect(last[1][0]).toMatchObject({
      occurrenceId: 'AAPL_2026-11-14_D_ST_TREND_RIDER_V2_LONG',
      symbol: 'AAPL',
      signalBarDate: '2026-11-14',
      version: 'V2',
      suppressed: false,
      mintable: true,
    });
  });

  it('a response keyed to another symbol contributes nothing', async () => {
    selectedSymbol.set('MSFT');
    symbolDataVersion.set('v1');
    indicatorResponse.set(resp('AAPL', {
      zoneV1: { emitted: [marker()], suppressed: [] },
    }));
    await setup();
    fixture.detectChanges();

    const calls = (store.setCandidates as jest.Mock).mock.calls;
    const last = calls[calls.length - 1] as [string, SignalReviewCandidate[]];
    expect(last[0]).toBe('MSFT');
    expect(last[1]).toEqual([]);
  });

  it('the suppressed opt-in re-pushes candidates including the suppressed set', async () => {
    selectedSymbol.set('AAPL');
    symbolDataVersion.set('v1');
    open.set(openOf('AAPL'));
    occurrences.set([occ()]);
    indicatorResponse.set(resp('AAPL', {
      zoneV1: {
        emitted: [marker({ signalType: 'D_ST_TREND_RIDER_V1_LONG', version: 'V1' })],
        suppressed: [marker({ signalType: 'D_ST_TREND_RIDER_V1_SHORT', version: 'V1', direction: 'short' })],
      },
    }));
    await setup();
    fixture.detectChanges();

    let rows = (store.setCandidates as jest.Mock).mock.calls.at(-1)![1] as SignalReviewCandidate[];
    expect(rows).toHaveLength(1); // emitted only

    const toggle = fixture.debugElement.query(By.css('.suppressed-toggle input')).nativeElement as HTMLInputElement;
    toggle.click();
    fixture.detectChanges();

    rows = (store.setCandidates as jest.Mock).mock.calls.at(-1)![1] as SignalReviewCandidate[];
    expect(rows).toHaveLength(2);
    expect(rows.filter((r) => r.suppressed)).toHaveLength(1);
  });
});
