/// <reference types="jest" />
/**
 * Tests for the symbol-nav slice of SwingAnalysisStore
 * (symbol-nav.feature.ts). Seam: the store's public interface —
 * RelStrDbV2Service, ChartService, SwingAnalysisService, and
 * SymbolListService are mocked; the real SymbolListStore is used so
 * navSequence reacts to real list state.
 */

jest.mock('@angular/fire/firestore', () => ({
  Firestore: class {},
  collection: jest.fn(),
  collectionData: jest.fn(),
  doc: jest.fn(),
  setDoc: jest.fn(),
  getDoc: jest.fn(),
  getDocs: jest.fn(),
}));
jest.mock('@angular/fire/auth', () => ({
  Auth: class {},
  authState: jest.fn(() => of({ uid: 'user-123' })),
}));
jest.mock('@angular/fire/functions', () => ({
  Functions: class {},
  httpsCallable: jest.fn(),
}));

import { TestBed } from '@angular/core/testing';
import { DsToastService } from '../../../shared/ds/ds-toast.service';
import { ApplicationRef } from '@angular/core';
import { provideZonelessChangeDetection } from '@angular/core';
import { of } from 'rxjs';


import { SwingAnalysisStore, LARGE_CONFIG } from './swing-analysis.store';
import { ChartService } from '../services/chart.service';
import { SwingAnalysisService } from './swing-analysis.service';
import { RelStrDbV2Service } from '../../services/rel-str-db-v2.service';
import { SymbolListService } from '../services/symbol-list.service';
import { SignalService } from '../services/signal.service';
import { SymbolListStore } from '../stores/symbol-list.store';
import { DERIVED_ANY, NO_MEMBERSHIP, OPTIONS_ENABLED } from '../common/constants';
import type { StSymbolProfile } from '../services/types';
import { SYSTEM_LIST_KEYS } from '../common/symbol-list-defs';
import { SYSTEM_LIST_DEFS, systemListDef, type SymbolListDef } from '../common/symbol-list-defs';
import type { Company } from '../../shared/types/rs.interfaces';
import { Subject } from 'rxjs';

// =============================================================================
// Fixtures
// =============================================================================

function makeCompany(symbol: string): Company {
  return { symbol, company: `${symbol} Corp` };
}

/** Convert the legacy {name,symbols} fixture shape into registry defs —
 *  system keys get their seed metadata, anything else is nonexclusive. */
function toDefs(lists: { name: string; symbols: string[] }[]): SymbolListDef[] {
  const provided = new Map(lists.map((list) => [list.name, list.symbols]));
  const systemDefs = SYSTEM_LIST_DEFS.map((def) => ({
    ...def,
    symbols: provided.get(def.key) ?? [],
    userId: 'user-123',
  }));
  const userDefs = lists
    .filter((list) => !systemListDef(list.name))
    .map((list, index) => ({
      key: list.name,
      label: list.name,
      order: 100 + index,
      role: 'nonexclusive' as const,
      hidden: false,
      symbols: list.symbols,
      userId: 'user-123',
    }));
  return [...systemDefs, ...userDefs];
}

interface NavSetup {
  store: InstanceType<typeof SwingAnalysisStore>;
  listStore: InstanceType<typeof SymbolListStore>;
  db: { getTrackedSymbols$: jest.Mock };
  chart: { loadBars$: jest.Mock };
  listService: {
    watchLists$: jest.Mock;
    moveToList: jest.Mock;
    addToList: jest.Mock;
    removeFromList: jest.Mock;
  };
  /** Push a fresh catalog emission — mirrors a Firestore snapshot. */
  emitLists(lists?: { name: string; symbols: string[] }[]): void;
}

function setupNav(
  companies: Company[] = [],
  lists: { name: string; symbols: string[] }[] = [],
  profiles: StSymbolProfile[] = [],
  optionsEnabled: string[] = [],
): NavSetup {
  const watchSubject = new Subject<SymbolListDef[]>();
  const db = { getTrackedSymbols$: jest.fn(() => of(companies)) };
  const chart = {
    loadBars$: jest.fn(() =>
      of({
        daily: { bars: [] },
        weekly: { bars: [] },
        monthly: { bars: [] },
        version: 'test',
      }),
    ),
  };
  const listService = {
    watchLists$: jest.fn(() => watchSubject.asObservable()),
    watchOptionsEnabledSymbols$: jest.fn(() => of(optionsEnabled)),
    moveToList: jest.fn(() => of(undefined)),
    addToList: jest.fn(() => of(undefined)),
    removeFromList: jest.fn(() => of(undefined)),
  };

  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: ChartService, useValue: chart },
      {
        provide: SwingAnalysisService,
        useValue: {
          loadSavedAnalyses: jest.fn(() => of([])),
        },
      },
      { provide: RelStrDbV2Service, useValue: db },
      { provide: SymbolListService, useValue: listService },
      { provide: SignalService, useValue: { getAllSymbols: jest.fn(() => of(profiles)) } },
      { provide: DsToastService, useValue: { open: jest.fn() } },
      SwingAnalysisStore,
      SymbolListStore,
    ],
  });
  return {
    store: TestBed.inject(SwingAnalysisStore),
    listStore: TestBed.inject(SymbolListStore),
    db,
    chart,
    listService,
    emitLists: (l = lists) => watchSubject.next(toDefs(l)),
  };
}

// =============================================================================
// Tracked symbols load
// =============================================================================

describe('SwingAnalysisStore.loadTrackedSymbols', () => {
  it('starts empty with the ALL filter', () => {
    const { store } = setupNav();
    expect(store.trackedSymbols()).toEqual([]);
    expect(store.navFilter()).toBe('ALL');
    expect(store.navSequence()).toEqual([]);
    expect(store.navEnabled()).toBe(false);
    expect(store.navPosition()).toBe('— of 0');
  });

  it('populates trackedSymbols deduped, uppercased, and sorted A-Z', () => {
    const { store } = setupNav([
      makeCompany('bbb'),
      makeCompany('AAA'),
      makeCompany('CCC'),
      makeCompany('AAA'),
    ]);
    store.loadTrackedSymbols();
    expect(store.trackedSymbols()).toEqual(['AAA', 'BBB', 'CCC']);
  });

  it('is a no-op when tracked symbols are already loaded', () => {
    const { store, db } = setupNav([makeCompany('AAA')]);
    store.loadTrackedSymbols();
    store.loadTrackedSymbols();
    expect(db.getTrackedSymbols$).toHaveBeenCalledTimes(1);
    expect(store.trackedSymbols()).toEqual(['AAA']);
  });
});

// =============================================================================
// navSequence / position computeds
// =============================================================================

describe('SwingAnalysisStore nav sequence', () => {
  const companies = [makeCompany('AAA'), makeCompany('BBB'), makeCompany('MSFT'), makeCompany('NVDA')];

  it('ALL filter returns the alphabetical tracked order', () => {
    const { store } = setupNav(companies);
    store.loadTrackedSymbols();
    expect(store.navSequence()).toEqual(['AAA', 'BBB', 'MSFT', 'NVDA']);
  });

  it('list filter returns stored list order intersected with tracked', () => {
    const { store, listStore, emitLists } = setupNav(companies, [
      { name: SYSTEM_LIST_KEYS.PRIMARY, symbols: ['NVDA', 'MSFT', 'GHOST'] },
    ]);
    listStore.loadSymbolLists();
    emitLists();
    store.loadTrackedSymbols();
    store.setNavFilter(SYSTEM_LIST_KEYS.PRIMARY);
    // GHOST is in the list but not tracked — dropped.
    expect(store.navSequence()).toEqual(['NVDA', 'MSFT']);
    expect(store.navFilter()).toBe(SYSTEM_LIST_KEYS.PRIMARY);
  });

  it('NO_MEMBERSHIP returns tracked symbols in zero exclusive lists', () => {
    const { store, listStore, emitLists } = setupNav(companies, [
      { name: SYSTEM_LIST_KEYS.PRIMARY, symbols: ['NVDA'] },
      { name: SYSTEM_LIST_KEYS.AVOID, symbols: ['MSFT'] },
    ]);
    listStore.loadSymbolLists();
    emitLists();
    store.loadTrackedSymbols();
    store.setNavFilter(NO_MEMBERSHIP);
    expect(store.navSequence()).toEqual(['AAA', 'BBB']);
  });

  it('OPTIONS_ENABLED returns enabled ∩ tracked — untracked enabled symbols are dropped (#1870)', () => {
    const { store, listStore, emitLists } = setupNav(companies, [], [], ['MSFT', 'NVDA', 'QQQ']);
    listStore.loadSymbolLists();
    emitLists();
    store.loadTrackedSymbols();
    store.setNavFilter(OPTIONS_ENABLED);
    // QQQ is enabled but untracked — dropped; nav order stays tracked order.
    expect(store.navSequence()).toEqual(['MSFT', 'NVDA']);
  });

  it('OPTIONS_ENABLED with an empty mirror yields an empty sequence — no error, no ALL fallback (#1870)', () => {
    const { store, listStore, emitLists } = setupNav(companies);
    listStore.loadSymbolLists();
    emitLists();
    store.loadTrackedSymbols();
    store.setNavFilter(OPTIONS_ENABLED);
    expect(store.navSequence()).toEqual([]);
  });

  it('setNavFilter jumps to the new sequence\'s first symbol', () => {
    const { store, listStore, emitLists } = setupNav(companies, [
      { name: SYSTEM_LIST_KEYS.PRIMARY, symbols: ['MSFT', 'NVDA'] },
    ]);
    listStore.loadSymbolLists();
    emitLists();
    store.loadTrackedSymbols();
    store.setSymbol('AAA');
    store.setNavFilter(SYSTEM_LIST_KEYS.PRIMARY);
    expect(store.symbol()).toBe('MSFT');
    expect(store.navPosition()).toBe('1 of 2');
  });

  it('setNavFilter keeps the current symbol when an existing list is empty', () => {
    const { store, listStore, emitLists } = setupNav(companies, [
      { name: 'PRIMARY', symbols: [] },
    ]);
    listStore.loadSymbolLists();
    emitLists();
    store.loadTrackedSymbols();
    store.setSymbol('AAA');
    store.setNavFilter('PRIMARY');
    expect(store.symbol()).toBe('AAA');
    expect(store.navPosition()).toBe('— of 0');
  });

  it('falls back to ALL when the active user-list filter disappears from the live catalog', async () => {
    const { store, listStore, emitLists } = setupNav(companies, [
      { name: 'my-picks', symbols: ['MSFT'] },
    ]);
    listStore.loadSymbolLists();
    emitLists();
    store.loadTrackedSymbols();
    store.setNavFilter('my-picks');
    expect(store.navSequence()).toEqual(['MSFT']);

    emitLists([{ name: 'PRIMARY', symbols: ['AAA'] }]);
    await TestBed.inject(ApplicationRef).whenStable();

    expect(store.navFilter()).toBe('ALL');
    expect(store.navSequence()).toEqual(['AAA', 'BBB', 'MSFT', 'NVDA']);
  });

  it('navIndex and navPosition reflect the current symbol position', () => {
    const { store } = setupNav(companies);
    store.loadTrackedSymbols();
    store.setSymbol('BBB');
    expect(store.navIndex()).toBe(1);
    expect(store.navPosition()).toBe('2 of 4');
  });

  it('reports — of M when the current symbol is outside the sequence', () => {
    const { store } = setupNav(companies);
    store.loadTrackedSymbols();
    store.setSymbol('TSLA');
    expect(store.navIndex()).toBe(-1);
    expect(store.navPosition()).toBe('— of 4');
  });
});

// =============================================================================
// nextSymbol / prevSymbol
// =============================================================================

describe('SwingAnalysisStore next/prev navigation', () => {
  const companies = [makeCompany('AAA'), makeCompany('BBB'), makeCompany('CCC')];

  it('next steps forward and prev steps back through the sequence', () => {
    const { store } = setupNav(companies);
    store.loadTrackedSymbols();
    store.setSymbol('AAA');

    store.nextSymbol();
    expect(store.symbol()).toBe('BBB');
    expect(store.navPosition()).toBe('2 of 3');

    store.prevSymbol();
    expect(store.symbol()).toBe('AAA');
    expect(store.navPosition()).toBe('1 of 3');
  });

  it('wraps around at both ends', () => {
    const { store } = setupNav(companies);
    store.loadTrackedSymbols();
    store.setSymbol('CCC');

    store.nextSymbol();
    expect(store.symbol()).toBe('AAA');

    store.prevSymbol();
    expect(store.symbol()).toBe('CCC');
  });

  it('enters the sequence when the current symbol is outside it', () => {
    const { store } = setupNav(companies);
    store.loadTrackedSymbols();
    store.setSymbol('TSLA');

    store.nextSymbol();
    expect(store.symbol()).toBe('AAA');

    store.setSymbol('TSLA');
    store.prevSymbol();
    expect(store.symbol()).toBe('CCC');
  });

  it('is a no-op when the sequence is empty', () => {
    const { store, chart } = setupNav([]);
    store.loadTrackedSymbols();
    store.nextSymbol();
    store.prevSymbol();
    expect(store.symbol()).toBe('');
    expect(chart.loadBars$).not.toHaveBeenCalled();
  });

  it('preserves the current configs across navigation', () => {
    const { store } = setupNav(companies);
    store.loadTrackedSymbols();
    store.setSymbol('AAA');
    store.nextSymbol();
    expect(store.configs()[0]).toEqual(LARGE_CONFIG);
    expect(store.symbol()).toBe('BBB');
  });

  it('cycles only the filtered list when a watchlist filter is active', () => {
    const { store, listStore, emitLists } = setupNav(companies, [
      { name: SYSTEM_LIST_KEYS.PRIMARY, symbols: ['CCC', 'AAA'] },
    ]);
    listStore.loadSymbolLists();
    emitLists();
    store.loadTrackedSymbols();
    store.setNavFilter(SYSTEM_LIST_KEYS.PRIMARY);
    store.setSymbol('AAA');

    store.nextSymbol();
    expect(store.symbol()).toBe('CCC');
    expect(store.navPosition()).toBe('1 of 2');

    store.nextSymbol();
    expect(store.symbol()).toBe('AAA');
  });
});

// =============================================================================
// navDerivedFilter — list ∩ derived on the nav sequence (#1991)
// =============================================================================

describe('SwingAnalysisStore nav derived filter (#1991)', () => {
  const companies = [makeCompany('AAA'), makeCompany('BBB'), makeCompany('MSFT'), makeCompany('NVDA')];
  /** Worker-stamped profiles → zw:* membership in the real store's symbolLists. */
  const longProfiles = (symbols: string[]): StSymbolProfile[] =>
    symbols.map((symbol) => ({
      symbol,
      enabled: true,
      createdAt: '2026-01-01',
      weeklyZoneWindow: 'long',
    }));

  async function setupDerived(
    lists: { name: string; symbols: string[] }[],
    zwLong: string[],
    enabled: string[] = [],
  ) {
    const { store, listStore, emitLists } = setupNav(companies, lists, longProfiles(zwLong), enabled);
    listStore.loadSymbolLists();
    emitLists();
    await listStore.loadProfiles();
    store.loadTrackedSymbols();
    return { store };
  }

  it('defaults to DERIVED_ANY — the nav filter alone decides the sequence', async () => {
    const { store } = await setupDerived([{ name: 'my-picks', symbols: ['AAA', 'MSFT'] }], ['AAA']);
    expect(store.navDerivedFilter()).toBe(DERIVED_ANY);
    store.setNavFilter('my-picks');
    expect(store.navSequence()).toEqual(['AAA', 'MSFT']);
  });

  it('intersects a named list — a list member outside the window drops', async () => {
    const { store } = await setupDerived([{ name: 'my-picks', symbols: ['AAA', 'MSFT'] }], ['AAA']);
    store.setNavFilter('my-picks');
    store.setNavDerivedFilter('zw:w-long');
    expect(store.navSequence()).toEqual(['AAA']);
  });

  it('excludes a window member that is not in the list — derived never widens the pool', async () => {
    const { store } = await setupDerived([{ name: 'my-picks', symbols: ['AAA'] }], ['AAA', 'BBB']);
    store.setNavFilter('my-picks');
    store.setNavDerivedFilter('zw:w-long');
    expect(store.navSequence()).toEqual(['AAA']);
  });

  it('narrows ALL — tracked ∩ derived', async () => {
    const { store } = await setupDerived([], ['AAA', 'NVDA']);
    store.setNavDerivedFilter('zw:w-long');
    expect(store.navSequence()).toEqual(['AAA', 'NVDA']);
  });

  it('narrows the untriaged pool — NO_MEMBERSHIP ∩ derived', async () => {
    const { store } = await setupDerived(
      [{ name: SYSTEM_LIST_KEYS.PRIMARY, symbols: ['NVDA'] }],
      ['AAA'],
    );
    store.setNavFilter(NO_MEMBERSHIP);
    store.setNavDerivedFilter('zw:w-long');
    // Untriaged = AAA/BBB/MSFT; only AAA is in the window.
    expect(store.navSequence()).toEqual(['AAA']);
  });

  it('narrows the options-enabled pool — OPTIONS_ENABLED ∩ tracked ∩ derived (#1870)', async () => {
    const { store } = await setupDerived(
      [],
      ['MSFT'],
      ['AAA', 'MSFT', 'NVDA', 'QQQ'],
    );
    store.setNavFilter(OPTIONS_ENABLED);
    // QQQ drops (not a company) before the derived pass.
    expect(store.navSequence()).toEqual(['AAA', 'MSFT', 'NVDA']);
    store.setNavDerivedFilter('zw:w-long');
    expect(store.navSequence()).toEqual(['MSFT']);
  });

  it('empty intersection → empty sequence, nav disabled, no fallback', async () => {
    const { store } = await setupDerived([{ name: 'my-picks', symbols: ['AAA'] }], ['BBB']);
    store.setNavFilter('my-picks');
    store.setNavDerivedFilter('zw:w-long');
    expect(store.navSequence()).toEqual([]);
    expect(store.navEnabled()).toBe(false);
    expect(store.navPosition()).toBe('— of 0');
  });

  it('setNavDerivedFilter jumps to the narrowed sequence\'s first symbol', async () => {
    const { store } = await setupDerived([], ['MSFT', 'NVDA']);
    store.setSymbol('AAA');
    store.setNavDerivedFilter('zw:w-long');
    expect(store.symbol()).toBe('MSFT');
    expect(store.navPosition()).toBe('1 of 2');
  });

  it('the pick persists across a navFilter switch — jump lands on the narrowed sequence', async () => {
    const { store } = await setupDerived(
      [
        { name: 'my-picks', symbols: ['AAA', 'MSFT'] },
        { name: 'other', symbols: ['BBB', 'NVDA'] },
      ],
      ['AAA', 'NVDA'],
    );
    store.setNavDerivedFilter('zw:w-long');
    store.setNavFilter('my-picks');
    expect(store.navSequence()).toEqual(['AAA']);
    store.setNavFilter('other');
    expect(store.navSequence()).toEqual(['NVDA']);
    expect(store.symbol()).toBe('NVDA');
    expect(store.navPosition()).toBe('1 of 1');
  });

  it('DERIVED_ANY restores the full sequence', async () => {
    const { store } = await setupDerived([{ name: 'my-picks', symbols: ['AAA', 'MSFT'] }], ['AAA']);
    store.setNavFilter('my-picks');
    store.setNavDerivedFilter('zw:w-long');
    expect(store.navSequence()).toEqual(['AAA']);
    store.setNavDerivedFilter(DERIVED_ANY);
    expect(store.navSequence()).toEqual(['AAA', 'MSFT']);
  });
});

// =============================================================================
// MONITOR coexistence — non-exclusive list survives triage re-filing
// =============================================================================

describe('SymbolListStore MONITOR coexistence', () => {
  it('filing into a triage list preserves MONITOR membership', async () => {
    const { listStore, listService, emitLists } = setupNav([], [
      { name: SYSTEM_LIST_KEYS.MONITOR, symbols: ['AAPL'] },
    ]);
    listStore.loadSymbolLists();
    emitLists();

    listStore.toggleSymbolInList('AAPL', SYSTEM_LIST_KEYS.PRIMARY);
    await new Promise<void>((r) => setTimeout(r, 0)); // queued write

    // Persisted batch targets exclusive lists only — MONITOR is never written.
    expect(listService.moveToList).toHaveBeenCalledWith('AAPL', SYSTEM_LIST_KEYS.PRIMARY, [
      'NEW', 'PRIMARY', 'SECONDARY', 'NEUTRAL', 'AVOID', 'HIDE',
    ]);
    // State follows the snapshot, not the call — emit the post-write truth.
    emitLists([
      { name: SYSTEM_LIST_KEYS.MONITOR, symbols: ['AAPL'] },
      { name: SYSTEM_LIST_KEYS.PRIMARY, symbols: ['AAPL'] },
    ]);
    expect(listStore.symbolLists()[SYSTEM_LIST_KEYS.MONITOR]).toEqual(['AAPL']);
    expect(listStore.symbolLists()[SYSTEM_LIST_KEYS.PRIMARY]).toEqual(['AAPL']);
  });

  it('toggleSymbolInList(MONITOR) routes through the non-exclusive toggle', async () => {
    const { listStore, listService, emitLists } = setupNav([], [
      { name: SYSTEM_LIST_KEYS.PRIMARY, symbols: ['AAPL'] },
    ]);
    listStore.loadSymbolLists();
    emitLists();

    listStore.toggleSymbolInList('AAPL', SYSTEM_LIST_KEYS.MONITOR);
    await new Promise<void>((r) => setTimeout(r, 0)); // queued write

    // Membership-driven add — never an exclusive move.
    expect(listService.moveToList).not.toHaveBeenCalled();
    expect(listService.addToList).toHaveBeenCalledWith('AAPL', SYSTEM_LIST_KEYS.MONITOR);

    emitLists([
      { name: SYSTEM_LIST_KEYS.PRIMARY, symbols: ['AAPL'] },
      { name: SYSTEM_LIST_KEYS.MONITOR, symbols: ['AAPL'] },
    ]);
    expect(listStore.symbolLists()[SYSTEM_LIST_KEYS.MONITOR]).toEqual(['AAPL']);
    expect(listStore.symbolLists()[SYSTEM_LIST_KEYS.PRIMARY]).toEqual(['AAPL']);
  });
});
