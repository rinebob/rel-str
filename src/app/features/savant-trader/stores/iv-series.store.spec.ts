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
import { RobinhoodMcpClient } from '../../../core/robinhood-mcp/robinhood-mcp-client.service';
import { DsToastService } from '../../../shared/ds/ds-toast.service';
import type { EarningsResult } from '../../../core/robinhood-mcp/types/robinhood-mcp.types';
import type { IvMetricsResponse } from '@iv-metrics/contracts';

function earnRow(symbol: string): EarningsResult {
  return {
    symbol,
    year: 2025,
    quarter: 4,
    eps: { estimate: 1, actual: 1 },
    report: { date: '2026-01-28', timing: 'pm', verified: true },
  };
}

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
let getEarningsResults: jest.Mock;
let toast: { open: jest.Mock };

function setup(): InstanceType<typeof IvSeriesStore> {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: IvMetricsService, useValue: { getIvMetrics$: getIvMetrics } },
      { provide: RobinhoodMcpClient, useValue: { getEarningsResults } },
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
    getEarningsResults = jest.fn().mockImplementation((symbol: string) =>
      Promise.resolve([earnRow(symbol)]),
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

// =============================================================================
// Earnings leg (#1800) — `ensureEarnings` fires one `getEarningsResults` per
// symbol per session (same dedupe/OPT_IN contract as `ensure`); `earningsFor`
// is the read surface. The client returns a Promise — the store subscribes via
// `from()`, so resolution is a macrotask away; specs flush with setTimeout(0).
// =============================================================================

describe('IvSeriesStore — earnings leg (#1800)', () => {
  const flush = () => new Promise<void>((r) => setTimeout(r, 0));
  beforeEach(() => {
    getEarningsResults = jest.fn().mockImplementation((symbol: string) =>
      Promise.resolve([earnRow(symbol)]),
    );
    toast = { open: jest.fn() };
  });

  it('ensureEarnings(symbol) fetches once and caches the rows', async () => {
    const store = setup();
    store.ensureEarnings('QQQ');
    await flush();
    expect(getEarningsResults).toHaveBeenCalledTimes(1);
    expect(getEarningsResults).toHaveBeenCalledWith('QQQ');
    expect(store.earningsFor('QQQ')).toHaveLength(1);
    expect(store.earningsFor('QQQ')![0].report.date).toBe('2026-01-28');
  });

  it('one call per symbol — re-ensure and sibling symbols dedupe independently', async () => {
    const store = setup();
    store.ensureEarnings('QQQ');
    store.ensureEarnings('QQQ');
    await flush();
    store.ensureEarnings('QQQ');
    expect(getEarningsResults).toHaveBeenCalledTimes(1);
    store.ensureEarnings('SMCI');
    await flush();
    expect(getEarningsResults).toHaveBeenCalledTimes(2);
    expect(getEarningsResults.mock.calls[1][0]).toBe('SMCI');
  });

  it('dedupes while the fetch is still in flight', async () => {
    let resolveIt!: (v: EarningsResult[]) => void;
    getEarningsResults.mockReturnValueOnce(
      new Promise<EarningsResult[]>((r) => (resolveIt = r)),
    );
    const store = setup();
    store.ensureEarnings('QQQ');
    store.ensureEarnings('QQQ');
    expect(getEarningsResults).toHaveBeenCalledTimes(1);
    resolveIt([]);
    await flush();
    store.ensureEarnings('QQQ');
    expect(getEarningsResults).toHaveBeenCalledTimes(1);
  });

  it('a rejection reports via toast — never a silent empty — and the next ensure retries', async () => {
    getEarningsResults.mockRejectedValueOnce(new Error('mcp down'));
    const store = setup();
    store.ensureEarnings('QQQ');
    await flush();
    expect(store.earningsFor('QQQ')).toBeUndefined();
    expect(store.earningsStatusFor('QQQ')).toBe('error');
    expect(toast.open).toHaveBeenCalled();
    store.ensureEarnings('QQQ');
    await flush();
    expect(getEarningsResults).toHaveBeenCalledTimes(2);
    expect(store.earningsFor('QQQ')).toHaveLength(1);
    expect(store.earningsStatusFor('QQQ')).toBe('ready');
  });

  it('earningsFor is undefined until the symbol resolves', () => {
    const store = setup();
    expect(store.earningsFor('QQQ')).toBeUndefined();
    store.ensureEarnings('QQQ');
    expect(store.earningsStatusFor('QQQ')).toBe('loading');
    expect(store.earningsFor('QQQ')).toBeUndefined();
  });
});
