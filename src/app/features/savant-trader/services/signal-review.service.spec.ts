/**
 * Unit tests for SignalReviewService — verifies httpsCallable wiring with
 * the correct callable names, request pass-through, and response mapping.
 */

jest.mock('@angular/fire/functions', () => ({
  Functions: class {},
  httpsCallable: jest.fn(),
}));

jest.mock('@angular/fire/firestore', () => ({
  Firestore: class {},
  collection: jest.fn((...args: unknown[]) => ({ _coll: args })),
  query: jest.fn((ref: unknown, ...args: unknown[]) => ({ ref, _args: args })),
  where: jest.fn((field: string, op: string, value: unknown) => ({ field, op, value })),
  getDocs: jest.fn(),
}));

import { TestBed } from '@angular/core/testing';
import { Firestore, getDocs, query, where } from '@angular/fire/firestore';
import { Functions, httpsCallable } from '@angular/fire/functions';
import { lastValueFrom } from 'rxjs';

import { SignalReviewService } from './signal-review.service';
import { CallableName } from '../../../core/common/constants';
import { stPaperTradingItemsPath, StPaperTradingKind } from '@st/collections';
import { PaperTradeSource } from '@paper-trading/contracts';

describe('SignalReviewService', () => {
  let service: SignalReviewService;
  let mockCallable: jest.Mock;

  beforeEach(() => {
    mockCallable = jest.fn().mockResolvedValue({ data: { ok: true } });
    (httpsCallable as jest.Mock).mockReturnValue(mockCallable);

    TestBed.configureTestingModule({
      providers: [
        SignalReviewService,
        { provide: Functions, useValue: {} },
        { provide: Firestore, useValue: {} },
      ],
    });
    service = TestBed.inject(SignalReviewService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('getSignalReviewQueue$ sends {} to the queue callable', async () => {
    const res = await lastValueFrom(service.getSignalReviewQueue$());
    expect(httpsCallable).toHaveBeenCalledWith(expect.anything(), CallableName.GET_SIGNAL_REVIEW_QUEUE);
    expect(mockCallable).toHaveBeenCalledWith({});
    expect(res).toEqual({ ok: true });
  });

  it('openSignalReview$ passes the symbol verbatim', async () => {
    await lastValueFrom(service.openSignalReview$('AAPL'));
    expect(httpsCallable).toHaveBeenCalledWith(expect.anything(), CallableName.OPEN_SIGNAL_REVIEW);
    expect(mockCallable).toHaveBeenCalledWith({ symbol: 'AAPL' });
  });

  it('generatePaperSignalTrades$ passes the picks verbatim', async () => {
    const req = { items: [{ symbol: 'AAPL', signalBarDate: '2026-11-14', signalType: 'D_ST_TREND_RIDER_V2_LONG' }] };
    const res = await lastValueFrom(service.generatePaperSignalTrades$(req));
    expect(httpsCallable).toHaveBeenCalledWith(expect.anything(), CallableName.GENERATE_PAPER_SIGNAL_TRADES);
    expect(mockCallable).toHaveBeenCalledWith(req);
    expect(res).toEqual({ ok: true });
  });

  it('deletePaperTrades$ passes the trade ids verbatim', async () => {
    const req = { tradeIds: ['pt-1', 'pt-2'] };
    await lastValueFrom(service.deletePaperTrades$(req));
    expect(httpsCallable).toHaveBeenCalledWith(expect.anything(), CallableName.DELETE_PAPER_TRADES);
    expect(mockCallable).toHaveBeenCalledWith(req);
  });

  it('callable-name parity — enum literals match the index.ts export names', () => {
    expect(CallableName.GET_SIGNAL_REVIEW_QUEUE).toBe('getSignalReviewQueue');
    expect(CallableName.OPEN_SIGNAL_REVIEW).toBe('openSignalReview');
    expect(CallableName.GENERATE_PAPER_SIGNAL_TRADES).toBe('generatePaperSignalTrades');
    expect(CallableName.DELETE_PAPER_TRADES).toBe('deletePaperTrades');
  });

  describe('getSignalTradeClaims$ (#2082)', () => {
    it('reads the trades anchor filtered to source=signal — unbounded by date', async () => {
      (getDocs as jest.Mock).mockResolvedValue({ docs: [] });
      await lastValueFrom(service.getSignalTradeClaims$());

      expect((query as jest.Mock).mock.calls[0][0]).toEqual({
        _coll: [expect.anything(), stPaperTradingItemsPath(StPaperTradingKind.TRADE)],
      });
      expect((where as jest.Mock).mock.calls.map((c) => c[0])).toEqual(['source']);
      expect((where as jest.Mock).mock.calls[0][2]).toBe(PaperTradeSource.SIGNAL);
    });

    it('maps docs to claims keyed on signalId — tradeId is the doc id', async () => {
      (getDocs as jest.Mock).mockResolvedValue({
        docs: [
          { id: 'sig_t-1', data: () => ({ signalId: 'AAPL_X_2026-12-22', status: 'OPEN' }) },
          { id: 'sig_t-2', data: () => ({ signalId: 'TSLA_Y_2026-12-19', status: 'CLOSED' }) },
        ],
      });
      const claims = await lastValueFrom(service.getSignalTradeClaims$());
      expect(claims).toEqual([
        { signalId: 'AAPL_X_2026-12-22', tradeId: 'sig_t-1', status: 'OPEN' },
        { signalId: 'TSLA_Y_2026-12-19', tradeId: 'sig_t-2', status: 'CLOSED' },
      ]);
    });

    it('drops docs without a signalId — manual-origin signal-source trades carry none', async () => {
      (getDocs as jest.Mock).mockResolvedValue({
        docs: [
          { id: 'sig_t-1', data: () => ({ status: 'OPEN' }) },
          { id: 'sig_t-2', data: () => ({ signalId: '', status: 'OPEN' }) },
        ],
      });
      const claims = await lastValueFrom(service.getSignalTradeClaims$());
      expect(claims).toEqual([]);
    });
  });
});
