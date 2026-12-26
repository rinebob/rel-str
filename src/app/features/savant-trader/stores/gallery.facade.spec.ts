/**
 * GalleryFacade unit tests (#754, #2006).
 *
 * Tests the page-level seam: enterGallery() orchestrates the lookback
 * window enumeration (SPY trading days → st-signals range read →
 * st-symbols profile join), per-card occurrences map from the symbol's
 * st-signals history (full history trimmed at the window end — #2006
 * QA), and cards/visibleCards flow through the pure gallery-cards utils.
 * Card mutations (trade/reject/paper) live on GalleryCardActionsService —
 * see gallery-card-actions.service.spec.ts.
 */
import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NEVER, of, throwError } from 'rxjs';

import { GalleryFacade } from './gallery.facade';
import { GalleryUiStore } from './gallery-ui.store';
import { GroupStore } from './group.store';
import { GalleryCardActionsService } from './gallery-card-actions.service';
import { SymbolListStore } from './symbol-list.store';
import { OrderTicketStore } from './order-ticket.store';
import { GalleryCardChartStore } from './gallery-card-chart.store';
import { SymbolHistoryStore } from './symbol-history.store';
import { SignalService } from '../services/signal.service';
import { LocalBarReadService } from '../../../core/services/local-bar-read.service';
import { StStore } from './st.store';
import { DERIVED_ANY, GroupDimension, NO_MEMBERSHIP, SignalDirection, SignalStatus, SignalTimeframe } from '../common/constants';
import { StSignalItem, StSymbolProfile } from '../services/types';
import { EquityOrderTicket, InstrumentType, OrderSource, OrderTicket, OrderTicketStatus } from '../services/order-ticket.types';
import { GalleryActionContext } from '../utils/gallery-cards.util';
import { buildStOccurrenceDecisionId } from '../services/firestore-helpers';
import type { OhlcBar } from '../../../core/models/market-data.types';


const RUN_ID = 'run-1';
const MARKET_DATE = '2026-08-25';
// Tue 08-18 .. Tue 08-25 with a weekend gap — SPY's own trading-day truth.
const SPY_DATES = ['2026-08-18', '2026-08-19', '2026-08-20', '2026-08-21', '2026-08-24', '2026-08-25'];
const spyBars = (): OhlcBar[] => SPY_DATES.map((d) => ({ d, o: 1, h: 1, l: 1, c: 1 }));

function makeProfile(symbol: string, extra: Partial<StSymbolProfile> = {}): StSymbolProfile {
  return { symbol, enabled: true, createdAt: '2026-01-01', ...extra };
}

const stItem = (
  symbol: string,
  barDate: string,
  over: Partial<StSignalItem> = {},
): StSignalItem => ({
  id: barDate,
  symbol,
  barDate,
  marketDate: MARKET_DATE,
  runId: RUN_ID,
  timeframe: SignalTimeframe.DAILY,
  direction: SignalDirection.LONG,
  signalType: 'D_ST_TREND_RIDER_V1_LONG',
  status: SignalStatus.CONFIRMED,
  indicators: {},
  ...over,
});

function makeTicket(
  symbol: string,
  side: 'buy' | 'sell',
  status: OrderTicketStatus,
  extra: Partial<EquityOrderTicket> = {},
): OrderTicket {
  const signalType = side === 'buy' ? 'D_ST_TREND_RIDER_V1_LONG' : 'D_ST_TREND_RIDER_V1_SHORT';
  return {
    id: `t-${symbol}-${side}`,
    refId: 'ref-1',
    source: OrderSource.SIGNAL_PIPELINE,
    status,
    accountNumber: 'acct-1',
    side,
    orderType: 'limit',
    timeInForce: 'gfd',
    marketHours: 'regular_hours',
    instrumentType: InstrumentType.EQUITY,
    symbol,
    signalContext: {
      signalType,
      barDate: MARKET_DATE,
      timeframe: 'D',
      direction: side === 'buy' ? 'LONG' : 'SHORT',
      decisionId: buildStOccurrenceDecisionId(RUN_ID, symbol, 'D', signalType),
    },
    createdAt: '2026-08-25T00:00:00Z',
    updatedAt: '2026-08-26T00:00:00Z',
    ...extra,
  };
}

describe('GalleryFacade', () => {
  let facade: GalleryFacade;
  let agentStoreMock: {
    latestCompletedRun: ReturnType<typeof signal<{ id: string; marketDate: string } | null>>;
    runsReceived: ReturnType<typeof signal<boolean>>;
    loadData: jest.Mock;
  };
  let groupStoreMock: {
    activeRunId: ReturnType<typeof signal<string | null>>;
    activeRunMarketDate: ReturnType<typeof signal<string | null>>;
    viewedRun: ReturnType<typeof signal<{ id: string; marketDate: string } | null>>;
    isActionableRun: ReturnType<typeof signal<boolean>>;
    setActiveRun: jest.Mock;
  };
  let actionsServiceMock: {
    rejectedCards: ReturnType<typeof signal<ReadonlyMap<string, string>>>;
    actionContext: ReturnType<typeof computed<GalleryActionContext>>;
    warmPaperClaims: jest.Mock;
  };
  let symbolListStoreMock: {
    symbolLists: ReturnType<typeof signal<Record<string, string[]>>>;
    exclusiveListKeys: ReturnType<typeof computed<string[]>>;
    optionsEnabledSymbols: ReturnType<typeof signal<string[]>>;
    symbolListsLoading: ReturnType<typeof signal<boolean>>;
    filterOptionGroups: ReturnType<typeof signal<{ label: string; options: { value: string; label: string }[] }[]>>;
    derivedFilterOptionGroups: ReturnType<typeof signal<{ label: string; options: { value: string; label: string }[] }[]>>;
  };
  let ticketStoreMock: {
    ticketsBySymbol: ReturnType<typeof signal<Record<string, OrderTicket[]>>>;
    loadTickets: jest.Mock;
  };
  let signalServiceMock: {
    getSignalSymbolsInRange: jest.Mock;
    getAllSymbols: jest.Mock;
  };
  let barReadMock: { getAllDailyBars$: jest.Mock };
  let historyCache: ReturnType<typeof signal<Record<string, StSignalItem[]>>>;
  let historyLoading: ReturnType<typeof signal<Record<string, boolean>>>;
  let symbolHistoryStoreMock: {
    loadSignalHistory: jest.Mock;
    clearCache: jest.Mock;
    signalHistoryCache: ReturnType<typeof signal<Record<string, StSignalItem[]>>>;
    signalHistoryLoading: ReturnType<typeof signal<Record<string, boolean>>>;
  };
  let cardChartStoreMock: {
    clearCache: jest.Mock;
  };
  let uiStore: InstanceType<typeof GalleryUiStore>;

  async function flush(): Promise<void> {
    TestBed.tick();
    await new Promise<void>((r) => setTimeout(r, 0));
    TestBed.tick();
  }

  /** Wire a completed window load: SPY bars → range read → profile join. */
  function primeWindow(symbols: string[], profiles = symbols.map((s) => makeProfile(s))): void {
    barReadMock.getAllDailyBars$.mockReturnValue(of(spyBars()));
    signalServiceMock.getSignalSymbolsInRange.mockReturnValue(of(symbols));
    signalServiceMock.getAllSymbols.mockReturnValue(of(profiles));
  }

  /** Land a symbol's st-signals history — the card's row source. */
  function primeHistory(sym: string, items: StSignalItem[]): void {
    historyCache.set({ ...historyCache(), [sym]: items });
  }

  beforeEach(async () => {
    agentStoreMock = {
      latestCompletedRun: signal<{ id: string; marketDate: string } | null>(null),
      runsReceived: signal(false),
      loadData: jest.fn(),
    };
    groupStoreMock = {
      activeRunId: signal<string | null>(null),
      activeRunMarketDate: signal<string | null>(MARKET_DATE),
      viewedRun: signal<{ id: string; marketDate: string } | null>(null),
      isActionableRun: signal(true),
      setActiveRun: jest.fn(),
    };
    actionsServiceMock = {
      rejectedCards: signal<ReadonlyMap<string, string>>(new Map()),
      actionContext: null as unknown as ReturnType<typeof computed<GalleryActionContext>>,
      warmPaperClaims: jest.fn(),
    };
    actionsServiceMock.actionContext = computed<GalleryActionContext>(() => ({
      runId: groupStoreMock.activeRunId() ?? '',
      rejectedCards: actionsServiceMock.rejectedCards(),
      ticketsBySymbol: ticketStoreMock.ticketsBySymbol(),
    }));
    symbolListStoreMock = {
      symbolLists: signal<Record<string, string[]>>({}),
      exclusiveListKeys: computed(() => ['PRIMARY']),
      optionsEnabledSymbols: signal<string[]>([]),
      symbolListsLoading: signal(false),
      filterOptionGroups: signal<{ label: string; options: { value: string; label: string }[] }[]>([]),
      derivedFilterOptionGroups: signal<{ label: string; options: { value: string; label: string }[] }[]>([]),
    };
    ticketStoreMock = {
      ticketsBySymbol: signal<Record<string, OrderTicket[]>>({}),
      loadTickets: jest.fn(),
    };
    signalServiceMock = {
      getSignalSymbolsInRange: jest.fn().mockReturnValue(of([])),
      getAllSymbols: jest.fn().mockReturnValue(of([])),
    };
    barReadMock = { getAllDailyBars$: jest.fn().mockReturnValue(of(spyBars())) };
    historyCache = signal<Record<string, StSignalItem[]>>({});
    historyLoading = signal<Record<string, boolean>>({});
    symbolHistoryStoreMock = {
      loadSignalHistory: jest.fn(),
      clearCache: jest.fn(),
      signalHistoryCache: historyCache,
      signalHistoryLoading: historyLoading,
    };
    cardChartStoreMock = {
      clearCache: jest.fn(),
    };
    await TestBed.configureTestingModule({
      providers: [
        GalleryFacade,
        { provide: StStore, useValue: agentStoreMock },
        { provide: GroupStore, useValue: groupStoreMock },
        { provide: GalleryCardActionsService, useValue: actionsServiceMock },
        { provide: SymbolListStore, useValue: symbolListStoreMock },
        { provide: OrderTicketStore, useValue: ticketStoreMock },
        { provide: GalleryCardChartStore, useValue: cardChartStoreMock },
        { provide: SymbolHistoryStore, useValue: symbolHistoryStoreMock },
        { provide: SignalService, useValue: signalServiceMock },
        { provide: LocalBarReadService, useValue: barReadMock },
      ],
    });
    facade = TestBed.inject(GalleryFacade);
    uiStore = TestBed.inject(GalleryUiStore);
  });

  describe('enterGallery', () => {
    it('starts the runs stream when no run is selected yet', () => {
      facade.enterGallery();
      expect(agentStoreMock.loadData).toHaveBeenCalled();
      expect(signalServiceMock.getSignalSymbolsInRange).not.toHaveBeenCalled();
    });

    it('auto-selects the latest completed run when the stream emits', async () => {
      facade.enterGallery();
      agentStoreMock.latestCompletedRun.set({ id: RUN_ID, marketDate: MARKET_DATE });
      agentStoreMock.runsReceived.set(true);
      await flush();
      expect(groupStoreMock.setActiveRun).toHaveBeenCalledWith(RUN_ID, MARKET_DATE);
    });

    it('enumerates the lookback window and loads tickets when a run is already active', async () => {
      groupStoreMock.activeRunId.set(RUN_ID);
      primeWindow(['AAPL']);
      facade.enterGallery();
      await flush();
      // Default lookback 1 → the marketDate trading day only.
      expect(signalServiceMock.getSignalSymbolsInRange).toHaveBeenCalledWith('2026-08-25', '2026-08-25');
      expect(signalServiceMock.getAllSymbols).toHaveBeenCalled();
      expect(ticketStoreMock.loadTickets).toHaveBeenCalled();
    });

    it('warms paper claims — forced on entry (#2082)', async () => {
      groupStoreMock.activeRunId.set(RUN_ID);
      primeWindow(['AAPL']);
      facade.enterGallery();
      await flush();
      expect(actionsServiceMock.warmPaperClaims).toHaveBeenCalledWith(true);
    });

    it('joins the enumerated set against enabled profiles — a firing with no profile renders no card', async () => {
      groupStoreMock.activeRunId.set(RUN_ID);
      primeWindow(['AAPL', 'GHOST'], [makeProfile('AAPL')]);
      primeHistory('AAPL', [stItem('AAPL', '2026-08-25')]);
      facade.enterGallery();
      await flush();
      expect(facade.cards().map((c) => c.symbol)).toEqual(['AAPL']);
    });

    it('clears the chart bar + signal history caches on entry — a day boundary can pass while away (#819 r2)', () => {
      facade.enterGallery();
      expect(cardChartStoreMock.clearCache).toHaveBeenCalled();
      expect(symbolHistoryStoreMock.clearCache).toHaveBeenCalled();
    });

    it('resets filter/group state to page defaults', () => {
      uiStore.setTimeframe(SignalTimeframe.ALL);
      uiStore.setDirection(SignalDirection.ALL);
      uiStore.setListFilter('ALL');
      uiStore.setDerivedFilter('zw:w-long');
      uiStore.setGroupDimension(GroupDimension.MARKET_CAP_TIER);
      uiStore.setLookbackDays(4);
      facade.enterGallery();
      expect(uiStore.timeframe()).toBe(SignalTimeframe.DAILY);
      expect(uiStore.direction()).toBe(SignalDirection.LONG);
      expect(uiStore.listFilter()).toBe('PRIMARY');
      expect(uiStore.derivedFilter()).toBe(DERIVED_ANY);
      expect(uiStore.groupDimension()).toBe(GroupDimension.NONE);
      expect(uiStore.lookbackDays()).toBe(1);
    });

    it('setChartTimeframe updates the page chart interval without touching the signal filter (#819)', () => {
      facade.setChartTimeframe(SignalTimeframe.WEEKLY);
      expect(facade.chartTimeframe()).toBe(SignalTimeframe.WEEKLY);
      expect(uiStore.timeframe()).toBe(SignalTimeframe.DAILY); // unchanged — decoupled
      // The seq tick lives on the ui store now (leaf charts inject it
      // directly) — covered by gallery-ui.store.spec.
      expect(uiStore.chartTimeframeSeq()).toBe(1);
    });
  });

  describe('window → cards (#2006)', () => {
    beforeEach(async () => {
      groupStoreMock.activeRunId.set(RUN_ID);
      primeWindow(['AAPL', 'TSLA']);
      facade.enterGallery();
      await flush();
      uiStore.setTimeframe(SignalTimeframe.ALL);
      uiStore.setDirection(SignalDirection.ALL);
      uiStore.setListFilter('ALL');
    });

    it('warms every candidate symbol\'s signal history — doc reads, no callable', () => {
      expect(symbolHistoryStoreMock.loadSignalHistory).toHaveBeenCalledWith('AAPL');
      expect(symbolHistoryStoreMock.loadSignalHistory).toHaveBeenCalledWith('TSLA');
    });

    it('derives card occurrences from the symbol\'s full history — trimmed at the window end, newest-first', () => {
      primeHistory('AAPL', [
        stItem('AAPL', '2026-08-25'),
        stItem('AAPL', '2026-08-21'),
        stItem('AAPL', '2026-08-14'), // pre-window — still a row (history, not window-scoped)
        stItem('AAPL', '2026-08-26'), // post-windowEnd — the viewed run can't leak the future
      ]);
      const card = facade.cards().find((c) => c.symbol === 'AAPL')!;
      expect(card.occurrences.map((o) => o.barDate)).toEqual(['2026-08-25', '2026-08-21', '2026-08-14']);
      expect(card.occurrences[0].occurrenceId).toBe('AAPL_2026-08-25_D_ST_TREND_RIDER_V1_LONG');
    });

    it('merges the 2D lane\'s firings — every timeframe lists on the one card', () => {
      primeHistory('AAPL', [
        stItem('AAPL', '2026-08-25'),
        stItem('AAPL', '2026-08-24', {
          direction: SignalDirection.SHORT,
          signalType: '2D_ST_TREND_RIDER_V2_SHORT',
          timeframe: SignalTimeframe.TWO_DAY,
        }),
      ]);
      const card = facade.cards().find((c) => c.symbol === 'AAPL')!;
      expect(card.occurrences.map((o) => o.signalType)).toEqual([
        'D_ST_TREND_RIDER_V1_LONG',
        '2D_ST_TREND_RIDER_V2_SHORT',
      ]);
      expect(card.occurrences[1].timeframe).toBe(SignalTimeframe.TWO_DAY);
    });

    it('a candidate symbol whose history lands empty (or all post-window) gets no card', () => {
      primeHistory('AAPL', [stItem('AAPL', '2026-08-26')]);
      expect(facade.cards().find((c) => c.symbol === 'AAPL')).toBeUndefined();
    });

    it('one card per symbol — mixed directions merge onto the same card', () => {
      primeHistory('AAPL', [
        stItem('AAPL', '2026-08-25', { direction: SignalDirection.SHORT, signalType: 'D_ST_TREND_RIDER_V1_SHORT' }),
        stItem('AAPL', '2026-08-21'),
      ]);
      const cards = facade.cards().filter((c) => c.symbol === 'AAPL');
      expect(cards).toHaveLength(1);
      expect(cards[0].occurrences).toHaveLength(2);
      expect(cards[0].side).toBe('sell'); // head is the newest firing
    });

    it('rows carry the item\'s bar-enriched closePrice', () => {
      primeHistory('AAPL', [stItem('AAPL', '2026-08-25', { closePrice: 210.5 })]);
      const card = facade.cards().find((c) => c.symbol === 'AAPL')!;
      expect(card.occurrences[0].closePrice).toBe(210.5);
    });

    it('visibleCards drops a card whose in-window firing does not match the direction filter (#2006 QA)', () => {
      // AAPL earned the slot via a SHORT firing on the last window day;
      // its newest LONG firing is pre-window — the card must drop under
      // direction=LONG, not render the stale row (regression guard:
      // full-history rows used to keep it visible with Nov-dated rows).
      primeHistory('AAPL', [
        stItem('AAPL', '2026-08-25', { direction: SignalDirection.SHORT, signalType: 'D_ST_TREND_RIDER_V1_SHORT' }),
        stItem('AAPL', '2026-08-14'),
      ]);
      uiStore.setDirection(SignalDirection.LONG);
      expect(facade.visibleCards().find((c) => c.symbol === 'AAPL')).toBeUndefined();
      // cards() is the unfiltered set — the model still carries it.
      expect(facade.cards().find((c) => c.symbol === 'AAPL')).toBeDefined();
    });

    it('visibleCards applies the direction filter as a within-card trim', () => {
      primeHistory('AAPL', [
        stItem('AAPL', '2026-08-25'), // LONG in-window — the newest match leads
        stItem('AAPL', '2026-08-21', { direction: SignalDirection.SHORT, signalType: 'D_ST_TREND_RIDER_V1_SHORT' }),
      ]);
      uiStore.setDirection(SignalDirection.LONG);
      const aapl = facade.visibleCards().find((c) => c.symbol === 'AAPL')!;
      expect(aapl.occurrences).toHaveLength(1);
      expect(aapl.occurrences[0].direction).toBe(SignalDirection.LONG);
      expect(aapl.side).toBe('buy');
    });

    it('visibleCards applies the list filter', () => {
      primeHistory('AAPL', [stItem('AAPL', '2026-08-25')]);
      primeHistory('TSLA', [stItem('TSLA', '2026-08-25')]);
      symbolListStoreMock.symbolLists.set({ PRIMARY: ['AAPL'] });
      uiStore.setListFilter('PRIMARY');
      expect(facade.visibleCards().map((c) => c.symbol)).toEqual(['AAPL']);
    });

    it('lookback change re-derives the window — a fresh range read fires, no reload', async () => {
      signalServiceMock.getSignalSymbolsInRange.mockClear();
      facade.setLookbackDays(2);
      await flush();
      expect(signalServiceMock.getSignalSymbolsInRange).toHaveBeenCalledWith('2026-08-24', '2026-08-25');
    });

    it('visibleCards retains card object identity across an unrelated ticket patch', () => {
      primeHistory('AAPL', [stItem('AAPL', '2026-08-25')]);
      primeHistory('TSLA', [stItem('TSLA', '2026-08-25', { direction: SignalDirection.SHORT, signalType: 'D_ST_TREND_RIDER_V1_SHORT' })]);
      const before = facade.visibleCards();
      const aaplBefore = before.find((c) => c.key === 'AAPL')!;

      // A ticket landing on TSLA rebuilds the pipeline — the unchanged
      // AAPL card must keep its object identity so its mounted chart
      // doesn't re-render (gallery perf — card identity churn made every
      // action re-render every mounted chart).
      ticketStoreMock.ticketsBySymbol.set({
        TSLA: [makeTicket('TSLA', 'sell', OrderTicketStatus.RESTING)],
      });

      const after = facade.visibleCards();
      expect(after.find((c) => c.key === 'AAPL')).toBe(aaplBefore);
      // The touched card does change identity — its status/ticket differ.
      expect(after.find((c) => c.key === 'TSLA')).not.toBe(before.find((c) => c.key === 'TSLA'));
    });

    it('NO_MEMBERSHIP list filter works on cold entry without a tracked-symbols load (#754 review)', () => {
      primeHistory('AAPL', [stItem('AAPL', '2026-08-25')]);
      primeHistory('TSLA', [stItem('TSLA', '2026-08-25')]);
      symbolListStoreMock.symbolLists.set({ PRIMARY: ['AAPL'], MONITOR: ['TSLA'] });
      uiStore.setListFilter('NO_MEMBERSHIP');
      // NO_MEMBERSHIP keys on the EXCLUSIVE lists — MONITOR membership
      // doesn't triage a symbol out of untriaged.
      expect(facade.visibleCards().map((c) => c.symbol)).toEqual(['TSLA']);
    });

    it('allFilteredOut is true only when cards exist but none are visible', () => {
      primeHistory('AAPL', [stItem('AAPL', '2026-08-25')]);
      expect(facade.allFilteredOut()).toBe(false);
      uiStore.setListFilter('EMPTY_LIST');
      expect(facade.visibleCards()).toHaveLength(0);
      expect(facade.allFilteredOut()).toBe(true);
    });
  });

  // #1990 — derived pick intersects the list pick: cards render
  // `list ∩ derived` via the facade's derivedSymbols → listContext seam.
  describe('derived filter (#1990)', () => {
    beforeEach(async () => {
      groupStoreMock.activeRunId.set(RUN_ID);
      primeWindow(['AAPL', 'TSLA']);
      facade.enterGallery();
      await flush();
      uiStore.setTimeframe(SignalTimeframe.ALL);
      uiStore.setDirection(SignalDirection.ALL);
      primeHistory('AAPL', [stItem('AAPL', '2026-08-25')]);
      primeHistory('TSLA', [stItem('TSLA', '2026-08-25')]);
    });

    it('defaults to DERIVED_ANY — the list pick alone decides the cards', () => {
      expect(facade.activeDerivedFilter()).toBe(DERIVED_ANY);
    });

    it('intersects the list pick — a list member outside the window drops', () => {
      symbolListStoreMock.symbolLists.set({ PRIMARY: ['AAPL', 'TSLA'], 'zw:w-long': ['AAPL'] });
      uiStore.setListFilter('PRIMARY');
      facade.setActiveDerivedFilter('zw:w-long');
      expect(facade.visibleCards().map((c) => c.symbol)).toEqual(['AAPL']);
    });

    it('excludes a window member that is not in the list — derived never widens the pool', () => {
      // TSLA is in the derived set but NOT in PRIMARY — the list pick drops it.
      symbolListStoreMock.symbolLists.set({ PRIMARY: ['AAPL'], 'zw:w-long': ['AAPL', 'TSLA'] });
      uiStore.setListFilter('PRIMARY');
      facade.setActiveDerivedFilter('zw:w-long');
      expect(facade.visibleCards().map((c) => c.symbol)).toEqual(['AAPL']);
    });

    it('narrows the untriaged pool — NO_MEMBERSHIP ∩ derived', () => {
      // exclusiveListKeys = ['PRIMARY']: AAPL is triaged by PRIMARY so the
      // untriaged pool is {TSLA}; TSLA is in the window → it survives.
      symbolListStoreMock.symbolLists.set({ PRIMARY: ['AAPL'], 'zw:w-long': ['TSLA'] });
      uiStore.setListFilter(NO_MEMBERSHIP);
      facade.setActiveDerivedFilter('zw:w-long');
      expect(facade.visibleCards().map((c) => c.symbol)).toEqual(['TSLA']);
    });

    it('also narrows the ALL list pick — ALL ∩ derived', () => {
      symbolListStoreMock.symbolLists.set({ 'zw:w-long': ['AAPL'] });
      uiStore.setListFilter('ALL');
      facade.setActiveDerivedFilter('zw:w-long');
      expect(facade.visibleCards().map((c) => c.symbol)).toEqual(['AAPL']);
    });

    it('a derived key absent from symbolLists narrows to empty — never pass-through', () => {
      uiStore.setListFilter('ALL');
      facade.setActiveDerivedFilter('zw:w-short'); // real key, no members in the record
      expect(facade.visibleCards()).toEqual([]);
      expect(facade.allFilteredOut()).toBe(true);
    });

    it('DERIVED_ANY restores the full list pool — the intersect clears', () => {
      symbolListStoreMock.symbolLists.set({ 'zw:w-long': ['AAPL'] });
      uiStore.setListFilter('ALL');
      facade.setActiveDerivedFilter('zw:w-long');
      facade.setActiveDerivedFilter(DERIVED_ANY);
      expect(facade.visibleCards().map((c) => c.symbol)).toEqual(['AAPL', 'TSLA']);
    });

    it('derivedFilterOptionGroups exposes the store groupings for the second dropdown', () => {
      const groups = [
        { label: 'Zone window (W)', options: [{ value: 'zw:w-long', label: 'Long window open' }] },
      ];
      symbolListStoreMock.derivedFilterOptionGroups.set(groups);
      expect(facade.derivedFilterOptionGroups()).toEqual(groups);
    });
  });

  describe('groups (#783) — signal-review dimensions', () => {
    beforeEach(async () => {
      groupStoreMock.activeRunId.set(RUN_ID);
      primeWindow(
        ['AAPL', 'TSLA'],
        [makeProfile('AAPL', { sector: 'Tech', marketCap: 100 }), makeProfile('TSLA', { sector: 'Tech', marketCap: 50 })],
      );
      facade.enterGallery();
      await flush();
      uiStore.setTimeframe(SignalTimeframe.ALL);
      uiStore.setDirection(SignalDirection.ALL);
      uiStore.setListFilter('ALL');
      primeHistory('AAPL', [stItem('AAPL', '2026-08-25')]);
      primeHistory('TSLA', [stItem('TSLA', '2026-08-25', { direction: SignalDirection.SHORT, signalType: 'D_ST_TREND_RIDER_V1_SHORT' })]);
      // Page default is NONE (#762) — these tests exercise dimension grouping.
      facade.setGroupDimension(GroupDimension.SECTOR);
    });

    it('groups visible cards by sector alphabetically', () => {
      const groups = facade.groups();
      expect(groups.map((g) => g.key)).toEqual(['sector:Tech']);
      expect(groups[0].cards.map((c) => c.key).sort()).toEqual(['AAPL', 'TSLA']);
    });

    it('regroups when the dimension changes', () => {
      expect(facade.groups().map((g) => g.label)).toEqual(['Tech']);
      // No industry on the profiles → all land in (Unknown).
      facade.setGroupDimension(GroupDimension.INDUSTRY);
      expect(facade.groups().map((g) => g.label)).toEqual(['(Unknown)']);
    });

    it('defaults to the flat ungrouped mode (#762)', () => {
      uiStore.setGroupDimension(GroupDimension.NONE);
      expect(facade.ungrouped()).toBe(true);
      expect(facade.groups()).toEqual([]);
      expect(facade.flatCards().map((c) => c.symbol)).toEqual(['AAPL', 'TSLA']);
    });

    it('groups reflect the active filter', () => {
      uiStore.setDirection(SignalDirection.SHORT);
      const groups = facade.groups();
      expect(groups).toHaveLength(1);
      expect(groups[0].cards.map((c) => c.key)).toEqual(['TSLA']);
    });

    it('groups default to collapsed; setGroupExpanded expands one', () => {
      expect(facade.expandedGroups()['sector:Tech'] ?? false).toBe(false);
      facade.setGroupExpanded('sector:Tech', true);
      expect(facade.expandedGroups()['sector:Tech']).toBe(true);
    });

    it('expansion state is isolated across dimensions via prefixed keys', () => {
      facade.setGroupExpanded('sector:Tech', true);
      expect(facade.expandedGroups()['sector:Tech']).toBe(true);
      expect(facade.expandedGroups()['industry:Tech'] ?? false).toBe(false);
    });

    it('toggleAllGroups expands all then collapses all', () => {
      expect(facade.allGroupsExpanded()).toBe(false);
      facade.toggleAllGroups();
      expect(facade.allGroupsExpanded()).toBe(true);
      expect(facade.expandedGroups()['sector:Tech']).toBe(true);
      facade.toggleAllGroups();
      expect(facade.allGroupsExpanded()).toBe(false);
    });
  });

  describe('flat mode (#820) — GroupDimension.NONE', () => {
    beforeEach(async () => {
      groupStoreMock.activeRunId.set(RUN_ID);
      primeWindow(
        ['SMALL', 'BIG', 'MID', 'NOCAP'],
        [
          makeProfile('SMALL', { sector: 'Tech', marketCap: 10 }),
          makeProfile('BIG', { sector: 'Tech', marketCap: 100 }),
          makeProfile('MID', { sector: 'Energy', marketCap: 50 }),
          makeProfile('NOCAP', { sector: 'Tech' }),
        ],
      );
      facade.enterGallery();
      await flush();
      uiStore.setTimeframe(SignalTimeframe.ALL);
      uiStore.setDirection(SignalDirection.ALL);
      uiStore.setListFilter('ALL');
      for (const sym of ['SMALL', 'BIG', 'MID', 'NOCAP']) {
        const short = sym === 'MID';
        primeHistory(sym, [stItem(sym, '2026-08-25', {
          direction: short ? SignalDirection.SHORT : SignalDirection.LONG,
          signalType: short ? 'D_ST_TREND_RIDER_V1_SHORT' : 'D_ST_TREND_RIDER_V1_LONG',
        })]);
      }
      facade.setGroupDimension(GroupDimension.NONE);
    });

    it('exposes ungrouped state and flat cards sorted market-cap desc', () => {
      expect(facade.ungrouped()).toBe(true);
      // Missing market cap sorts last (treated as 0).
      expect(facade.flatCards().map((c) => c.symbol)).toEqual(
        ['BIG', 'MID', 'SMALL', 'NOCAP'],
      );
    });

    it('emits no dimension groups — the Actioned section stays the only collection', () => {
      expect(facade.groups()).toEqual([]);
      // A session-rejected card still collects in the Actioned section.
      actionsServiceMock.rejectedCards.set(new Map([['MID', '2026-08-26T00:00:00Z']]));
      expect(facade.groups()).toEqual([]);
      expect(facade.actionedCards().map((c) => c.symbol)).toEqual(['MID']);
      expect(facade.flatCards().map((c) => c.symbol)).toEqual(['BIG', 'SMALL', 'NOCAP']);
    });

    it('flat cards respect the active filters', () => {
      uiStore.setDirection(SignalDirection.SHORT);
      expect(facade.flatCards().map((c) => c.symbol)).toEqual(['MID']);
    });

    it('grouped modes unaffected after switching back', () => {
      facade.setGroupDimension(GroupDimension.SECTOR);
      expect(facade.ungrouped()).toBe(false);
      expect(facade.groups().map((g) => g.key)).toEqual(
        ['sector:Energy', 'sector:Tech'],
      );
      // Within-group order is still market-cap desc.
      expect(facade.groups()[1].cards.map((c) => c.symbol)).toEqual(
        ['BIG', 'SMALL', 'NOCAP'],
      );
    });
  });

  describe('action status + actioned model (#755)', () => {
    beforeEach(async () => {
      groupStoreMock.activeRunId.set(RUN_ID);
      primeWindow(
        ['AAPL', 'TSLA'],
        [makeProfile('AAPL', { sector: 'Tech', marketCap: 100 }), makeProfile('TSLA', { sector: 'Tech', marketCap: 50 })],
      );
      facade.enterGallery();
      await flush();
      uiStore.setTimeframe(SignalTimeframe.ALL);
      uiStore.setDirection(SignalDirection.ALL);
      uiStore.setListFilter('ALL');
      primeHistory('AAPL', [stItem('AAPL', '2026-08-25')]);
      primeHistory('TSLA', [stItem('TSLA', '2026-08-25', { direction: SignalDirection.SHORT, signalType: 'D_ST_TREND_RIDER_V1_SHORT' })]);
      facade.setGroupDimension(GroupDimension.SECTOR);
    });

    it('Monitor membership does not sink cards — a monitored symbol stays actionable (#762 QA)', () => {
      primeHistory('TSLA', [
        stItem('TSLA', '2026-08-25'),
        stItem('TSLA', '2026-08-25', { direction: SignalDirection.SHORT, signalType: 'D_ST_TREND_RIDER_V1_SHORT' }),
      ]);
      symbolListStoreMock.symbolLists.set({ MONITOR: ['TSLA'] });

      const groups = facade.groups();
      expect(groups.map((g) => g.key)).toEqual(['sector:Tech']);
      expect(groups[0].cards.map((c) => c.key).sort()).toEqual(['AAPL', 'TSLA']);
      expect(facade.actionedCards()).toEqual([]);
    });

    it('a filled ticket parks its card; a resting ticket stays in its group', () => {
      ticketStoreMock.ticketsBySymbol.set({
        AAPL: [makeTicket('AAPL', 'buy', OrderTicketStatus.FILLED)],
        TSLA: [makeTicket('TSLA', 'sell', OrderTicketStatus.RESTING)],
      });

      const groups = facade.groups();
      expect(groups.map((g) => g.key)).toEqual(['sector:Tech']);
      expect(groups[0].cards.map((c) => `${c.key}:${c.status}`)).toEqual(['TSLA:resting']);
      expect(facade.actionedCards().map((c) => `${c.key}:${c.status}`)).toEqual(['AAPL:settled']);
    });

    it('actioned cards order by action time desc', () => {
      ticketStoreMock.ticketsBySymbol.set({
        AAPL: [makeTicket('AAPL', 'buy', OrderTicketStatus.FILLED, { updatedAt: '2026-08-20T00:00:00Z' })],
        TSLA: [makeTicket('TSLA', 'sell', OrderTicketStatus.FAILED, { updatedAt: '2026-08-27T00:00:00Z' })],
      });
      expect(facade.actionedCards().map((c) => c.key)).toEqual(['TSLA', 'AAPL']);
    });

    it('actionedGroups buckets per status in attention order — failed, settled, rejected — and drops empty buckets', () => {
      signalServiceMock.getSignalSymbolsInRange.mockReturnValue(of(['AAPL', 'TSLA', 'MSFT']));
      signalServiceMock.getAllSymbols.mockReturnValue(of([
        makeProfile('AAPL', { sector: 'Tech', marketCap: 100 }),
        makeProfile('TSLA', { sector: 'Tech', marketCap: 50 }),
        makeProfile('MSFT', { sector: 'Tech', marketCap: 80 }),
      ]));
      facade.refresh();
      primeHistory('MSFT', [stItem('MSFT', '2026-08-25')]);
      return flush().then(() => {
        ticketStoreMock.ticketsBySymbol.set({
          AAPL: [makeTicket('AAPL', 'buy', OrderTicketStatus.FILLED, { updatedAt: '2026-08-20T00:00:00Z' })],
          TSLA: [makeTicket('TSLA', 'sell', OrderTicketStatus.FAILED, { updatedAt: '2026-08-27T00:00:00Z' })],
        });
        actionsServiceMock.rejectedCards.set(new Map([['MSFT', '2026-08-26T00:00:00Z']]));

        const groups = facade.actionedGroups();
        expect(groups.map((g) => `${g.status}:${g.cards.map((c) => c.key).join(',')}`)).toEqual([
          'failed:TSLA',
          'settled:AAPL',
          'rejected:MSFT',
        ]);
      });
    });

    it('no Actioned section renders when nothing is actioned', () => {
      expect(facade.groups().map((g) => g.key)).toEqual(['sector:Tech']);
      expect(facade.actionedCards()).toEqual([]);
    });

    it('a session-rejected card sinks whole — card-level, occurrences stay reachable (#1017)', () => {
      primeHistory('AAPL', [
        stItem('AAPL', '2026-08-25'),
        stItem('AAPL', '2026-08-21', { signalType: 'D_ST_TREND_RIDER_V2_LONG' }),
      ]);
      actionsServiceMock.rejectedCards.set(new Map([['AAPL', '2026-08-26T00:00:00Z']]));

      const groups = facade.groups();
      expect(groups.map((g) => g.key)).toEqual(['sector:Tech']);
      // Reject is card-level — no per-occurrence trim: rejecting the card
      // sinks the whole thing, occurrences intact so its context stays
      // reachable in Actioned (Restore on-page).
      expect(groups[0].cards.map((c) => c.key)).toEqual(['TSLA']);
      const aapl = facade.actionedCards().find((c) => c.symbol === 'AAPL')!;
      expect(aapl.status).toBe('rejected');
      expect(aapl.occurrences).toHaveLength(2);
    });
  });

  describe('refresh', () => {
    it('switches to a newer completed run when one has landed', () => {
      groupStoreMock.activeRunId.set('run-old');
      agentStoreMock.latestCompletedRun.set({ id: RUN_ID, marketDate: MARKET_DATE });
      facade.refresh();
      expect(groupStoreMock.setActiveRun).toHaveBeenCalledWith(RUN_ID, MARKET_DATE);
    });

    it('reloads the window when no newer run exists', async () => {
      groupStoreMock.activeRunId.set(RUN_ID);
      agentStoreMock.latestCompletedRun.set({ id: RUN_ID, marketDate: MARKET_DATE });
      primeWindow(['AAPL']);
      facade.refresh();
      await flush();
      expect(groupStoreMock.setActiveRun).not.toHaveBeenCalled();
      expect(signalServiceMock.getSignalSymbolsInRange).toHaveBeenCalled();
      expect(ticketStoreMock.loadTickets).toHaveBeenCalled();
    });

    it('re-reads the SPY series on refresh — a new trading day can land between clicks', async () => {
      groupStoreMock.activeRunId.set(RUN_ID);
      agentStoreMock.latestCompletedRun.set({ id: RUN_ID, marketDate: MARKET_DATE });
      primeWindow(['AAPL']);
      facade.enterGallery();
      await flush();
      expect(barReadMock.getAllDailyBars$).toHaveBeenCalledTimes(1);
      facade.refresh();
      await flush();
      expect(barReadMock.getAllDailyBars$).toHaveBeenCalledTimes(2);
    });

    it('does not reset page filters (unlike enterGallery)', () => {
      groupStoreMock.activeRunId.set(RUN_ID);
      agentStoreMock.latestCompletedRun.set({ id: RUN_ID, marketDate: MARKET_DATE });
      uiStore.setTimeframe(SignalTimeframe.WEEKLY);
      uiStore.setLookbackDays(2);
      facade.refresh();
      expect(uiStore.timeframe()).toBe(SignalTimeframe.WEEKLY);
      expect(uiStore.lookbackDays()).toBe(2);
    });

    it('starts the runs stream when no run is active at all', () => {
      facade.refresh();
      expect(agentStoreMock.loadData).toHaveBeenCalled();
    });

    it('is refreshing while the window enumeration is in flight', async () => {
      groupStoreMock.activeRunId.set(RUN_ID);
      agentStoreMock.latestCompletedRun.set({ id: RUN_ID, marketDate: MARKET_DATE });
      // A never-resolving range read keeps the flag up.
      signalServiceMock.getSignalSymbolsInRange.mockReturnValue(NEVER);
      facade.refresh();
      TestBed.tick(); // fire the reload-seq effect → loadWindow
      expect(facade.refreshing()).toBe(true);
      await flush();
      expect(facade.refreshing()).toBe(true);
    });

    it('reloads tickets on the promote path — setActiveRun does not cascade them (#838 review)', () => {
      groupStoreMock.activeRunId.set('run-old');
      agentStoreMock.latestCompletedRun.set({ id: RUN_ID, marketDate: MARKET_DATE });
      facade.refresh();
      expect(ticketStoreMock.loadTickets).toHaveBeenCalled();
    });

    it('forces a paper-claims re-warm on both refresh paths (#2082)', () => {
      // Same-run path.
      groupStoreMock.activeRunId.set(RUN_ID);
      agentStoreMock.latestCompletedRun.set({ id: RUN_ID, marketDate: MARKET_DATE });
      facade.refresh();
      expect(actionsServiceMock.warmPaperClaims).toHaveBeenCalledWith(true);

      // Promote path.
      agentStoreMock.latestCompletedRun.set({ id: 'run-new', marketDate: '2026-08-26' });
      facade.refresh();
      expect(actionsServiceMock.warmPaperClaims).toHaveBeenCalledTimes(2);
    });

    it('evicts the card-chart bar + history caches on both refresh paths (#838 review M4)', () => {
      // Same-run path.
      groupStoreMock.activeRunId.set(RUN_ID);
      agentStoreMock.latestCompletedRun.set({ id: RUN_ID, marketDate: MARKET_DATE });
      facade.refresh();
      expect(cardChartStoreMock.clearCache).toHaveBeenCalledTimes(1);
      expect(symbolHistoryStoreMock.clearCache).toHaveBeenCalledTimes(1);

      // Promote path — cached bars/history from the old run's symbols must
      // not hide the new run's trading day.
      agentStoreMock.latestCompletedRun.set({ id: 'run-new', marketDate: '2026-08-26' });
      facade.refresh();
      expect(cardChartStoreMock.clearCache).toHaveBeenCalledTimes(2);
      expect(symbolHistoryStoreMock.clearCache).toHaveBeenCalledTimes(2);
    });
  });

  describe('pageInitializing', () => {
    it('is true before the runs stream emits and no run is active', () => {
      expect(facade.pageInitializing()).toBe(true);
    });

    it('stays true in the window between runs emission and auto-select (#754 r2)', () => {
      // runsReceived + latestCompletedRun emitted but the constructor effect
      // hasn't fired setActiveRun yet — without the latestCompletedRun check
      // the grid would flash "No signals for this run" for that frame.
      agentStoreMock.runsReceived.set(true);
      agentStoreMock.latestCompletedRun.set({ id: RUN_ID, marketDate: MARKET_DATE });
      expect(facade.pageInitializing()).toBe(true);
    });

    it('is false once a run is active and all loads have settled', async () => {
      groupStoreMock.activeRunId.set(RUN_ID);
      primeWindow(['AAPL']);
      facade.enterGallery();
      await flush();
      primeHistory('AAPL', [stItem('AAPL', '2026-08-25')]);
      expect(facade.pageInitializing()).toBe(false);
    });

    it('stays true while the window enumeration is in flight', () => {
      groupStoreMock.activeRunId.set(RUN_ID);
      signalServiceMock.getSignalSymbolsInRange.mockReturnValue(NEVER);
      facade.enterGallery();
      TestBed.tick(); // fire the reload-seq effect → loadWindow
      expect(facade.pageInitializing()).toBe(true);
    });

    it('stays true while a candidate\'s signal history streams (#2006)', async () => {
      groupStoreMock.activeRunId.set(RUN_ID);
      primeWindow(['AAPL']);
      facade.enterGallery();
      await flush();
      historyLoading.set({ AAPL: true });
      expect(facade.pageInitializing()).toBe(true);
      // History lands → settled.
      historyLoading.set({});
      primeHistory('AAPL', [stItem('AAPL', '2026-08-25')]);
      expect(facade.pageInitializing()).toBe(false);
    });

    it('a candidate whose history read failed is settled, not pending — the card just lacks occurrences', async () => {
      groupStoreMock.activeRunId.set(RUN_ID);
      primeWindow(['AAPL']);
      facade.enterGallery();
      await flush();
      // Store contract: failures settle uncached + not-loading (retryable
      // on next load) — pending can't latch on a failed read.
      expect(facade.pageInitializing()).toBe(false);
      expect(facade.dataPending()).toBe(false);
    });
  });

  describe('dataPending (#762)', () => {
    it('is false with no active run', () => {
      expect(facade.dataPending()).toBe(false);
    });

    it('stays true while a late candidate streams after first cards exist', async () => {
      groupStoreMock.activeRunId.set(RUN_ID);
      primeWindow(['AAPL', 'TSLA']);
      facade.enterGallery();
      await flush();
      // AAPL landed and produced a card; TSLA's history is still in flight —
      // the flash window where the empty state used to show.
      primeHistory('AAPL', [stItem('AAPL', '2026-08-25')]);
      historyLoading.set({ TSLA: true });
      expect(facade.cards().length).toBeGreaterThan(0);
      expect(facade.dataPending()).toBe(true);

      historyLoading.set({});
      primeHistory('TSLA', [stItem('TSLA', '2026-08-25')]);
      expect(facade.dataPending()).toBe(false);
    });

    it('is true during a same-run window reload', () => {
      groupStoreMock.activeRunId.set(RUN_ID);
      signalServiceMock.getSignalSymbolsInRange.mockReturnValue(NEVER);
      facade.enterGallery();
      TestBed.tick(); // fire the reload-seq effect → loadWindow
      expect(facade.dataPending()).toBe(true);
    });
  });

  describe('loadError', () => {
    it('surfaces a failed range read as the empty-state message', async () => {
      groupStoreMock.activeRunId.set(RUN_ID);
      signalServiceMock.getSignalSymbolsInRange.mockReturnValue(throwError(() => new Error('range read failed')));
      facade.enterGallery();
      await flush();
      expect(facade.loadError()).toBe('range read failed');
    });

    it('clears on the next successful enumeration', async () => {
      groupStoreMock.activeRunId.set(RUN_ID);
      signalServiceMock.getSignalSymbolsInRange.mockReturnValue(throwError(() => new Error('range read failed')));
      facade.enterGallery();
      await flush();
      expect(facade.loadError()).toBe('range read failed');

      signalServiceMock.getSignalSymbolsInRange.mockReturnValue(of(['AAPL']));
      signalServiceMock.getAllSymbols.mockReturnValue(of([makeProfile('AAPL')]));
      facade.refresh();
      await flush();
      expect(facade.loadError()).toBeNull();
    });
  });

  describe('selection — select and compare (#2093)', () => {
    beforeEach(async () => {
      groupStoreMock.activeRunId.set(RUN_ID);
      primeWindow(
        ['AAPL', 'TSLA'],
        [makeProfile('AAPL', { marketCap: 100 }), makeProfile('TSLA', { marketCap: 50 })],
      );
      facade.enterGallery();
      await flush();
      uiStore.setTimeframe(SignalTimeframe.ALL);
      uiStore.setDirection(SignalDirection.ALL);
      uiStore.setListFilter('ALL');
      primeHistory('AAPL', [stItem('AAPL', '2026-08-25')]);
      primeHistory('TSLA', [stItem('TSLA', '2026-08-25')]);
    });

    it('mode all ignores the selection record entirely — checking a card narrows nothing', () => {
      facade.toggleCardSelected('AAPL');
      expect(facade.visibleCards().map((c) => c.key).sort()).toEqual(['AAPL', 'TSLA']);
      expect(facade.cardCount()).toBe(2);
    });

    it('mode selected subtracts every unchecked card from every surface', () => {
      facade.toggleCardSelected('AAPL');
      facade.setSelectionMode('selected');
      expect(facade.visibleCards().map((c) => c.key)).toEqual(['AAPL']);
      expect(facade.flatCards().map((c) => c.key)).toEqual(['AAPL']);
      expect(facade.cardCount()).toBe(1);
      // cards() is the un-narrowed pool — selection is subtract-only, not
      // a card-list mutation.
      expect(facade.cards().length).toBe(2);
    });

    it('the Actioned section subtracts too — a checked actioned card stays, the rest hide', () => {
      ticketStoreMock.ticketsBySymbol.set({
        AAPL: [makeTicket('AAPL', 'buy', OrderTicketStatus.FILLED)],
      });
      expect(facade.actionedCards().map((c) => c.key)).toEqual(['AAPL']);

      facade.setSelectionMode('selected');
      facade.toggleCardSelected('AAPL');
      expect(facade.actionedCards().map((c) => `${c.key}:${c.status}`)).toEqual(['AAPL:settled']);
      expect(facade.flatCards()).toEqual([]); // TSLA unchecked → hidden

      facade.toggleCardSelected('AAPL'); // uncheck the only selected card —
      // the set empties → mode snaps to 'all' (#2094 review), so the
      // actioned card repopulates instead of stranding an empty view.
      expect(facade.actionedCards().map((c) => c.key)).toEqual(['AAPL']);
    });

    it('subtract-only — a selected card filtered out by the list pick stays hidden', () => {
      symbolListStoreMock.symbolLists.set({ PRIMARY: ['TSLA'] });
      facade.toggleCardSelected('AAPL');
      facade.setSelectionMode('selected');
      uiStore.setListFilter('PRIMARY'); // AAPL is not a member → filters drop it
      expect(facade.visibleCards()).toEqual([]);
      expect(facade.selectedAllHidden()).toBe(true);
      // The check survives invisibly — loosen the filter and it reappears.
      uiStore.setListFilter('ALL');
      expect(facade.visibleCards().map((c) => c.key)).toEqual(['AAPL']);
    });

    it('a dead key (no card in the run) is harmless and counts toward the selection', () => {
      facade.toggleCardSelected('GHOST');
      expect(facade.selectedCount()).toBe(1);
      facade.setSelectionMode('selected');
      expect(facade.visibleCards()).toEqual([]);
      expect(facade.selectedAllHidden()).toBe(true);
    });

    it('unchecking a card in selected mode removes it instantly', () => {
      facade.toggleCardSelected('AAPL');
      facade.toggleCardSelected('TSLA');
      facade.setSelectionMode('selected');
      expect(facade.visibleCards().length).toBe(2);
      facade.toggleCardSelected('AAPL');
      expect(facade.visibleCards().map((c) => c.key)).toEqual(['TSLA']);
    });

    it('clearSelection empties the set AND returns to all mode — the full list repopulates', () => {
      facade.toggleCardSelected('AAPL');
      facade.setSelectionMode('selected');
      facade.clearSelection();
      expect(uiStore.selectedCards()).toEqual({});
      expect(uiStore.selectionMode()).toBe('all');
      expect(facade.visibleCards().length).toBe(2);
    });

    it('selectedKeys exposes the record as a Set for group/card binding', () => {
      facade.toggleCardSelected('AAPL');
      facade.toggleCardSelected('TSLA');
      expect(facade.selectedKeys()).toEqual(new Set(['AAPL', 'TSLA']));
      facade.toggleCardSelected('TSLA');
      expect(facade.selectedKeys()).toEqual(new Set(['AAPL']));
    });

    it('selectionEmpty / selectedAllHidden truth table', () => {
      // mode all → both false regardless of the record
      facade.toggleCardSelected('AAPL');
      expect(facade.selectionEmpty()).toBe(false);
      expect(facade.selectedAllHidden()).toBe(false);

      // selected mode + 0 selected → selectionEmpty
      facade.clearSelection();
      facade.setSelectionMode('selected');
      expect(facade.selectionEmpty()).toBe(true);
      expect(facade.selectedAllHidden()).toBe(false);
      // allFilteredOut is also true — cards exist, none visible — but the
      // page checks the selection states first, so it never reads as a
      // filter miss.
      expect(facade.allFilteredOut()).toBe(true);

      // selected mode + selected>0 + all filtered out → selectedAllHidden
      facade.toggleCardSelected('AAPL');
      symbolListStoreMock.symbolLists.set({ PRIMARY: ['TSLA'] });
      uiStore.setListFilter('PRIMARY');
      expect(facade.selectionEmpty()).toBe(false);
      expect(facade.selectedAllHidden()).toBe(true);

      // selected mode + a visible selected card → both false
      uiStore.setListFilter('ALL');
      expect(facade.selectionEmpty()).toBe(false);
      expect(facade.selectedAllHidden()).toBe(false);
    });

    it('card identity survives a mode round-trip — retainGalleryCards still guards the linkedSignal', () => {
      const before = facade.visibleCards().find((c) => c.key === 'AAPL');
      facade.toggleCardSelected('TSLA');
      facade.setSelectionMode('selected');
      facade.setSelectionMode('all');
      const after = facade.visibleCards().find((c) => c.key === 'AAPL');
      expect(before).toBe(after);
    });

    it('enterGallery preserves the selection — session-scoped across page entry', async () => {
      // Re-entry resets listFilter to PRIMARY — AAPL must be a member for
      // the check to stay visible after the reset.
      symbolListStoreMock.symbolLists.set({ PRIMARY: ['AAPL'] });
      facade.toggleCardSelected('AAPL');
      facade.setSelectionMode('selected');
      uiStore.setTimeframe(SignalTimeframe.WEEKLY);
      facade.enterGallery();
      expect(uiStore.selectedCards()).toEqual({ AAPL: true });
      expect(uiStore.selectionMode()).toBe('selected');
      expect(uiStore.timeframe()).toBe(SignalTimeframe.DAILY); // other fields reset
      await flush();
      // AAPL re-fires in the re-enumerated window → still narrowed to it.
      primeHistory('AAPL', [stItem('AAPL', '2026-08-25')]);
      expect(facade.visibleCards().map((c) => c.key)).toEqual(['AAPL']);
    });
  });
});
