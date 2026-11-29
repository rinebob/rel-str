/// <reference types="jest" />
/**
 * IvMetricsService — callable contract pins for the SA IV data
 * surface (#1797, Thread #1785).
 *
 * The wrappers are the only FE→BE seams for `getIvMetrics` /
 * `getIvRank`: callable names must match the deployed onCall exports,
 * request shapes must mirror `@iv-metrics/contracts`, and errors must
 * propagate — callers map failures to user-visible surfaces, never a
 * silent empty.
 */
jest.mock('@angular/fire/functions', () => ({
  Functions: class {},
  httpsCallable: jest.fn(),
}));

import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { httpsCallable, Functions } from '@angular/fire/functions';

import { IvMetricsService } from './iv-metrics.service';
import { CallableName } from '../../../core/common/constants';
import type {
  IvMetricsResponse,
  IvRankResponse,
} from '@iv-metrics/contracts';

const METRICS_RESPONSE: IvMetricsResponse = {
  ok: true,
  symbol: 'QQQ',
  from: '2026-09-01',
  to: '2026-11-28',
  rows: [
    { date: '2026-09-01', iv30: 0.21, iv30Method: 'interpolated', iv30Contracts: 14 },
    { date: '2026-09-02', iv30: 0.197 },
  ],
  timestamp: '2026-11-28T22:00:00Z',
  processingTimeMs: 12,
};

const RANK_RESPONSE: IvRankResponse = {
  ok: true,
  count: 2,
  rows: [
    {
      symbol: 'QQQ',
      asOfDate: '2026-11-28',
      ivRank360: 42,
      ivPct360: 38,
      ivN30: 30,
      ivN60: 60,
      ivN180: 180,
      ivN360: 247,
      updatedAt: '2026-11-28T22:00:00Z',
    },
    {
      symbol: 'AAPL',
      asOfDate: '2026-11-28',
      ivN30: 30,
      ivN60: 60,
      ivN180: 180,
      ivN360: 247,
      updatedAt: null,
    },
  ],
  timestamp: '2026-11-28T22:00:00Z',
  processingTimeMs: 8,
};

describe('IvMetricsService (#1797)', () => {
  let service: IvMetricsService;
  let callableImpl: jest.Mock;

  beforeEach(() => {
    callableImpl = jest.fn();
    (httpsCallable as jest.Mock).mockReturnValue(callableImpl);

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: Functions, useValue: {} },
      ],
    });
    service = TestBed.inject(IvMetricsService);
  });

  describe('getIvMetrics$', () => {
    it('invokes the getIvMetrics callable with the verbatim request shape', async () => {
      callableImpl.mockReturnValue(Promise.resolve({ data: METRICS_RESPONSE }));

      const res = await firstValueFrom(
        service.getIvMetrics$('QQQ', '2026-09-01', '2026-11-28'),
      );

      expect(httpsCallable).toHaveBeenCalledWith(
        expect.anything(),
        CallableName.GET_IV_METRICS,
      );
      expect(callableImpl).toHaveBeenCalledWith({
        symbol: 'QQQ',
        from: '2026-09-01',
        to: '2026-11-28',
      });
      expect(res).toEqual(METRICS_RESPONSE);
    });

    it('passes the metrics whitelist through when supplied', async () => {
      callableImpl.mockReturnValue(Promise.resolve({ data: METRICS_RESPONSE }));

      await firstValueFrom(
        service.getIvMetrics$('QQQ', '2026-09-01', '2026-11-28', [
          'iv30',
          'ivRank360',
        ]),
      );

      expect(callableImpl).toHaveBeenCalledWith({
        symbol: 'QQQ',
        from: '2026-09-01',
        to: '2026-11-28',
        metrics: ['iv30', 'ivRank360'],
      });
    });

    it('propagates callable errors — a failed fetch must surface, not empty silently', async () => {
      callableImpl.mockReturnValue(Promise.reject(new Error('unavailable')));

      await expect(
        firstValueFrom(service.getIvMetrics$('QQQ', '2026-09-01', '2026-11-28')),
      ).rejects.toThrow('unavailable');
    });
  });

  describe('getIvRank$', () => {
    it('invokes the getIvRank callable and returns the snapshot verbatim', async () => {
      callableImpl.mockReturnValue(Promise.resolve({ data: RANK_RESPONSE }));

      const res = await firstValueFrom(service.getIvRank$());

      expect(httpsCallable).toHaveBeenCalledWith(
        expect.anything(),
        CallableName.GET_IV_RANK,
      );
      expect(callableImpl).toHaveBeenCalledWith({});
      expect(res).toEqual(RANK_RESPONSE);
    });

    it('carries sort/dir/minN through verbatim — the callable validates, the wrapper passes', async () => {
      callableImpl.mockReturnValue(Promise.resolve({ data: RANK_RESPONSE }));

      await firstValueFrom(
        service.getIvRank$({ sort: 'ivRank360', dir: 'desc', minN: 30 }),
      );

      expect(callableImpl).toHaveBeenCalledWith({
        sort: 'ivRank360',
        dir: 'desc',
        minN: 30,
      });
    });

    it('omits unset params rather than sending undefined keys', async () => {
      callableImpl.mockReturnValue(Promise.resolve({ data: RANK_RESPONSE }));

      await firstValueFrom(service.getIvRank$({ sort: 'ivRank360' }));

      expect(callableImpl).toHaveBeenCalledWith({ sort: 'ivRank360' });
    });

    it('passes minN: 0 through — a valid bound, not an omitted key', async () => {
      callableImpl.mockReturnValue(Promise.resolve({ data: RANK_RESPONSE }));

      await firstValueFrom(service.getIvRank$({ minN: 0 }));

      expect(callableImpl).toHaveBeenCalledWith({ minN: 0 });
    });

    it('propagates callable errors', async () => {
      callableImpl.mockReturnValue(Promise.reject(new Error('deadline')));

      await expect(firstValueFrom(service.getIvRank$())).rejects.toThrow(
        'deadline',
      );
    });
  });
});
