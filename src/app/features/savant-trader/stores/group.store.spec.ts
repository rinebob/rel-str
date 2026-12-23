import { TestBed } from '@angular/core/testing';
import { DsToastService } from '../../../shared/ds/ds-toast.service';
import { provideZonelessChangeDetection, signal, computed } from '@angular/core';

import { of, Subject } from 'rxjs';

import { GroupStore } from './group.store';
import { StStore } from './st.store';
import { TriageStore } from './triage.store';
import { SymbolListStore } from './symbol-list.store';
import { SymbolHistoryStore } from './symbol-history.store';
import { SignalReviewUiStore } from './signal-review-ui.store';
import { SignalService } from '../services/signal.service';
import { isCompletedRun, type StRun, type StSymbolProfile } from '../services/types';
import { DERIVED_ANY, NO_MEMBERSHIP, OPTIONS_ENABLED, type SymbolListFilter } from '../common/constants';

// =============================================================================
// Fixtures
// =============================================================================

function makeRun(overrides: Partial<StRun> = {}): StRun {
  return {
    id: 'run-1',
    status: 'SUCCESS',
    startedAt: '2026-08-25T13:00:00Z',
    completedAt: '2026-08-25T13:30:00Z',
    marketDate: '2026-08-25',
    ...overrides,
  };
}

describe('GroupStore', () => {
  let store: InstanceType<typeof GroupStore>;
  let runs: ReturnType<typeof signal<StRun[]>>;
  let symbolLists: ReturnType<typeof signal<Record<string, string[]>>>;
  let activeListFilter: ReturnType<typeof signal<SymbolListFilter>>;
  let exclusiveListKeys: ReturnType<typeof signal<string[]>>;
  let optionsEnabledSymbols: ReturnType<typeof signal<string[]>>;

  beforeEach(() => {
    runs = signal<StRun[]>([]);
    symbolLists = signal<Record<string, string[]>>({});
    activeListFilter = signal<SymbolListFilter>('ALL');
    exclusiveListKeys = signal<string[]>([]);
    optionsEnabledSymbols = signal<string[]>([]);
    const latestCompletedRun = computed(() => runs().find(isCompletedRun) ?? null);

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        {
          provide: SignalService,
          useValue: {
            getSymbolsWithSignals: jest.fn().mockReturnValue(of([])),
            getAllSymbols: jest.fn().mockReturnValue(of([])),
          },
        },
        { provide: DsToastService, useValue: { open: jest.fn() } },
        {
          provide: TriageStore,
          useValue: {
            resetForRun: jest.fn(),
            reviewFlags: signal({}),
            reviewCount: signal(0),
          },
        },
        {
          provide: SymbolListStore,
          useValue: {
            symbolLists,
            activeListFilter,
            exclusiveListKeys,
            optionsEnabledSymbols,
            loadSymbolLists: jest.fn(),
          },
        },
        {
          provide: SymbolHistoryStore,
          useValue: {
            signalHistoryCache: signal({}),
            signalHistoryLoading: signal({}),
            loadSignalHistoryForRun: jest.fn(),
            loadSignalHistory: jest.fn(),
          },
        },
        {
          provide: SignalReviewUiStore,
          useValue: {
            signalFilter: signal({ timeframe: 'ALL', direction: 'ALL' }),
            expandedGroups: signal(new Set<string>()),
            allExpanded: signal(false),
            setTimeframeFilter: jest.fn(),
            setDirectionFilter: jest.fn(),
            setAllExpanded: jest.fn(),
          },
        },
        {
          provide: StStore,
          useValue: {
            runs,
            latestCompletedRun,
            loadData: jest.fn(),
          },
        },
        GroupStore,
      ],
    });

    store = TestBed.inject(GroupStore);
  });

  // ===========================================================================
  // isActionableRun — the viewed run must be a completed run; run age is not
  // a restriction (#439).
  // ===========================================================================

  describe('isActionableRun', () => {
    it('is false when no run is being viewed', () => {
      expect(store.isActionableRun()).toBe(false);
    });

    it('is false when the viewed run is not completed', () => {
      const running = makeRun({ id: 'run-running', status: 'RUNNING', completedAt: undefined });
      runs.set([running]);
      store.setActiveRun('run-running', '2026-08-25');

      expect(store.isActionableRun()).toBe(false);
    });

    it('is false when the viewed run failed', () => {
      const failed = makeRun({ id: 'run-failed', status: 'FAILED' });
      runs.set([failed]);
      store.setActiveRun('run-failed', '2026-08-25');

      expect(store.isActionableRun()).toBe(false);
    });

    it('is false when the viewed run is not in the runs stream', () => {
      runs.set([makeRun({ id: 'run-new' })]);
      store.setActiveRun('run-missing', '2026-08-20');

      expect(store.isActionableRun()).toBe(false);
    });

    it('is true when viewing the latest completed run', () => {
      const latest = makeRun({ id: 'run-new' });
      runs.set([latest]);
      store.setActiveRun('run-new', '2026-08-25');

      expect(store.isActionableRun()).toBe(true);
    });

    it('is true when viewing a prior completed run (not the latest)', () => {
      const latest = makeRun({ id: 'run-new', marketDate: '2026-08-26' });
      const prior = makeRun({ id: 'run-old', marketDate: '2026-08-20' });
      runs.set([latest, prior]);
      store.setActiveRun('run-old', '2026-08-20');

      expect(store.isActionableRun()).toBe(true);
    });

    it('is true for a PARTIAL completed run', () => {
      const partial = makeRun({ id: 'run-partial', status: 'PARTIAL' });
      runs.set([partial]);
      store.setActiveRun('run-partial', '2026-08-25');

      expect(store.isActionableRun()).toBe(true);
    });
  });

  // ===========================================================================
  // loadSymbolsWithSignals — forkJoin(W,D) merge, history fan-out, and the
  // stale-response guard (#838 review M1): a superseded load must not patch
  // the new run's state or fan out its history under the wrong runId.
  // ===========================================================================

  describe('loadSymbolsWithSignals', () => {
    const sym = (symbol: string) => ({ symbol, enabled: true, createdAt: '2026-01-01' });
    let signalService: { getSymbolsWithSignals: jest.Mock };
    let historyStore: { loadSignalHistoryForRun: jest.Mock };
    let snackBar: { open: jest.Mock };
    // Each loadSymbolsWithSignals call issues W then D — capture the Subjects
    // per invocation so tests control emission order across overlapping loads.
    let pending: Subject<unknown[]>[];

    beforeEach(() => {
      signalService = TestBed.inject(SignalService) as unknown as typeof signalService;
      historyStore = TestBed.inject(SymbolHistoryStore) as unknown as typeof historyStore;
      snackBar = TestBed.inject(DsToastService) as unknown as typeof snackBar;
      pending = [];
      signalService.getSymbolsWithSignals.mockImplementation(() => {
        const s = new Subject<unknown[]>();
        pending.push(s);
        return s;
      });
    });

    it('merges W+D symbols, clears loading, and fans out history for the active run', () => {
      store.setActiveRun('run-1', '2026-08-25');
      expect(store.symbolsLoading()).toBe(true);

      pending[0].next([sym('AAPL')]);
      pending[0].complete();
      expect(store.symbolsLoading()).toBe(true); // still waiting on daily

      pending[1].next([sym('TSLA'), sym('AAPL')]);
      pending[1].complete();

      expect(store.symbolsLoading()).toBe(false);
      expect(store.signalSymbols().map((s) => s.symbol).sort()).toEqual(['AAPL', 'TSLA']);
      expect(historyStore.loadSignalHistoryForRun).toHaveBeenCalledWith('AAPL', 'run-1');
      expect(historyStore.loadSignalHistoryForRun).toHaveBeenCalledWith('TSLA', 'run-1');
    });

    it('ignores a superseded response — a stale run cannot clobber the active run', () => {
      store.setActiveRun('run-1', '2026-08-25'); // pending[0..1] = run-1 W,D
      store.setActiveRun('run-2', '2026-08-26'); // pending[2..3] = run-2 W,D

      // run-1's request resolves after run-2 is already loading.
      pending[0].next([sym('STALE')]);
      pending[0].complete();
      pending[1].next([]);
      pending[1].complete();

      // Untouched: still loading run-2, no stale symbols, no history fan-out
      // under the wrong runId.
      expect(store.symbolsLoading()).toBe(true);
      expect(store.signalSymbols()).toEqual([]);
      expect(historyStore.loadSignalHistoryForRun).not.toHaveBeenCalled();

      // The active run's own response still lands normally.
      pending[2].next([]);
      pending[2].complete();
      pending[3].next([sym('FRESH')]);
      pending[3].complete();
      expect(store.signalSymbols().map((s) => s.symbol)).toEqual(['FRESH']);
      expect(store.symbolsLoading()).toBe(false);
      expect(historyStore.loadSignalHistoryForRun).toHaveBeenCalledWith('FRESH', 'run-2');
    });

    it('ignores a superseded load error — the active run keeps its loading flag', () => {
      store.setActiveRun('run-1', '2026-08-25');
      store.setActiveRun('run-2', '2026-08-26');

      pending[0].error(new Error('stale boom'));

      expect(store.symbolsLoading()).toBe(true);
      expect(store.symbolsError()).toBeNull();
      expect(snackBar.open).not.toHaveBeenCalled();
    });

    it('surfaces a load error on the active run', () => {
      store.setActiveRun('run-1', '2026-08-25');

      pending[0].error(new Error('boom'));

      expect(store.symbolsLoading()).toBe(false);
      expect(store.symbolsError()).toBe('boom');
      expect(snackBar.open).toHaveBeenCalled();
    });
  });

  // ===========================================================================
  // activeDerivedFilter — the resolved zw:* membership set narrows
  // candidates/groups to list ∩ derived (#1989). DERIVED_ANY → no
  // narrowing; a key with empty membership → empty surface, no fallback.
  // ===========================================================================

  describe('activeDerivedFilter intersect (#1989)', () => {
    // AAA/BBB: in PRIMARY and in the long window. CCC: in PRIMARY, not in
    // the window. ZZZ: in the window, not in PRIMARY.
    const prof = (symbol: string): StSymbolProfile =>
      ({ symbol, industry: 'Tech', marketCap: 100, enabled: true } as StSymbolProfile);

    const visibleSymbols = () =>
      store.groups().flatMap((g) => g.rows.map((r) => r.profile.symbol)).sort();

    beforeEach(() => {
      // signalSymbols only populate via the real W+D load path.
      const signalService = TestBed.inject(SignalService) as unknown as { getSymbolsWithSignals: jest.Mock };
      signalService.getSymbolsWithSignals.mockReturnValue(
        of([prof('AAA'), prof('BBB'), prof('CCC'), prof('ZZZ')]),
      );
      store.setActiveRun('run-1', '2026-08-25');

      exclusiveListKeys.set(['PRIMARY', 'SECONDARY']);
      symbolLists.set({
        PRIMARY: ['AAA', 'BBB', 'CCC'],
        'zw:w-long': ['AAA', 'BBB', 'ZZZ'],
        'zw:w-short': [],
      });
      activeListFilter.set('PRIMARY');
    });

    it('defaults to DERIVED_ANY — the list pick alone decides the queue', () => {
      expect(store.activeDerivedFilter()).toBe(DERIVED_ANY);
      expect(store.derivedSymbols()).toBeUndefined();
      expect(visibleSymbols()).toEqual(['AAA', 'BBB', 'CCC']);
      expect(store.filteredProfiles().map((p) => p.symbol).sort()).toEqual(['AAA', 'BBB', 'CCC']);
    });

    it('a derived pick narrows groups and candidates to list ∩ derived', () => {
      store.setActiveDerivedFilter('zw:w-long');

      expect(store.derivedSymbols()).toEqual(new Set(['AAA', 'BBB', 'ZZZ']));
      // CCC drops (in list, not in window); ZZZ stays out (in window, not in list).
      expect(visibleSymbols()).toEqual(['AAA', 'BBB']);
      expect(store.filteredProfiles().map((p) => p.symbol).sort()).toEqual(['AAA', 'BBB']);
      // The nav queue follows the narrowed groups.
      expect(store.flatFilteredSymbols().sort()).toEqual(['AAA', 'BBB']);
    });

    it('an empty derived membership empties the surface — no fallback', () => {
      store.setActiveDerivedFilter('zw:w-short');

      expect(store.groups()).toEqual([]);
      expect(store.filteredProfiles()).toEqual([]);
    });

    it('the neutral pick restores the full list pool', () => {
      store.setActiveDerivedFilter('zw:w-long');
      expect(visibleSymbols()).toEqual(['AAA', 'BBB']);

      store.setActiveDerivedFilter(DERIVED_ANY);
      expect(store.derivedSymbols()).toBeUndefined();
      expect(visibleSymbols()).toEqual(['AAA', 'BBB', 'CCC']);
    });

    it('untriaged ∩ derived under NO_MEMBERSHIP', () => {
      activeListFilter.set(NO_MEMBERSHIP);
      store.setActiveDerivedFilter('zw:w-long');

      // AAA/BBB are triaged (PRIMARY is exclusive); CCC is untriaged but
      // not in the window; ZZZ is untriaged AND in-window.
      expect(visibleSymbols()).toEqual(['ZZZ']);
    });

    it('tracked ∩ derived when list = ALL — the intersect narrows even the ALL sentinel', () => {
      activeListFilter.set('ALL');
      store.setActiveDerivedFilter('zw:w-long');

      // CCC drops (not in window); ZZZ joins (in window, ALL pool).
      expect(visibleSymbols()).toEqual(['AAA', 'BBB', 'ZZZ']);
    });

    it('options-enabled ∩ derived — the pseudo-filter branch intersects too', () => {
      activeListFilter.set(OPTIONS_ENABLED);
      optionsEnabledSymbols.set(['AAA', 'CCC', 'ZZZ']);
      store.setActiveDerivedFilter('zw:w-long');

      // BBB drops (not options-enabled); CCC drops (not in window).
      expect(visibleSymbols()).toEqual(['AAA', 'ZZZ']);
    });

    it('show-all candidates narrow by the derived pick too', () => {
      // NNN is a non-signal symbol in the window; OOO is not.
      const signalService = TestBed.inject(SignalService) as unknown as { getAllSymbols: jest.Mock };
      signalService.getAllSymbols.mockReturnValue(of([prof('NNN'), prof('OOO')]));
      symbolLists.update((m) => ({
        ...m,
        'zw:w-long': ['AAA', 'BBB', 'ZZZ', 'NNN'],
      }));
      store.toggleShowAllSymbols();
      activeListFilter.set('ALL');
      store.setActiveDerivedFilter('zw:w-long');

      expect(visibleSymbols()).toEqual(['AAA', 'BBB', 'NNN', 'ZZZ']);
    });

    it('a derived key absent from symbolLists narrows to empty, not pass-through', () => {
      store.setActiveDerivedFilter('zw:unknown-key');
      expect(store.groups()).toEqual([]);
    });
  });
});
