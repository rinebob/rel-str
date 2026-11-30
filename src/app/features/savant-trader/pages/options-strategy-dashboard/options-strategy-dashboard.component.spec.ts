/**
 * @topic #137 — Strategy Builder UI
 *
 * Component tests for OptionsStrategyDashboardComponent — verifies
 * loading/error/empty states, table rendering, and store interaction
 * with a mocked store.
 */

jest.mock('@angular/fire/functions', () => ({
  Functions: class {},
  httpsCallable: jest.fn(),
}));
jest.mock('@angular/fire/firestore', () => ({
  Firestore: class {},
}));
jest.mock('@angular/fire/auth', () => ({
  Auth: class {},
}));

import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { computed, signal, ɵresolveComponentResources } from '@angular/core';
import { provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';

import { OptionsStrategyDashboardComponent } from './options-strategy-dashboard.component';
import { OptionsStrategyDashboardStore } from '../../stores/options-strategy-dashboard.store';
import type { Position } from '../../services/options-strategy.types';
import { OptionsPositionStatus } from '../../services/options-strategy.types';
import { strategyOf } from '../../utils/strategy-position-display.util';
import type { EquityCurvePoint, PaperStats } from '@paper-trading/contracts';
import { PaperTradingKind } from '@paper-trading/contracts';

// ── Resolve external templateUrl/styleUrl from disk ──────────────────────────

const componentDir = __dirname;

beforeAll(async () => {
  await ɵresolveComponentResources(async (url: string) => {
    const text = readFileSync(resolve(componentDir, url), 'utf-8');
    return { text: async () => text };
  });
});

// ── Mock store factory ───────────────────────────────────────────────────────

function createMockStore(overrides: Record<string, any> = {}) {
  const openPositions = signal<Position[]>(overrides.openPositions ?? []);
  const closedPositions = signal<Position[]>(overrides.closedPositions ?? []);
  const equityCurve = signal<EquityCurvePoint[]>(overrides.equityCurve ?? []);
  const stats = signal<PaperStats | null>(overrides.stats ?? null);
  const selectedStrategy = signal<string | null>(overrides.selectedStrategy ?? null);
  const selectedSymbol = signal<string | null>(overrides.selectedSymbol ?? null);
  const selectedPopulation = signal<'ALL' | 'STRATEGY' | 'SIGNAL'>(overrides.selectedPopulation ?? 'STRATEGY');
  const symbolCloses = signal<Record<string, { dates: string[]; byDate: Record<string, number> }>>(
    overrides.symbolCloses ?? {},
  );
  const isLoading = signal(overrides.isLoading ?? false);
  const isLoadingPositions = signal(overrides.isLoadingPositions ?? false);
  const isLoadingStats = signal(overrides.isLoadingStats ?? false);
  const error = signal<string | null>(overrides.error ?? null);
  const isEmpty = signal(overrides.isEmpty ?? true);
  const openCount = signal(overrides.openCount ?? 0);
  const closedCount = signal(overrides.closedCount ?? 0);
  const maxDrawdown = signal(overrides.maxDrawdown ?? 0);

  // Mirror the store's selector/filter computeds — the component renders
  // the filtered lists, not the raw arrays.
  const all = computed(() => [...openPositions(), ...closedPositions()]);
  const availableStrategies = computed(() =>
    [...new Set(all().map((p) => strategyOf(p)).filter((c): c is string => !!c))].sort(),
  );
  const availableSymbols = computed(() =>
    [...new Set(all().map((p) => p.symbol).filter((s) => !!s))].sort(),
  );
  const filteredOpenPositions = computed(() =>
    openPositions().filter(
      (p) =>
        (!selectedSymbol() || p.symbol === selectedSymbol()) &&
        (!selectedStrategy() || strategyOf(p) === selectedStrategy()),
    ),
  );
  const filteredClosedPositions = computed(() =>
    closedPositions().filter(
      (p) =>
        (!selectedSymbol() || p.symbol === selectedSymbol()) &&
        (!selectedStrategy() || strategyOf(p) === selectedStrategy()),
    ),
  );

  return {
    openPositions,
    closedPositions,
    equityCurve,
    stats,
    selectedStrategy,
    selectedSymbol,
    selectedPopulation,
    symbolCloses,
    isLoading,
    isLoadingPositions,
    isLoadingStats,
    error,
    isEmpty,
    openCount,
    closedCount,
    maxDrawdown,
    availableStrategies,
    availableSymbols,
    filteredOpenPositions,
    filteredClosedPositions,
    loadAll: jest.fn(),
    loadPositions: jest.fn(),
    loadStats: jest.fn(),
    selectStrategy: jest.fn(),
    selectSymbol: jest.fn(),
    selectPopulation: jest.fn(),
  };
}

// ── Fixtures ─────────────────────────────────────────────────────────────────

const openPos: Position = {
  id: 'p1',
  instanceId: 'QQQM-WHEEL',
  symbol: 'QQQM',
  strategy: 'PCS',
  status: OptionsPositionStatus.OPEN,
  premiumCollected: 50,
  netCost: 50,
  capitalRequired: 10000,
  openDate: '2026-01-01',
  currentValue: 30,
  currentValueAsOf: '2026-01-05',
  unrealizedPnl: 20,
  legs: [
    { id: 'l1', type: 'put', side: 'long', strike: 560, expiration: '2026-02-20', openDate: '2026-01-01', premium: 3 },
    { id: 'l2', type: 'put', side: 'short', strike: 580, expiration: '2026-02-20', openDate: '2026-01-01', premium: 5.4 },
  ],
};

const closedPos: Position = {
  id: 'p2',
  instanceId: 'QQQM-WHEEL',
  symbol: 'QQQM',
  strategy: 'CSP',
  status: OptionsPositionStatus.EXPIRED_WORTHLESS,
  premiumCollected: 75,
  capitalRequired: 12000,
  openDate: '2025-12-01',
  currentValue: 0,
  currentValueAsOf: '2025-12-20',
  unrealizedPnl: 0,
  legs: [
    { id: 'l1', type: 'put', side: 'short', strike: 45, expiration: '2025-12-19', openDate: '2025-12-01', premium: 0.75 },
  ],
};

const points: EquityCurvePoint[] = [
  { date: '2026-01-01', cumulativePnl: 0 },
  { date: '2026-01-02', cumulativePnl: 50 },
];

const stats: PaperStats = {
  kind: PaperTradingKind.STATS,
  id: 'stats-src-STRATEGY',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-03T00:00:00Z',
  scope: 'src-STRATEGY',
  totalRealizedPnl: 75,
  totalUnrealizedPnl: 45,
  openTradeCount: 1,
  closedTradeCount: 1,
  maxDrawdown: 30,
  totalPremiumCollected: 150,
  assignedCount: 0,
  expiredWorthlessCount: 1,
  equityCurve: points,
};

// ── Tests ────────────────────────────────────────────────────────────────────

describe('OptionsStrategyDashboardComponent', () => {
  let fixture: ComponentFixture<OptionsStrategyDashboardComponent>;
  let component: OptionsStrategyDashboardComponent;
  let mockStore: ReturnType<typeof createMockStore>;

  async function configureWithStore(storeOverrides: Record<string, any> = {}) {
    mockStore = createMockStore(storeOverrides);

    await TestBed.configureTestingModule({
      imports: [OptionsStrategyDashboardComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        { provide: OptionsStrategyDashboardStore, useValue: mockStore },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OptionsStrategyDashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('creates the component', async () => {
    await configureWithStore();
    expect(component).toBeTruthy();
  });

  it('calls store.loadAll() on init', async () => {
    await configureWithStore();
    expect(mockStore.loadAll).toHaveBeenCalled();
  });

  it('shows loading spinner when isLoading is true', async () => {
    await configureWithStore({ isLoading: true });
    const spinner = fixture.nativeElement.querySelector('.dse-spinner');
    expect(spinner).toBeTruthy();
  });

  it('shows error banner when error is set', async () => {
    await configureWithStore({ error: 'Something went wrong' });
    const banner = fixture.nativeElement.querySelector('.error-banner');
    expect(banner?.textContent).toContain('Something went wrong');
  });

  it('shows empty state when no data exists', async () => {
    await configureWithStore({ isEmpty: true });
    const emptyState = fixture.nativeElement.querySelector('.empty-state');
    expect(emptyState).toBeTruthy();
  });

  it('renders stats strip when data is loaded', async () => {
    await configureWithStore({
      isEmpty: false,
      openCount: 1,
      closedCount: 1,
      maxDrawdown: 30,
      stats,
    });
    const statCards = fixture.nativeElement.querySelectorAll('.stat-card');
    expect(statCards.length).toBe(3);
    expect(statCards[0].textContent).toContain('Open');
    expect(statCards[1].textContent).toContain('Closed');
    expect(statCards[2].textContent).toContain('Max DD');
  });

  it('renders open positions in the open table', async () => {
    await configureWithStore({
      isEmpty: false,
      openPositions: [openPos],
      closedPositions: [],
    });
    const tables = fixture.nativeElement.querySelectorAll('.positions-table');
    const openRows = tables[0].querySelectorAll('tbody tr');
    expect(openRows.length).toBe(1);
    expect(openRows[0].textContent).toContain('QQQM');
    expect(openRows[0].textContent).toContain('$50.00');
  });

  it('renders closed positions under the Closed / Assigned tab', async () => {
    await configureWithStore({
      isEmpty: false,
      openPositions: [],
      closedPositions: [closedPos],
    });
    // Default tab is Open — the closed table renders only after switching.
    expect(fixture.nativeElement.querySelector('.positions-table')).toBeNull();
    fixture.nativeElement
      .querySelector('#pos-tab-closed')
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    const tables = fixture.nativeElement.querySelectorAll('.positions-table');
    const closedRows = tables[0].querySelectorAll('tbody tr');
    expect(closedRows.length).toBe(1);
    expect(closedRows[0].textContent).toContain('Expired Worthless');
  });

  it('shows empty table message when open positions is empty but data exists', async () => {
    await configureWithStore({
      isEmpty: false,
      openPositions: [],
      closedPositions: [closedPos],
      equityCurve: points,
    });
    const messages = fixture.nativeElement.querySelectorAll('.empty-table-message');
    expect(messages[0]?.textContent).toContain('No open positions');
  });

  it('calls store.selectPopulation when a population option is selected', async () => {
    await configureWithStore({ isEmpty: false });
    const selects = fixture.nativeElement.querySelectorAll('select.dse-select');
    const populationSelect = selects[0] as HTMLSelectElement;
    populationSelect.value = 'SIGNAL';
    populationSelect.dispatchEvent(new Event('change'));
    expect(mockStore.selectPopulation).toHaveBeenCalledWith('SIGNAL');
  });

  it('calls store.selectSymbol when a symbol option is selected', async () => {
    await configureWithStore({ isEmpty: false, openPositions: [openPos] });
    const selects = fixture.nativeElement.querySelectorAll('select.dse-select');
    const symbolSelect = selects[1] as HTMLSelectElement;
    symbolSelect.value = 'QQQM';
    symbolSelect.dispatchEvent(new Event('change'));
    expect(mockStore.selectSymbol).toHaveBeenCalledWith('QQQM');
  });

  it('strategy selector lists strategy codes, not instances', async () => {
    await configureWithStore({ isEmpty: false, openPositions: [openPos], closedPositions: [closedPos] });
    const selects = fixture.nativeElement.querySelectorAll('select.dse-select');
    const strategySelect = selects[2] as HTMLSelectElement;
    const options = Array.from(strategySelect.options).map((o) => o.textContent?.trim());
    expect(options).toEqual(['All Strategies', 'CSP', 'PCS']);
    strategySelect.value = 'PCS';
    strategySelect.dispatchEvent(new Event('change'));
    expect(mockStore.selectStrategy).toHaveBeenCalledWith('PCS');
  });

  it('strategy + symbol selects stay enabled under non-STRATEGY populations — they are table filters', async () => {
    await configureWithStore({ isEmpty: false, selectedPopulation: 'SIGNAL' });
    const selects = fixture.nativeElement.querySelectorAll('select.dse-select');
    expect((selects[1] as HTMLSelectElement).disabled).toBe(false);
    expect((selects[2] as HTMLSelectElement).disabled).toBe(false);
  });

  it('renders "Manage Strategies" link to the strategy manage page', async () => {
    await configureWithStore({ isEmpty: false });
    const link = fixture.nativeElement.querySelector('.manage-strategies-btn');
    expect(link?.textContent).toContain('Manage Strategies');
    expect(link?.getAttribute('href')).toContain('/options/strategy/manage');
  });
});

// ── #1716 — signed Current + staleness + netCost ────────────────────────────

describe('#1716 — signed Current + staleness + netCost', () => {
  let fixture: ComponentFixture<OptionsStrategyDashboardComponent>;
  let component: OptionsStrategyDashboardComponent;

  // Midday-UTC stamps — PT-market-date stable across ±12h timezones.
  const creditPos: Position = {
    ...openPos,
    id: 'pc',
    netCost: 210,
    currentValue: -42,
    currentValueAsOf: '2026-11-27T12:00:00Z',
  };
  const debitPos: Position = {
    ...openPos,
    id: 'pd',
    netCost: -320,
    currentValue: 1310,
    currentValueAsOf: '2026-11-27T12:00:00Z',
  };
  const stalePos: Position = {
    ...openPos,
    id: 'ps',
    symbol: 'STAL',
    netCost: 150,
    currentValue: -30,
    currentValueAsOf: '2026-11-24T12:00:00Z',
  };

  async function withPositions(positions: Position[], overrides: Record<string, any> = {}) {
    await TestBed.configureTestingModule({
      imports: [OptionsStrategyDashboardComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        {
          provide: OptionsStrategyDashboardStore,
          useValue: createMockStore({ isEmpty: false, openPositions: positions, closedPositions: [], ...overrides }),
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(OptionsStrategyDashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function openRow(i: number): HTMLTableRowElement {
    const rows = fixture.nativeElement.querySelectorAll(
      '.positions-table tbody tr',
    ) as NodeListOf<HTMLTableRowElement>;
    return rows[i];
  }

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders the open-table headers in the pinned column order', async () => {
    await withPositions([creditPos]);
    const headers = Array.from(
      fixture.nativeElement.querySelectorAll('.positions-table thead th') as NodeListOf<HTMLElement>,
    ).map((h) => h.textContent?.trim());
    expect(headers).toEqual([
      'Open Date', 'Symbol', 'Close', 'Strategy', 'DTE', 'Expiration',
      'Legs', 'Capital Requirement',
      'Initial Cost', 'Current Value', 'Net PnL', 'Trading Days', 'Instance', 'Actions',
    ]);
  });

  it('renders the new column cells — open date, strategy, legs, trading days, instance, empty actions cell', async () => {
    await withPositions([creditPos]);
    const cells = openRow(0).cells;
    expect(cells[0].textContent).toContain('01/01/26');       // Open Date (openPos.openDate)
    expect(cells[1].textContent).toContain('QQQM');           // Symbol
    expect(cells[3].textContent).toContain('PCS');            // Strategy
    expect(cells[6].textContent?.trim()).toBe('L 560p · S 580p'); // Legs
    expect(cells[11].textContent?.trim()).toBe('0');          // Trading Days — 2026-02-20 is past
    expect(cells[12].textContent).toContain('QQQM-WHEEL');    // Instance
    expect(cells[13].querySelector('[data-testid="expand-btn"]')).toBeTruthy(); // Actions — expander + links
    expect(cells[13].querySelector('[data-testid="manage-link"]')).toBeTruthy();
    expect(cells[13].querySelector('[data-testid="analysis-link"]')).toBeTruthy();
  });

  it('legSummary covers every strategy shape — NS shorts, IC four-leg, CSP single, share leg', async () => {
    const ns: Position = {
      ...openPos, id: 'ns1', symbol: 'NSYM', strategy: 'NS',
      legs: [
        { id: 'a', type: 'put', side: 'short', strike: 590, expiration: '2026-02-20', openDate: '2026-01-01', premium: 2 },
        { id: 'b', type: 'call', side: 'short', strike: 700, expiration: '2026-02-20', openDate: '2026-01-01', premium: 2 },
      ],
    };
    const ic: Position = {
      ...openPos, id: 'ic1', symbol: 'ISYM', strategy: 'IC',
      legs: [
        { id: 'a', type: 'put', side: 'long', strike: 540, expiration: '2026-02-20', openDate: '2026-01-01', premium: 1 },
        { id: 'b', type: 'put', side: 'short', strike: 580, expiration: '2026-02-20', openDate: '2026-01-01', premium: 2 },
        { id: 'c', type: 'call', side: 'short', strike: 682, expiration: '2026-02-20', openDate: '2026-01-01', premium: 2 },
        { id: 'd', type: 'call', side: 'long', strike: 701, expiration: '2026-02-20', openDate: '2026-01-01', premium: 1 },
      ],
    };
    const csp: Position = {
      ...openPos, id: 'csp1', symbol: 'CSYM', strategy: 'CSP',
      legs: [
        { id: 'c', type: 'put', side: 'short', strike: 45, expiration: '2026-02-20', openDate: '2026-01-01', premium: 0.5 },
      ],
    };
    const eq: Position = {
      ...openPos, id: 'eq1', symbol: 'ESYM', strategy: 'EQ', instanceId: '',
      legs: [
        { id: 'e', type: 'call', side: 'long', strike: 0, expiration: '', openDate: '2026-01-01', premium: 0, quantity: 3 },
      ],
    };
    await withPositions([ns, ic, csp, eq]);
    expect(openRow(0).cells[6].textContent?.trim()).toBe('S 590p · S 700c');
    expect(openRow(1).cells[6].textContent?.trim()).toBe('L 540p · S 580p · S 682c · L 701c');
    expect(openRow(2).cells[6].textContent?.trim()).toBe('S 45p');
    expect(openRow(3).cells[6].textContent?.trim()).toBe('L 3sh');
  });

  it('strategy falls back to the instanceId-embedded code — both id eras — until the deploy lands', async () => {
    const newEra: Position = {
      ...openPos, id: 't1', symbol: 'NEWS', strategy: undefined, instanceId: 'QQQ-PDS-30-50-40-ALL',
    };
    const legacyEra: Position = {
      ...openPos, id: 't2', symbol: 'LEGS', strategy: undefined, instanceId: '260820-QQQM-CSP-020-30-D-1200',
    };
    const noInst: Position = {
      ...openPos, id: 't3', symbol: 'SIGS', strategy: undefined, instanceId: '',
    };
    await withPositions([newEra, legacyEra, noInst]);
    expect(openRow(0).cells[3].textContent?.trim()).toBe('PDS');
    expect(openRow(1).cells[3].textContent?.trim()).toBe('CSP');
    expect(openRow(2).cells[3].textContent?.trim()).toBe('—');
  });

  it('equity curve renders under its own tab, not beside the table', async () => {
    await withPositions([creditPos], { equityCurve: points });
    // Default tab is Open — no chart until the Equity tab is selected.
    expect(fixture.nativeElement.querySelector('ejs-chart')).toBeNull();
    fixture.nativeElement
      .querySelector('#pos-tab-equity')
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('ejs-chart')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.positions-table')).toBeNull();
  });

  it('renders netCost signed — + credit / (debit) parens, never $0.00', async () => {
    await withPositions([creditPos, debitPos]);
    const rows = fixture.nativeElement.querySelectorAll(
      '.positions-table tbody tr',
    ) as NodeListOf<HTMLTableRowElement>;
    expect(rows[0].cells[8].textContent).toContain('$210.00');
    expect(rows[1].cells[8].textContent).toContain('($320.00)');
    expect(rows[1].cells[8].textContent).not.toContain('$0.00');
  });

  it('renders — when netCost is absent (stale functions deploy)', async () => {
    const legacy = { ...creditPos, netCost: undefined };
    await withPositions([legacy]);
    expect(openRow(0).cells[8].textContent).toContain('—');
  });

  it('money cells color-code by sign — Initial Cost and Current Value carry positive/negative classes', async () => {
    await withPositions([creditPos, debitPos]);
    const rows = fixture.nativeElement.querySelectorAll(
      '.positions-table tbody tr',
    ) as NodeListOf<HTMLTableRowElement>;
    // Credit: Initial Cost positive, Current Value (liability) negative.
    expect(rows[0].cells[8].classList).toContain('positive');
    expect(rows[0].cells[9].classList).toContain('negative');
    // Debit: Initial Cost negative, Current Value (asset) positive.
    expect(rows[1].cells[8].classList).toContain('negative');
    expect(rows[1].cells[9].classList).toContain('positive');
  });

  it('current-value cell renders parens-signed value', async () => {
    await withPositions([creditPos, debitPos]);
    const rows = fixture.nativeElement.querySelectorAll(
      '.positions-table tbody tr',
    ) as NodeListOf<HTMLTableRowElement>;
    expect(rows[0].cells[9].textContent).toContain('($42.00)');
    expect(rows[1].cells[9].textContent).toContain('$1,310.00');
  });

  it('shows a page-level as-of from the freshest mark stamp', async () => {
    await withPositions([creditPos, debitPos, stalePos]);
    const el = fixture.nativeElement.querySelector('.marks-asof');
    expect(el?.textContent).toContain('11/27');
  });

  it('flags an individually stale row when its asOf predates the page as-of', async () => {
    await withPositions([creditPos, debitPos, stalePos]);
    const rows = fixture.nativeElement.querySelectorAll(
      '.positions-table tbody tr',
    ) as NodeListOf<HTMLTableRowElement>;
    const staleRow = Array.from(rows).find((r) => r.textContent?.includes('STAL'))!;
    expect(staleRow.querySelector('.stale-mark')).toBeTruthy();
    expect(staleRow.querySelector('.stale-mark')?.getAttribute('title')).toContain('11/24');
    // Fresh rows carry no flag.
    const freshRow = Array.from(rows).find((r) => r.textContent?.includes('QQQM'))!;
    expect(freshRow.querySelector('.stale-mark')).toBeNull();
  });

  it('staleness compares market dates — date-only same-day and intra-day lag are NOT stale', async () => {
    // Date-only stamp (backfill/migration grammar) on the same market date
    // as the ISO freshest must not flag; an intra-run contract whose quote
    // ticked earlier the same day must not flag either. Only a genuinely
    // older market day flags.
    const sameDayDateOnly: Position = {
      ...openPos, id: 'pd1', symbol: 'DONLY', currentValueAsOf: '2026-11-27',
    };
    const sameDayEarlierQuote: Position = {
      ...openPos, id: 'pd2', symbol: 'EARLY', currentValueAsOf: '2026-11-27T12:00:00Z',
    };
    const writeTimeRow: Position = {
      // ASSIGNED rows stamp pass write-time (post-midnight UTC = same PT day).
      ...openPos, id: 'pd3', symbol: 'ASGN', currentValueAsOf: '2026-11-28T02:00:00Z',
    };
    const freshest: Position = {
      ...openPos, id: 'pd4', symbol: 'FRESH', currentValueAsOf: '2026-11-27T23:00:00Z',
    };
    await withPositions([sameDayDateOnly, sameDayEarlierQuote, writeTimeRow, freshest]);
    const rows = Array.from(
      fixture.nativeElement.querySelectorAll('.positions-table tbody tr') as NodeListOf<HTMLTableRowElement>,
    );
    for (const sym of ['DONLY', 'EARLY', 'ASGN', 'FRESH']) {
      const row = rows.find((r) => r.textContent?.includes(sym))!;
      expect(row.querySelector('.stale-mark')).toBeNull();
    }
    // Page as-of = the freshest market date (writeTimeRow and freshest are
    // both PT 11-27 — '2026-11-28T02:00Z' is PT 11-27 18:00).
    expect(fixture.nativeElement.querySelector('.marks-asof')?.textContent).toContain('11/27');
  });

  it('marks a missing-stamp row stale when others carry marks', async () => {
    const unmarked: Position = { ...openPos, id: 'pu', symbol: 'NONE', currentValueAsOf: '' };
    await withPositions([creditPos, unmarked]);
    const rows = Array.from(
      fixture.nativeElement.querySelectorAll('.positions-table tbody tr') as NodeListOf<HTMLTableRowElement>,
    );
    const row = rows.find((r) => r.textContent?.includes('NONE'))!;
    expect(row.querySelector('.stale-mark')).toBeTruthy();
  });
});

// ── #1716 pass-4 — multi-column sort, filters, underlying Close ─────────────

describe('#1716 — multi-column sort, filters, Close column', () => {
  let fixture: ComponentFixture<OptionsStrategyDashboardComponent>;

  const posA: Position = {
    ...openPos, id: 'pa', symbol: 'AAA', strategy: 'PCS', netCost: 100,
    currentValueAsOf: '2026-11-27T12:00:00Z',
  };
  const posB: Position = {
    ...openPos, id: 'pb', symbol: 'BBB', strategy: 'PDS', netCost: -50,
    currentValueAsOf: '2026-11-27T12:00:00Z',
  };
  const posC: Position = {
    ...openPos, id: 'pc', symbol: 'AAA', strategy: 'PDS', netCost: 300,
    currentValueAsOf: '2026-11-27T12:00:00Z',
  };

  async function withStore(overrides: Record<string, any> = {}) {
    await TestBed.configureTestingModule({
      imports: [OptionsStrategyDashboardComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        {
          provide: OptionsStrategyDashboardStore,
          useValue: createMockStore({ isEmpty: false, ...overrides }),
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(OptionsStrategyDashboardComponent);
    fixture.detectChanges();
  }

  function openRows(): HTMLTableRowElement[] {
    return Array.from(
      fixture.nativeElement.querySelectorAll('.positions-table tbody tr') as NodeListOf<HTMLTableRowElement>,
    );
  }

  function clickHeader(label: string): void {
    const th = Array.from(
      fixture.nativeElement.querySelectorAll('.positions-table thead th') as NodeListOf<HTMLElement>,
    ).find((h) => h.textContent?.trim().startsWith(label))!;
    th.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();
  }

  afterEach(() => TestBed.resetTestingModule());

  it('Close cell renders the underlying close on the mark date', async () => {
    await withStore({
      openPositions: [posA],
      symbolCloses: {
        AAA: { dates: ['2026-11-26', '2026-11-27'], byDate: { '2026-11-26': 500.1, '2026-11-27': 512.34 } },
      },
    });
    expect(openRows()[0].cells[2].textContent).toContain('$512.34');
  });

  it('Close cell falls back to the last bar on or before the mark date, — when absent', async () => {
    const sat: Position = { ...posA, id: 'ps', symbol: 'BBB', currentValueAsOf: '2026-11-28T12:00:00Z' };
    const noBars: Position = { ...posA, id: 'pn', symbol: 'CCC', currentValueAsOf: '2026-11-27T12:00:00Z' };
    await withStore({
      openPositions: [sat, noBars],
      symbolCloses: {
        BBB: { dates: ['2026-11-27'], byDate: { '2026-11-27': 88.5 } },
      },
    });
    const rows = openRows();
    expect(rows.find((r) => r.textContent?.includes('BBB'))?.cells[2].textContent).toContain('$88.50');
    expect(rows.find((r) => r.textContent?.includes('CCC'))?.cells[2].textContent).toContain('—');
  });

  it('click-to-sort cycles asc → desc → removed with priority indicators', async () => {
    await withStore({ openPositions: [posB, posA, posC] });

    clickHeader('Initial Cost');
    let rows = openRows();
    expect(rows.map((r) => r.cells[8].textContent)).toEqual([
      expect.stringContaining('($50.00)'),
      expect.stringContaining('$100.00'),
      expect.stringContaining('$300.00'),
    ]);
    let th = Array.from(fixture.nativeElement.querySelectorAll('.positions-table thead th') as NodeListOf<HTMLElement>)
      .find((h) => h.textContent?.trim().startsWith('Initial Cost'))!;
    expect(th.textContent).toContain('1↑');

    clickHeader('Initial Cost'); // → desc
    rows = openRows();
    expect(rows[0].cells[8].textContent).toContain('$300.00');
    th = Array.from(fixture.nativeElement.querySelectorAll('.positions-table thead th') as NodeListOf<HTMLElement>)
      .find((h) => h.textContent?.trim().startsWith('Initial Cost'))!;
    expect(th.textContent).toContain('1↓');

    clickHeader('Initial Cost'); // → removed
    th = Array.from(fixture.nativeElement.querySelectorAll('.positions-table thead th') as NodeListOf<HTMLElement>)
      .find((h) => h.textContent?.trim().startsWith('Initial Cost'))!;
    expect(th.textContent).not.toContain('↑');
    expect(th.textContent).not.toContain('↓');
  });

  it('row banding flips on the primary sort field group change', async () => {
    await withStore({ openPositions: [posC, posA, posB] });

    // No sort → no banding.
    expect(openRows().every((r) => !r.classList.contains('group-shade'))).toBe(true);

    clickHeader('Symbol'); // AAA,AAA → one band; BBB → flips
    const rows = openRows();
    expect(rows[0].classList.contains('group-shade')).toBe(true);
    expect(rows[1].classList.contains('group-shade')).toBe(true);
    expect(rows[2].classList.contains('group-shade')).toBe(false);

    clickHeader('Symbol'); // desc — BBB first (band 1), AAA,AAA (band 0)
    const desc = openRows();
    expect(desc[0].classList.contains('group-shade')).toBe(true);
    expect(desc[1].classList.contains('group-shade')).toBe(false);
    expect(desc[2].classList.contains('group-shade')).toBe(false);
  });

  it('second column click becomes the tie-breaker (multi-level)', async () => {
    await withStore({ openPositions: [posC, posA, posB] });

    clickHeader('Symbol');      // AAA, AAA, BBB
    clickHeader('Initial Cost'); // tie-break AAA rows: 100 before 300
    const rows = openRows();
    expect(rows[0].textContent).toContain('$100.00');
    expect(rows[1].textContent).toContain('$300.00');
    expect(rows[2].textContent).toContain('BBB');
    const headers = Array.from(
      fixture.nativeElement.querySelectorAll('.positions-table thead th') as NodeListOf<HTMLElement>,
    );
    expect(headers.find((h) => h.textContent?.trim().startsWith('Symbol'))?.textContent).toContain('1↑');
    expect(headers.find((h) => h.textContent?.trim().startsWith('Initial Cost'))?.textContent).toContain('2↑');
  });

  it('symbol filter narrows the open table', async () => {
    await withStore({ openPositions: [posA, posB, posC], selectedSymbol: 'AAA' });
    const rows = openRows();
    expect(rows.length).toBe(2);
    expect(rows.every((r) => r.textContent?.includes('AAA'))).toBe(true);
  });

  it('strategy filter narrows the open table', async () => {
    await withStore({ openPositions: [posA, posB, posC], selectedStrategy: 'PDS' });
    const rows = openRows();
    expect(rows.length).toBe(2);
    expect(rows.every((r) => r.cells[3].textContent?.includes('PDS'))).toBe(true);
  });
});

// ── #1717 — multi-leg expand + row links ────────────────────────────────────

describe('#1717 — multi-leg expand + row links', () => {
  let fixture: ComponentFixture<OptionsStrategyDashboardComponent>;

  const icPos: Position = {
    ...openPos,
    id: 'ic1',
    instanceId: 'QQQ-IC-30-10-10-20-ALL',
    strategy: 'IC',
    legs: [
      { id: 'a', type: 'put', side: 'long', strike: 540, expiration: '2026-02-20', openDate: '2026-01-01', premium: 1.2 },
      { id: 'b', type: 'put', side: 'short', strike: 580, expiration: '2026-02-20', openDate: '2026-01-01', premium: 3.4 },
      { id: 'c', type: 'call', side: 'short', strike: 682, expiration: '2026-02-20', openDate: '2026-01-01', premium: 2.1 },
      { id: 'd', type: 'call', side: 'long', strike: 701, expiration: '2026-02-20', openDate: '2026-01-01', premium: 0.9 },
    ],
  };

  async function withPositions(positions: Position[], overrides: Record<string, any> = {}) {
    await TestBed.configureTestingModule({
      imports: [OptionsStrategyDashboardComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        {
          provide: OptionsStrategyDashboardStore,
          useValue: createMockStore({ isEmpty: false, openPositions: positions, closedPositions: [], ...overrides }),
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(OptionsStrategyDashboardComponent);
    fixture.detectChanges();
  }

  function posRows(): HTMLTableRowElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll(
      '.positions-table tbody tr:not(.leg-detail-row)',
    ) as NodeListOf<HTMLTableRowElement>);
  }
  function detailRows(): HTMLElement[] {
    return Array.from(fixture.nativeElement.querySelectorAll('.leg-detail-row') as NodeListOf<HTMLElement>);
  }

  afterEach(() => TestBed.resetTestingModule());

  it('the expander opens a leg-detail row listing every leg — 4-leg IC shows all four', async () => {
    await withPositions([icPos]);
    expect(detailRows()).toHaveLength(0);

    (posRows()[0].querySelector('[data-testid="expand-btn"]') as HTMLElement).click();
    fixture.detectChanges();

    expect(detailRows()).toHaveLength(1);
    const legRows = detailRows()[0].querySelectorAll('.leg-row');
    expect(legRows).toHaveLength(4);
    const text = detailRows()[0].textContent!;
    expect(text).toContain('long');
    expect(text).toContain('short');
    expect(text).toContain('540');
    expect(text).toContain('580');
    expect(text).toContain('682');
    expect(text).toContain('701');
    expect(text).toContain('02/20/26');
    // And the position row count is unchanged — detail row isn't a data row.
    expect(posRows()).toHaveLength(1);
  });

  it('the expander collapses on second click; expansion is per-row', async () => {
    const other: Position = { ...openPos, id: 'o2', instanceId: 'O-PDS-30-50-40-ALL' };
    await withPositions([icPos, other]);

    (posRows()[0].querySelector('[data-testid="expand-btn"]') as HTMLElement).click();
    fixture.detectChanges();
    (posRows()[0].querySelector('[data-testid="expand-btn"]') as HTMLElement).click();
    fixture.detectChanges();
    expect(detailRows()).toHaveLength(0);

    // Second row expands independently.
    (posRows()[1].querySelector('[data-testid="expand-btn"]') as HTMLElement).click();
    fixture.detectChanges();
    expect(detailRows()).toHaveLength(1);
    expect(detailRows()[0].textContent).toContain('560');
  });

  it('row links — manage instance + analysis — land on the right routes in a new tab', async () => {
    await withPositions([icPos]);
    const cell = posRows()[0].querySelector('.actions-cell')!;

    const manage = cell.querySelector<HTMLAnchorElement>('[data-testid="manage-link"]')!;
    expect(manage.getAttribute('href')).toBe(
      '/options/strategy/manage?instance=QQQ-IC-30-10-10-20-ALL',
    );
    expect(manage.getAttribute('target')).toBe('_blank');
    expect(manage.getAttribute('rel')).toContain('noopener');

    const analysis = cell.querySelector<HTMLAnchorElement>('[data-testid="analysis-link"]')!;
    expect(analysis.getAttribute('href')).toBe(
      '/options/strategy/backtest/analysis/QQQ-IC-30-10-10-20-ALL',
    );
    expect(analysis.getAttribute('target')).toBe('_blank');
  });

  it('a row with no instanceId renders no links — no dead ends', async () => {
    const eq: Position = { ...openPos, id: 'eq1', symbol: 'ESYM', strategy: 'EQ', instanceId: '' };
    await withPositions([eq]);
    const cell = posRows()[0].querySelector('.actions-cell')!;
    expect(cell.querySelector('[data-testid="manage-link"]')).toBeNull();
    expect(cell.querySelector('[data-testid="analysis-link"]')).toBeNull();
    // Expander still works — legs exist without an instance.
    (cell.querySelector('[data-testid="expand-btn"]') as HTMLElement).click();
    fixture.detectChanges();
    expect(detailRows()).toHaveLength(1);
  });
});

describe('#1717 — closed table row affordances', () => {
  let fixture: ComponentFixture<OptionsStrategyDashboardComponent>;

  it('closed rows carry the same expander + links — analysis matters most post-close', async () => {
    await TestBed.configureTestingModule({
      imports: [OptionsStrategyDashboardComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        {
          provide: OptionsStrategyDashboardStore,
          useValue: createMockStore({
            isEmpty: false,
            openPositions: [],
            closedPositions: [closedPos],
            closedCount: 1,
          }),
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(OptionsStrategyDashboardComponent);
    fixture.detectChanges();

    fixture.nativeElement
      .querySelector('#pos-tab-closed')
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();

    const row = fixture.nativeElement.querySelector(
      '.positions-table tbody tr:not(.leg-detail-row)',
    )! as Element;
    const cell = row.querySelector('.actions-cell')!;
    expect(cell.querySelector<HTMLAnchorElement>('[data-testid="manage-link"]')!.getAttribute('href'))
      .toBe('/options/strategy/manage?instance=QQQM-WHEEL');
    expect(cell.querySelector<HTMLAnchorElement>('[data-testid="analysis-link"]')!.getAttribute('href'))
      .toBe('/options/strategy/backtest/analysis/QQQM-WHEEL');

    (cell.querySelector('[data-testid="expand-btn"]') as HTMLElement).click();
    fixture.detectChanges();
    const detail = fixture.nativeElement.querySelector('.leg-detail-row');
    expect(detail).toBeTruthy();
    expect(detail.textContent).toContain('45');
    expect(detail.textContent).toContain('short');
  });
});

describe('#1717 — legless rows', () => {
  let fixture: ComponentFixture<OptionsStrategyDashboardComponent>;

  it('a position with no legs renders no expander — no empty detail, no crash', async () => {
    const legless: Position = { ...openPos, id: 'nl1', legs: undefined };
    await TestBed.configureTestingModule({
      imports: [OptionsStrategyDashboardComponent],
      providers: [
        provideNoopAnimations(),
        provideRouter([]),
        {
          provide: OptionsStrategyDashboardStore,
          useValue: createMockStore({ isEmpty: false, openPositions: [legless], closedPositions: [] }),
        },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(OptionsStrategyDashboardComponent);
    fixture.detectChanges();

    const row = fixture.nativeElement.querySelector('.positions-table tbody tr')!;
    expect(row.querySelector('[data-testid="expand-btn"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('.leg-detail-row')).toBeNull();
  });
});
