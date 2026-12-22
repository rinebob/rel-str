/**
 * contract-list-session store specs (#1361).
 *
 * Store-seam specs over a stubbed ContractListService — load/default
 * selection, every selection op, chunk partition/cursor/info, emit
 * payloads, and rs-optlist persistence (restore re-reads the doc; stale
 * docId → failed status).
 */
import { TestBed } from '@angular/core/testing';
import { from, of, throwError } from 'rxjs';

import { TradeSide } from '@common';
import { OptionType } from '@options/common';
import type {
  ContractListNoSelectionRow,
  ContractListPositionRow,
  ContractListRow,
  MintedOptionLeg,
  PickDocCoordinate,
  PositionOptionLeg,
} from '@options-replay/contracts';
import type { OptionsContractListUi } from '../backtest/common/options-replay.types';
import { ContractListService } from '../services/contract-list.service';
import { SpreadType } from '@spread/contracts';
import { ContractListSessionStore } from './contract-list-session.store';
import {
  LIST_SESSION_PREFIX,
  LIST_SESSION_VERSION,
  clearListSession,
  saveListSession,
} from '../utils/contract-list-session-settings';

const COORDINATE: PickDocCoordinate = {
  type: OptionType.PUT,
  targetDelta: -0.2,
  expiry: { mode: 'nearestDte', dte: 45 },
};

const leg = (
  contractId: string,
  side = TradeSide.LONG,
  over: Partial<PositionOptionLeg> = {},
): PositionOptionLeg => ({
  kind: 'option',
  side,
  coordinate: COORDINATE,
  contractId,
  underlyingClose: 500,
  expiration: '2026-06-19',
  dte: 9,
  strike: 500,
  delta: 0.5,
  iv: 0.2,
  mark: 5,
  bid: 4.9,
  ask: 5.1,
  volume: 100,
  openInterest: 1000,
  ...over,
});

/** 1-option-leg position row — what every v1 pick narrows to. */
const pick = (entryDate: string, contractId = 'QQQ260619C00500000'): ContractListPositionRow => ({
  kind: 'position',
  entryDate,
  legs: [leg(contractId)],
  repeatsPrevious: false,
});

const miss = (entryDate: string): ContractListNoSelectionRow => ({
  kind: 'no-selection',
  entryDate,
  reason: 'miss',
  legMisses: [{ legIndex: 0, coordinate: COORDINATE, reason: 'miss' }],
});

/** Minted strategy-instance row — `positionId` makes the composite
 *  selection key `${entryDate}#${positionId}` (#2046). */
const minted = (entryDate: string, positionId: string): ContractListPositionRow => ({
  kind: 'position',
  entryDate,
  positionId,
  legs: [
    {
      kind: 'option',
      minted: true,
      contractId: 'QQQ270115C00560000',
      optionType: OptionType.CALL,
      side: TradeSide.LONG,
      strike: 560,
      expiration: '2027-01-15',
      openDate: entryDate,
    } satisfies MintedOptionLeg,
  ],
  repeatsPrevious: false,
});

const listDoc = (rows: ContractListRow[], over: Partial<OptionsContractListUi> = {}): OptionsContractListUi => ({
  listId: 'run-1_QQQ',
  runId: 'run-1',
  symbol: 'QQQ',
  templateId: 'csp-45-20',
  status: 'success',
  rows,
  legMetas: [
    {
      coordinate: COORDINATE,
      gridVersion: 1,
      pickCount: rows.filter((r) => r.kind === 'position').length,
      missCount: rows.filter((r) => r.kind === 'no-selection').length,
      firstDate: rows[0]?.entryDate ?? '',
      lastDate: rows[rows.length - 1]?.entryDate ?? '',
    },
  ],
  generatedAtIso: '2026-06-30T15:00:00Z',
  ...over,
});

/** 15 pick days d01..d15 plus misses on distinct dates (d16..d18);
 *  contract ids cycle so unique-count differs from row-count. */
const fifteenRows = (): ContractListRow[] => {
  const ids = ['AAA', 'AAA', 'AAA', 'BBB', 'BBB', 'CCC', 'DDD', 'DDD', 'EEE', 'FFF', 'FFF', 'GGG', 'HHH', 'III', 'JJJ'];
  const rows: ContractListRow[] = [];
  for (let i = 1; i <= 15; i++) {
    const d = `2026-06-${String(i).padStart(2, '0')}`;
    rows.push(pick(d, `${ids[i - 1]}260619C00500000`));
    if (i % 5 === 0) rows.push(miss(`2026-06-${String(15 + i / 5).padStart(2, '0')}`));
  }
  return rows;
};

describe('ContractListSessionStore', () => {
  let store: InstanceType<typeof ContractListSessionStore>;
  let getList$: jest.Mock;

  const setup = () => {
    getList$ = jest.fn();
    TestBed.configureTestingModule({
      providers: [
        ContractListSessionStore,
        { provide: ContractListService, useValue: { getList$ } },
      ],
    });
    store = TestBed.inject(ContractListSessionStore);
  };

  afterEach(() => {
    clearListSession('QQQ');
    clearListSession('SPY');
    TestBed.resetTestingModule();
  });

  describe('loadList', () => {
    beforeEach(setup);

    it('loads the doc with an empty selection — a fresh workspace, cursor 0', async () => {
      getList$.mockReturnValue(of(listDoc(fifteenRows())));
      store.setSymbol('QQQ');
      await store.loadList('run-1_QQQ');

      expect(store.status()).toBe('ready');
      expect(store.activeList()?.listId).toBe('run-1_QQQ');
      expect(store.pickRows()).toHaveLength(15);
      // Empty default (#1420 UAT): nothing is checked until the user selects.
      expect(store.selection().size).toBe(0);
      expect(store.chunkCursor()).toBe(0);
    });

    it('names the error for a missing doc and leaves the chart untouched (no list)', async () => {
      getList$.mockReturnValue(of(null));
      store.setSymbol('QQQ');
      await store.loadList('gone');

      expect(store.status()).toBe('error');
      expect(store.error()).toContain('gone');
      expect(store.activeList()).toBeNull();
    });

    it('names the error for a non-success doc', async () => {
      getList$.mockReturnValue(of(listDoc([], { status: 'failed', error: 'worker blew up' })));
      store.setSymbol('QQQ');
      await store.loadList('run-1_QQQ');

      expect(store.status()).toBe('error');
      expect(store.error()).toContain('failed');
      expect(store.activeList()).toBeNull();
    });

    it('names the error for a doc belonging to another symbol', async () => {
      getList$.mockReturnValue(of(listDoc(fifteenRows(), { symbol: 'SPY', listId: 'run-1_SPY' })));
      store.setSymbol('QQQ');
      await store.loadList('run-1_SPY');

      expect(store.status()).toBe('error');
      expect(store.error()).toContain('SPY');
      expect(store.activeList()).toBeNull();
    });

    it('names the error for a doc with no pick metadata', async () => {
      getList$.mockReturnValue(of(listDoc(fifteenRows(), { legMetas: [] })));
      store.setSymbol('QQQ');
      await store.loadList('run-1_QQQ');

      expect(store.status()).toBe('error');
      expect(store.error()).toContain('no pick metadata');
      expect(store.activeList()).toBeNull();
    });

    it('names the error for an empty-rows doc', async () => {
      getList$.mockReturnValue(of(listDoc([])));
      store.setSymbol('QQQ');
      await store.loadList('run-1_QQQ');

      expect(store.status()).toBe('error');
      expect(store.error()).toContain('no pick rows');
      expect(store.activeList()).toBeNull();
    });

    it('names the error for an all-miss doc (rows exist, none pickable)', async () => {
      getList$.mockReturnValue(of(listDoc([miss('2026-06-10'), miss('2026-06-11')])));
      store.setSymbol('QQQ');
      await store.loadList('run-1_QQQ');

      // A success doc carrying only no-selection rows must not land on
      // a dead "ready" session with nothing sendable.
      expect(store.status()).toBe('error');
      expect(store.error()).toContain('no pick rows');
      expect(store.activeList()).toBeNull();
    });

    it('discards a stale in-flight load when a newer load supersedes it', async () => {
      let resolveFirst!: (d: OptionsContractListUi | null) => void;
      const deferred = new Promise<OptionsContractListUi | null>((r) => (resolveFirst = r));
      getList$
        .mockReturnValueOnce(from(deferred))
        .mockReturnValue(of(listDoc(fifteenRows())));
      store.setSymbol('QQQ');

      const p1 = store.loadList('first');
      const p2 = store.loadList('run-1_QQQ');
      resolveFirst(listDoc(fifteenRows(), { listId: 'first' }));
      await p1;
      await p2;

      expect(getList$).toHaveBeenCalledTimes(2);
      expect(store.activeList()?.listId).toBe('run-1_QQQ');
      expect(store.status()).toBe('ready');
    });

    it('loadListDoc applies an already-read doc without a second fetch', () => {
      store.setSymbol('QQQ');
      store.loadListDoc(listDoc(fifteenRows()));

      expect(getList$).not.toHaveBeenCalled();
      expect(store.status()).toBe('ready');
      expect(store.activeList()?.listId).toBe('run-1_QQQ');
      expect(store.selection().size).toBe(0); // empty default
    });

    it('loadListDoc names the error for a wrong-symbol doc', () => {
      store.setSymbol('QQQ');
      store.loadListDoc(listDoc(fifteenRows(), { symbol: 'SPY', listId: 'run-1_SPY' }));

      expect(store.status()).toBe('error');
      expect(store.error()).toContain('SPY');
      expect(store.activeList()).toBeNull();
    });

    it('a strategy-instance doc skips the legMetas gate and loads (#2046)', () => {
      store.setSymbol('QQQ');
      // Minted docs carry no pick metadata — `source` branches the gate.
      store.loadListDoc(
        listDoc(fifteenRows(), { source: 'strategy-instance', legMetas: [] }),
      );

      expect(store.status()).toBe('ready');
      expect(store.activeList()?.source).toBe('strategy-instance');
    });

    it('a strategy-instance doc with zero position rows still names its error', () => {
      store.setSymbol('QQQ');
      store.loadListDoc(
        listDoc([], { source: 'strategy-instance', legMetas: [], listId: 'inst-1' }),
      );

      expect(store.status()).toBe('error');
      expect(store.error()).toContain('inst-1');
      expect(store.error()).toContain('no positions');
      expect(store.activeList()).toBeNull();
    });
  });

  describe('selection ops', () => {
    beforeEach(async () => {
      setup();
      getList$.mockReturnValue(of(listDoc(fifteenRows())));
      store.setSymbol('QQQ');
      await store.loadList('run-1_QQQ');
    });

    it('selectAll checks every pick row; selectNone clears; invert flips', () => {
      store.selectAll();
      expect(store.selection().size).toBe(15);
      store.selectNone();
      expect(store.selection().size).toBe(0);
      store.toggleRow('2026-06-01', true);
      store.invertSelection();
      expect(store.selection().size).toBe(14);
      expect(store.selection().has('2026-06-01')).toBe(false);
    });

    it('no-selection rows are unselectable', () => {
      store.selectNone();
      store.toggleRow('2026-06-16', true);
      expect(store.selection().has('2026-06-16')).toBe(false);
      expect(store.selection().size).toBe(0);
    });

    /** #1420 — the timeline tick's selection primitive: chunk-granular
     *  (every click is a visible N-day change); day-level edits stay on
     *  toggleRow / the Rows tab. Tri-state like a group checkbox, and the
     *  cursor jump is part of the same atomic patch. */
    it('toggleChunkAt fills an unselected chunk, lands the cursor, then clears when full', () => {
      // 15 picks at size 10 → chunk 0 = 10 days, chunk 1 = 5 days.
      store.toggleChunkAt(1);
      expect(store.selection().size).toBe(5);
      expect(store.selection().has('2026-06-11')).toBe(true);
      expect(store.selection().has('2026-06-15')).toBe(true);
      expect(store.selection().has('2026-06-01')).toBe(false); // chunk 0 untouched
      expect(store.chunkCursor()).toBe(1); // cursor jump rides the same patch

      store.toggleChunkAt(1); // fully selected → clear the whole chunk
      expect(store.selection().size).toBe(0);
      expect(store.chunkCursor()).toBe(1);
    });

    it('toggleChunkAt on a partially-selected chunk fills it first (tri-state)', () => {
      store.toggleRow('2026-06-01', true);
      store.toggleChunkAt(0); // partial → fill all 10, not clear the one
      expect(store.selection().size).toBe(10);
    });

    it('chunkInfo reports the current chunk start/end pick dates — actual last day on a partial chunk (#1402)', () => {
      // 15 picks at size 10 → chunk 0 spans 06-01→06-10, chunk 1 is the
      // partial 06-11→06-15 (its own last pick, not the doc's lastDate).
      expect(store.chunkInfo().startDate).toBe('2026-06-01');
      expect(store.chunkInfo().endDate).toBe('2026-06-10');

      store.step(1);
      expect(store.chunkInfo().startDate).toBe('2026-06-11');
      expect(store.chunkInfo().endDate).toBe('2026-06-15');
    });

    it('toggleChunkAt ignores out-of-range indexes and never emits', () => {
      store.toggleChunkAt(9);
      store.toggleChunkAt(-1);
      expect(store.selection().size).toBe(0);
      expect(store.lastEmitted()).toEqual([]);
    });

    it('stride k keeps every k-th pick day', () => {
      store.selectStride(5);
      expect(store.selectedRows().map((r) => r.entryDate)).toEqual([
        '2026-06-01',
        '2026-06-06',
        '2026-06-11',
      ]);
    });

    it('randomPick selects bounded unique rows deterministically with an injected rng', () => {
      const rng = () => 0;
      store.randomPick(3, rng);
      expect(store.selection().size).toBe(3);
      store.randomPick(50, rng);
      expect(store.selection().size).toBe(15);
      store.randomPick(0, rng);
      expect(store.selection().size).toBe(0);
    });

    it('dateRange keeps picks inside the bounds inclusive', () => {
      store.selectDateRange('2026-06-03', '2026-06-07');
      expect(store.selectedRows().map((r) => r.entryDate)).toEqual([
        '2026-06-03',
        '2026-06-04',
        '2026-06-05',
        '2026-06-06',
        '2026-06-07',
      ]);
    });

    it('contains filters by contract-id substring case-insensitively', () => {
      store.selectContains('bbb');
      expect(store.selectedRows().map((r) => r.entryDate)).toEqual([
        '2026-06-04',
        '2026-06-05',
      ]);
    });

    it('non-finite toolbar input is ignored rather than wiping the selection', () => {
      store.selectAll();
      store.selectStride(NaN);
      expect(store.selection().size).toBe(15);
      store.randomPick(NaN);
      expect(store.selection().size).toBe(15);
    });
  });

  describe('minted-row composite keys (#2046)', () => {
    const mintedDoc = () =>
      listDoc(
        [
          minted('2026-06-10', 'pos-a'),
          minted('2026-06-10', 'pos-b'),
          minted('2026-06-12', 'pos-c'),
        ],
        { source: 'strategy-instance', legMetas: [] },
      );

    beforeEach(() => {
      setup();
      store.setSymbol('QQQ');
      store.loadListDoc(mintedDoc());
      expect(store.status()).toBe('ready');
    });

    it('same-openDate positions toggle independently via `${entryDate}#${positionId}`', () => {
      store.toggleRow('2026-06-10#pos-a', true);
      expect(store.selection().has('2026-06-10#pos-a')).toBe(true);
      expect(store.selection().has('2026-06-10#pos-b')).toBe(false);
      expect(store.selectedRows().map((r) => r.positionId)).toEqual(['pos-a']);

      store.toggleRow('2026-06-10#pos-b', true);
      expect(store.selection().size).toBe(2);
      store.toggleRow('2026-06-10#pos-a', false);
      expect([...store.selection()]).toEqual(['2026-06-10#pos-b']);
    });

    it('a bare entryDate is not a valid minted-row key — toggle rejects it', () => {
      store.toggleRow('2026-06-10', true);
      expect(store.selection().size).toBe(0);
    });

    it('selectAll covers every position row — composite keys included', () => {
      store.selectAll();
      expect(store.selection().size).toBe(3);
      expect(store.selection().has('2026-06-10#pos-b')).toBe(true);
    });

    it('selectDates maps a day to every position row on it', () => {
      store.selectDates(['2026-06-10']);
      expect([...store.selection()].sort()).toEqual([
        '2026-06-10#pos-a',
        '2026-06-10#pos-b',
      ]);
    });

    it('chunk selection ops key on composite keys', () => {
      store.setChunkSize(2); // chunk 0 = pos-a + pos-b (same day, two rows)
      store.toggleChunkAt(0);
      expect([...store.selection()].sort()).toEqual([
        '2026-06-10#pos-a',
        '2026-06-10#pos-b',
      ]);
    });

    it('persisted composite selectionKeys restore against the minted doc', async () => {
      getList$.mockReturnValue(of(listDoc(
        [minted('2026-06-10', 'pos-a'), minted('2026-06-10', 'pos-b')],
        { source: 'strategy-instance', legMetas: [], listId: 'inst-1' },
      )));

      await store.loadList('inst-1', {
        version: LIST_SESSION_VERSION,
        docId: 'inst-1',
        chunkSize: 10,
        cursor: 0,
        selectionKeys: ['2026-06-10#pos-b', 'bogus-key'],
        dowDays: [],
        cadence: 'weekly',
      });

      expect([...store.selection()]).toEqual(['2026-06-10#pos-b']);
      expect(store.selectedRows().map((r) => r.positionId)).toEqual(['pos-b']);
    });
  });

  describe('chunks', () => {
    beforeEach(async () => {
      setup();
      getList$.mockReturnValue(of(listDoc(fifteenRows())));
      store.setSymbol('QQQ');
      await store.loadList('run-1_QQQ');
    });

    it('partitions pick rows into chunkSize groups with i/n · days · unique info', () => {
      expect(store.chunks()).toHaveLength(2);
      const info = store.chunkInfo();
      expect(info).toEqual({ index: 0, total: 2, days: 10, unique: 6, startDate: '2026-06-01', endDate: '2026-06-10' });
      store.step(1);
      expect(store.chunkInfo()).toEqual({ index: 1, total: 2, days: 5, unique: 5, startDate: '2026-06-11', endDate: '2026-06-15' });
    });

    it('stepping clamps at both ends (no wrap)', () => {
      expect(store.chunkCursor()).toBe(0);
      store.step(-1);
      expect(store.chunkCursor()).toBe(0);
      store.step(1);
      store.step(1);
      expect(store.chunkCursor()).toBe(1);
    });

    it('chunk size larger than the list yields a single 1/1 chunk', () => {
      store.setChunkSize(50);
      expect(store.chunks()).toHaveLength(1);
      expect(store.chunkInfo().index).toBe(0);
      expect(store.chunkInfo().total).toBe(1);
    });

    it('setChunkSize repartitions and clamps the cursor', () => {
      store.setChunkSize(3);
      for (let i = 0; i < 4; i++) store.step(1);
      expect(store.chunkCursor()).toBe(4);
      store.setChunkSize(10);
      expect(store.chunkCursor()).toBe(1);
    });

    it('non-finite chunk input is ignored rather than corrupting the cursor', () => {
      store.step(1);
      store.step(NaN);
      store.setChunkSize(NaN);
      expect(store.chunkCursor()).toBe(1);
      expect(store.chunkInfo().index).toBe(1);
    });

    it('addChunkToSelection unions the current chunk into the selection', () => {
      store.selectNone();
      store.step(1);
      store.addChunkToSelection();
      expect(store.selectedRows().map((r) => r.entryDate)).toEqual([
        '2026-06-11',
        '2026-06-12',
        '2026-06-13',
        '2026-06-14',
        '2026-06-15',
      ]);
    });

    it('removeChunkFromSelection clears only the current chunk\'s days', () => {
      store.selectAll(); // 15
      store.step(1); // chunk 1 = the last 5 days
      store.removeChunkFromSelection();
      expect(store.selection().size).toBe(10);
      expect(store.selection().has('2026-06-11')).toBe(false);
      expect(store.selection().has('2026-06-01')).toBe(true); // chunk 0 kept
    });

    it('canAddChunk/canRemoveChunk track the current chunk\'s selection state', () => {
      // Empty selection: Add enabled, Remove disabled.
      expect(store.canAddChunk()).toBe(true);
      expect(store.canRemoveChunk()).toBe(false);
      store.addChunkToSelection(); // chunk 0 = 10 days, all now selected
      expect(store.canAddChunk()).toBe(false);
      expect(store.canRemoveChunk()).toBe(true);
      // A partial chunk still counts both ways.
      store.toggleRow('2026-06-01', false);
      expect(store.canAddChunk()).toBe(true);
      expect(store.canRemoveChunk()).toBe(true);
    });

    it('canStepPrev/canStepNext report the clamp bounds', () => {
      expect(store.canStepPrev()).toBe(false);
      expect(store.canStepNext()).toBe(true);
      store.step(1);
      expect(store.canStepPrev()).toBe(true);
      expect(store.canStepNext()).toBe(false);
    });

    /** #1419: cursor moves are workspace navigation — the only emit is
     *  an explicit send* call, so stepping can never diverge the chart
     *  from the selection. */
    it('step moves the cursor without emitting', () => {
      store.step(1);
      expect(store.chunkCursor()).toBe(1);
      expect(store.lastEmitted()).toEqual([]);
      expect(store.selection().size).toBe(0); // untouched — cursor moves, selection doesn't
    });

    it('step clamps at the end — no wrap, no emit', () => {
      store.step(5);
      expect(store.chunkCursor()).toBe(1);
      expect(store.lastEmitted()).toEqual([]);
    });

  });

  describe('emit', () => {
    beforeEach(async () => {
      setup();
      getList$.mockReturnValue(of(listDoc(fifteenRows())));
      store.setSymbol('QQQ');
      await store.loadList('run-1_QQQ');
    });

    it('sendSelectedEntries emits contract entries — one per contract, markerDates unioned', () => {
      store.selectAll();
      const { entries, rejected } = store.sendSelectedEntries();
      expect(rejected).toEqual([]);
      // 10 unique contracts across 15 pick days, earliest-openDate order.
      expect(entries).toHaveLength(10);
      expect(entries[0]).toEqual({
        contractId: 'AAA260619C00500000',
        openDate: '2026-06-01',
        markerDates: ['2026-06-01', '2026-06-02', '2026-06-03'],
      });
      expect(store.lastEmitted().length).toBeGreaterThan(0);
      expect(store.lastEmitted()[0]).toBe('2026-06-01,AAA260619C00500000');
    });

    it('a vertical position row emits a PlottedSpreadEntry — leg-set key, unioned markers, {openDate} {templateId} label (#1890)', async () => {
      const vertical = (entryDate: string): ContractListPositionRow => ({
        kind: 'position',
        entryDate,
        legs: [
          leg('QQQ261016C00710000', TradeSide.LONG, { strike: 710 }),
          leg('QQQ261016C00720000', TradeSide.SHORT, { strike: 720 }),
        ],
        repeatsPrevious: false,
      });
      getList$.mockReturnValue(
        of(
          listDoc([
            vertical('2026-06-01'),
            vertical('2026-06-02'),
            pick('2026-06-03', 'AAA260619C00500000'),
          ]),
        ),
      );
      await store.loadList('run-1_QQQ');
      store.selectAll();

      const { entries, rejected } = store.sendSelectedEntries();

      expect(rejected).toEqual([]);
      expect(entries).toHaveLength(2);
      expect(entries.find((e) => 'spread' in e)).toEqual({
        spread: {
          symbol: 'QQQ',
          spreadType: SpreadType.VERTICAL,
          legs: [
            { optionType: OptionType.CALL, strike: 710, expiration: '2026-06-19', direction: 'long' },
            { optionType: OptionType.CALL, strike: 720, expiration: '2026-06-19', direction: 'short' },
          ],
        },
        openDate: '2026-06-01',
        markerDates: ['2026-06-01', '2026-06-02'],
        label: '2026-06-01 csp-45-20',
      });
      // Entities, not contracts: 1 spread + 1 contract.
      expect(store.uniqueCount()).toBe(2);
    });

    it('a stock-leg position row lands on rejected — the send still carries chartable entries (#1890)', async () => {
      const stockRow = (entryDate: string): ContractListPositionRow => ({
        kind: 'position',
        entryDate,
        legs: [
          leg('QQQ261016C00710000'),
          { kind: 'stock', side: TradeSide.LONG, underlyingClose: 500 },
        ],
        repeatsPrevious: false,
      });
      getList$.mockReturnValue(
        of(listDoc([stockRow('2026-06-01'), pick('2026-06-02', 'AAA260619C00500000')])),
      );
      await store.loadList('run-1_QQQ');
      store.selectAll();

      const { entries, rejected } = store.sendSelectedEntries();

      expect(entries).toHaveLength(1);
      expect(entries[0]).toEqual({
        contractId: 'AAA260619C00500000',
        openDate: '2026-06-02',
        markerDates: ['2026-06-02'],
      });
      expect(rejected).toEqual([
        { raw: '2026-06-01 (1 day, 2 legs)', reason: 'stock-legs' },
      ]);
      expect(store.uniqueCount()).toBe(2); // spread-shaped leg set + contract
    });

    it('emittedLines previews the selection payload', () => {
      store.selectNone();
      expect(store.emittedLines()).toEqual([]);
      store.toggleRow('2026-06-01', true);
      expect(store.emittedLines()).toEqual(['2026-06-01,AAA260619C00500000']);
    });

    it('a fresh list apply clears lastEmitted — no stale emit leaks across docs', async () => {
      store.selectAll();
      store.sendSelectedEntries();
      expect(store.lastEmitted().length).toBeGreaterThan(0);
      getList$.mockReturnValue(of(listDoc(fifteenRows())));
      await store.loadList('run-1_QQQ');
      expect(store.lastEmitted()).toEqual([]);
    });
  });

  describe('DOW/cadence preset (#1402)', () => {
    // Two-month pick fixture — 2026-06-01 is a Monday; July Mondays are
    // 07-06/07-13. Weeks-of-month are ceil(day/7) blocks anchored on the
    // first pick row.
    const twoMonthRows = (): ContractListRow[] =>
      ['2026-06-01', '2026-06-03', '2026-06-08', '2026-06-15', '2026-07-01', '2026-07-06', '2026-07-13']
        .map((d) => pick(d, `AAA${d.replace(/-/g, '')}C00500000`));

    beforeEach(async () => {
      setup();
      getList$.mockReturnValue(of(listDoc(fifteenRows())));
      store.setSymbol('QQQ');
      await store.loadList('run-1_QQQ');
    });

    it('weekly cadence selects every pick row on the checked weekdays', () => {
      store.setDowDays([1]); // Mondays
      store.setCadence('weekly');
      store.applyDowPreset();
      expect([...store.selection()].sort()).toEqual(['2026-06-01', '2026-06-08', '2026-06-15']);
    });

    it('multi-weekday selection unions the checked days', () => {
      store.setDowDays([1, 5]); // Mon + Fri (2026-06-05, 06-12 are Fridays)
      store.applyDowPreset();
      expect([...store.selection()].sort()).toEqual([
        '2026-06-01', '2026-06-05', '2026-06-08', '2026-06-12', '2026-06-15',
      ]);
    });

    it('biweekly selects alternating 7-day blocks anchored on the first pick row', () => {
      store.setDowDays([1]);
      store.setCadence('biweekly');
      store.applyDowPreset();
      // 06-08 is the next block → skipped; 06-15 shares the anchor parity.
      expect([...store.selection()].sort()).toEqual(['2026-06-01', '2026-06-15']);
    });

    it('biweekly keeps the anchor\'s own calendar week for multi-weekday sets (#1402 review)', () => {
      store.setDowDays([1, 5]); // Mon + Fri, anchor week of Mon 06-01
      store.setCadence('biweekly');
      store.applyDowPreset();
      // Block 0 = 06-01…06-07 → Mon 06-01 + Fri 06-05; block 1 skipped;
      // block 2 → Mon 06-15. Epoch-week parity would wrongly drop 06-05
      // (the Thursday boundary splits the anchor's Mon–Sun week).
      expect([...store.selection()].sort()).toEqual(['2026-06-01', '2026-06-05', '2026-06-15']);
    });

    it('biweekly anchors on a non-Monday first pick row — blocks start at the anchor', async () => {
      // Anchor Wed 06-03 → blocks 06-03…09, 06-10…16, 06-17…23. Fridays
      // land in blocks 0 and 2 → kept; the middle Friday drops.
      getList$.mockReturnValue(
        of(
          listDoc([
            pick('2026-06-03', 'AAA260619C00500000'),
            pick('2026-06-05', 'BBB260619C00500000'),
            pick('2026-06-10', 'CCC260619C00500000'),
            pick('2026-06-12', 'DDD260619C00500000'),
            pick('2026-06-17', 'EEE260619C00500000'),
            pick('2026-06-19', 'FFF260619C00500000'),
          ]),
        ),
      );
      await store.loadList('wed-anchor');
      store.setDowDays([5]);
      store.setCadence('biweekly');
      store.applyDowPreset();
      expect([...store.selection()].sort()).toEqual(['2026-06-05', '2026-06-19']);
    });

    it('monthly selects the same week-of-month as the first pick row', async () => {
      getList$.mockReturnValue(of(listDoc(twoMonthRows())));
      await store.loadList('two-month');
      store.setDowDays([1]);
      store.setCadence('monthly');
      store.applyDowPreset();
      // Anchor = week 1 (06-01); Mondays in week-1 blocks of both months.
      expect([...store.selection()].sort()).toEqual(['2026-06-01', '2026-07-06']);
    });

    it('applies as a replace, composing like every other toolbar op', () => {
      store.selectAll();
      store.setDowDays([5]); // Fridays
      store.applyDowPreset();
      expect([...store.selection()].sort()).toEqual(['2026-06-05', '2026-06-12']);
      store.toggleRow('2026-06-02', true); // manual adds still compose
      expect(store.selection().has('2026-06-02')).toBe(true);
      expect(store.selection().size).toBe(3);
    });

    it('no weekdays checked → apply is a no-op, not a wipe', () => {
      store.selectAll();
      store.setDowDays([]);
      store.applyDowPreset();
      expect(store.selection().size).toBe(15);
    });

    it('a pref write after an explicit load failure preserves the whole saved session (#1402 review)', () => {
      // Explicit-failure contract: the blob keeps pointing at the last
      // good session — docId, selection keys, and cursor. Deriving docId
      // from activeList on persist() would silently null it on the next
      // pref write — it must ride state; selection/cursor must likewise
      // survive emptySession() so the write restores the saved values.
      store.selectAll();
      store.step(1);
      store.loadListDoc(listDoc([], { status: 'failed', listId: 'bad-doc' }));
      expect(store.status()).toBe('error');
      store.setDowDays([1]);
      const blob = JSON.parse(localStorage.getItem(`${LIST_SESSION_PREFIX}QQQ`)!);
      expect(blob.docId).toBe('run-1_QQQ');
      expect(blob.selectionKeys).toHaveLength(15);
      expect(blob.cursor).toBe(1);
      expect(blob.dowDays).toEqual([1]);
    });

    it('a failed load leaves the weekday toggles alone (prefs ≠ session)', () => {
      store.setDowDays([1, 3]);
      store.setCadence('monthly');
      store.loadListDoc(listDoc([], { status: 'failed', listId: 'bad-doc' }));
      expect(store.status()).toBe('error');
      expect(store.dowDays()).toEqual([1, 3]);
      expect(store.cadence()).toBe('monthly');
    });

    it('DOW prefs ride the persisted blob and restore on setSymbol', async () => {
      store.setDowDays([1, 3]);
      store.setCadence('monthly');

      const blob = JSON.parse(localStorage.getItem(`${LIST_SESSION_PREFIX}QQQ`)!);
      expect(blob.dowDays).toEqual([1, 3]);
      expect(blob.cadence).toBe('monthly');

      TestBed.resetTestingModule();
      setup();
      getList$.mockReturnValue(of(listDoc(fifteenRows())));
      store.setSymbol('QQQ');
      await new Promise<void>((r) => setTimeout(r, 0));
      expect(store.dowDays()).toEqual([1, 3]);
      expect(store.cadence()).toBe('monthly');
    });
  });

  describe('persistence', () => {
    beforeEach(setup);

    it('saves the session blob and restores it via setSymbol (re-reads doc)', async () => {
      getList$.mockReturnValue(of(listDoc(fifteenRows())));
      store.setSymbol('QQQ');
      await store.loadList('run-1_QQQ');
      store.selectNone();
      store.toggleRow('2026-06-02', true);
      store.toggleRow('2026-06-09', true);
      store.setChunkSize(5);
      store.step(1);

      const blob = JSON.parse(localStorage.getItem(`${LIST_SESSION_PREFIX}QQQ`)!);
      expect(blob.version).toBe(LIST_SESSION_VERSION);
      expect(blob.docId).toBe('run-1_QQQ');
      expect(blob.chunkSize).toBe(5);
      expect(blob.cursor).toBe(1);
      expect(blob.selectionKeys.sort()).toEqual(['2026-06-02', '2026-06-09']);

      // Fresh store instance: setSymbol restores by re-reading the doc.
      TestBed.resetTestingModule();
      setup();
      getList$.mockReturnValue(of(listDoc(fifteenRows())));
      store.setSymbol('QQQ');
      await new Promise<void>((r) => setTimeout(r, 0));
      expect(getList$).toHaveBeenCalledWith('run-1_QQQ');
      expect(store.status()).toBe('ready');
      expect(store.chunkSize()).toBe(5);
      expect(store.chunkCursor()).toBe(1);
      expect([...store.selection()].sort()).toEqual(['2026-06-02', '2026-06-09']);
    });

    it('stale persisted docId → failed status, never silent empty', async () => {
      saveListSession('QQQ', {
        version: LIST_SESSION_VERSION,
        docId: 'stale-doc',
        chunkSize: 10,
        cursor: 0,
        selectionKeys: ['2026-06-01'],
        dowDays: [],
        cadence: 'weekly',
      });
      getList$.mockReturnValue(of(null));

      store.setSymbol('QQQ');
      await new Promise<void>((r) => setTimeout(r, 0));

      expect(store.status()).toBe('error');
      expect(store.error()).toContain('stale-doc');
    });

    it('a restore-initiated failure wipes the stale docId from the blob', async () => {
      saveListSession('QQQ', {
        version: LIST_SESSION_VERSION,
        docId: 'bad-doc',
        chunkSize: 10,
        cursor: 0,
        selectionKeys: [],
        dowDays: [],
        cadence: 'weekly',
      });
      getList$.mockReturnValue(of(listDoc([], { status: 'failed', listId: 'bad-doc' })));

      store.setSymbol('QQQ');
      await new Promise<void>((r) => setTimeout(r, 0));

      expect(store.status()).toBe('error');
      // The blob that led to the failure is cleared — no retry loop.
      const blob = JSON.parse(localStorage.getItem(`${LIST_SESSION_PREFIX}QQQ`)!);
      expect(blob.docId).toBeNull();
    });

    it('an explicit load failure leaves the persisted session alone', async () => {
      getList$.mockReturnValue(of(listDoc(fifteenRows())));
      store.setSymbol('QQQ');
      await store.loadList('run-1_QQQ'); // persists docId run-1_QQQ

      // A bad explicit load must not erase the prior session's blob.
      store.loadListDoc(listDoc([], { status: 'failed', listId: 'bad-doc' }));
      expect(store.status()).toBe('error');

      const blob = JSON.parse(localStorage.getItem(`${LIST_SESSION_PREFIX}QQQ`)!);
      expect(blob.docId).toBe('run-1_QQQ');
    });

    it('symbol swap keeps each symbol\'s own session', async () => {
      getList$.mockReturnValue(of(listDoc(fifteenRows())));
      store.setSymbol('QQQ');
      await store.loadList('run-1_QQQ');
      store.selectAll();
      store.toggleRow('2026-06-01', false); // QQQ: drop one from the full set

      store.setSymbol('SPY'); // SPY: no blob → empty session
      await new Promise<void>((r) => setTimeout(r, 0));
      expect(store.activeList()).toBeNull();
      expect(store.selection().size).toBe(0);

      getList$.mockReturnValue(of(listDoc(fifteenRows())));
      store.setSymbol('QQQ'); // back → restored
      await new Promise<void>((r) => setTimeout(r, 0));
      expect(store.selection().size).toBe(14);
      expect(store.selection().has('2026-06-01')).toBe(false);
    });
  });

  describe('load errors', () => {
    beforeEach(setup);

    it('service failure → named error status', async () => {
      getList$.mockReturnValue(throwError(() => new Error('firestore down')));
      store.setSymbol('QQQ');
      await store.loadList('run-1_QQQ');
      expect(store.status()).toBe('error');
      expect(store.error()).toContain('firestore down');
    });
  });
});
