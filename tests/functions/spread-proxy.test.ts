/**
 * Unit tests for spread-proxy.ts — callPartnerSpreadTimeSeriesBatch.
 */

import assert from 'node:assert/strict';
import { describe, it, beforeEach, afterEach } from 'node:test';

import { callPartnerSpreadTimeSeriesBatch } from '../../functions/src/spread-proxy.ts';
import { SpreadType, DebitOrCredit, SpreadErrorCode } from '../../shared/spread-contracts.ts';
import type { SpreadBatchRequest, SpreadBatchResponse } from '../../shared/spread-contracts.ts';
import { OptionType } from '../../shared/options-common.ts';

const TEST_REQUEST: SpreadBatchRequest = {
  spreads: [
    {
      spreadType: SpreadType.VERTICAL,
      symbol: 'QQQ',
      legs: [
        { optionType: OptionType.CALL, strike: 710, expiration: '2026-10-16', direction: 'long' },
        { optionType: OptionType.CALL, strike: 720, expiration: '2026-10-16', direction: 'short' },
      ],
      entryDate: '2026-06-01',
    },
    {
      spreadType: SpreadType.STRADDLE,
      symbol: 'SPY',
      legs: [
        { optionType: OptionType.CALL, strike: 600, expiration: '2026-06-19', direction: 'long' },
        { optionType: OptionType.PUT, strike: 600, expiration: '2026-06-19', direction: 'long' },
      ],
    },
  ],
  startDate: '2026-06-01',
  endDate: '2026-10-16',
};

const TEST_RESPONSE: SpreadBatchResponse = {
  ok: true,
  total: 2,
  succeeded: 1,
  failed: 1,
  results: [
    {
      ok: true,
      index: 0,
      spreadType: SpreadType.VERTICAL,
      symbol: 'QQQ',
      debitOrCredit: DebitOrCredit.DEBIT,
      ohlcMethod: 'interpolated',
      ohlcDisclaimer: 'OHLC values are BSM-interpolated, not observed.',
      contractLength: '137',
      startDate: '2026-06-01',
      endDate: '2026-10-16',
      gaps: [],
      series: [{ date: '2026-06-01', mark: '2.50', delta: '0.10', gamma: '0.01', theta: '-0.02', vega: '0.05', rho: '0.001' }],
    },
    {
      ok: false,
      index: 1,
      error: 'spreadType not recognized',
      code: SpreadErrorCode.BAD_REQUEST,
    },
  ],
};

describe('callPartnerSpreadTimeSeriesBatch', () => {
  let originalFetch: typeof globalThis.fetch;
  let fetchCalls: { url: string; options: RequestInit }[];

  beforeEach(() => {
    fetchCalls = [];
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  // Mock that returns a token for IAM calls and the test response for spread API calls
  function mockFetch(spreadResponse: Response) {
    return async (url: string | URL | Request, options?: RequestInit) => {
      const u = String(url);
      fetchCalls.push({ url: u, options: options ?? {} });
      // IAM token generation call
      if (u.includes('generateIdToken')) {
        return new Response(JSON.stringify({ token: 'mock-token' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      // Spread API call
      return spreadResponse;
    };
  }

  it('POSTs to the partnerSpreadTimeSeriesBatch endpoint with auth headers', async () => {
    globalThis.fetch = mockFetch(new Response(JSON.stringify(TEST_RESPONSE), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));

    const result = await callPartnerSpreadTimeSeriesBatch(TEST_REQUEST);
    // First call = IAM token, second call = spread API
    assert.equal(fetchCalls.length, 2);
    const spreadCall = fetchCalls[1];
    assert.match(spreadCall.url, /partnerSpreadTimeSeriesBatch$/);
    assert.equal(spreadCall.options.method, 'POST');
    assert.deepEqual(spreadCall.options.headers, {
      Authorization: 'Bearer mock-token',
      'Content-Type': 'application/json',
    });
    assert.equal(result.total, 2);
    assert.equal(result.results.length, 2);
  });

  it('sends the batch body verbatim — spreads array + optional dates, null optionals stripped', async () => {
    globalThis.fetch = mockFetch(new Response(JSON.stringify(TEST_RESPONSE), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));

    const withNulls = {
      ...TEST_REQUEST,
      startDate: '2026-06-01',
      endDate: null,
    } as unknown as SpreadBatchRequest;
    await callPartnerSpreadTimeSeriesBatch(withNulls);

    const body = JSON.parse(fetchCalls[1].options.body as string);
    assert.equal(body.spreads.length, 2);
    assert.equal(body.spreads[0].symbol, 'QQQ');
    assert.equal(body.spreads[1].spreadType, 'straddle');
    assert.equal(body.startDate, '2026-06-01');
    assert.equal('endDate' in body, false);
  });

  it('throws PartnerHttpError on non-OK response from SA', async () => {
    globalThis.fetch = mockFetch(new Response('Bad Request', { status: 400 }));

    await assert.rejects(
      () => callPartnerSpreadTimeSeriesBatch(TEST_REQUEST),
      (err: Error & { status?: number }) => {
        assert.equal(err.name, 'PartnerHttpError');
        assert.equal(err.status, 400);
        return true;
      },
    );
  });

  it('returns the parsed batch response verbatim — mixed per-item results preserved', async () => {
    globalThis.fetch = mockFetch(new Response(JSON.stringify(TEST_RESPONSE), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));

    const result = await callPartnerSpreadTimeSeriesBatch(TEST_REQUEST);
    assert.equal(result.succeeded, 1);
    assert.equal(result.failed, 1);
    const [win, loss] = result.results;
    assert.equal(win.ok, true);
    assert.equal(loss.ok, false);
    if (win.ok) {
      assert.equal(win.spreadType, SpreadType.VERTICAL);
      assert.equal(win.debitOrCredit, DebitOrCredit.DEBIT);
      assert.equal(win.series[0].mark, '2.50');
    }
    if (!loss.ok) {
      assert.equal(loss.code, SpreadErrorCode.BAD_REQUEST);
    }
  });
});
