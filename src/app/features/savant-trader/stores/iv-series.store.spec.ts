/// <reference types="jest" />
/**
 * IvSeriesStore — per-symbol one-shot `getIvMetrics` fetch, in-flight
 * dedupe, and session-lifetime caching (#1799, Thread #1785).
 *
 * The overlay consumes `seriesFor(symbol)`; `ensure(symbol)` is the only
 * trigger and is safe to call from any reactive gate — it no-ops when the
 * symbol is cached or already in flight, so toggles, re-toggles, and
 * range/interval churn never refetch.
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
import { provideZonelessChangeDetection } from '@angular/core';
import { of, Subject, throwError } from 'rxjs';

import { IvSeriesStore } from './iv-series.store';
import { IvMetricsService } from '../services/iv-metrics.service';
import { DsToastService } from '../../../shared/ds/ds-toast.service';
import type { IvMetricsResponse } from '@iv-metrics/contracts';

function metricsResponse(symbol: string, dates: string[]): IvMetricsResponse {
  return {
    ok: true,
    symbol,
    from: dates[0] ?? '',
    to: dates[dates.length - 1] ?? '',
    rows: dates.map((d, i) => ({ date: d, iv30: 0.2 + i * 0.01 })),
    timestamp: '2026-11-29T00:00:00.000Z',
    processingTimeMs: 5,
  };
}

let getIvMetrics: jest.Mock;
let toast: { open: jest.Mock };

function setup(): InstanceType<typeof IvSeriesStore> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: IvMetricsService, useValue: { getIvMetrics$: getIvMetrics } },
      { provide: DsToastService, useValue: toast },
    ],
  });
  return TestBed.inject(IvSeriesStore);
}

describe('IvSeriesStore', () => {
  beforeEach(() => {
    getIvMetrics = jest.fn().mockImplementation((symbol: string) =>
      of(metricsResponse(symbol, ['2026-11-25', '2026-11-26', '2026-11-27'])),
    );
    toast = { open: jest.fn() };
  });

  it('ensure(symbol) fetches the full range once and caches the rows', () => {
    const store = setup();
    store.ensure('QQQ');
    expect(getIvMetrics).toHaveBeenCalledTimes(1);
    const [sym, from, to, metrics] = getIvMetrics.mock.calls[0];
    expect(sym).toBe('QQQ');
    expect(from < to).toBe(true);
    expect(metrics).toEqual(['iv30']);
    expect(store.seriesFor('QQQ')).toHaveLength(3);
    expect(store.seriesFor('QQQ')![0].iv30).toBe(0.2);
  });

  it('one getIvMetrics call per symbol — re-ensure and sibling symbols dedupe independently', () => {
    const store = setup();
    store.ensure('QQQ');
    store.ensure('QQQ');
    store.ensure('QQQ');
    expect(getIvMetrics).toHaveBeenCalledTimes(1);
    store.ensure('SMCI');
    expect(getIvMetrics).toHaveBeenCalledTimes(2);
    expect(getIvMetrics.mock.calls[1][0]).toBe('SMCI');
  });

  it('dedupes while the fetch is still in flight', () => {
    const pending = new Subject<IvMetricsResponse>();
    getIvMetrics.mockReturnValue(pending.asObservable());
    const store = setup();
    store.ensure('QQQ');
    store.ensure('QQQ');
    expect(getIvMetrics).toHaveBeenCalledTimes(1);
    pending.next(metricsResponse('QQQ', ['2026-11-27']));
    store.ensure('QQQ');
    expect(getIvMetrics).toHaveBeenCalledTimes(1);
    expect(store.seriesFor('QQQ')).toHaveLength(1);
  });

  it('reports a callable failure — never a silent empty — and the next ensure retries', () => {
    getIvMetrics.mockReturnValueOnce(throwError(() => ({ code: 'unavailable' })));
    const store = setup();
    store.ensure('QQQ');
    expect(store.seriesFor('QQQ')).toBeUndefined();
    expect(store.statusFor('QQQ')).toBe('error');
    expect(toast.open).toHaveBeenCalled();
    store.ensure('QQQ');
    expect(getIvMetrics).toHaveBeenCalledTimes(2);
    expect(store.seriesFor('QQQ')).toHaveLength(3);
    expect(store.statusFor('QQQ')).toBe('ready');
  });

  it('seriesFor is undefined until the symbol resolves', () => {
    const pending = new Subject<IvMetricsResponse>();
    getIvMetrics.mockReturnValue(pending.asObservable());
    const store = setup();
    expect(store.seriesFor('QQQ')).toBeUndefined();
    store.ensure('QQQ');
    expect(store.statusFor('QQQ')).toBe('loading');
    expect(store.seriesFor('QQQ')).toBeUndefined();
  });
});
