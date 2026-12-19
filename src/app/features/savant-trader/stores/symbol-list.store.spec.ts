/// <reference types="jest" />
/**
 * SymbolListStore — catalog computeds + snapshot-truth mutations
 * (Topic #465, Thread #492, task #525).
 *
 * The store derives everything from the live `watchLists$` emission:
 * catalog/byKey/byRole/untriagedSymbols are computeds over `listCatalog`,
 * `symbolLists` is a derived compat record, and mutations delegate to the
 * service with no optimistic patchState — the next snapshot is the truth.
 *
 * Seam: SymbolListService / RelStrDbV2Service / SignalService are mocked;
 * the real store is injected.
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
import { provideZonelessChangeDetection } from '@angular/core';
import { of, Observable, Subject, throwError } from 'rxjs';

import { SymbolListStore } from './symbol-list.store';
import { SymbolListService } from '../services/symbol-list.service';
import { RelStrDbV2Service } from '../../services/rel-str-db-v2.service';
import { SignalService } from '../services/signal.service';
import { SYSTEM_LIST_DEFS, type SymbolListDef } from '../common/symbol-list-defs';
import type { SymbolListFilter } from '../common/constants';
import { DERIVED_ANY, isLiveListFilter, isZoneWindowFilter, OPTIONS_ENABLED, ZONE_WINDOW_FILTERS, zoneWindowFilterSpec } from '../common/constants';
import { DERIVED_FILTER_SENTINEL_OPTIONS } from '../common/symbol-list-filter-options';
import type { StSymbolProfile } from '../services/types';

// =============================================================================
// Fixtures
// =============================================================================

let watchSubject: Subject<SymbolListDef[]>;
/** Live mirror emissions for the watchOptionsEnabledSymbols$ mock (#1866). */
let optSubject: Subject<string[]>;

/** The six derived zone-window lists with no profile data — the baseline
 *  zw keys present in every `symbolLists` emission. */
const EMPTY_ZW_LISTS: Record<string, string[]> = Object.fromEntries(
  ZONE_WINDOW_FILTERS.map((f) => [f.key, []]),
);


function def(key: string, over: Partial<SymbolListDef> = {}): SymbolListDef {
  return {
    key, label: key, order: 0, role: 'exclusive', hidden: false,
    symbols: [], userId: 'user-123', ...over,
  };
}

interface Setup {
  listStore: InstanceType<typeof SymbolListStore>;
  listService: {
    watchLists$: jest.Mock;
    moveToList: jest.Mock;
    addToList: jest.Mock;
    removeFromList: jest.Mock;
    createList: jest.Mock;
    renameList: jest.Mock;
    deleteList: jest.Mock;
    setListOrder: jest.Mock;
    watchOptionsEnabledSymbols$: jest.Mock;
  };
  db: { getTrackedSymbols$: jest.Mock };
  snackBar: { open: jest.Mock };
}

function setup(tracked: string[] = [], profiles: StSymbolProfile[] = []): Setup {
  watchSubject = new Subject<SymbolListDef[]>();
  optSubject = new Subject<string[]>();
  const listService = {
    watchLists$: jest.fn(() => watchSubject.asObservable()),
    watchOptionsEnabledSymbols$: jest.fn(() => optSubject.asObservable()),
    moveToList: jest.fn(() => of(undefined)),
    addToList: jest.fn(() => of(undefined)),
    removeFromList: jest.fn(() => of(undefined)),
    createList: jest.fn(() => of('my-picks')),
    renameList: jest.fn(() => of(undefined)),
    deleteList: jest.fn(() => of(undefined)),
    setListOrder: jest.fn(() => of(undefined)),
  };
  const db = {
    getTrackedSymbols$: jest.fn(() => of(tracked.map((s) => ({ symbol: s, company: `${s} Corp` })))),
  };
  const snackBar = { open: jest.fn() };

  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: SymbolListService, useValue: listService },
      { provide: RelStrDbV2Service, useValue: db },
      { provide: SignalService, useValue: { getAllSymbols: jest.fn(() => of(profiles)) } },
      { provide: DsToastService, useValue: snackBar },
      SymbolListStore,
    ],
  });
  return { listStore: TestBed.inject(SymbolListStore), listService, db, snackBar };
}

async function emit(defs: SymbolListDef[]): Promise<void> {
  watchSubject.next(defs);
  await new Promise<void>((r) => setTimeout(r, 0));
}

// =============================================================================
// watchLists$ â†’ catalog computeds
// =============================================================================

describe('SymbolListStore catalog', () => {
  it('loadSymbolLists opens one watchLists$ subscription and derives the catalog', async () => {
    const { listStore, listService } = setup();
    listStore.loadSymbolLists();
    listStore.loadSymbolLists(); // guarded — no second subscription

    await emit([
      def('PRIMARY', { order: 0, role: 'exclusive', symbols: ['AAPL'] }),
      def('MONITOR', { order: 5, role: 'nonexclusive', symbols: ['AAPL', 'MSFT'] }),
    ]);

    expect(listService.watchLists$).toHaveBeenCalledTimes(1);
    expect(listStore.catalog().map((d) => d.key)).toEqual(['PRIMARY', 'MONITOR']);
    expect(listStore.byKey().get('MONITOR')?.role).toBe('nonexclusive');
    expect(listStore.byRole().nonexclusive.map((d) => d.key)).toEqual(['MONITOR']);
    expect(listStore.symbolLists()).toEqual({
      PRIMARY: ['AAPL'],
      MONITOR: ['AAPL', 'MSFT'],
      ...EMPTY_ZW_LISTS,
    });
    expect(listStore.symbolListsLoading()).toBe(false);
  });

  it('later emissions re-derive all computeds (live sync)', async () => {
    const { listStore } = setup();
    listStore.loadSymbolLists();

    await emit([def('PRIMARY', { symbols: ['AAPL'] })]);
    expect(listStore.symbolLists()['PRIMARY']).toEqual(['AAPL']);

    await emit([def('PRIMARY', { symbols: ['AAPL', 'MSFT'] })]);
    expect(listStore.symbolLists()['PRIMARY']).toEqual(['AAPL', 'MSFT']);
  });

  it('untriagedSymbols counts exclusive memberships only — MONITOR membership leaves a symbol untriaged', async () => {
    const { listStore } = setup(['AAA', 'BBB', 'CCC']);
    listStore.loadSymbolLists();
    await listStore.loadTrackedSymbols();

    await emit([
      def('PRIMARY', { order: 0, role: 'exclusive', symbols: ['AAA'] }),
      def('MONITOR', { order: 5, role: 'nonexclusive', symbols: ['BBB'] }),
    ]);

    expect(listStore.untriagedSymbols()).toEqual(['BBB', 'CCC']);
    expect(listStore.unlistedSymbols()).toEqual(['BBB', 'CCC']); // compat alias
  });
});

// =============================================================================
// loadTrackedSymbols — trackedStatus producer transitions (#1305 review F2)
// =============================================================================

describe('SymbolListStore.loadTrackedSymbols trackedStatus', () => {
  it('idle → loading → ready; resolves normalized symbols; second call is cached', async () => {
    const { listStore, db } = setup();
    const subj = new Subject<{ symbol: string; company: string }[]>();
    db.getTrackedSymbols$.mockReturnValue(subj.asObservable());

    expect(listStore.trackedStatus()).toBe('idle');
    const p = listStore.loadTrackedSymbols();
    expect(listStore.trackedStatus()).toBe('loading');

    subj.next([{ symbol: 'aapl', company: 'Apple Inc' }]);
    subj.complete();
    await expect(p).resolves.toEqual(['AAPL']);
    expect(listStore.trackedStatus()).toBe('ready');
    expect(listStore.trackedSymbols()).toEqual(['AAPL']);

    await listStore.loadTrackedSymbols(); // 'ready' short-circuits — no refetch
    expect(db.getTrackedSymbols$).toHaveBeenCalledTimes(1);
  });

  it('a legitimately empty universe still lands ready and does not refire', async () => {
    const { listStore, db } = setup(); // getTrackedSymbols$ → of([])
    await listStore.loadTrackedSymbols();
    expect(listStore.trackedStatus()).toBe('ready');
    expect(listStore.trackedSymbols()).toEqual([]);

    await listStore.loadTrackedSymbols();
    expect(db.getTrackedSymbols$).toHaveBeenCalledTimes(1);
  });

  it('observable failure → error status + snackbar, and a later call retries', async () => {
    const { listStore, db, snackBar } = setup();
    db.getTrackedSymbols$
      .mockReturnValueOnce(throwError(() => new Error('denied')))
      .mockReturnValue(of([{ symbol: 'MSFT', company: 'Microsoft' }]));

    await expect(listStore.loadTrackedSymbols()).resolves.toEqual([]);
    expect(listStore.trackedStatus()).toBe('error');
    expect(snackBar.open).toHaveBeenCalled();
    expect(listStore.trackedSymbols()).toEqual([]); // universe stays absent

    await expect(listStore.loadTrackedSymbols()).resolves.toEqual(['MSFT']);
    expect(listStore.trackedStatus()).toBe('ready');
    expect(db.getTrackedSymbols$).toHaveBeenCalledTimes(2);
  });
});

// =============================================================================
// Snapshot-truth mutations — no optimistic updates, no rollback
// =============================================================================

describe('SymbolListStore snapshot-truth mutations', () => {
  it('exclusive toggle calls moveToList over exclusive keys — no local state change until the emission', async () => {
    const { listStore, listService } = setup();
    listStore.loadSymbolLists();
    await emit(SYSTEM_LIST_DEFS.map((list) => def(list.key, {
      ...list,
      symbols: list.key === 'MONITOR' ? ['AAPL'] : [],
    })));

    listStore.toggleSymbolInList('AAPL', 'PRIMARY');
    await new Promise<void>((r) => setTimeout(r, 0)); // queued write

    // Delegated with the exclusive-key set — MONITOR untouched (re-filing
    // preserves nonexclusive memberships).
    expect(listService.moveToList).toHaveBeenCalledWith('AAPL', 'PRIMARY', [
      'NEW', 'PRIMARY', 'SECONDARY', 'NEUTRAL', 'AVOID', 'HIDE',
    ]);
    // No optimistic patch — state still reflects the last emission.
    expect(listStore.symbolLists()['PRIMARY']).toEqual([]);

    await emit(SYSTEM_LIST_DEFS.map((list) => def(list.key, {
      ...list,
      symbols: list.key === 'PRIMARY' || list.key === 'MONITOR' ? ['AAPL'] : [],
    })));
    expect(listStore.symbolLists()['PRIMARY']).toEqual(['AAPL']);
    expect(listStore.symbolLists()['MONITOR']).toEqual(['AAPL']);
  });

  it('exclusive toggle-off targets null (un-assign)', async () => {
    const { listStore, listService } = setup();
    listStore.loadSymbolLists();
    await emit(SYSTEM_LIST_DEFS.map((list) => def(list.key, {
      ...list,
      symbols: list.key === 'PRIMARY' ? ['AAPL'] : [],
    })));

    listStore.toggleSymbolInList('AAPL', 'PRIMARY');
    await new Promise<void>((r) => setTimeout(r, 0));
    expect(listService.moveToList).toHaveBeenCalledWith('AAPL', null, [
      'NEW', 'PRIMARY', 'SECONDARY', 'NEUTRAL', 'AVOID', 'HIDE',
    ]);
  });

  it('nonexclusive toggle routes to add/remove — never moveToList, no MONITOR name-check', async () => {
    const { listStore, listService } = setup();
    listStore.loadSymbolLists();
    await emit([def('MONITOR', { role: 'nonexclusive', symbols: [] })]);

    listStore.toggleSymbolInList('AAPL', 'MONITOR');
    await new Promise<void>((r) => setTimeout(r, 0));
    expect(listService.moveToList).not.toHaveBeenCalled();
    expect(listService.addToList).toHaveBeenCalledWith('AAPL', 'MONITOR');
    expect(listStore.symbolLists()['MONITOR']).toEqual([]); // no optimistic patch

    await emit([def('MONITOR', { role: 'nonexclusive', symbols: ['AAPL'] })]);
    listStore.toggleSymbolInList('AAPL', 'MONITOR');
    await new Promise<void>((r) => setTimeout(r, 0));
    expect(listService.removeFromList).toHaveBeenCalledWith('AAPL', 'MONITOR');
  });

  it('a failed write surfaces a snackbar and leaves state on the last emission (no rollback needed)', async () => {
    const { listStore, listService, snackBar } = setup();
    listStore.loadSymbolLists();
    await emit([def('PRIMARY', { role: 'exclusive', symbols: ['MSFT'] })]);
    listService.moveToList.mockReturnValue(throwError(() => new Error('denied')));

    listStore.toggleSymbolInList('AAPL', 'PRIMARY');
    await new Promise<void>((r) => setTimeout(r, 0)); // writes are queued

    expect(snackBar.open).toHaveBeenCalled();
    // State is still the last emission — no optimistic write to roll back.
    expect(listStore.symbolLists()['PRIMARY']).toEqual(['MSFT']);
  });

  it('refuses an unknown list key instead of routing it to the exclusive move', async () => {
    const { listStore, listService, snackBar } = setup();
    listStore.loadSymbolLists();
    await emit([def('PRIMARY')]);

    listStore.toggleSymbolInList('AAPL', 'WISHLIST-42'); // not in catalog, not a seed
    await new Promise<void>((r) => setTimeout(r, 0));

    expect(listService.moveToList).not.toHaveBeenCalled();
    expect(listService.addToList).not.toHaveBeenCalled();
    expect(listService.removeFromList).not.toHaveBeenCalled();
    expect(snackBar.open).toHaveBeenCalled();
  });

  it('serializes writes — a second toggle queues behind the first', async () => {
    const { listStore, listService } = setup();
    listStore.loadSymbolLists();
    await emit([
      def('PRIMARY', { order: 0, role: 'exclusive' }),
      def('SECONDARY', { order: 1, role: 'exclusive' }),
    ]);

    let releaseFirst!: () => void;
    listService.moveToList
      .mockImplementationOnce(
        () => new Observable<void>((s) => {
          releaseFirst = () => { s.next(undefined); s.complete(); };
        }),
      )
      .mockImplementation(() => of(undefined));

    listStore.toggleSymbolInList('AAPL', 'PRIMARY');
    listStore.toggleSymbolInList('AAPL', 'SECONDARY'); // queued behind the first

    await Promise.resolve(); // first write dequeued, second still queued
    expect(listService.moveToList).toHaveBeenCalledTimes(1);
    releaseFirst();
    await new Promise<void>((r) => setTimeout(r, 0));
    expect(listService.moveToList).toHaveBeenCalledTimes(2);
  });

  it('watchLists$ error → snackbar + guard resets so a retry resubscribes', async () => {
    const { listStore, listService, snackBar } = setup();
    listStore.loadSymbolLists();
    watchSubject.error(new Error('boom'));
    await new Promise<void>((r) => setTimeout(r, 0));

    expect(snackBar.open).toHaveBeenCalled();
    expect(listStore.symbolListsLoading()).toBe(false);

    listStore.loadSymbolLists(); // retry — the mock reads the current subject
    expect(listService.watchLists$).toHaveBeenCalledTimes(2);
  });
});

// =============================================================================
// filterOptionGroups — grouped dropdown options (#527)
// =============================================================================

describe('SymbolListStore.filterOptionGroups', () => {
  it('groups exclusive defs + Not-triaged under Triage, nonexclusive under My lists', async () => {
    const { listStore } = setup();
    listStore.loadSymbolLists();
    await emit([
      def('PRIMARY', { order: 0 }),
      def('MONITOR', { order: 5, role: 'nonexclusive' }),
      def('my-picks', { order: 100, role: 'nonexclusive', label: 'My Picks' }),
    ]);

    const groups = listStore.filterOptionGroups();
    // zw:* moved to the derived dropdown — it is not a list pick (#1987).
    expect(groups.map((g) => g.label)).toEqual(['Triage', 'Universe', 'My lists']);
    expect(groups[0].options.map((o) => o.value)).toEqual(['PRIMARY', 'NO_MEMBERSHIP']);
    expect(groups[1].options.map((o) => o.value)).toEqual(['OPTIONS_ENABLED']);
    expect(groups[2].options.map((o) => o.value)).toEqual(['MONITOR', 'my-picks']);
  });

  it('omits My lists when no nonexclusive defs exist; hidden defs are excluded', async () => {
    const { listStore } = setup();
    listStore.loadSymbolLists();
    await emit([
      def('PRIMARY', { order: 0 }),
      def('secret', { order: 100, role: 'nonexclusive', hidden: true }),
    ]);

    const groups = listStore.filterOptionGroups();
    expect(groups.map((g) => g.label)).toEqual(['Triage', 'Universe']);
  });

  it('Universe group carries exactly the Options enabled option — always present regardless of mirror contents', async () => {
    const { listStore } = setup();
    listStore.loadSymbolLists();
    await emit([def('PRIMARY', { order: 0 })]);

    const universe = listStore.filterOptionGroups().find((g) => g.label === 'Universe');
    expect(universe?.options).toEqual([{ value: OPTIONS_ENABLED, label: 'Options enabled' }]);
  });

  it('carries no zw:* options — zone-window filters moved to the derived dropdown (#1987)', async () => {
    const { listStore } = setup();
    listStore.loadSymbolLists();
    await emit([def('PRIMARY', { order: 0 })]);

    const flat = listStore.filterOptionGroups().flatMap((g) => g.options.map((o) => o.value));
    expect(flat.some((v) => String(v).startsWith('zw:'))).toBe(false);
  });

  it('falls back to ALL when the active user-list key disappears from a live snapshot', async () => {
    const { listStore } = setup();
    listStore.loadSymbolLists();
    await emit([
      def('PRIMARY', { order: 0 }),
      def('my-picks', { order: 100, role: 'nonexclusive' }),
    ]);
    listStore.setActiveListFilter('my-picks');
    expect(listStore.activeListFilter()).toBe('my-picks');

    await emit([def('PRIMARY', { order: 0 })]);

    expect(listStore.activeListFilter()).toBe('ALL');
  });
});

// =============================================================================
// OPTIONS_ENABLED pseudo-filter vocabulary (#1864)
// =============================================================================

describe('OPTIONS_ENABLED pseudo-filter vocabulary', () => {
  it('isLiveListFilter accepts OPTIONS_ENABLED as always-valid', () => {
    expect(isLiveListFilter(OPTIONS_ENABLED, () => false)).toBe(true);
  });

  it('a persisted OPTIONS_ENABLED selection survives a live snapshot without the key — never flushes to ALL', async () => {
    const { listStore } = setup();
    listStore.loadSymbolLists();
    await emit([def('PRIMARY', { order: 0 })]);
    listStore.setActiveListFilter(OPTIONS_ENABLED);

    await emit([def('PRIMARY', { order: 0 }), def('my-picks', { order: 100, role: 'nonexclusive' })]);

    expect(listStore.activeListFilter()).toBe(OPTIONS_ENABLED);
  });
});

// =============================================================================
// optionsEnabledSymbols slice — live st-config/optionsEnabledSymbols watch (#1866)
// =============================================================================

describe('SymbolListStore optionsEnabledSymbols slice (#1866)', () => {
  it('defaults idle + empty before any load', () => {
    const { listStore } = setup();
    expect(listStore.optionsEnabledStatus()).toBe('idle');
    expect(listStore.optionsEnabledSymbols()).toEqual([]);
  });

  it('loadSymbolLists opens the mirror watch — an emission patches the slice + ready', async () => {
    const { listStore, listService } = setup();
    listStore.loadSymbolLists();
    expect(listService.watchOptionsEnabledSymbols$).toHaveBeenCalledTimes(1);
    expect(listStore.optionsEnabledStatus()).toBe('loading');

    optSubject.next(['AAPL', 'MSFT']);
    await new Promise<void>((r) => setTimeout(r, 0));

    expect(listStore.optionsEnabledSymbols()).toEqual(['AAPL', 'MSFT']);
    expect(listStore.optionsEnabledStatus()).toBe('ready');
  });

  it('a missing mirror doc emits [] — a never-synced mirror is an empty set, not an error', async () => {
    const { listStore } = setup();
    listStore.loadSymbolLists();
    optSubject.next([]);
    await new Promise<void>((r) => setTimeout(r, 0));

    expect(listStore.optionsEnabledSymbols()).toEqual([]);
    expect(listStore.optionsEnabledStatus()).toBe('ready');
  });

  it('repeat loadSymbolLists calls do not reopen the watch (one per store lifetime)', async () => {
    const { listStore, listService } = setup();
    listStore.loadSymbolLists();
    listStore.loadSymbolLists();

    expect(listService.watchOptionsEnabledSymbols$).toHaveBeenCalledTimes(1);
  });

  it('a stream error patches error + resets the guard so a retry re-opens', async () => {
    const { listStore, listService, snackBar } = setup();
    listStore.loadSymbolLists();
    optSubject.error(new Error('permission-denied'));
    await new Promise<void>((r) => setTimeout(r, 0));

    expect(listStore.optionsEnabledStatus()).toBe('error');
    expect(snackBar.open).toHaveBeenCalledWith(
      expect.stringContaining('options-enabled'),
      'Dismiss',
      expect.anything(),
    );

    // Retry re-subscribes through the public method — the errored subject
    // is terminated, so a fresh stream stands in for the next call.
    optSubject = new Subject<string[]>();
    listStore.loadOptionsEnabledSymbols();
    expect(listService.watchOptionsEnabledSymbols$).toHaveBeenCalledTimes(2);
    optSubject.next(['AAPL']);
    await new Promise<void>((r) => setTimeout(r, 0));
    expect(listStore.optionsEnabledStatus()).toBe('ready');
    expect(listStore.optionsEnabledSymbols()).toEqual(['AAPL']);
  });
});

// =============================================================================
// Zone-window derived lists (zw:* keys — membership from st-symbols profiles)
// =============================================================================

describe('zone-window filter helpers', () => {
  it('isZoneWindowFilter matches zw: keys only — scan:/list keys unaffected', () => {
    expect(isZoneWindowFilter('zw:w-long')).toBe(true);
    expect(isZoneWindowFilter('zw:m-short')).toBe(true);
    expect(isZoneWindowFilter('scan:abc')).toBe(false);
    expect(isZoneWindowFilter('PRIMARY')).toBe(false);
    expect(isZoneWindowFilter('ALL')).toBe(false);
  });

  it('zoneWindowFilterSpec resolves known keys and misses everything else', () => {
    expect(zoneWindowFilterSpec('zw:w-long')?.profileField).toBe('weeklyZoneWindow');
    expect(zoneWindowFilterSpec('zw:w-short')?.status).toBe('short');
    expect(zoneWindowFilterSpec('zw:m-long')).toBeUndefined();
    expect(zoneWindowFilterSpec('PRIMARY')).toBeUndefined();
  });

  it('isLiveListFilter treats zw:* values as always-live; deleted list keys still fall back', () => {
    expect(isLiveListFilter('zw:w-long', () => false)).toBe(true);
    expect(isLiveListFilter('zw:garbage', () => false)).toBe(true); // prefix-match, by design
    expect(isLiveListFilter('deleted-list', () => false)).toBe(false);
    expect(isLiveListFilter('deleted-list', (k) => k === 'deleted-list')).toBe(true);
  });
});

describe('SymbolListStore zone-window lists', () => {
  const profiles: StSymbolProfile[] = [
    { symbol: 'AAPL', enabled: true, createdAt: '', weeklyZoneWindow: 'long', monthlyZoneWindow: 'short' },
    { symbol: 'MSFT', enabled: true, createdAt: '', weeklyZoneWindow: 'long', monthlyZoneWindow: 'neutral' },
    { symbol: 'TSLA', enabled: true, createdAt: '', weeklyZoneWindow: 'short' },
    { symbol: 'NVDA', enabled: true, createdAt: '' },
  ];

  it('symbolLists carries zw:* memberships derived from profile fields', async () => {
    const { listStore } = setup([], profiles);
    listStore.loadSymbolLists();
    await emit([def('PRIMARY', { order: 0, symbols: ['AAPL'] })]);
    await new Promise<void>((r) => setTimeout(r, 0)); // let loadProfiles resolve

    const lists = listStore.symbolLists();
    expect(lists['zw:w-long']).toEqual(['AAPL', 'MSFT']);
    expect(lists['zw:w-short']).toEqual(['TSLA']);
    // Monthly + neutral statuses are persisted on profiles but unsurfaced —
    // no zw:m-* or *-neutral keys exist.
    expect(lists['zw:w-neutral']).toBeUndefined();
    expect(lists['zw:m-short']).toBeUndefined();
  });

  it('loadSymbolLists kicks the profiles fetch (zw lists populate without a separate call)', async () => {
    const { listStore } = setup([], profiles);
    const svc = TestBed.inject(SignalService);
    listStore.loadSymbolLists();
    expect(svc.getAllSymbols).toHaveBeenCalled();
    await new Promise<void>((r) => setTimeout(r, 0));
    expect(listStore.profilesLoaded()).toBe(true);
  });

  it('zw keys stay out of exclusiveListKeys — memberships never count toward triage', async () => {
    const { listStore } = setup(['AAPL'], profiles);
    listStore.loadSymbolLists();
    await listStore.loadTrackedSymbols();
    await emit([def('PRIMARY', { order: 0 })]);
    await new Promise<void>((r) => setTimeout(r, 0));

    // AAPL is in zero exclusive lists — a zw:* membership can't save it.
    expect(listStore.untriagedSymbols()).toEqual(['AAPL']);
    expect(listStore.exclusiveListKeys().some((k) => k.startsWith('zw:'))).toBe(false);
  });

  it('a zw activeListFilter survives a live emission (derived keys are always live)', async () => {
    const { listStore } = setup();
    listStore.loadSymbolLists();
    await emit([def('PRIMARY', { order: 0 })]);
    listStore.setActiveListFilter('zw:w-long');

    await emit([def('PRIMARY', { order: 0 })]);

    expect(listStore.activeListFilter()).toBe('zw:w-long');
  });
});

// =============================================================================
// Zone-window derived lists (zw:* keys — membership from st-symbols profiles)
// =============================================================================

describe('zone-window filter helpers', () => {
  it('isZoneWindowFilter matches zw: keys only — scan:/list keys unaffected', () => {
    expect(isZoneWindowFilter('zw:w-long')).toBe(true);
    expect(isZoneWindowFilter('zw:m-short')).toBe(true);
    expect(isZoneWindowFilter('scan:abc')).toBe(false);
    expect(isZoneWindowFilter('PRIMARY')).toBe(false);
    expect(isZoneWindowFilter('ALL')).toBe(false);
  });

  it('zoneWindowFilterSpec resolves known keys and misses everything else', () => {
    expect(zoneWindowFilterSpec('zw:w-long')?.profileField).toBe('weeklyZoneWindow');
    expect(zoneWindowFilterSpec('zw:w-short')?.status).toBe('short');
    expect(zoneWindowFilterSpec('zw:m-long')).toBeUndefined();
    expect(zoneWindowFilterSpec('PRIMARY')).toBeUndefined();
  });

  it('isLiveListFilter treats zw:* values as always-live; deleted list keys still fall back', () => {
    expect(isLiveListFilter('zw:w-long', () => false)).toBe(true);
    expect(isLiveListFilter('zw:garbage', () => false)).toBe(true); // prefix-match, by design
    expect(isLiveListFilter('deleted-list', () => false)).toBe(false);
    expect(isLiveListFilter('deleted-list', (k) => k === 'deleted-list')).toBe(true);
  });
});

describe('SymbolListStore zone-window lists', () => {
  const profiles: StSymbolProfile[] = [
    { symbol: 'AAPL', enabled: true, createdAt: '', weeklyZoneWindow: 'long', monthlyZoneWindow: 'short' },
    { symbol: 'MSFT', enabled: true, createdAt: '', weeklyZoneWindow: 'long', monthlyZoneWindow: 'neutral' },
    { symbol: 'TSLA', enabled: true, createdAt: '', weeklyZoneWindow: 'short' },
    { symbol: 'NVDA', enabled: true, createdAt: '' },
  ];

  it('symbolLists carries zw:* memberships derived from profile fields', async () => {
    const { listStore } = setup([], profiles);
    listStore.loadSymbolLists();
    await emit([def('PRIMARY', { order: 0, symbols: ['AAPL'] })]);
    await new Promise<void>((r) => setTimeout(r, 0)); // let loadProfiles resolve

    const lists = listStore.symbolLists();
    expect(lists['zw:w-long']).toEqual(['AAPL', 'MSFT']);
    expect(lists['zw:w-short']).toEqual(['TSLA']);
    // Monthly + neutral statuses are persisted on profiles but unsurfaced —
    // no zw:m-* or *-neutral keys exist.
    expect(lists['zw:w-neutral']).toBeUndefined();
    expect(lists['zw:m-short']).toBeUndefined();
  });

  it('loadSymbolLists kicks the profiles fetch (zw lists populate without a separate call)', async () => {
    const { listStore } = setup([], profiles);
    const svc = TestBed.inject(SignalService);
    listStore.loadSymbolLists();
    expect(svc.getAllSymbols).toHaveBeenCalled();
    await new Promise<void>((r) => setTimeout(r, 0));
    expect(listStore.profilesLoaded()).toBe(true);
  });

  it('zw keys stay out of exclusiveListKeys — memberships never count toward triage', async () => {
    const { listStore } = setup(['AAPL'], profiles);
    listStore.loadSymbolLists();
    await listStore.loadTrackedSymbols();
    await emit([def('PRIMARY', { order: 0 })]);
    await new Promise<void>((r) => setTimeout(r, 0));

    // AAPL is in zero exclusive lists — a zw:* membership can't save it.
    expect(listStore.untriagedSymbols()).toEqual(['AAPL']);
    expect(listStore.exclusiveListKeys().some((k) => k.startsWith('zw:'))).toBe(false);
  });

  it('a zw activeListFilter survives a live emission (derived keys are always live)', async () => {
    const { listStore } = setup();
    listStore.loadSymbolLists();
    await emit([def('PRIMARY', { order: 0 })]);
    listStore.setActiveListFilter('zw:w-long');

    await emit([def('PRIMARY', { order: 0 })]);

    expect(listStore.activeListFilter()).toBe('zw:w-long');
  });
});

// =============================================================================
// derivedFilterOptionGroups — second-dropdown options (#1987)
// =============================================================================

describe('SymbolListStore.derivedFilterOptionGroups', () => {
  it('emits one group per ZONE_WINDOW_FILTERS groupLabel in dropdown order', () => {
    const { listStore } = setup();
    const groups = listStore.derivedFilterOptionGroups();
    expect(groups.map((g) => g.label)).toEqual(['Zone window (W)']);
    expect(groups[0].options.map((o) => [o.value, o.label])).toEqual([
      ['zw:w-long', 'Long window open'],
      ['zw:w-short', 'Short window open'],
    ]);
  });

  it('emits groups even before profiles load — an uncomputed window just narrows to empty', () => {
    const { listStore } = setup();
    expect(listStore.derivedFilterOptionGroups().length).toBeGreaterThan(0);
  });
});

describe('derived-filter vocabulary (#1987)', () => {
  it('DERIVED_ANY is the derived dropdown neutral sentinel — not a live list filter', () => {
    expect(DERIVED_ANY).toBe('DERIVED_ANY');
    expect(isLiveListFilter(DERIVED_ANY, () => false)).toBe(false);
  });

  it('DERIVED_FILTER_SENTINEL_OPTIONS carries the neutral option for the flat slot', () => {
    expect(DERIVED_FILTER_SENTINEL_OPTIONS).toEqual([{ value: DERIVED_ANY, label: 'Any window' }]);
  });
});

// =============================================================================
// User-list CRUD pass-throughs (#526)
// =============================================================================

describe('SymbolListStore user-list CRUD', () => {
  it('createList delegates and resolves the generated key', async () => {
    const { listStore, listService } = setup();
    const key = await listStore.createList('My Picks');
    expect(listService.createList).toHaveBeenCalledWith('My Picks');
    expect(key).toBe('my-picks');
  });

  it('renameList / deleteList / setListOrder delegate through the queue', async () => {
    const { listStore, listService } = setup();
    await listStore.renameList('my-picks', 'Watchlist B');
    await listStore.deleteList('my-picks');
    await listStore.setListOrder(['b-list', 'a-list']);
    expect(listService.renameList).toHaveBeenCalledWith('my-picks', 'Watchlist B');
    expect(listService.deleteList).toHaveBeenCalledWith('my-picks');
    expect(listService.setListOrder).toHaveBeenCalledWith(['b-list', 'a-list']);
  });

  it('a failed CRUD write snackbars and resolves undefined', async () => {
    const { listStore, listService, snackBar } = setup();
    listService.createList.mockReturnValue(throwError(() => new Error('denied')));
    const key = await listStore.createList('My Picks');
    expect(key).toBeUndefined();
    expect(snackBar.open).toHaveBeenCalled();
  });

  it('deleteList resets activeListFilter to ALL when it matches the deleted key', async () => {
    const { listStore } = setup();
    listStore.setActiveListFilter('my-picks');
    await listStore.deleteList('my-picks');
    expect(listStore.activeListFilter()).toBe('ALL');
  });

  it('deleteList leaves activeListFilter alone for other keys — and on failure', async () => {
    const { listStore, listService } = setup();
    listStore.setActiveListFilter('my-picks');
    await listStore.deleteList('other-list');
    expect(listStore.activeListFilter()).toBe('my-picks');

    listService.deleteList.mockReturnValue(throwError(() => new Error('denied')));
    await listStore.deleteList('my-picks');
    expect(listStore.activeListFilter()).toBe('my-picks');
  });
});

