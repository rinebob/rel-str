/// <reference types="jest" />
/**
 * IvRankStore — snapshot × list-membership intersect, display/visible
 * row derivation, and client-side filter/sort refinement
 * (#1798, Thread #1785).
 *
 * The store is the feature-state owner: `getIvRank` is called once per
 * load, list membership comes from the SymbolListStore catalog, and the
 * component is a dumb view over `visibleRows`. The table is the
 * intersect only — a list member with no snapshot row is absent from
 * displayRows (coverage rides the header), and a snapshot row for a
 * non-member is dropped entirely.
 */
jest.mock('@angular/fire/functions', () => ({
  Functions: class {},
  httpsCallable: jest.fn(),
}));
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

import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { of, throwError } from 'rxjs';

import { intersectRankRows, IvRankStore } from './iv-rank.store';
import { IvMetricsService } from '../services/iv-metrics.service';
import { SymbolListStore } from './symbol-list.store';
import { DsToastService } from '../../../shared/ds/ds-toast.service';
import { SYSTEM_LIST_KEYS } from '../common/symbol-list-defs';
import type { IvRankRow, IvRankResponse } from '@iv-metrics/contracts';

// ── Fixtures ─────────────────────────────────────────────────────────────────

function rankRow(symbol: string, over: Partial<IvRankRow> = {}): IvRankRow {
  return {
    symbol,
    asOfDate: '2026-11-27',
    ivN30: 35,
    ivN60: 55,
    ivN180: 160,
    ivN360: 250,
    ivRank30: 40,
    ivRank60: 50,
    ivRank180: 60,
    ivRank360: 70,
    ivPct30: 41,
    ivPct60: 51,
    ivPct180: 61,
    ivPct360: 71,
    updatedAt: '2026-11-28T03:02:18.000Z',
    ...over,
  };
}

function rankResponse(rows: IvRankRow[]): IvRankResponse {
  return {
    ok: true,
    count: rows.length,
    rows,
    timestamp: '2026-11-28T03:02:18.000Z',
    processingTimeMs: 5,
  };
}

/** PRIMARY ∪ SECONDARY membership the store intersects against —
 *  a real signal so the catalog→displayRows recompute chain is pinned. */
let listSignal: ReturnType<typeof signal<Record<string, string[]>>>;

let getIvRank: jest.Mock;
let loadSymbolLists: jest.Mock;

function setup(): InstanceType<typeof IvRankStore> {
  listSignal = signal<Record<string, string[]>>({
    [SYSTEM_LIST_KEYS.PRIMARY]: ['AAA', 'BBB'],
    [SYSTEM_LIST_KEYS.SECONDARY]: ['BBB', 'CCC'],
  });
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      {
        provide: IvMetricsService,
        useValue: { getIvRank$: getIvRank, getIvMetrics$: jest.fn() },
      },
      {
        provide: SymbolListStore,
        useValue: {
          symbolLists: listSignal,
          symbolListsLoading: () => false,
          loadSymbolLists,
        },
      },
      { provide: DsToastService, useValue: { open: jest.fn() } },
    ],
  });
  return TestBed.inject(IvRankStore);
}

describe('IvRankStore', () => {
  beforeEach(() => {
    getIvRank = jest.fn().mockReturnValue(of(rankResponse([])));
    loadSymbolLists = jest.fn();
  });

  it('load() fetches once and opens the live list subscription', () => {
    const store = setup();
    store.load();
    expect(getIvRank).toHaveBeenCalledTimes(1);
    expect(loadSymbolLists).toHaveBeenCalledTimes(1);
    expect(store.loading()).toBe(false);
    expect(store.error()).toBeNull();
  });

  it('propagates a callable failure to error state — never a silent empty', () => {
    getIvRank.mockReturnValue(throwError(() => ({ code: 'unavailable' })));
    const store = setup();
    store.load();
    expect(store.error()).toBeTruthy();
    expect(store.loading()).toBe(false);
    expect(store.rows()).toEqual([]);
  });

  it('intersectRankRows (exported seam): uppercase lookup, canonical casing, drops both directions', () => {
    // #1801 — the verify script exercises this seam offline + live.
    const out = intersectRankRows(
      [
        { ...rankRow('zzz'), symbol: 'zzz' },  // wire casing ≠ member casing
        rankRow('AAA'),
      ],
      ['AAA', 'ZZZ', 'NOROW'],
    );
    expect(out.map((r) => r.symbol)).toEqual(['AAA', 'ZZZ']); // member order + casing
    expect(out[1].ivN360).toBeDefined();                      // wire row fields carried
  });

  it('displayRows intersects the snapshot with PRIMARY ∪ SECONDARY membership', () => {
    getIvRank.mockReturnValue(
      of(rankResponse([rankRow('AAA'), rankRow('ZZZ')])),
    );
    const store = setup();
    store.load();

    const rows = store.displayRows();
    // AAA: member with a snapshot row — renders. BBB/CCC: members
    // without one — absent (coverage rides the header, not `—` rows).
    // ZZZ: in the snapshot but in neither list — dropped entirely.
    expect(rows.map((r) => r.symbol)).toEqual(['AAA']);
    expect(rows.find((r) => r.symbol === 'ZZZ')).toBeUndefined();
  });

  it('members without a snapshot row are absent from displayRows', () => {
    getIvRank.mockReturnValue(of(rankResponse([rankRow('AAA', { ivRank360: 88 })])));
    const store = setup();
    store.load();

    const rows = store.displayRows();
    expect(rows).toHaveLength(1);
    const present = rows[0];
    expect(present.symbol).toBe('AAA');
    expect(present.ivRank360).toBe(88);
    // listMembers still carries full membership for the coverage stat.
    expect(store.listMembers()).toEqual(['AAA', 'BBB', 'CCC']);
  });

  it('listMembers is the sorted deduped union of PRIMARY and SECONDARY', () => {
    const store = setup();
    expect(store.listMembers()).toEqual(['AAA', 'BBB', 'CCC']);
  });

  it('filter narrows visibleRows by symbol substring, case-insensitive', () => {
    getIvRank.mockReturnValue(of(rankResponse([rankRow('AAA')])));
    const store = setup();
    store.load();

    store.setFilter('aa');
    expect(store.visibleRows().map((r) => r.symbol)).toEqual(['AAA']);
    store.setFilter('BB');
    expect(store.visibleRows()).toHaveLength(0);
    store.setFilter('');
    expect(store.visibleRows()).toHaveLength(1);
  });

  it('default sort is ivRank360 desc; absent values sink last in both directions', () => {
    getIvRank.mockReturnValue(
      of(rankResponse([
        rankRow('AAA', { ivRank360: 50 }),
        rankRow('CCC', { ivRank360: 90 }),
        rankRow('BBB', { ivRank360: undefined }),
      ])),
    );
    const store = setup();
    store.load();

    expect(store.sortField()).toBe('ivRank360');
    expect(store.sortDir()).toBe('desc');
    // CCC 90 → AAA 50 → BBB absent field (sinks last).
    expect(store.visibleRows().map((r) => r.symbol)).toEqual(['CCC', 'AAA', 'BBB']);

    store.setSort('ivRank360'); // toggle → asc
    expect(store.sortDir()).toBe('asc');
    // Asc: AAA 50 → CCC 90 → BBB absent still last.
    expect(store.visibleRows().map((r) => r.symbol)).toEqual(['AAA', 'CCC', 'BBB']);
  });

  it('setSort on a new numeric field defaults desc; symbol defaults asc', () => {
    getIvRank.mockReturnValue(
      of(rankResponse([
        rankRow('CCC', { ivRank30: 90 }),
        rankRow('AAA', { ivRank30: 50 }),
      ])),
    );
    const store = setup();
    store.load();

    store.setSort('ivRank30');
    expect(store.sortField()).toBe('ivRank30');
    expect(store.sortDir()).toBe('desc');
    expect(store.visibleRows()[0].symbol).toBe('CCC');

    store.setSort('symbol');
    expect(store.sortDir()).toBe('asc');
    expect(store.visibleRows().map((r) => r.symbol)).toEqual(['AAA', 'CCC']);
  });

  it('absent optional fields sort last, not as zero', () => {
    getIvRank.mockReturnValue(
      of(rankResponse([
        rankRow('AAA', { ivRank360: 10 }),
        rankRow('CCC', { ivRank360: undefined }),
      ])),
    );
    const store = setup();
    store.load();

    // desc: AAA(10) first; CCC's absent field sinks below — never sorts
    // as zero.
    expect(store.visibleRows()[0].symbol).toBe('AAA');
    expect(store.visibleRows().findIndex((r) => r.symbol === 'CCC')).toBeGreaterThan(0);
  });

  it('snapshot symbols normalize to uppercase at the intersect', () => {
    // The contract doesn't pin wire casing — a lowercase row must join
    // its member, not silently drop from the table.
    getIvRank.mockReturnValue(
      of(rankResponse([rankRow('aaa', { ivRank360: 42 })])),
    );
    const store = setup();
    store.load();

    const row = store.displayRows().find((r) => r.symbol === 'AAA')!;
    expect(row.ivRank360).toBe(42);
  });

  it('displayRows recomputes when the list catalog emits new membership', () => {
    getIvRank.mockReturnValue(of(rankResponse([rankRow('AAA'), rankRow('DDD')])));
    const store = setup();
    store.load();
    expect(store.displayRows().map((r) => r.symbol))
      .toEqual(['AAA']);

    listSignal.set({
      [SYSTEM_LIST_KEYS.PRIMARY]: ['AAA', 'DDD'],
      [SYSTEM_LIST_KEYS.SECONDARY]: [],
    });
    expect(store.displayRows().map((r) => r.symbol))
      .toEqual(['AAA', 'DDD']);
  });

  it('a second load() refetches and replaces rows', () => {
    getIvRank.mockReturnValue(of(rankResponse([rankRow('AAA')])));
    const store = setup();
    store.load();
    expect(getIvRank).toHaveBeenCalledTimes(1);

    getIvRank.mockReturnValue(of(rankResponse([rankRow('CCC', { ivRank360: 99 })])));
    store.load();
    expect(getIvRank).toHaveBeenCalledTimes(2);
    expect(store.rows()[0].symbol).toBe('CCC');
  });

  it('asOfDate is the newest snapshot date across rows', () => {
    getIvRank.mockReturnValue(
      of(rankResponse([
        rankRow('AAA', { asOfDate: '2026-11-25' }),
        rankRow('CCC', { asOfDate: '2026-11-27' }),
      ])),
    );
    const store = setup();
    store.load();
    expect(store.asOfDate()).toBe('2026-11-27');
  });

  it('equal sort values hold member order (stable sort)', () => {
    getIvRank.mockReturnValue(
      of(rankResponse([
        rankRow('AAA', { ivRank360: 50 }),
        rankRow('CCC', { ivRank360: 50 }),
      ])),
    );
    const store = setup();
    store.load();
    // Tied 50s — member order (AAA before CCC) survives the sort.
    expect(store.visibleRows().map((r) => r.symbol)).toEqual(['AAA', 'CCC']);
  });
});
