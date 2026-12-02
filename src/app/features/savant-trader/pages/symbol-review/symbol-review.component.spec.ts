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
import { ChartToolbarComponent } from '../../components/chart-toolbar/chart-toolbar.component';
import { ChartToolbarStateService } from '../../services/chart-toolbar-state.service';
import type { SymbolListDef } from '../../common/symbol-list-defs';
import type {
  SignalReviewComputedOccurrence,
  SignalReviewQueueRow,
} from '@paper-trading/contracts';
import type { DotMarker, SymbolIndicatorSeriesResponse } from '../../common/indicator.types';
import type { SignalReviewCandidate, SignalReviewRow } from '../../stores/signal-review.store';
import type { FlexChartBarSnap, FlexChartDotClick } from '../../../shared/components/flex-chart/flex-chart.types';
import { stSignalOccurrenceId } from '@st/ids';
import { BarsInterval } from '../../../../core/models/partner.types';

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
  @Input() dotHover = false;
  @Input() snapToBar = false;
  @Input() pager = false;
  @Input() dotDispositions: ReadonlyMap<string, 'accepted' | 'rejected'> | null = null;
  @Input() highlightBarDate: string | null = null;
  @Output() barSnap = new EventEmitter<FlexChartBarSnap | null>();
  @Output() dotClick = new EventEmitter<FlexChartDotClick>();
  // #1805 nav methods — the page calls these via viewChild.
  navigateToBarDate = jest.fn();
  goToActiveChartDate = jest.fn();
  // #1805 QA — the band pager forwards through these.
  pagingState = jest.fn(() => ({ canBack: true, canForward: true }));
  pageActive = jest.fn();
  jumpToActive = jest.fn();
}

/** Mock for the page-level toolbar strip (#1751 QA) — the page binds the
 *  page-scoped ChartToolbarStateService directly; specs assert the
 *  bindings, not the chrome. */
@Component({ selector: 'app-chart-toolbar', standalone: true, template: '' })
class MockChartToolbarComponent {
  @Input() selectedInterval: unknown;
  @Input() selectedRange: unknown;
  @Input() showZoomToolbar = false;
  @Input() activeChartInterval: unknown;
  @Input() layout: unknown;
  @Input() fullscreen = false;
  @Input() logScale = true;
  @Input() indicatorOptions: unknown;
  @Input() selectedIndicatorIds: unknown;
  @Input() zoneVisibility: unknown;
  @Input() symbolIndex = -1;
  @Input() symbolCount = 0;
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

const occ = (over: Partial<SignalReviewRow> = {}): SignalReviewRow => ({
  occurrenceId: 'AAPL_2026-11-14_D_ST_TREND_RIDER_V2_LONG',
  symbol: 'AAPL',
  signalType: 'D_ST_TREND_RIDER_V2_LONG',
  signalBarDate: '2026-11-14',
  direction: 'long',
  version: 'V2',
  suppressed: false,
  mintable: true,
  checked: false,
  rejected: false,
  // Mirror the join's derivation — checked wins, then rejected, else
  // undecided — unless the override pins one directly.
  disposition: over.checked ? 'accepted' : over.rejected ? 'rejected' : 'undecided',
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
  let visiblePickerRows: ReturnType<typeof signal<ReturnType<typeof row>[]>>;
  let pickerCollapsed: ReturnType<typeof signal<boolean>>;
  let pickerFilter: ReturnType<typeof signal<string>>;
  let pickerSort: ReturnType<typeof signal<'alpha' | 'newest'>>;
  let newSignalCount: ReturnType<typeof signal<number>>;
  let selectedSymbol: ReturnType<typeof signal<string | null>>;
  let open: ReturnType<typeof signal<OpenStub | null>>;
  let openLoading: ReturnType<typeof signal<boolean>>;
  let openError: ReturnType<typeof signal<string | null>>;
  let occurrences: ReturnType<typeof signal<SignalReviewRow[]>>;
  let queueLoading: ReturnType<typeof signal<boolean>>;
  let queueError: ReturnType<typeof signal<string | null>>;
  let dividerIndex: ReturnType<typeof signal<number>>;
  let togglePending: ReturnType<typeof signal<Record<string, true>>>;
  let rejectPending: ReturnType<typeof signal<Record<string, true>>>;
  let rowErrors: ReturnType<typeof signal<Record<string, string>>>;
  let occurrenceFilter: ReturnType<typeof signal<'all' | 'accepted' | 'rejected' | 'undecided'>>;
  let visibleOccurrences: ReturnType<typeof signal<SignalReviewRow[]>>;
  let occurrenceHiddenCount: ReturnType<typeof signal<number>>;
  let symbolDataVersion: ReturnType<typeof signal<string | null>>;
  let indicatorResponse: ReturnType<typeof signal<SymbolIndicatorSeriesResponse | undefined>>;
  let indicatorLoading: ReturnType<typeof signal<boolean>>;
  let store: Record<string, unknown>;

  async function setup(): Promise<void> {
    store = {
      queueRows,
      pickerRows,
      visiblePickerRows,
      pickerCollapsed,
      pickerFilter,
      pickerSort,
      newSignalCount,
      selectedSymbol,
      open,
      openLoading,
      openError,
      occurrences,
      queueLoading,
      queueError,
      dividerIndex,
      togglePending,
      rejectPending,
      rowErrors,
      occurrenceFilter,
      visibleOccurrences,
      occurrenceHiddenCount,
      loadQueue: jest.fn(),
      selectSymbol: jest.fn(),
      toggle: jest.fn(),
      toggleReject: jest.fn(),
      setOccurrenceFilter: jest.fn(),
      showAllOccurrences: jest.fn(),
      setCandidates: jest.fn(),
      togglePickerCollapsed: jest.fn(),
      setPickerFilter: jest.fn(),
      setPickerSort: jest.fn(),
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
        remove: { imports: [SignalDetailComponent, ChartToolbarComponent] },
        add: { imports: [MockSignalDetailComponent, MockChartToolbarComponent] },
      })
      .compileComponents();
    fixture = TestBed.createComponent(SymbolReviewComponent);
  }

  beforeEach(() => {
    queueRows = signal<SignalReviewQueueRow[]>([]);
    pickerRows = signal<ReturnType<typeof row>[]>([]);
    // Stubbed independently (not a computed mirror) so specs can prove the
    // template binds visiblePickerRows rather than raw pickerRows.
    visiblePickerRows = signal<ReturnType<typeof row>[]>([]);
    pickerCollapsed = signal(false);
    pickerFilter = signal('');
    pickerSort = signal<'alpha' | 'newest'>('newest');
    newSignalCount = signal(0);
    selectedSymbol = signal<string | null>(null);
    open = signal<OpenStub | null>(null);
    openLoading = signal(false);
    openError = signal<string | null>(null);
    occurrences = signal<SignalReviewRow[]>([]);
    queueLoading = signal(false);
    queueError = signal<string | null>(null);
    dividerIndex = signal(0);
    togglePending = signal<Record<string, true>>({});
    rejectPending = signal<Record<string, true>>({});
    rowErrors = signal<Record<string, string>>({});
    occurrenceFilter = signal<'all' | 'accepted' | 'rejected' | 'undecided'>('undecided');
    // Stubbed independently (not the store's computed) so specs can prove
    // the template binds visibleOccurrences rather than raw occurrences.
    visibleOccurrences = signal<SignalReviewRow[]>([]);
    occurrenceHiddenCount = signal(0);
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
    visiblePickerRows.set([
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
    visiblePickerRows.set([row({ symbol: 'MSFT' })]);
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
    visibleOccurrences.set([]);
    occurrences.set([]);
    await setup();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No detected signals for AAPL');
  });

  it('never renders a kept open record under a different selection', async () => {
    selectedSymbol.set('MSFT');
    open.set(openOf('AAPL')); // kept record keyed to another symbol
    visibleOccurrences.set([occ()]);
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
    visibleOccurrences.set([occ({ occurrenceId: 'o-0' }), occ({ occurrenceId: 'o-1' })]);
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

  it('mounts the chart stack in its empty state when nothing is selected', async () => {
    await setup();
    fixture.detectChanges();
    // The stack always mounts — signal-detail renders its own
    // "Enter a symbol" empty state on a null manualSymbol.
    expect(detail()!.manualSymbol).toBeNull();
  });

  it('mounts the chart stack bound to the selected symbol, inner toolbar off', async () => {
    selectedSymbol.set('AAPL');
    open.set(openOf('AAPL'));
    await setup();
    fixture.detectChanges();

    const d = detail();
    expect(d).toBeTruthy();
    expect(d!.manualSymbol).toBe('AAPL');
    // The pane's page-level app-chart-toolbar drives the charts — the
    // embedded stack's own toolbar stays suppressed (chart-view pattern).
    expect(d!.showToolbar).toBe(false);
    expect(d!.dotHover).toBe(true);
    expect(d!.snapToBar).toBe(true);
  });

  // #1761 — the detail's barSnap feed maps the snapped bar's date onto
  // occurrence rows; every occurrence on the bar flags .bar-hit.
  it('flags occurrence rows on the snapped bar and clears on null', async () => {
    selectedSymbol.set('AAPL');
    open.set(openOf('AAPL'));
    visibleOccurrences.set([
      occ({ occurrenceId: 'o-0', signalBarDate: '2026-11-14' }),
      occ({ occurrenceId: 'o-1', signalBarDate: '2026-11-14' }),
      occ({ occurrenceId: 'o-2', signalBarDate: '2026-11-10' }),
    ]);
    occurrences.set([
      occ({ occurrenceId: 'o-0', signalBarDate: '2026-11-14' }),
      occ({ occurrenceId: 'o-1', signalBarDate: '2026-11-14' }),
      occ({ occurrenceId: 'o-2', signalBarDate: '2026-11-10' }),
    ]);
    dividerIndex.set(3);
    await setup();
    fixture.detectChanges();

    detail()!.barSnap.emit({ index: 5, date: '2026-11-14', interval: BarsInterval.DAILY });
    fixture.detectChanges();

    const hits = fixture.debugElement.queryAll(By.css('.occ-row.bar-hit'));
    expect(hits).toHaveLength(2);
    expect(fixture.debugElement.queryAll(By.css('.occ-row'))[2]
      .nativeElement.classList.contains('bar-hit')).toBe(false);

    detail()!.barSnap.emit(null);
    fixture.detectChanges();
    expect(fixture.debugElement.queryAll(By.css('.occ-row.bar-hit'))).toHaveLength(0);
  });

  it('ignores non-daily snaps — the list is daily-grain', async () => {
    selectedSymbol.set('AAPL');
    open.set(openOf('AAPL'));
    visibleOccurrences.set([occ({ signalBarDate: '2026-11-14' })]);
    occurrences.set([occ({ signalBarDate: '2026-11-14' })]);
    dividerIndex.set(1);
    await setup();
    fixture.detectChanges();

    // A weekly bar's anchor date coinciding with a signal date must not
    // flag a row the cursor isn't meaningfully on.
    detail()!.barSnap.emit({ index: 5, date: '2026-11-14', interval: BarsInterval.WEEKLY });
    fixture.detectChanges();
    expect(fixture.debugElement.queryAll(By.css('.occ-row.bar-hit'))).toHaveLength(0);
  });

  // #1802 — a clicked zone dot carries {d, signalType} on its datum; the
  // page re-derives the occurrence id (stSignalOccurrenceId layout) and
  // goes through the confirmed store.toggle path. The mintable decision
  // lives in the store's guard — suppressed/ghost dots resolve to
  // non-mintable or absent rows and no-op there.
  it('toggles the occurrence a daily zone-dot click resolves to (#1802)', async () => {
    selectedSymbol.set('AAPL');
    open.set(openOf('AAPL'));
    visibleOccurrences.set([occ()]);
    occurrences.set([occ()]);
    await setup();
    fixture.detectChanges();

    detail()!.dotClick.emit({
      seriesIndex: 2,
      pointIndex: 4,
      datum: { d: '2026-11-14', signalType: 'D_ST_TREND_RIDER_V2_LONG' },
      interval: BarsInterval.DAILY, shiftKey: false,
    });

    expect(store.toggle).toHaveBeenCalledWith(
      stSignalOccurrenceId('AAPL', '2026-11-14', 'D_ST_TREND_RIDER_V2_LONG'),
    );
    // The detail's overlay pager stays off — the controls moved to the
    // page-top band (#1805 QA).
    expect(detail()!.pager).toBe(false);
  });

  it('no-ops when the clicked dot joins no rendered row — suppressed hidden (#1802)', async () => {
    selectedSymbol.set('AAPL');
    open.set(openOf('AAPL'));
    visibleOccurrences.set([occ()]); // emitted row only — the suppressed dot's row isn't listed
    occurrences.set([occ()]);
    await setup();
    fixture.detectChanges();

    detail()!.dotClick.emit({
      seriesIndex: 2,
      pointIndex: 9,
      datum: { d: '2026-11-10', signalType: 'D_ST_TREND_RIDER_V1_SHORT' },
      interval: BarsInterval.DAILY, shiftKey: false,
    });
    expect(store.toggle).not.toHaveBeenCalled();
  });

  it('ignores non-daily dot clicks — the list is daily-grain (#1802)', async () => {
    selectedSymbol.set('AAPL');
    open.set(openOf('AAPL'));
    visibleOccurrences.set([occ()]);
    occurrences.set([occ()]);
    await setup();
    fixture.detectChanges();

    detail()!.dotClick.emit({
      seriesIndex: 2,
      pointIndex: 4,
      datum: { d: '2026-11-14', signalType: 'D_ST_TREND_RIDER_V2_LONG' },
      interval: BarsInterval.WEEKLY, shiftKey: false,
    });
    expect(store.toggle).not.toHaveBeenCalled();
  });

  it('ignores dots without occurrence identity — trigger bands, HTF windows (#1802)', async () => {
    selectedSymbol.set('AAPL');
    open.set(openOf('AAPL'));
    visibleOccurrences.set([occ()]);
    occurrences.set([occ()]);
    await setup();
    fixture.detectChanges();

    detail()!.dotClick.emit({ seriesIndex: 0, pointIndex: 1, datum: { x: new Date(), y: 1 }, interval: BarsInterval.DAILY, shiftKey: false });
    detail()!.dotClick.emit({ seriesIndex: 0, pointIndex: 1, datum: undefined, interval: BarsInterval.DAILY, shiftKey: false });
    expect(store.toggle).not.toHaveBeenCalled();
  });

  it('renders the page-level toolbar strip bound to the page toolbar state', async () => {
    await setup();
    fixture.detectChanges();

    const tb = fixture.debugElement.query(By.directive(MockChartToolbarComponent))
      ?.componentInstance as MockChartToolbarComponent | undefined;
    expect(tb).toBeTruthy();
    // The service instance the page binds is the same one the embedded
    // signal-detail injects (page-scoped provider).
    const state = fixture.debugElement.injector.get(ChartToolbarStateService);
    expect(tb!.selectedInterval).toBe(state.selectedInterval());
    expect(tb!.logScale).toBe(state.logScale());
    expect(tb!.zoneVisibility).toBe(state.zoneMarkerVisibility());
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
    visibleOccurrences.set([occ()]);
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

  it('lists visiblePickerRows, not raw pickerRows', async () => {
    // Divergent seeding proves the binding — the rendered set follows the
    // filtered view, not the source rows.
    pickerRows.set([row({ symbol: 'AAPL' }), row({ symbol: 'MSFT' })]);
    visiblePickerRows.set([row({ symbol: 'AAPL' })]);
    queueRows.set([{ symbol: 'AAPL' }, { symbol: 'MSFT' }]);
    await setup();
    fixture.detectChanges();

    const rows = fixture.debugElement.queryAll(By.css('.symbol-row'));
    expect(rows).toHaveLength(1);
    expect(rows[0].nativeElement.textContent).toContain('AAPL');
  });

  it('shows the no-match placeholder when the filter empties the visible set', async () => {
    pickerRows.set([row({ symbol: 'AAPL' })]);
    visiblePickerRows.set([]);
    queueRows.set([{ symbol: 'AAPL' }]);
    await setup();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('No symbols match the filter');
  });

  it('collapse button folds the picker away; expand restores from the pane header', async () => {
    selectedSymbol.set('AAPL');
    pickerRows.set([row({ symbol: 'AAPL' })]);
    visiblePickerRows.set([row({ symbol: 'AAPL' })]);
    queueRows.set([{ symbol: 'AAPL' }]);
    await setup();
    fixture.detectChanges();

    fixture.debugElement.query(By.css('.picker-collapse')).nativeElement.click();
    expect(store.togglePickerCollapsed).toHaveBeenCalled();

    pickerCollapsed.set(true);
    fixture.detectChanges();

    // Collapsed: no rail column — the expand control + symbol context move
    // into a header row at the top of the list pane (#1751 QA).
    expect(fixture.debugElement.query(By.css('.symbol-list-wrapper'))).toBeNull();
    const header = fixture.debugElement.query(By.css('.list-pane .list-pane-header'));
    expect(header).toBeTruthy();
    expect(header.nativeElement.textContent).toContain('AAPL');

    header.query(By.css('.expand-btn')).nativeElement.click();
    expect(store.togglePickerCollapsed).toHaveBeenCalledTimes(2);
  });

  it('rail badge carries the new-signal count; absent at zero', async () => {
    newSignalCount.set(3);
    pickerCollapsed.set(true);
    await setup();
    fixture.detectChanges();

    const badge = fixture.debugElement.query(By.css('.list-pane-header .rail-badge'));
    expect(badge).toBeTruthy();
    expect(badge.nativeElement.textContent.trim()).toBe('3');

    newSignalCount.set(0);
    fixture.detectChanges();
    expect(fixture.debugElement.query(By.css('.list-pane-header .rail-badge'))).toBeNull();
  });

  it('picker tools — filter input and sort select drive the store', async () => {
    pickerRows.set([row({ symbol: 'AAPL' })]);
    visiblePickerRows.set([row({ symbol: 'AAPL' })]);
    queueRows.set([{ symbol: 'AAPL' }]);
    await setup();
    fixture.detectChanges();

    const filter = fixture.debugElement.query(By.css('.picker-filter')).nativeElement as HTMLInputElement;
    filter.value = 'aa';
    filter.dispatchEvent(new Event('input'));
    expect(store.setPickerFilter).toHaveBeenCalledWith('aa');

    const sort = fixture.debugElement.query(By.css('.picker-sort')).nativeElement as HTMLSelectElement;
    sort.value = 'alpha';
    sort.dispatchEvent(new Event('change'));
    expect(store.setPickerSort).toHaveBeenCalledWith('alpha');
  });

  // #1805 — list tools: occurrence-filter select drives the store;
  // go-to-date pans the ACTIVE chart through the detail component.
  it('occurrence-filter select drives store.setOccurrenceFilter', async () => {
    selectedSymbol.set('AAPL');
    open.set(openOf('AAPL'));
    occurrences.set([occ()]);
    visibleOccurrences.set([occ()]);
    await setup();
    fixture.detectChanges();

    const select = fixture.debugElement.query(By.css('.occ-filter')).nativeElement as HTMLSelectElement;
    select.value = 'accepted';
    select.dispatchEvent(new Event('change'));
    expect(store.setOccurrenceFilter).toHaveBeenCalledWith('accepted');
  });

  it('go-to-date pans the active chart — button disabled until a date is entered', async () => {
    selectedSymbol.set('AAPL');
    open.set(openOf('AAPL'));
    occurrences.set([occ()]);
    visibleOccurrences.set([occ()]);
    await setup();
    fixture.detectChanges();

    const dm = detail()!;
    // viewChild(SignalDetailComponent) can't see the spec mock — same
    // swap seam the signal-detail spec uses for flexCharts.
    (fixture.componentInstance as any)['detail'] = () => dm;
    const input = fixture.debugElement.query(By.css('.go-to-input')).nativeElement as HTMLInputElement;
    const btn = fixture.debugElement.query(By.css('.go-to-btn')).nativeElement as HTMLButtonElement;
    expect(btn.disabled).toBe(true);

    input.value = '2026-11-14';
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(btn.disabled).toBe(false);

    btn.click();
    expect(dm.goToActiveChartDate).toHaveBeenCalledWith('2026-11-14');
  });

  // #1805 QA — the pager lives in the page-top band, not the chart
  // overlay: buttons bind the detail's pagingState and forward the
  // active-cell page/jump calls.
  it('band pager binds pagingState + forwards page/jump to the detail', async () => {
    selectedSymbol.set('AAPL');
    open.set(openOf('AAPL'));
    occurrences.set([occ()]);
    visibleOccurrences.set([occ()]);
    await setup();
    fixture.detectChanges();

    const dm = detail()!;
    // Post-render swap — re-eval needs a bound-signal write: OnPush
    // views only re-check when a consumed signal marks them dirty.
    (fixture.componentInstance as any)['detail'] = () => dm;
    visibleOccurrences.set([occ(), occ({ occurrenceId: 'o2' })]);
    fixture.detectChanges();

    const btns = fixture.debugElement
      .queryAll(By.css('.page-pager .chart-pager-btn'))
      .map((b) => b.nativeElement as HTMLButtonElement);
    expect(btns.length).toBe(4);
    expect(btns.every((b) => !b.disabled)).toBe(true);

    btns[1].click();
    expect(dm.pageActive).toHaveBeenCalledWith(-1);
    btns[3].click();
    expect(dm.jumpToActive).toHaveBeenCalledWith('end');

    dm.pagingState.mockReturnValue({ canBack: false, canForward: false });
    // The jest.fn can't dirty the view — a bound store signal can.
    visibleOccurrences.set([occ()]);
    fixture.detectChanges();
    expect(btns.every((b) => b.disabled)).toBe(true);
  });

  // #1805 — row click → chart nav delegates to the daily cell + rings the
  // row through snappedBarDate; reject button → store.toggleReject.
  it('row navigate delegates to navigateToBarDate + sets snappedBarDate', async () => {
    selectedSymbol.set('AAPL');
    open.set(openOf('AAPL'));
    const o = occ({ signalBarDate: '2026-11-14' });
    occurrences.set([o]);
    visibleOccurrences.set([o]);
    await setup();
    fixture.detectChanges();

    const dm = detail()!;
    (fixture.componentInstance as any)['detail'] = () => dm;
    (fixture.componentInstance as SymbolReviewComponent & { onRowNavigate(o: SignalReviewComputedOccurrence): void }).onRowNavigate(o);
    expect(fixture.componentInstance.snappedBarDate()).toBe('2026-11-14');
    expect(dm.navigateToBarDate).toHaveBeenCalledWith('2026-11-14');
  });

  it('row reject delegates to store.toggleReject', async () => {
    selectedSymbol.set('AAPL');
    open.set(openOf('AAPL'));
    const o = occ();
    occurrences.set([o]);
    visibleOccurrences.set([o]);
    await setup();
    fixture.detectChanges();

    (fixture.componentInstance as SymbolReviewComponent & { onReject(o: SignalReviewComputedOccurrence): void }).onReject(o);
    expect(store.toggleReject).toHaveBeenCalledWith(o.occurrenceId);
  });

  it('dotDispositions stamps rejected/accepted keys onto the detail input', async () => {
    selectedSymbol.set('AAPL');
    open.set(openOf('AAPL'));
    occurrences.set([occ({ signalType: 'D_ST_TREND_RIDER_V1_LONG', signalBarDate: '2026-11-14', checked: true })]);
    visibleOccurrences.set([]);
    await setup();
    fixture.detectChanges();

    const dm = detail()!;
    const m = dm.dotDispositions;
    expect(m?.get('2026-11-14|D_ST_TREND_RIDER_V1_LONG')).toBe('accepted');
  });

  // #1805 QA — Shift+click is the chart-side reject gesture: the same
  // join, but dispatches toggleReject instead of toggle.
  it('shift-clicking a dot rejects the joined occurrence instead of minting', async () => {
    selectedSymbol.set('AAPL');
    open.set(openOf('AAPL'));
    visibleOccurrences.set([occ()]);
    occurrences.set([occ()]);
    await setup();
    fixture.detectChanges();

    detail()!.dotClick.emit({
      seriesIndex: 2,
      pointIndex: 4,
      datum: { d: '2026-11-14', signalType: 'D_ST_TREND_RIDER_V2_LONG' },
      interval: BarsInterval.DAILY, shiftKey: true,
    });

    expect(store.toggleReject).toHaveBeenCalledWith(
      stSignalOccurrenceId('AAPL', '2026-11-14', 'D_ST_TREND_RIDER_V2_LONG'),
    );
    expect(store.toggle).not.toHaveBeenCalled();
  });

  // #1805 QA — the bar under the chart cursor rings its dots via the
  // detail's highlightBarDate input.
  it('feeds the snapped bar date to highlightBarDate — cursor-on-date rings the dot', async () => {
    selectedSymbol.set('AAPL');
    open.set(openOf('AAPL'));
    occurrences.set([occ()]);
    visibleOccurrences.set([occ()]);
    await setup();
    fixture.detectChanges();

    detail()!.barSnap.emit({ index: 5, date: '2026-11-14', interval: BarsInterval.DAILY });
    fixture.detectChanges();
    expect(detail()!.highlightBarDate).toBe('2026-11-14');

    detail()!.barSnap.emit(null);
    fixture.detectChanges();
    expect(detail()!.highlightBarDate).toBeNull();
  });

  // #1805 QA — hovering a picker row rings its bar's dots; the hover
  // feed wins over the chart cursor while it's live.
  it('row hover drives highlightBarDate and wins over the snapped bar', async () => {
    selectedSymbol.set('AAPL');
    open.set(openOf('AAPL'));
    const o = occ({ signalBarDate: '2026-11-10' });
    occurrences.set([o]);
    visibleOccurrences.set([o]);
    await setup();
    fixture.detectChanges();

    detail()!.barSnap.emit({ index: 5, date: '2026-11-14', interval: BarsInterval.DAILY });
    (fixture.componentInstance as SymbolReviewComponent).onRowHover(o);
    fixture.detectChanges();
    expect(detail()!.highlightBarDate).toBe('2026-11-10');

    (fixture.componentInstance as SymbolReviewComponent).onRowHover(null);
    fixture.detectChanges();
    expect(detail()!.highlightBarDate).toBe('2026-11-14');
  });
});
