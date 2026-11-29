/**
 * Unit tests for SignalReviewStore — queue load, open select with the
 * monotonic-seq stale-response guard, the symbol-keyed open/candidates
 * records, the claims×candidates×patches occurrences join, and the
 * keep-last-good error rule. Service methods are stubbed with Subjects so
 * in-flight sequencing is deterministic; async methods flush by awaiting
 * the store method's own promise.
 *
 * #1759 pivot: occurrences are computed detector candidates pushed via
 * `setCandidates` — never st-signals docs. `openSignalReview`
 * supplies the stamps + the curation claims the join overlays.
 */

import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';

import { SignalReviewStore, type SignalReviewCandidate } from './signal-review.store';
import { SignalReviewService } from '../services/signal-review.service';
import { PaperTradeStatus } from '@paper-trading/contracts';
import { signalDedupeKey } from '@paper-trading/ids';
import type {
  DeletePaperTradesResponse,
  GeneratePaperSignalTradesResponse,
  GetSignalReviewQueueResponse,
  OpenSignalReviewResponse,
  SignalReviewQueueRow,
  SignalTradeClaim,
} from '@paper-trading/contracts';

const row = (over: Partial<SignalReviewQueueRow> = {}): SignalReviewQueueRow => ({
  symbol: 'AAPL',
  lastDailySignalDate: '2026-11-14',
  ...over,
});

const OPENED = '2026-11-17T15:00:00.000Z';

const cand = (over: Partial<SignalReviewCandidate> = {}): SignalReviewCandidate => ({
  occurrenceId: 'AAPL_2026-11-14_D_ST_TREND_RIDER_V2_LONG',
  symbol: 'AAPL',
  signalType: 'D_ST_TREND_RIDER_V2_LONG',
  signalBarDate: '2026-11-14',
  direction: 'long',
  version: 'V2',
  suppressed: false,
  mintable: true,
  ...over,
});

const claim = (over: Partial<SignalTradeClaim> = {}): SignalTradeClaim => ({
  signalId: signalDedupeKey('AAPL', 'D_ST_TREND_RIDER_V2_LONG', '2026-11-14'),
  tradeId: 't-42',
  status: PaperTradeStatus.OPEN,
  ...over,
});

const open = (symbol: string, over: Partial<OpenSignalReviewResponse> = {}): OpenSignalReviewResponse => ({
  symbol,
  previousOpenedAt: null,
  openedAt: OPENED,
  claims: [],
  ...over,
});

describe('SignalReviewStore', () => {
  let store: InstanceType<typeof SignalReviewStore>;
  let queue$: Subject<GetSignalReviewQueueResponse>;
  let open$: Subject<OpenSignalReviewResponse>;
  let mint$: Subject<GeneratePaperSignalTradesResponse>;
  let del$: Subject<DeletePaperTradesResponse>;
  let service: {
    getSignalReviewQueue$: jest.Mock;
    openSignalReview$: jest.Mock;
    generatePaperSignalTrades$: jest.Mock;
    deletePaperTrades$: jest.Mock;
  };

  beforeEach(() => {
    queue$ = new Subject<GetSignalReviewQueueResponse>();
    open$ = new Subject<OpenSignalReviewResponse>();
    mint$ = new Subject<GeneratePaperSignalTradesResponse>();
    del$ = new Subject<DeletePaperTradesResponse>();
    service = {
      getSignalReviewQueue$: jest.fn(() => queue$.asObservable()),
      openSignalReview$: jest.fn(() => open$.asObservable()),
      generatePaperSignalTrades$: jest.fn(() => mint$.asObservable()),
      deletePaperTrades$: jest.fn(() => del$.asObservable()),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: SignalReviewService, useValue: service }],
    });
    store = TestBed.inject(SignalReviewStore);
  });

  /** Seed an open symbol with candidates — the sequence the page drives:
   *  select → open response → candidates pushed as the payload lands. */
  const seedSymbol = async (
    symbol: string,
    rows: SignalReviewCandidate[],
    over: Partial<OpenSignalReviewResponse> = {},
  ): Promise<void> => {
    const p = store.selectSymbol(symbol);
    open$.next(open(symbol, over));
    open$.complete();
    await p;
    store.setCandidates(symbol, rows);
  };

  describe('loadQueue', () => {
    it('stores rows on success and clears loading', async () => {
      const p = store.loadQueue();
      expect(store.queueLoading()).toBe(true);
      queue$.next({ rows: [row(), row({ symbol: 'MSFT' })] });
      queue$.complete();
      await p;
      expect(store.queueLoading()).toBe(false);
      expect(store.queueError()).toBeNull();
      expect(store.queueRows().map((r) => r.symbol)).toEqual(['AAPL', 'MSFT']);
    });

    it('keeps prior rows and reports the error on failure', async () => {
      const ok$ = new Subject<GetSignalReviewQueueResponse>();
      service.getSignalReviewQueue$.mockReturnValueOnce(ok$.asObservable());
      const p1 = store.loadQueue();
      ok$.next({ rows: [row()] });
      ok$.complete();
      await p1;

      const p2 = store.loadQueue();
      queue$.error(new Error('queue blew up'));
      await p2;
      expect(store.queueRows()).toHaveLength(1); // last-good preserved
      expect(store.queueError()).toBe('queue blew up');
    });

    it('a queue response cannot revert a propagated open stamp — the dot stays cleared', async () => {
      // ngOnInit fires loadQueue + selectSymbol in parallel; the queue
      // response carries the pre-open stamp and must not overwrite the
      // propagated openedAt (or the new-signal dot would resurrect).
      const q = store.loadQueue();
      const p = store.selectSymbol('AAPL');
      open$.next(open('AAPL'));
      open$.complete();
      await p;

      queue$.next({ rows: [row({ symbol: 'AAPL', lastDailySignalDate: '2026-11-14', lastOpenedAt: '2026-11-13' })] });
      queue$.complete();
      await q;
      expect(store.queueRows()[0].lastOpenedAt).toBe(OPENED);
      expect(store.pickerRows()[0].hasNewSignal).toBe(false);
    });
  });

  describe('pickerRows (new-signal dot)', () => {
    it('flags lastDailySignalDate > lastOpenedAt and never-opened symbols', async () => {
      const p = store.loadQueue();
      queue$.next({
        rows: [
          row({ symbol: 'NEW1', lastDailySignalDate: '2026-11-14', lastOpenedAt: '2026-11-13' }),
          row({ symbol: 'OLD1', lastDailySignalDate: '2026-11-12', lastOpenedAt: '2026-11-13' }),
          row({ symbol: 'NEVER', lastDailySignalDate: '2026-11-10' }), // no lastOpenedAt
          // same-calendar-day boundary — the ISO stamp sorts after the
          // bare date, so a signal dated the day of the last open is not "new"
          row({ symbol: 'SAMEDAY', lastDailySignalDate: '2026-11-14', lastOpenedAt: '2026-11-14T10:00:00Z' }),
        ],
      });
      queue$.complete();
      await p;
      const flagged = store.pickerRows().filter((r) => r.hasNewSignal).map((r) => r.symbol);
      expect(flagged).toEqual(['NEW1', 'NEVER']);
    });
  });

  describe('picker controls (#1751 — collapse + filter + sort)', () => {
    /** Queue rows deliberately out of alpha + newest order so the sort
     *  computeds prove their own ordering, not the server's. */
    const seedPicker = async (): Promise<void> => {
      const p = store.loadQueue();
      queue$.next({
        rows: [
          row({ symbol: 'MSFT', lastDailySignalDate: '2026-11-12' }),
          row({ symbol: 'AAPL', lastDailySignalDate: '2026-11-14' }),
          row({ symbol: 'AMD', lastDailySignalDate: '2026-11-10', lastOpenedAt: '2026-11-13' }),
          row({ symbol: 'QQQ', lastDailySignalDate: '2026-11-13' }),
        ],
      });
      queue$.complete();
      await p;
    };

    it('pickerCollapsed defaults expanded; toggle collapses + restores', () => {
      expect(store.pickerCollapsed()).toBe(false);
      store.togglePickerCollapsed();
      expect(store.pickerCollapsed()).toBe(true);
      store.togglePickerCollapsed();
      expect(store.pickerCollapsed()).toBe(false);
    });

    it('default view is newest-sorted over the full row set (filter off, sort=newest)', async () => {
      await seedPicker();
      expect(store.visiblePickerRows().map((r) => r.symbol))
        .toEqual(['AAPL', 'QQQ', 'MSFT', 'AMD']);
    });

    it('filter matches symbol substring case-insensitively; clearing restores', async () => {
      await seedPicker();
      store.setPickerFilter('a');
      expect(store.visiblePickerRows().map((r) => r.symbol))
        .toEqual(['AAPL', 'AMD']); // QQQ + MSFT drop — no 'a'
      store.setPickerFilter('AA');
      expect(store.visiblePickerRows().map((r) => r.symbol)).toEqual(['AAPL']);
      store.setPickerFilter('');
      expect(store.visiblePickerRows()).toHaveLength(4);
      store.setPickerFilter('   ');
      expect(store.visiblePickerRows()).toHaveLength(4); // whitespace-only clears
    });

    it('sort alpha orders ascending; newest orders by lastDailySignalDate desc', async () => {
      await seedPicker();
      store.setPickerSort('alpha');
      expect(store.visiblePickerRows().map((r) => r.symbol))
        .toEqual(['AAPL', 'AMD', 'MSFT', 'QQQ']);
      store.setPickerSort('newest');
      expect(store.visiblePickerRows().map((r) => r.symbol))
        .toEqual(['AAPL', 'QQQ', 'MSFT', 'AMD']);
    });

    it('filter + sort compose — filtered set sorts by the active mode', async () => {
      await seedPicker();
      store.setPickerFilter('a');
      store.setPickerSort('alpha');
      expect(store.visiblePickerRows().map((r) => r.symbol))
        .toEqual(['AAPL', 'AMD']);
    });

    it('hasNewSignal rides through filter + sort — unviewed stays discoverable', async () => {
      await seedPicker();
      // AMD: lastDailySignalDate 2026-11-10 < lastOpenedAt 2026-11-13 → old.
      // AAPL/MSFT/QQQ have no lastOpenedAt → all flag.
      store.setPickerSort('alpha');
      const flagged = store.visiblePickerRows().filter((r) => r.hasNewSignal).map((r) => r.symbol);
      expect(flagged).toEqual(['AAPL', 'MSFT', 'QQQ']);
      store.setPickerFilter('am');
      expect(store.visiblePickerRows().map((r) => r.symbol)).toEqual(['AMD']);
      expect(store.visiblePickerRows()[0].hasNewSignal).toBe(false);
    });

    it('newSignalCount counts flagged rows — the collapsed rail badge source', async () => {
      await seedPicker();
      expect(store.newSignalCount()).toBe(3); // AAPL + MSFT + QQQ flag; AMD does not
      // The badge counts the real set, not the filtered view — a filter
      // that hides flagged rows must not shrink the rail badge.
      store.setPickerFilter('zzz');
      expect(store.newSignalCount()).toBe(3);
    });

    it('filter + sort survive symbol selection and queue refetch', async () => {
      await seedPicker();
      store.setPickerFilter('a');
      store.setPickerSort('alpha');
      await seedSymbol('AAPL', [cand()]);
      expect(store.pickerFilter()).toBe('a');
      expect(store.pickerSort()).toBe('alpha');
      // Refetch with a new arrival — the transform applies to the fresh
      // set. Fresh Subject: the first queue$ already completed.
      queue$ = new Subject<GetSignalReviewQueueResponse>();
      const p = store.loadQueue();
      queue$.next({ rows: [row({ symbol: 'AMD', lastDailySignalDate: '2026-11-15' }), row({ symbol: 'ZZZ', lastDailySignalDate: '2026-11-16' })] });
      queue$.complete();
      await p;
      expect(store.visiblePickerRows().map((r) => r.symbol)).toEqual(['AMD']);
    });
  });

  describe('selectSymbol', () => {
    it('stores the open record + stamps + keyed claims on success', async () => {
      const p = store.selectSymbol('AAPL');
      expect(store.selectedSymbol()).toBe('AAPL');
      expect(store.openLoading()).toBe(true);
      expect(service.openSignalReview$).toHaveBeenCalledWith('AAPL');
      const c = claim();
      open$.next(open('AAPL', { previousOpenedAt: '2026-11-15T00:00:00.000Z', claims: [c] }));
      open$.complete();
      await p;
      expect(store.openLoading()).toBe(false);
      const o = store.open();
      expect(o?.symbol).toBe('AAPL');
      expect(o?.previousOpenedAt).toBe('2026-11-15T00:00:00.000Z');
      expect(o?.openedAt).toBe(OPENED);
      expect(o?.claims[c.signalId]).toEqual(c);
    });

    it('clears the new-signal dot — the read stamped lastOpenedAt server-side', async () => {
      const q = store.loadQueue();
      queue$.next({
        rows: [row({ symbol: 'AAPL', lastDailySignalDate: '2026-11-14', lastOpenedAt: '2026-11-13' })],
      });
      queue$.complete();
      await q;
      expect(store.pickerRows()[0].hasNewSignal).toBe(true);

      await seedSymbol('AAPL', []);
      // the queue row carries the fresh stamp → the dot is gone without a refetch
      expect(store.queueRows()[0].lastOpenedAt).toBe(OPENED);
      expect(store.pickerRows()[0].hasNewSignal).toBe(false);
    });

    it('clears this symbol\'s row errors on a fresh open — the join is newer', async () => {
      const target = cand({ occurrenceId: 'AAPL_2026-11-14_T1' });
      await seedSymbol('AAPL', [target]);

      const fail$ = new Subject<GeneratePaperSignalTradesResponse>();
      service.generatePaperSignalTrades$.mockReturnValueOnce(fail$.asObservable());
      const t = store.toggle(target.occurrenceId);
      fail$.next({ results: [{ signalId: 'x', status: 'error', error: 'no stored bars' }] });
      fail$.complete();
      await t;
      expect(store.rowErrors()[target.occurrenceId]).toBe('no stored bars');

      const again$ = new Subject<OpenSignalReviewResponse>();
      service.openSignalReview$.mockReturnValueOnce(again$.asObservable());
      const p2 = store.selectSymbol('AAPL');
      again$.next(open('AAPL'));
      again$.complete();
      await p2;
      expect(store.rowErrors()[target.occurrenceId]).toBeUndefined();
    });

    it('re-fires on re-select — the read stamps lastOpenedAt server-side', async () => {
      await seedSymbol('AAPL', []);
      const calls = service.openSignalReview$.mock.calls.length;
      void store.selectSymbol('AAPL');
      expect(service.openSignalReview$.mock.calls.length).toBe(calls + 1);
    });

    it('discards a stale response — newer select owns the slot', async () => {
      const slow$ = new Subject<OpenSignalReviewResponse>();
      service.openSignalReview$.mockReturnValueOnce(slow$.asObservable());
      const p1 = store.selectSymbol('AAPL'); // will resolve late
      const fast$ = new Subject<OpenSignalReviewResponse>();
      service.openSignalReview$.mockReturnValueOnce(fast$.asObservable());
      const p2 = store.selectSymbol('MSFT');

      fast$.next(open('MSFT'));
      fast$.complete();
      await p2;
      expect(store.selectedSymbol()).toBe('MSFT');
      expect(store.open()?.symbol).toBe('MSFT');

      slow$.next(open('AAPL')); // stale response arrives late
      slow$.complete();
      await p1;
      expect(store.selectedSymbol()).toBe('MSFT');
      expect(store.open()?.symbol).toBe('MSFT'); // not overwritten
    });

    it('discards a stale error — a superseded fetch cannot set openError', async () => {
      const slow$ = new Subject<OpenSignalReviewResponse>();
      service.openSignalReview$.mockReturnValueOnce(slow$.asObservable());
      const p1 = store.selectSymbol('AAPL');
      const fast$ = new Subject<OpenSignalReviewResponse>();
      service.openSignalReview$.mockReturnValueOnce(fast$.asObservable());
      const p2 = store.selectSymbol('MSFT');

      fast$.next(open('MSFT'));
      fast$.complete();
      await p2;
      expect(store.selectedSymbol()).toBe('MSFT');

      slow$.error(new Error('stale failure')); // arrives after MSFT owned the slot
      await expect(p1).resolves.toBeUndefined();
      expect(store.openError()).toBeNull();
      expect(store.openLoading()).toBe(false);
      expect(store.open()?.symbol).toBe('MSFT');
    });

    it('a failed select keeps the prior open keyed to its own symbol — never mislabeled', async () => {
      const ok$ = new Subject<OpenSignalReviewResponse>();
      service.openSignalReview$.mockReturnValueOnce(ok$.asObservable());
      const p1 = store.selectSymbol('AAPL');
      ok$.next(open('AAPL', { claims: [claim()] }));
      ok$.complete();
      await p1;
      expect(store.open()?.symbol).toBe('AAPL');

      const p2 = store.selectSymbol('MSFT');
      open$.error(new Error('open blew up'));
      await p2;
      expect(store.selectedSymbol()).toBe('MSFT');
      expect(store.openError()).toBe('open blew up');
      // kept state is still AAPL's, keyed — the join refuses to render it
      // under MSFT's header
      expect(store.open()?.symbol).toBe('AAPL');
      expect(store.openLoading()).toBe(false);
    });
  });

  describe('occurrences — candidates × claims × patches join', () => {
    it('unchecked rows when no claim matches the dedupe key', async () => {
      await seedSymbol('AAPL', [cand()]);
      const rows = store.occurrences();
      expect(rows).toHaveLength(1);
      expect(rows[0].checked).toBe(false);
      expect(rows[0].tradeId).toBeUndefined();
    });

    it('a claim keyed by signalDedupeKey checks the row + carries the trade', async () => {
      const c = claim({ tradeId: 't-99', status: PaperTradeStatus.PENDING });
      await seedSymbol('AAPL', [cand()], { claims: [c] });
      const rows = store.occurrences();
      expect(rows[0].checked).toBe(true);
      expect(rows[0].tradeId).toBe('t-99');
      expect(rows[0].tradeStatus).toBe(PaperTradeStatus.PENDING);
    });

    it('suppressed candidates join too — a claimed suppressed row is checked', async () => {
      const c = claim();
      await seedSymbol('AAPL', [cand({ suppressed: true })], { claims: [c] });
      expect(store.occurrences()[0].checked).toBe(true);
    });

    it('candidates keyed to another symbol never render under the selection', async () => {
      await seedSymbol('AAPL', [cand()]);
      store.setCandidates('MSFT', [cand({ symbol: 'MSFT' })]);
      // selection is still AAPL — candidates now keyed MSFT → empty
      expect(store.occurrences()).toEqual([]);
    });

    it('arrival order is irrelevant — candidates before open still join', async () => {
      const c = claim();
      store.setCandidates('AAPL', [cand()]);
      const p = store.selectSymbol('AAPL');
      open$.next(open('AAPL', { claims: [c] }));
      open$.complete();
      await p;
      expect(store.occurrences()[0].checked).toBe(true);
    });
  });

  describe('dividerIndex', () => {
    const seeded = async (
      previousOpenedAt: string | null,
      barDates: string[],
    ): Promise<void> => {
      await seedSymbol(
        'AAPL',
        barDates.map((d, i) =>
          cand({ occurrenceId: `AAPL_${d}_T${i}`, signalBarDate: d })),
        { previousOpenedAt },
      );
    };

    it('null previousOpenedAt → every row is new (index = row count)', async () => {
      await seeded(null, ['2026-11-14', '2026-11-13']);
      expect(store.dividerIndex()).toBe(2);
    });

    it('splits at the first row whose barDate is not newer than the stamp', async () => {
      await seeded('2026-11-13T12:00:00.000Z', ['2026-11-14', '2026-11-12', '2026-11-10']);
      expect(store.dividerIndex()).toBe(1);
    });

    it('same-calendar-day rows are NOT new — the bare date sorts before the ISO stamp', async () => {
      await seeded('2026-11-14T10:00:00.000Z', ['2026-11-14', '2026-11-13']);
      expect(store.dividerIndex()).toBe(0);
    });

    it('all rows older than the stamp → index 0 (no new section)', async () => {
      await seeded('2026-11-20T00:00:00.000Z', ['2026-11-14', '2026-11-13']);
      expect(store.dividerIndex()).toBe(0);
    });

    it('no open → index equals the pushed row count (all-new semantics)', () => {
      // Selection made, open still in flight — candidates already
      // derive, and the null open reads every row as new.
      void store.selectSymbol('AAPL'); // open$ never resolves — pending
      store.setCandidates('AAPL', [cand(), cand({ signalBarDate: '2026-11-13' })]);
      expect(store.occurrences()).toHaveLength(2);
      expect(store.dividerIndex()).toBe(2);
    });
  });

  describe('toggle — check (mint)', () => {
    const seededOcc = async (
      over: Partial<SignalReviewCandidate> = {},
    ): Promise<SignalReviewCandidate> => {
      const target = cand(over);
      await seedSymbol('AAPL', [target]);
      return target;
    };

    it('mints via generatePaperSignalTrades$ with the signalPick literal', async () => {
      const target = await seededOcc();
      const p = store.toggle(target.occurrenceId);
      expect(service.generatePaperSignalTrades$).toHaveBeenCalledWith({
        items: [{
          symbol: 'AAPL',
          signalBarDate: '2026-11-14',
          signalType: 'D_ST_TREND_RIDER_V2_LONG',
        }],
      });
      expect(store.togglePending()[target.occurrenceId]).toBe(true);
      mint$.next({ results: [{ signalId: 'AAPL_D_ST_TREND_RIDER_V2_LONG_2026-11-14', tradeId: 't-1', status: 'created' }] });
      mint$.complete();
      await p;
      const row = store.occurrences()[0];
      expect(row.checked).toBe(true);
      expect(row.tradeId).toBe('t-1');
      expect(store.togglePending()[target.occurrenceId]).toBeUndefined();
    });

    it('deduped joins — the row still flips checked with the returned tradeId', async () => {
      const target = await seededOcc();
      const p = store.toggle(target.occurrenceId);
      mint$.next({ results: [{ signalId: 'x', tradeId: 't-existing', status: 'deduped' }] });
      mint$.complete();
      await p;
      expect(store.occurrences()[0].checked).toBe(true);
      expect(store.occurrences()[0].tradeId).toBe('t-existing');
    });

    it('item error → row stays unchecked + rowErrors carries the reason', async () => {
      const target = await seededOcc();
      const p = store.toggle(target.occurrenceId);
      mint$.next({ results: [{ signalId: 'x', status: 'error', error: 'no stored bars for 2026-11-14' }] });
      mint$.complete();
      await p;
      expect(store.occurrences()[0].checked).toBe(false);
      expect(store.rowErrors()[target.occurrenceId]).toBe('no stored bars for 2026-11-14');
      expect(store.togglePending()[target.occurrenceId]).toBeUndefined();
    });

    it('transport failure → row stays unchecked + rowErrors carries the message', async () => {
      const target = await seededOcc();
      const p = store.toggle(target.occurrenceId);
      mint$.error(new Error('mint blew up'));
      await p;
      expect(store.occurrences()[0].checked).toBe(false);
      expect(store.rowErrors()[target.occurrenceId]).toBe('mint blew up');
    });
  });

  describe('toggle — uncheck (delete)', () => {
    const seedChecked = async (
      over: Partial<SignalReviewCandidate> = {},
    ): Promise<SignalReviewCandidate> => {
      const target = cand(over);
      const c = claim({
        signalId: signalDedupeKey(target.symbol, target.signalType, target.signalBarDate),
      });
      await seedSymbol('AAPL', [target], { claims: [c] });
      return target;
    };

    it('deletes via deletePaperTrades$ — deleted unchecks + drops tradeId', async () => {
      const target = await seedChecked();
      const p = store.toggle(target.occurrenceId);
      expect(service.deletePaperTrades$).toHaveBeenCalledWith({ tradeIds: ['t-42'] });
      del$.next({ deleted: ['t-42'], notFound: [], failed: [] });
      del$.complete();
      await p;
      const row = store.occurrences()[0];
      expect(row.checked).toBe(false);
      expect(row.tradeId).toBeUndefined();
      expect(row.tradeStatus).toBeUndefined();
      expect(store.togglePending()[target.occurrenceId]).toBeUndefined();
    });

    it('notFound unchecks — already gone is a join-state success', async () => {
      const target = await seedChecked();
      const p = store.toggle(target.occurrenceId);
      del$.next({ deleted: [], notFound: ['t-42'], failed: [] });
      del$.complete();
      await p;
      expect(store.occurrences()[0].checked).toBe(false);
      expect(store.occurrences()[0].tradeId).toBeUndefined();
    });

    it('failed → stays checked + the refusal reason is surfaced', async () => {
      const target = await seedChecked();
      const p = store.toggle(target.occurrenceId);
      del$.next({ deleted: [], notFound: [], failed: [{ tradeId: 't-42', error: 'cohort membership — not signal-scoped' }] });
      del$.complete();
      await p;
      expect(store.occurrences()[0].checked).toBe(true);
      expect(store.rowErrors()[target.occurrenceId]).toBe('cohort membership — not signal-scoped');
      expect(store.togglePending()[target.occurrenceId]).toBeUndefined();
    });

    it('transport failure → stays checked + rowErrors carries the message', async () => {
      const target = await seedChecked();
      const p = store.toggle(target.occurrenceId);
      del$.error(new Error('delete blew up'));
      await p;
      expect(store.occurrences()[0].checked).toBe(true);
      expect(store.rowErrors()[target.occurrenceId]).toBe('delete blew up');
    });
  });

  describe('toggle — guards + concurrency', () => {
    const seedTwo = async (): Promise<SignalReviewCandidate[]> => {
      const rows = [
        cand({ occurrenceId: 'AAPL_2026-11-14_T1', signalBarDate: '2026-11-14' }),
        cand({ occurrenceId: 'AAPL_2026-11-13_T2', signalBarDate: '2026-11-13' }),
      ];
      await seedSymbol('AAPL', rows);
      return rows;
    };

    it('ignores a toggle on a non-mintable row (#1802 — ghost-dot clicks)', async () => {
      const ghost = cand({
        occurrenceId: 'AAPL_2026-11-14_T1',
        signalBarDate: '2026-11-14',
        mintable: false,
        suppressed: true,
      });
      await seedSymbol('AAPL', [ghost]);
      await store.toggle(ghost.occurrenceId);
      expect(service.generatePaperSignalTrades$).not.toHaveBeenCalled();
      expect(service.deletePaperTrades$).not.toHaveBeenCalled();
      expect(store.togglePending()[ghost.occurrenceId]).toBeUndefined();
    });

    it('ignores a toggle while the row is already pending', async () => {
      const [a] = await seedTwo();
      void store.toggle(a.occurrenceId);
      expect(service.generatePaperSignalTrades$).toHaveBeenCalledTimes(1);
      await store.toggle(a.occurrenceId); // second tap while in-flight
      expect(service.generatePaperSignalTrades$).toHaveBeenCalledTimes(1);
      mint$.next({ results: [{ signalId: 'x', tradeId: 't-1', status: 'created' }] });
      mint$.complete();
    });

    it('concurrent toggles on different rows are independent', async () => {
      const [a, b] = await seedTwo();
      const mintA$ = new Subject<GeneratePaperSignalTradesResponse>();
      const mintB$ = new Subject<GeneratePaperSignalTradesResponse>();
      service.generatePaperSignalTrades$
        .mockReturnValueOnce(mintA$.asObservable())
        .mockReturnValueOnce(mintB$.asObservable());
      const pa = store.toggle(a.occurrenceId);
      const pb = store.toggle(b.occurrenceId);
      expect(store.togglePending()[a.occurrenceId]).toBe(true);
      expect(store.togglePending()[b.occurrenceId]).toBe(true);

      // B's item error lands first — A's in-flight mint is unaffected
      mintB$.next({ results: [{ signalId: 'x', status: 'error', error: 'b failed' }] });
      mintB$.complete();
      await pb;
      expect(store.rowErrors()[b.occurrenceId]).toBe('b failed');
      expect(store.togglePending()[a.occurrenceId]).toBe(true);

      mintA$.next({ results: [{ signalId: 'x', tradeId: 't-a', status: 'created' }] });
      mintA$.complete();
      await pa;
      expect(store.occurrences()[0].checked).toBe(true);
      expect(store.occurrences()[1].checked).toBe(false);
    });

    it('does not recompute previousOpenedAt — the divider survives a toggle', async () => {
      const target = cand({ signalBarDate: '2026-11-14' });
      await seedSymbol(
        'AAPL',
        [target, cand({ occurrenceId: 'old', signalBarDate: '2026-11-12' })],
        { previousOpenedAt: '2026-11-13T12:00:00.000Z' },
      );
      expect(store.dividerIndex()).toBe(1);

      const tp = store.toggle(target.occurrenceId);
      mint$.next({ results: [{ signalId: 'x', tradeId: 't-1', status: 'created' }] });
      mint$.complete();
      await tp;
      expect(store.open()!.previousOpenedAt).toBe('2026-11-13T12:00:00.000Z');
      expect(store.dividerIndex()).toBe(1);
    });

    it('survives the select×toggle interleave — a stale claims read cannot resurrect the row', async () => {
      const target = cand({ occurrenceId: 'AAPL_2026-11-14_T1' });
      await seedSymbol('AAPL', [target]);

      // Toggle → mint in-flight; user re-selects the symbol. The open
      // read predates the commit and will return no claim for the row.
      const tp = store.toggle(target.occurrenceId);
      const again$ = new Subject<OpenSignalReviewResponse>();
      service.openSignalReview$.mockReturnValueOnce(again$.asObservable());
      const p2 = store.selectSymbol('AAPL');

      // Mint resolves first — its patch lands in the overlay…
      mint$.next({ results: [{ signalId: 'x', tradeId: 't-1', status: 'created' }] });
      mint$.complete();
      await tp;
      // …then the stale claims arrive. The confirmed overlay must win.
      again$.next(open('AAPL', { claims: [] })); // ledger read still says unchecked
      again$.complete();
      await p2;
      const row = store.occurrences()[0];
      expect(row.checked).toBe(true);
      expect(row.tradeId).toBe('t-1');
    });

    it('ignores a toggle for an id the candidates do not carry', async () => {
      await seedSymbol('AAPL', [cand()]);
      await store.toggle('MSFT_2026-11-14_T9'); // a stale emit from another symbol
      expect(service.generatePaperSignalTrades$).not.toHaveBeenCalled();
      expect(service.deletePaperTrades$).not.toHaveBeenCalled();
    });

    it('a mint success without tradeId stays unchecked + honest error', async () => {
      const target = cand();
      await seedSymbol('AAPL', [target]);
      const tp = store.toggle(target.occurrenceId);
      mint$.next({ results: [{ signalId: 'x', status: 'created' }] }); // contract violation: no tradeId
      mint$.complete();
      await tp;
      expect(store.occurrences()[0].checked).toBe(false);
      expect(store.rowErrors()[target.occurrenceId]).toBe('mint result missing tradeId');
    });

    it('clears the row error on a successful retry', async () => {
      const target = cand();
      await seedSymbol('AAPL', [target]);

      const fail$ = new Subject<GeneratePaperSignalTradesResponse>();
      service.generatePaperSignalTrades$.mockReturnValueOnce(fail$.asObservable());
      const p1 = store.toggle(target.occurrenceId);
      fail$.next({ results: [{ signalId: 'x', status: 'error', error: 'first try failed' }] });
      fail$.complete();
      await p1;
      expect(store.rowErrors()[target.occurrenceId]).toBe('first try failed');

      const p2 = store.toggle(target.occurrenceId);
      mint$.next({ results: [{ signalId: 'x', tradeId: 't-1', status: 'created' }] });
      mint$.complete();
      await p2;
      expect(store.rowErrors()[target.occurrenceId]).toBeUndefined();
      expect(store.occurrences()[0].checked).toBe(true);
    });
  });
});
