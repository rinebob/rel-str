/**
 * GalleryViewComponent spec (#754) — page shell: header wiring, card grid,
 * and empty states, driven by a stubbed GalleryFacade.
 */
import { signal } from '@angular/core';
import { DsDialogService } from '../../../../shared/ds/ds-dialog';
import { ComponentFixture, DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';

import { of } from 'rxjs';

import { GalleryViewComponent } from './gallery-view.component';
import { GalleryFacade } from '../../stores/gallery.facade';
import { GalleryCardActionsService } from '../../stores/gallery-card-actions.service';
import { GalleryCardChartStore } from '../../stores/gallery-card-chart.store';
import { GalleryCard, GalleryCardStatus, GalleryGroup, GalleryOccurrence } from '../../utils/gallery-cards.util';
import { DERIVED_ANY, GroupDimension, SignalDirection, SignalTimeframe } from '../../common/constants';
import { StSymbolProfile } from '../../services/types';

function card(symbol: string, side: 'buy' | 'sell'): GalleryCard {
  const profile: StSymbolProfile = { symbol, enabled: true, createdAt: '2026-01-01', name: `${symbol} Inc` };
  const direction = side === 'buy' ? SignalDirection.LONG : SignalDirection.SHORT;
  const signalType = `D_ST_TREND_RIDER_V1_${side === 'buy' ? 'LONG' : 'SHORT'}`;
  const occurrence: GalleryOccurrence = {
    occurrenceId: `${symbol}_2026-08-25_${signalType}`,
    symbol,
    barDate: '2026-08-25',
    timeframe: SignalTimeframe.DAILY,
    direction,
    signalType,
    suppressed: false,
    mintable: true,
    closePrice: 123.45,
  };
  return {
    key: symbol,
    symbol,
    side,
    direction,
    profile,
    occurrences: [occurrence],
    allOccurrences: [occurrence],
    status: 'pending',
    allRejected: false,
    actionedAt: '',
  };
}

describe('GalleryViewComponent', () => {
  let fixture: ComponentFixture<GalleryViewComponent>;
  let facadeMock: {
    enterGallery: jest.Mock;
    setTimeframe: jest.Mock;
    setChartTimeframe: jest.Mock;
    setDirection: jest.Mock;
    setListFilter: jest.Mock;
    setGroupDimension: jest.Mock;
    setGroupExpanded: jest.Mock;
    setLookbackDays: jest.Mock;
    toggleAllGroups: jest.Mock;
    expandedGroups: ReturnType<typeof signal<Record<string, boolean>>>;
    viewedRun: ReturnType<typeof signal<{ marketDate: string } | null>>;
    runMarketDate: ReturnType<typeof signal<string | null>>;
    cards: ReturnType<typeof signal<GalleryCard[]>>;
    visibleCards: ReturnType<typeof signal<GalleryCard[]>>;
    groups: ReturnType<typeof signal<GalleryGroup[]>>;
    ungrouped: ReturnType<typeof signal<boolean>>;
    flatCards: ReturnType<typeof signal<GalleryCard[]>>;
    actionedCards: ReturnType<typeof signal<GalleryCard[]>>;
    actionedGroups: ReturnType<
      typeof signal<{ status: GalleryCardStatus; label: string; cards: GalleryCard[] }[]>
    >;
    pageInitializing: ReturnType<typeof signal<boolean>>;
    dataPending: ReturnType<typeof signal<boolean>>;
    allFilteredOut: ReturnType<typeof signal<boolean>>;
    loadError: ReturnType<typeof signal<string | null>>;
    cardCount: ReturnType<typeof signal<number>>;
    timeframe: ReturnType<typeof signal<SignalTimeframe>>;
    chartTimeframe: ReturnType<typeof signal<SignalTimeframe>>;
    direction: ReturnType<typeof signal<SignalDirection>>;
    listFilter: ReturnType<typeof signal<string>>;
    lookbackDays: ReturnType<typeof signal<number>>;
    groupDimension: ReturnType<typeof signal<GroupDimension>>;
    allGroupsExpanded: ReturnType<typeof signal<boolean>>;
    refreshing: ReturnType<typeof signal<boolean>>;
    refresh: jest.Mock;
    filterOptionGroups: ReturnType<typeof signal<never[]>>;
    derivedFilterOptionGroups: ReturnType<typeof signal<never[]>>;
    activeDerivedFilter: ReturnType<typeof signal<string>>;
    setActiveDerivedFilter: jest.Mock;
    selectionMode: ReturnType<typeof signal<'all' | 'selected'>>;
    selectedKeys: ReturnType<typeof signal<ReadonlySet<string>>>;
    selectedCount: ReturnType<typeof signal<number>>;
    selectionEmpty: ReturnType<typeof signal<boolean>>;
    selectedAllHidden: ReturnType<typeof signal<boolean>>;
    toggleCardSelected: jest.Mock;
    setSelectionMode: jest.Mock;
    clearSelection: jest.Mock;
  };
  let actionsMock: {
    isActionableRun: ReturnType<typeof signal<boolean>>;
    busyCardKeys: ReturnType<typeof signal<ReadonlySet<string>>>;
    mintedSignalIds: ReturnType<typeof signal<ReadonlySet<string>>>;
    config: ReturnType<typeof signal<null>>;
    activeRunId: ReturnType<typeof signal<string | null>>;
    warmConfig: jest.Mock;
    rejectCard: jest.Mock;
    paperCard: jest.Mock;
    tradeCard: jest.Mock;
    requeueCard: jest.Mock;
    discardStagedTicket: jest.Mock;
  };

  let dialogMock: { open: jest.Mock };
  let chartStoreMock: { prefetch: jest.Mock; barsFor: () => () => unknown };

  const text = (): string => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const cardEls = (): HTMLElement[] =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('app-gallery-card'));

  beforeEach(async () => {
    facadeMock = {
      enterGallery: jest.fn(),
      setTimeframe: jest.fn(),
      setChartTimeframe: jest.fn(),
      setDirection: jest.fn(),
      setListFilter: jest.fn(),
      setGroupDimension: jest.fn(),
      setGroupExpanded: jest.fn(),
      setLookbackDays: jest.fn(),
      toggleAllGroups: jest.fn(),
      expandedGroups: signal<Record<string, boolean>>({}),
      viewedRun: signal({ marketDate: '2026-08-25' }),
      runMarketDate: signal<string | null>('2026-08-25'),
      cards: signal<GalleryCard[]>([]),
      visibleCards: signal<GalleryCard[]>([]),
      groups: signal<GalleryGroup[]>([]),
      ungrouped: signal(false),
      flatCards: signal<GalleryCard[]>([]),
      actionedCards: signal<GalleryCard[]>([]),
      actionedGroups: signal<
        { status: GalleryCardStatus; label: string; cards: GalleryCard[] }[]
      >([]),
      pageInitializing: signal(false),
      dataPending: signal(false),
      allFilteredOut: signal(false),
      loadError: signal<string | null>(null),
      cardCount: signal(0),
      timeframe: signal(SignalTimeframe.ALL),
      chartTimeframe: signal(SignalTimeframe.DAILY),
      direction: signal(SignalDirection.ALL),
      listFilter: signal('ALL'),
      lookbackDays: signal(5),
      groupDimension: signal(GroupDimension.INDUSTRY),
      allGroupsExpanded: signal(true),
      refreshing: signal(false),
      refresh: jest.fn(),
      filterOptionGroups: signal<never[]>([]),
      derivedFilterOptionGroups: signal<never[]>([]),
      activeDerivedFilter: signal(DERIVED_ANY),
      setActiveDerivedFilter: jest.fn(),
      selectionMode: signal<'all' | 'selected'>('all'),
      selectedKeys: signal<ReadonlySet<string>>(new Set()),
      selectedCount: signal(0),
      selectionEmpty: signal(false),
      selectedAllHidden: signal(false),
      toggleCardSelected: jest.fn(),
      setSelectionMode: jest.fn(),
      clearSelection: jest.fn(),
    };
    actionsMock = {
      isActionableRun: signal(true),
      busyCardKeys: signal<ReadonlySet<string>>(new Set()),
      mintedSignalIds: signal<ReadonlySet<string>>(new Set()),
      config: signal(null),
      activeRunId: signal<string | null>('run-1'),
      warmConfig: jest.fn(),
      rejectCard: jest.fn(),
      paperCard: jest.fn(),
      tradeCard: jest.fn(),
      requeueCard: jest.fn(),
      discardStagedTicket: jest.fn(),
    };
    dialogMock = { open: jest.fn().mockReturnValue({ afterClosed: () => of(null) }) };
    // barsFor feeds the card's price/change meta (#860-era tweak); the rest
    // is consumed only inside the deferred chart cell (manual in jsdom).
    chartStoreMock = {
      prefetch: jest.fn(),
      barsFor: () => () => undefined,
    };

    await TestBed.configureTestingModule({
      imports: [GalleryViewComponent],
      providers: [
        provideNoopAnimations(),
        // Cards render a routerLink option-chain affordance (#1055).
        provideRouter([]),
        { provide: GalleryFacade, useValue: facadeMock },
        { provide: GalleryCardActionsService, useValue: actionsMock },
        { provide: GalleryCardChartStore, useValue: chartStoreMock },
        { provide: DsDialogService, useValue: dialogMock },
      ],
      // Card chart cells are @defer (on viewport) — jsdom has no
      // IntersectionObserver; keep them in placeholder for page specs.
      deferBlockBehavior: DeferBlockBehavior.Manual,
    }).compileComponents();

    fixture = TestBed.createComponent(GalleryViewComponent);
    fixture.detectChanges();
  });

  it('calls enterGallery on init', () => {
    expect(facadeMock.enterGallery).toHaveBeenCalled();
  });

  it('shows the loading state while initializing', () => {
    facadeMock.pageInitializing.set(true);
    fixture.detectChanges();
    expect(text()).toContain('Loading signals');
  });

  it('shows the no-signals empty state when there are no cards', () => {
    expect(text()).toContain('No signals for this run');
  });

  it('shows the load-error state when the symbols load failed', () => {
    facadeMock.loadError.set('callable failed');
    fixture.detectChanges();
    expect(text()).toContain('Failed to load signals');
  });

  it('shows the filtered empty state when all cards are filtered out', () => {
    facadeMock.cards.set([card('AAPL', 'buy')]);
    facadeMock.allFilteredOut.set(true);
    fixture.detectChanges();
    expect(text()).toContain('No signals match the current filters');
  });

  it('keeps the loading state while run data still streams with nothing visible yet (#762)', () => {
    // The gap between "first load resolved" and "late history landed" —
    // empty states stay suppressed so the page can't flash "No signals".
    facadeMock.dataPending.set(true);
    fixture.detectChanges();
    expect(text()).toContain('Loading signals');
    expect(text()).not.toContain('No signals');
  });

  it('renders already-visible cards while more run data streams in (#762)', () => {
    const cards = [card('AAPL', 'buy')];
    facadeMock.cards.set(cards);
    facadeMock.visibleCards.set(cards);
    facadeMock.groups.set([{ key: 'sector:Tech', label: 'Tech', cards }]);
    facadeMock.dataPending.set(true);
    fixture.detectChanges();

    expect(cardEls()).toHaveLength(1);
    expect(text()).toContain('AAPL');
  });

  it('renders one card shell per visible card with signal details (#783: inside groups)', () => {
    const cards = [card('AAPL', 'buy'), card('TSLA', 'sell')];
    facadeMock.cards.set(cards);
    facadeMock.visibleCards.set(cards);
    facadeMock.groups.set([{ key: 'industry:Software', label: 'Software', cards }]);
    facadeMock.cardCount.set(2);
    fixture.detectChanges();

    expect(cardEls()).toHaveLength(2);
    expect(text()).toContain('AAPL');
    expect(text()).toContain('TSLA');
    expect(text()).toContain('BUY');
    expect(text()).toContain('SELL');
    expect(text()).toContain('D_ST_TREND_RIDER_V1_LONG');
  });

  it('renders one expando per group with label and count (#783)', () => {
    const cards = [card('AAPL', 'buy')];
    facadeMock.cards.set(cards);
    facadeMock.visibleCards.set(cards);
    facadeMock.groups.set([
      { key: 'sector:Tech', label: 'Tech', cards },
      { key: 'sector:Energy', label: 'Energy', cards: [card('TSLA', 'sell')] },
    ]);
    fixture.detectChanges();

    const groupEls = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('app-gallery-group'),
    );
    expect(groupEls).toHaveLength(2);
    expect(text()).toContain('Tech');
    expect(text()).toContain('Energy');
  });

  it('routes group expansion events back to the facade (#783)', () => {
    const cards = [card('AAPL', 'buy')];
    facadeMock.cards.set(cards);
    facadeMock.visibleCards.set(cards);
    facadeMock.groups.set([{ key: 'sector:Tech', label: 'Tech', cards }]);
    fixture.detectChanges();

    const group = fixture.debugElement.query((el) => el.name === 'app-gallery-group')
      .componentInstance as { expandedChange: { emit: (v: boolean) => void } };
    group.expandedChange.emit(false);
    expect(facadeMock.setGroupExpanded).toHaveBeenCalledWith('sector:Tech', false);
  });

  it('wires header filter/group events to the facade', () => {
    const header = fixture.debugElement.query(
      (el) => el.name === 'app-gallery-header',
    ).componentInstance as {
      timeframeChange: { emit: (v: SignalTimeframe) => void };
      chartTimeframeChange: { emit: (v: SignalTimeframe) => void };
      directionChange: { emit: (v: SignalDirection) => void };
      listFilterChange: { emit: (v: string) => void };
      lookbackChange: { emit: (v: number) => void };
      dimensionChange: { emit: (v: GroupDimension) => void };
      expandAllToggle: { emit: () => void };
    };

    header.timeframeChange.emit(SignalTimeframe.WEEKLY);
    header.chartTimeframeChange.emit(SignalTimeframe.WEEKLY);
    header.directionChange.emit(SignalDirection.SHORT);
    header.listFilterChange.emit('PRIMARY');
    header.lookbackChange.emit(3);
    header.dimensionChange.emit(GroupDimension.MARKET_CAP_TIER);
    header.expandAllToggle.emit();

    expect(facadeMock.setTimeframe).toHaveBeenCalledWith(SignalTimeframe.WEEKLY);
    expect(facadeMock.setChartTimeframe).toHaveBeenCalledWith(SignalTimeframe.WEEKLY);
    expect(facadeMock.setDirection).toHaveBeenCalledWith(SignalDirection.SHORT);
    expect(facadeMock.setListFilter).toHaveBeenCalledWith('PRIMARY');
    expect(facadeMock.setLookbackDays).toHaveBeenCalledWith(3);
    expect(facadeMock.setGroupDimension).toHaveBeenCalledWith(GroupDimension.MARKET_CAP_TIER);
    expect(facadeMock.toggleAllGroups).toHaveBeenCalled();
  });

  it('dispatches card actions to the facade (#755/#759)', async () => {
    const c = card('AAPL', 'buy');
    const stagedTicket = { id: 't-1' };
    actionsMock.tradeCard.mockResolvedValue({ ticket: stagedTicket, created: true });
    facadeMock.cards.set([c]);
    facadeMock.visibleCards.set([c]);
    facadeMock.groups.set([{ key: 'sector:Tech', label: 'Tech', cards: [c] }]);
    fixture.detectChanges();

    const group = fixture.debugElement.query((el) => el.name === 'app-gallery-group')
      .componentInstance as { cardAction: { emit: (v: { type: string; card: GalleryCard }) => void } };
    group.cardAction.emit({ type: 'reject', card: c });
    group.cardAction.emit({ type: 'paper', card: c });
    group.cardAction.emit({ type: 'trade', card: c });
    await fixture.whenStable();

    expect(actionsMock.rejectCard).toHaveBeenCalledWith(c);
    expect(actionsMock.paperCard).toHaveBeenCalledWith(c);
    expect(actionsMock.tradeCard).toHaveBeenCalledWith(c);
    expect(dialogMock.open).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({
        data: expect.objectContaining({ ticketId: 't-1' }),
      }),
    );
    // Dialog cancelled (closed while still STAGED) → the created ticket is discarded.
    expect(actionsMock.discardStagedTicket).toHaveBeenCalledWith('t-1');
  });

  it('does not discard a reopened ticket on dialog close (#759)', async () => {
    const c = card('AAPL', 'buy');
    actionsMock.tradeCard.mockResolvedValue({ ticket: { id: 't-9' }, created: false });
    facadeMock.cards.set([c]);
    facadeMock.visibleCards.set([c]);
    facadeMock.groups.set([{ key: 'sector:Tech', label: 'Tech', cards: [c] }]);
    fixture.detectChanges();

    const group = fixture.debugElement.query((el) => el.name === 'app-gallery-group')
      .componentInstance as { cardAction: { emit: (v: { type: string; card: GalleryCard }) => void } };
    group.cardAction.emit({ type: 'trade', card: c });
    await fixture.whenStable();

    expect(actionsMock.discardStagedTicket).not.toHaveBeenCalled();
  });

  it('passes the option-tab seed and discards a session-created option ticket on close (#964)', async () => {
    const c = card('AAPL', 'buy');
    actionsMock.tradeCard.mockResolvedValue({ ticket: { id: 't-1' }, created: true });
    let afterClosedCb: (() => void) | undefined;
    dialogMock.open.mockReturnValue({
      afterClosed: () => ({ subscribe: (cb: () => void) => { afterClosedCb = cb; } }),
    });
    facadeMock.cards.set([c]);
    facadeMock.visibleCards.set([c]);
    facadeMock.groups.set([{ key: 'sector:Tech', label: 'Tech', cards: [c] }]);
    fixture.detectChanges();

    const group = fixture.debugElement.query((el) => el.name === 'app-gallery-group')
      .componentInstance as { cardAction: { emit: (v: { type: string; card: GalleryCard }) => void } };
    group.cardAction.emit({ type: 'trade', card: c });
    await fixture.whenStable();

    const data = dialogMock.open.mock.calls[0][1].data;
    expect(data.option).toMatchObject({ symbol: 'AAPL', runId: 'run-1', signals: c.allOccurrences });

    // The Option tab staged a ticket this session → it discards on close
    // alongside the created equity ticket.
    data.option.onStaged({ ticketId: 'opt-1', created: true });
    data.option.onStaged({ ticketId: 'opt-2', created: false }); // adopted — survives
    afterClosedCb!();
    expect(actionsMock.discardStagedTicket).toHaveBeenCalledWith('t-1');
    expect(actionsMock.discardStagedTicket).toHaveBeenCalledWith('opt-1');
    expect(actionsMock.discardStagedTicket).not.toHaveBeenCalledWith('opt-2');
  });

  it('renders Stock-only (no option seed) when no run is active', async () => {
    const c = card('AAPL', 'buy');
    actionsMock.activeRunId.set(null);
    actionsMock.tradeCard.mockResolvedValue({ ticket: { id: 't-1' }, created: true });
    facadeMock.cards.set([c]);
    facadeMock.visibleCards.set([c]);
    facadeMock.groups.set([{ key: 'sector:Tech', label: 'Tech', cards: [c] }]);
    fixture.detectChanges();

    const group = fixture.debugElement.query((el) => el.name === 'app-gallery-group')
      .componentInstance as { cardAction: { emit: (v: { type: string; card: GalleryCard }) => void } };
    group.cardAction.emit({ type: 'trade', card: c });
    await fixture.whenStable();

    expect(dialogMock.open.mock.calls[0][1].data.option).toBeUndefined();
  });

  it('prefetches card-chart bars for visible symbols on idle (#756)', async () => {
    const cards = [card('AAPL', 'buy'), card('AAPL', 'sell'), card('TSLA', 'buy')];
    facadeMock.cards.set(cards);
    facadeMock.visibleCards.set(cards);
    facadeMock.groups.set([{ key: 'sector:Tech', label: 'Tech', cards }]);
    fixture.detectChanges();
    // The idle scheduler falls back to setTimeout(0) under jsdom.
    await new Promise<void>((r) => setTimeout(r, 0));

    expect(chartStoreMock.prefetch).toHaveBeenCalledTimes(1);
    const symbols = [...chartStoreMock.prefetch.mock.calls[0][0]] as string[];
    expect(symbols.sort()).toEqual(['AAPL', 'TSLA']);
  });

  it('flat mode (#820): renders cards without expandos when group dimension is None', () => {
    const cards = [card('AAPL', 'buy'), card('TSLA', 'sell')];
    facadeMock.cards.set(cards);
    facadeMock.visibleCards.set(cards);
    facadeMock.ungrouped.set(true);
    facadeMock.flatCards.set(cards);
    // The Actioned section may still render below — dimension groups
    // do not.
    facadeMock.groups.set([]);
    fixture.detectChanges();

    expect(cardEls()).toHaveLength(2);
    expect(
      (fixture.nativeElement as HTMLElement).querySelectorAll('app-gallery-group'),
    ).toHaveLength(0);
    expect(text()).toContain('AAPL');
    expect(text()).toContain('TSLA');
  });

  it('flat mode (#820): the Actioned section renders below the flat grid — no expando', () => {
    const flat = [card('AAPL', 'buy'), card('TSLA', 'sell')];
    const actioned = card('MSFT', 'buy');
    facadeMock.cards.set([...flat, actioned]);
    facadeMock.visibleCards.set([...flat, actioned]);
    facadeMock.ungrouped.set(true);
    facadeMock.flatCards.set(flat);
    facadeMock.groups.set([]);
    facadeMock.actionedCards.set([actioned]);
    facadeMock.actionedGroups.set([
      { status: 'settled', label: 'Settled', cards: [actioned] },
    ]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    // Flat grid renders the two non-actioned cards directly…
    const grid = el.querySelector<HTMLElement>('.gallery-grid')!;
    expect(grid.querySelectorAll('app-gallery-card')).toHaveLength(2);
    // …and the Actioned section renders below it — a labeled section, not
    // an app-gallery-group expando.
    const section = el.querySelector<HTMLElement>('.gallery-actioned')!;
    expect(section).toBeTruthy();
    expect(section.querySelectorAll('app-gallery-card')).toHaveLength(1);
    expect(el.querySelector('app-gallery-group')).toBeNull();
    expect(section.textContent).toContain('Actioned');
    // Per-status sub-section header carries the category label + count.
    const sub = section.querySelector<HTMLElement>('.actioned-sub.actioned-settled')!;
    expect(sub).toBeTruthy();
    expect(sub.textContent).toContain('Settled');
    expect(
      grid.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('grouped mode: the Actioned section renders below the dimension groups', () => {
    const grouped = card('AAPL', 'buy');
    const actioned = card('MSFT', 'buy');
    facadeMock.cards.set([grouped, actioned]);
    facadeMock.visibleCards.set([grouped, actioned]);
    facadeMock.ungrouped.set(false);
    facadeMock.groups.set([{ key: 'sector:Tech', label: 'Tech', cards: [grouped] }]);
    facadeMock.expandedGroups.set({ 'sector:Tech': true });
    facadeMock.actionedCards.set([actioned]);
    facadeMock.actionedGroups.set([
      { status: 'rejected', label: 'Rejected', cards: [actioned] },
    ]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const groupEl = el.querySelector<HTMLElement>('app-gallery-group')!;
    const section = el.querySelector<HTMLElement>('.gallery-actioned')!;
    expect(groupEl).toBeTruthy();
    expect(section).toBeTruthy();
    expect(section.querySelectorAll('app-gallery-card')).toHaveLength(1);
    expect(
      groupEl.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('papered (#1952): a card whose mint key is in mintedSignalIds renders Paper disabled — Trade stays enabled', () => {
    const cards = [card('AAPL', 'buy'), card('MSFT', 'buy')];
    facadeMock.cards.set(cards);
    facadeMock.visibleCards.set(cards);
    facadeMock.ungrouped.set(true);
    facadeMock.flatCards.set(cards);
    facadeMock.groups.set([]);
    actionsMock.mintedSignalIds.set(new Set(['AAPL_D_ST_TREND_RIDER_V1_LONG_2026-08-25']));
    fixture.detectChanges();

    const [aapl, msft] = cardEls();
    const aaplPaper = aapl.querySelector('.action-paper') as HTMLButtonElement;
    expect(aaplPaper.disabled).toBe(true);
    expect((aapl.querySelector('.action-trade') as HTMLButtonElement).disabled).toBe(false);
    expect((msft.querySelector('.action-paper') as HTMLButtonElement).disabled).toBe(false);
  });

  it('papered (#1952): grouped cards honor mintedSignalIds through the group expando', () => {
    const cards = [card('AAPL', 'buy'), card('MSFT', 'buy')];
    facadeMock.cards.set(cards);
    facadeMock.visibleCards.set(cards);
    facadeMock.ungrouped.set(false);
    facadeMock.groups.set([{ key: 'sector:Tech', label: 'Tech', cards }]);
    facadeMock.expandedGroups.set({ 'sector:Tech': true });
    actionsMock.mintedSignalIds.set(new Set(['MSFT_D_ST_TREND_RIDER_V1_LONG_2026-08-25']));
    fixture.detectChanges();

    const groupEl = fixture.nativeElement.querySelector('app-gallery-group')!;
    const cardElsInGroup = groupEl.querySelectorAll('app-gallery-card');
    expect((cardElsInGroup[0].querySelector('.action-paper') as HTMLButtonElement).disabled).toBe(false);
    expect((cardElsInGroup[1].querySelector('.action-paper') as HTMLButtonElement).disabled).toBe(true);
  });

  // #2094 — selection wiring: the header panel + card checkboxes talk to
  // the facade's selection methods/derived values, never the actions
  // service.
  it('wires header selection inputs and events to the facade (#2094)', () => {
    facadeMock.selectionMode.set('selected');
    facadeMock.selectedCount.set(2);
    fixture.detectChanges();

    const header = fixture.debugElement.query(
      (el) => el.name === 'app-gallery-header',
    ).componentInstance as {
      selectionCount: () => number;
      selectionMode: () => string;
      selectionModeChange: { emit: (v: 'all' | 'selected') => void };
      selectionClear: { emit: () => void };
    };
    expect(header.selectionCount()).toBe(2);
    expect(header.selectionMode()).toBe('selected');

    header.selectionModeChange.emit('all');
    header.selectionClear.emit();
    expect(facadeMock.setSelectionMode).toHaveBeenCalledWith('all');
    expect(facadeMock.clearSelection).toHaveBeenCalled();
  });

  it('routes the card select action to facade.toggleCardSelected and binds [selected] on the flat grid (#2094)', () => {
    const c = card('AAPL', 'buy');
    facadeMock.cards.set([c]);
    facadeMock.visibleCards.set([c]);
    facadeMock.ungrouped.set(true);
    facadeMock.flatCards.set([c]);
    facadeMock.groups.set([]);
    facadeMock.selectedKeys.set(new Set(['AAPL']));
    fixture.detectChanges();

    const cb = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('[data-testid="card-select"]')!;
    expect(cb.checked).toBe(true);
    cb.click();
    expect(facadeMock.toggleCardSelected).toHaveBeenCalledWith('AAPL');
  });

  it('passes selectedKeys through the group expando to each card (#2094)', () => {
    const cards = [card('AAPL', 'buy'), card('MSFT', 'buy')];
    facadeMock.cards.set(cards);
    facadeMock.visibleCards.set(cards);
    facadeMock.ungrouped.set(false);
    facadeMock.groups.set([{ key: 'sector:Tech', label: 'Tech', cards }]);
    facadeMock.expandedGroups.set({ 'sector:Tech': true });
    facadeMock.selectedKeys.set(new Set(['MSFT']));
    fixture.detectChanges();

    const groupEl = (fixture.nativeElement as HTMLElement).querySelector('app-gallery-group')!;
    const cardElsInGroup = groupEl.querySelectorAll('app-gallery-card');
    expect(cardElsInGroup[0].querySelector<HTMLInputElement>('[data-testid="card-select"]')!.checked).toBe(false);
    expect(cardElsInGroup[1].querySelector<HTMLInputElement>('[data-testid="card-select"]')!.checked).toBe(true);
  });

  it('the checkbox works on actioned cards too — same input, same emit (#2094)', () => {
    const c = { ...card('AAPL', 'buy'), status: 'settled' as const };
    facadeMock.cards.set([c]);
    facadeMock.visibleCards.set([c]);
    facadeMock.groups.set([]);
    facadeMock.actionedCards.set([c]);
    facadeMock.actionedGroups.set([{ status: 'settled', label: 'Settled', cards: [c] }]);
    facadeMock.selectedKeys.set(new Set(['AAPL']));
    fixture.detectChanges();

    const section = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="gallery-actioned"]')!;
    const cb = section.querySelector<HTMLInputElement>('[data-testid="card-select"]')!;
    expect(cb.checked).toBe(true);

    cb.click();
    expect(facadeMock.toggleCardSelected).toHaveBeenCalledWith('AAPL');
  });

  it('shows the selection-empty message instead of the generic empty states (#2094)', () => {
    facadeMock.selectionEmpty.set(true);
    facadeMock.dataPending.set(false);
    fixture.detectChanges();

    expect(text()).toContain('No cards selected — check cards to compare them');
    expect(text()).not.toContain('No signals for this run');
    expect(text()).not.toContain('No signals match the current filters');
  });

  it('shows the hidden-by-filters message when all selected cards are filtered out (#2094)', () => {
    facadeMock.selectedAllHidden.set(true);
    facadeMock.allFilteredOut.set(true); // precedence pin — the selection message wins
    fixture.detectChanges();

    expect(text()).toContain('Selected cards are hidden by the current filters or aren\'t in this run');
    expect(text()).not.toContain('No signals match the current filters');
  });
});
