/**
 * Specs for PortfolioGalleryViewComponent (#926/#950-951) — page shell
 * states, header wiring, flat/group-sorted card rendering, and the
 * (currently dormant) expando path + expansion persistence. Facade is a
 * signal stub.
 */
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { By } from '@angular/platform-browser';
import { of, Observable } from 'rxjs';

import { PortfolioGalleryViewComponent } from './portfolio-gallery-view.component';
import { PortfolioGalleryFacade } from './portfolio-gallery.facade';
import { GalleryCardChartStore } from '../../../savant-trader/stores/gallery-card-chart.store';
import { PositionGroupDimension, PositionCard, PositionCardGroup } from './utils/position-cards.util';
import { DERIVED_ANY, SignalTimeframe } from '../../../savant-trader/common/constants';
import { RhSelectMenuComponent } from '../../../savant-trader/components/rh-select-menu/rh-select-menu.component';
import type { PortfolioGallerySummary } from './portfolio-gallery.facade';
import { DsDialogService } from '../../../../shared/ds/ds-dialog';
import { ClosePositionDialogComponent } from '../../components/close-position-dialog/close-position-dialog.component';
import { StopLossDialogComponent } from '../../components/stop-loss-dialog/stop-loss-dialog.component';
import { PositionCardComponent } from './components/position-card/position-card.component';
import { EquityPositionWithPnL } from '../../portfolio-dashboard.types';
import { BrokerOrder } from '../../../../core/robinhood-mcp/types/robinhood-mcp.types';
import { makeOrder } from '../../portfolio-dashboard.spec-fixtures';

function makeCard(symbol: string, overrides: Partial<PositionCard> = {}): PositionCard {
  return {
    key: `acct:${symbol}`,
    accountNumber: 'acct',
    symbol,
    side: 'long',
    quantity: 10,
    averageCost: 100,
    marketPrice: 110,
    dayChange: 2,
    dayChangePct: 1.9,
    unrealizedPnl: 100,
    unrealizedPnlPct: 10,
    marketValue: 1100,
    daysHeld: 5,
    bucketName: null,
    protected: false,
    stopPrice: null,
    stopDistancePct: null,
    openOrders: [],
    companyName: `${symbol} Co`,
    sector: 'Tech',
    industry: 'Software',
    capTier: 'mega',
    marketCap: 1e12,
    ...overrides,
  };
}

function makeSummary(overrides: Partial<PortfolioGallerySummary> = {}): PortfolioGallerySummary {
  return {
    totalValue: 100000,
    equityValue: 80000,
    cash: 20000,
    buyingPower: 40000,
    dayPnl: 250,
    unrealizedPnl: 1500,
    unprotectedCount: 2,
    ...overrides,
  };
}

function facadeStub() {
  return {
    summary: signal(makeSummary()),
    cardCount: signal(0),
    totalCardCount: signal(0),
    side: signal('all'),
    chartTimeframe: signal(SignalTimeframe.DAILY),
    listFilter: signal('ALL'),
    filterOptionGroups: signal([]),
    derivedFilterOptionGroups: signal([]),
    activeDerivedFilter: signal(DERIVED_ANY),
    setActiveDerivedFilter: jest.fn(),
    groupDimension: signal(PositionGroupDimension.NONE),
    refreshing: signal(false),
    flatCards: signal<PositionCard[]>([]),
    orderedCards: signal<PositionCard[]>([]),
    groups: signal<PositionCardGroup[]>([]),
    ungrouped: signal(true),
    expandedGroups: signal<Record<string, boolean>>({}),
    allGroupsExpanded: signal(false),
    toggleAllGroups: jest.fn(),
    setGroupExpanded: jest.fn(),
    initialLoading: signal(false),
    loadError: signal<string | null>(null),
    partialErrors: signal<string[]>([]),
    noPositions: signal(false),
    allFilteredOut: signal(false),
    noAgenticAccount: signal(false),
    enterPage: jest.fn(),
    refresh: jest.fn(),
    setSide: jest.fn(),
    setListFilter: jest.fn(),
    setGroupDimension: jest.fn(),
    setChartTimeframe: jest.fn(),
    // #953 action seams
    equityPositionFor: jest.fn<EquityPositionWithPnL | null, [string]>(() => null),
    updatableStops: signal(new Map<string, BrokerOrder[]>()),
    peakContext: jest.fn(() => ({ peak: null, peaksPending: false })),
    reconcileOrders: jest.fn(),
  };
}

function withPnl(overrides: Partial<EquityPositionWithPnL> = {}): EquityPositionWithPnL {
  return {
    symbol: 'AAPL',
    quantity: 10,
    averageBuyPrice: 100,
    sharesHeldForSells: 0,
    currentPrice: 110,
    pnl: 100,
    pnlPercent: 10,
    closed: false,
    entryDate: '2026-10-01T00:00:00Z',
    ...overrides,
  };
}

describe('PortfolioGalleryViewComponent', () => {
  let fixture: ComponentFixture<PortfolioGalleryViewComponent>;
  let stub: ReturnType<typeof facadeStub>;
  let dialogOpen: jest.Mock;
  let dialogResult$: Observable<boolean | undefined>;

  beforeEach(async () => {
    stub = facadeStub();
    dialogResult$ = of(undefined);
    dialogOpen = jest.fn(() => ({ afterClosed: () => dialogResult$ }));
    await TestBed.configureTestingModule({
      imports: [PortfolioGalleryViewComponent],
      providers: [
        provideZonelessChangeDetection(),
        provideNoopAnimations(),
        { provide: PortfolioGalleryFacade, useValue: stub },
        { provide: GalleryCardChartStore, useValue: { prefetch: jest.fn(), clearCache: jest.fn() } },
        { provide: DsDialogService, useValue: { open: dialogOpen } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(PortfolioGalleryViewComponent);
    fixture.detectChanges();
  });

  /** Render one card and emit an action on its component — the same path
   *  a button click takes. */
  function emitCardAction(type: 'close' | 'stop', card: PositionCard): void {
    stub.orderedCards.set([card]);
    stub.cardCount.set(1);
    stub.totalCardCount.set(1);
    fixture.detectChanges();
    const cardComp = fixture.debugElement
      .query(By.css('app-position-card'))!
      .componentInstance as PositionCardComponent;
    cardComp.action.emit({ type, card });
  }

  it('calls enterPage on init', () => {
    expect(stub.enterPage).toHaveBeenCalled();
  });

  it('renders the summary strip values', () => {
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('Total Value');
    expect(text).toContain('$100,000');
    expect(text).toContain('Buying Power');
    expect(text).toContain('Unprotected');
  });

  it('renders the Group dropdown with Allocation Bucket first', () => {
    fixture.detectChanges();
    const selects = fixture.debugElement.queryAll(By.css('app-rh-select-menu'));
    expect(selects.length).toBe(3);
    const group = selects[0].componentInstance as RhSelectMenuComponent<PositionGroupDimension>;
    expect(group.label()).toBe('Group');
    expect(group.options().map((o) => o.label)).toEqual([
      'Bucket', 'Sector', 'Industry', 'Market Cap', 'None',
    ]);
  });

  it('renders one position-card per ordered card in ungrouped mode', () => {
    stub.orderedCards.set([makeCard('AAPL'), makeCard('MSFT', { side: 'short' })]);
    stub.cardCount.set(2);
    stub.totalCardCount.set(2);
    fixture.detectChanges();
    const cards = fixture.nativeElement.querySelectorAll('app-position-card');
    expect(cards.length).toBe(2);
    expect(fixture.nativeElement.textContent).toContain('AAPL');
    expect(fixture.nativeElement.textContent).toContain('SHORT');
  });

  it('grouped mode renders the group-sorted cards in the flat grid — no expandos', () => {
    stub.ungrouped.set(false);
    stub.groupDimension.set(PositionGroupDimension.BUCKET);
    // Facade flattens groups back into orderedCards — Growth's card first.
    stub.groups.set([
      { key: 'BUCKET:Growth', label: 'Growth', cards: [makeCard('AAPL')] },
      { key: 'BUCKET:(Unassigned)', label: '(Unassigned)', cards: [makeCard('MSFT')] },
    ]);
    stub.orderedCards.set([makeCard('AAPL'), makeCard('MSFT')]);
    stub.cardCount.set(2);
    stub.totalCardCount.set(2);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('app-position-gallery-group').length).toBe(0);
    const cards = fixture.nativeElement.querySelectorAll('.pg-grid app-position-card');
    expect(cards.length).toBe(2);
    expect(cards[0].textContent).toContain('AAPL');
    expect(cards[1].textContent).toContain('MSFT');
  });

  // Plain-field flag flips need markForCheck — zoneless CD only renders
  // dirty views, and mutating a non-signal field doesn't mark any.
  const flipExpandos = (on: boolean) => {
    fixture.componentInstance.useExpandos = on;
    fixture.componentRef.changeDetectorRef.markForCheck();
  };

  it('useExpandos restores the expando groups in grouped mode', () => {
    flipExpandos(true);
    stub.ungrouped.set(false);
    stub.groupDimension.set(PositionGroupDimension.BUCKET);
    stub.groups.set([
      { key: 'BUCKET:Growth', label: 'Growth', cards: [makeCard('AAPL')] },
      { key: 'BUCKET:(Unassigned)', label: '(Unassigned)', cards: [makeCard('MSFT')] },
    ]);
    stub.cardCount.set(2);
    stub.totalCardCount.set(2);
    fixture.detectChanges();
    const groups = fixture.nativeElement.querySelectorAll('app-position-gallery-group');
    expect(groups.length).toBe(2);
    expect(fixture.nativeElement.textContent).toContain('Growth');
    expect(fixture.nativeElement.textContent).toContain('(Unassigned)');
    expect(fixture.nativeElement.querySelector('.pg-grid')).toBeNull();
  });

  it('expando open/close persists through the facade', () => {
    flipExpandos(true);
    stub.ungrouped.set(false);
    stub.groupDimension.set(PositionGroupDimension.BUCKET);
    stub.groups.set([{ key: 'BUCKET:Growth', label: 'Growth', cards: [makeCard('AAPL')] }]);
    fixture.detectChanges();

    const grp = fixture.debugElement.query(By.css('app-position-gallery-group'))!.componentInstance;
    grp.expandedChange.emit(true);
    expect(stub.setGroupExpanded).toHaveBeenCalledWith('BUCKET:Growth', true);
    grp.expandedChange.emit(false);
    expect(stub.setGroupExpanded).toHaveBeenCalledWith('BUCKET:Growth', false);
  });

  it('expand-all toggles through the facade', () => {
    flipExpandos(true);
    stub.ungrouped.set(false);
    stub.groupDimension.set(PositionGroupDimension.BUCKET);
    stub.groups.set([{ key: 'BUCKET:Growth', label: 'Growth', cards: [makeCard('AAPL')] }]);
    fixture.detectChanges();

    const header = fixture.debugElement.queryAll(By.css('app-portfolio-gallery-header'))[0]
      .componentInstance;
    header.expandAllToggle.emit();
    expect(stub.toggleAllGroups).toHaveBeenCalled();
  });

  it('hides the expand-all button while expandos are dormant — even grouped', () => {
    const expandIcon = () =>
      [...fixture.nativeElement.querySelectorAll('.dse-icon')].find(
        (i) => i.textContent?.trim() === 'unfold_more' || i.textContent?.trim() === 'unfold_less',
      );
    stub.ungrouped.set(false);
    stub.groupDimension.set(PositionGroupDimension.BUCKET);
    fixture.detectChanges();
    expect(expandIcon()).toBeUndefined();

    // A consumed-signal write is what marks the view dirty in zoneless —
    // the groups write flushes both the flag flip and the render.
    flipExpandos(true);
    stub.groups.set([{ key: 'BUCKET:Growth', label: 'Growth', cards: [makeCard('AAPL')] }]);
    fixture.detectChanges();
    expect(expandIcon()).toBeTruthy();

    flipExpandos(false);
    stub.ungrouped.set(true);
    stub.groupDimension.set(PositionGroupDimension.NONE);
    fixture.detectChanges();
    expect(expandIcon()).toBeUndefined();
  });

  it('shows the loading state while the first load runs', () => {
    stub.initialLoading.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Loading positions');
  });

  it('shows the load-error state with retry', () => {
    stub.loadError.set('refresh failed');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('refresh failed');
    const btn = fixture.nativeElement.querySelector('.pg-error button');
    btn.click();
    expect(stub.refresh).toHaveBeenCalled();
  });

  it('shows the no-agentic-account state', () => {
    stub.noAgenticAccount.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No agentic-enabled account');
  });

  it('shows the empty state when positions load empty', () => {
    stub.noPositions.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No live positions');
  });

  it('shows the filtered-empty state distinctly', () => {
    stub.allFilteredOut.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No positions match the current filters');
  });

  it('emits facet changes through to the facade', () => {
    const sideButtons = fixture.nativeElement.querySelectorAll('.pg-side-pills button');
    sideButtons[2].click();
    expect(stub.setSide).toHaveBeenCalledWith('short');
    const chartButtons = fixture.nativeElement.querySelectorAll('.pg-chart-pills button');
    chartButtons[1].click();
    expect(stub.setChartTimeframe).toHaveBeenCalledWith(SignalTimeframe.WEEKLY);
  });

  describe('card actions → dialogs (#953)', () => {
    it('close opens ClosePositionDialogComponent with the v1 data contract', () => {
      const card = makeCard('AAPL');
      const position = withPnl({ symbol: 'AAPL', currentPrice: 110 });
      stub.equityPositionFor.mockReturnValue(position);
      emitCardAction('close', card);
      expect(stub.equityPositionFor).toHaveBeenCalledWith('AAPL');
      expect(dialogOpen).toHaveBeenCalledWith(ClosePositionDialogComponent, {
        data: { position, currentPrice: 110, accountNumber: 'acct' },
      });
    });

    it('close dialog closing true refreshes the page', () => {
      dialogResult$ = of(true);
      stub.equityPositionFor.mockReturnValue(withPnl({ symbol: 'AAPL' }));
      emitCardAction('close', makeCard('AAPL'));
      expect(stub.refresh).toHaveBeenCalled();
    });

    it('close dialog dismissed without a mutation does not refresh', () => {
      dialogResult$ = of(undefined);
      stub.equityPositionFor.mockReturnValue(withPnl({ symbol: 'AAPL' }));
      emitCardAction('close', makeCard('AAPL'));
      expect(stub.refresh).not.toHaveBeenCalled();
    });

    it('stop on an unprotected card opens StopLossDialogComponent in add mode with peak context', () => {
      const position = withPnl({ symbol: 'AAPL', currentPrice: 110 });
      stub.equityPositionFor.mockReturnValue(position);
      emitCardAction('stop', makeCard('AAPL', { protected: false }));
      const [component, config] = dialogOpen.mock.calls[0];
      expect(component).toBe(StopLossDialogComponent);
      expect(config.data).toEqual({
        position,
        currentPrice: 110,
        accountNumber: 'acct',
        peak: null,
        peaksPending: false,
      });
      expect(stub.peakContext).toHaveBeenCalledWith('AAPL');
    });

    it('stop on a protected card with updatable candidates opens update mode', () => {
      const candidates = [
        makeOrder({ side: 'sell', type: 'stop_market', state: 'confirmed', stopPrice: 145 }),
      ];
      stub.updatableStops.set(new Map([['AAPL', candidates]]));
      stub.equityPositionFor.mockReturnValue(withPnl({ symbol: 'AAPL' }));
      emitCardAction('stop', makeCard('AAPL', { protected: true }));
      const [component, config] = dialogOpen.mock.calls[0];
      expect(component).toBe(StopLossDialogComponent);
      expect(config.data.update).toEqual({ candidates });
    });

    it('stop on a protected card with NO updatable candidates falls back to add mode', () => {
      stub.equityPositionFor.mockReturnValue(withPnl({ symbol: 'AAPL' }));
      emitCardAction('stop', makeCard('AAPL', { protected: true }));
      const [, config] = dialogOpen.mock.calls[0];
      expect(config.data.update).toBeUndefined();
    });

    it('stop dialog closing true reconciles orders, not a full refresh', () => {
      dialogResult$ = of(true);
      stub.equityPositionFor.mockReturnValue(withPnl({ symbol: 'AAPL' }));
      emitCardAction('stop', makeCard('AAPL'));
      expect(stub.reconcileOrders).toHaveBeenCalled();
      expect(stub.refresh).not.toHaveBeenCalled();
    });

    it('a vanished position no-ops — no dialog, no refresh', () => {
      stub.equityPositionFor.mockReturnValue(null);
      emitCardAction('close', makeCard('AAPL'));
      emitCardAction('stop', makeCard('MSFT'));
      expect(dialogOpen).not.toHaveBeenCalled();
    });
  });
});
