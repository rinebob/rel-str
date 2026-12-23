/**
 * SignalService doc mapping (#1827) — the strict `st-signals` doc parser must
 * ACCEPT the '2D' timeframe: 2D nightly emission (#1823) writes records with
 * `timeframe: '2D'`, and a strict throw would kill the whole read stream for
 * any surface that queries across timeframes (gallery cards, review panes).
 */
import { stSignalDocToItem, SignalService } from './signal.service';
import { SignalDirection, SignalStatus, SignalTimeframe } from '../common/constants';

const doc = (over: Record<string, unknown> = {}) => ({
  barDate: '2026-12-15',
  signalType: '2D_ST_TREND_RIDER_V1_LONG',
  symbol: 'AAPL',
  marketDate: '2026-12-15',
  timeframe: '2D',
  direction: 'long',
  status: 'CONFIRMED',
  indicators: {},
  ...over,
});

describe('stSignalDocToItem — 2D timeframe acceptance (#1827)', () => {
  it("maps a '2D' timeframe doc to SignalTimeframe.TWO_DAY", () => {
    const item = stSignalDocToItem('doc1', doc(), 'run-1');
    expect(item.timeframe).toBe(SignalTimeframe.TWO_DAY);
    expect(item.barDate).toBe('2026-12-15');
    expect(item.direction).toBe(SignalDirection.LONG);
    expect(item.status).toBe(SignalStatus.CONFIRMED);
  });

  it('still accepts the canonical D and W timeframes', () => {
    expect(stSignalDocToItem('d', doc({ timeframe: 'D' }), 'r').timeframe).toBe(SignalTimeframe.DAILY);
    expect(stSignalDocToItem('w', doc({ timeframe: 'W' }), 'r').timeframe).toBe(SignalTimeframe.WEEKLY);
  });

  it('still throws on an unknown timeframe — the strict contract holds', () => {
    expect(() => stSignalDocToItem('x', doc({ timeframe: 'M' }), 'r')).toThrow(/invalid "timeframe"/);
  });
});

/**
 * getSignalSymbolsInRange (#2006) — the lookback's candidate-set read:
 * st-symbols enumeration by barDate range, distinct symbols back.
 */
jest.mock('@angular/fire/firestore', () => ({
  ...jest.requireActual('@angular/fire/firestore'),
  collection: jest.fn((...args: unknown[]) => ({ _coll: args })),
  collectionData: jest.fn(),
  query: jest.fn((ref: unknown, ...args: unknown[]) => ({ ref, _args: args })),
  where: jest.fn((field: string, op: string, value: unknown) => ({ field, op, value })),
  getDocs: jest.fn(),
}));

import { TestBed } from '@angular/core/testing';
import { Firestore, getDocs, query, where } from '@angular/fire/firestore';
import { Functions } from '@angular/fire/functions';
import { lastValueFrom } from 'rxjs';
import { ST_SIGNALS_ROOT } from '@st/collections';

describe('SignalService.getSignalSymbolsInRange (#2006)', () => {
  let service: SignalService;

  const docsOf = (symbols: string[]) => ({
    docs: symbols.map((s) => ({ id: `doc-${s}-${Math.random()}`, data: () => ({ symbol: s }) })),
  });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        SignalService,
        { provide: Firestore, useValue: {} },
        { provide: Functions, useValue: {} },
      ],
    });
    service = TestBed.inject(SignalService);
  });

  afterEach(() => jest.clearAllMocks());

  it('queries st-signals on a barDate range [start, end] inclusive', async () => {
    (getDocs as jest.Mock).mockResolvedValue(docsOf([]));
    await lastValueFrom(service.getSignalSymbolsInRange('2026-12-10', '2026-12-14'));

    expect((query as jest.Mock).mock.calls[0][0]).toEqual({ _coll: [expect.anything(), ST_SIGNALS_ROOT] });
    const clauses = (where as jest.Mock).mock.calls.map((c) => ({ field: c[0], op: c[1], value: c[2] }));
    expect(clauses).toEqual([
      { field: 'barDate', op: '>=', value: '2026-12-10' },
      { field: 'barDate', op: '<=', value: '2026-12-14' },
    ]);
  });

  it('returns distinct symbols, sorted — one symbol firing on several days lists once', async () => {
    (getDocs as jest.Mock).mockResolvedValue(docsOf(['TSLA', 'AAPL', 'AAPL', 'AAPL', 'MSFT']));
    const out = await lastValueFrom(service.getSignalSymbolsInRange('2026-12-10', '2026-12-14'));
    expect(out).toEqual(['AAPL', 'MSFT', 'TSLA']);
  });

  it('uppercases stored symbols and skips docs with a missing symbol field', async () => {
    (getDocs as jest.Mock).mockResolvedValue({
      docs: [
        { id: 'd1', data: () => ({ symbol: 'aapl' }) },
        { id: 'd2', data: () => ({}) },
        { id: 'd3', data: () => ({ symbol: 7 }) },
      ],
    });
    const out = await lastValueFrom(service.getSignalSymbolsInRange('2026-12-10', '2026-12-14'));
    expect(out).toEqual(['AAPL']);
  });

  it('empty range result → empty list', async () => {
    (getDocs as jest.Mock).mockResolvedValue(docsOf([]));
    expect(await lastValueFrom(service.getSignalSymbolsInRange('2026-12-10', '2026-12-14'))).toEqual([]);
  });
});
