/**
 * Unit tests for iv-metrics-proxy.ts — callPartnerIvMetrics + callPartnerIvRank
 * (#1748). Fetch-mocked at globalThis.fetch (spread-proxy.test.ts precedent):
 * the IAM generateIdToken call is stubbed by URL match; the SA call captures
 * its URL + headers. Local-validation failures must throw PartnerHttpError 400
 * before the token mint even runs — pinned by fetchCalls staying empty.
 */

import assert from 'node:assert/strict';
import { describe, it, beforeEach, afterEach } from 'node:test';

import {
  callPartnerIvMetrics,
  callPartnerIvRank,
} from '../../functions/src/iv-metrics-proxy.ts';
import { PartnerHttpError } from '../../functions/src/partner-infrastructure.ts';
import type {
  IvMetricsRequest,
  IvMetricsResponse,
  IvRankRequest,
  IvRankResponse,
} from '../../shared/iv-metrics-contracts.ts';

const SA_BASE = 'https://us-central1-alpha-vantage-proxy-api.cloudfunctions.net';
const METRICS_PATH = `${SA_BASE}/partnerIvMetricsV2`;
const RANK_PATH = `${SA_BASE}/partnerIvRankV2`;

const METRICS_REQUEST: IvMetricsRequest = {
  symbol: 'QQQ',
  from: '2026-10-01',
  to: '2026-11-01',
};

const METRICS_RESPONSE: IvMetricsResponse = {
  ok: true,
  symbol: 'QQQ',
  from: '2026-10-01',
  to: '2026-11-01',
  rows: [
    { date: '2026-10-30', iv30: 0.231, ivRank30: 41.2, ivN30: 147 },
    { date: '2026-10-31', iv30: 0.228, ivRank30: 39.8, ivN30: 148 },
  ],
  timestamp: '2026-11-25T21:30:00.000Z',
  processingTimeMs: 42,
};

// Contract-shaped rank row (discovery-doc example): asOfDate + all four
// required ivN{W} + updatedAt — not the metrics row's date/iv30 fields.
const RANK_RESPONSE: IvRankResponse = {
  ok: true,
  count: 1,
  rows: [
    {
      symbol: 'AAPL',
      asOfDate: '2026-11-25',
      ivRank360: 72.5,
      ivPct360: 88.1,
      ivN30: 147,
      ivN60: 143,
      ivN180: 138,
      ivN360: 147,
      updatedAt: '2026-11-25T21:00:00.000Z',
    },
  ],
  timestamp: '2026-11-25T21:30:00.000Z',
  processingTimeMs: 31,
};

describe('iv-metrics-proxy', () => {
  let originalFetch: typeof globalThis.fetch;
  let fetchCalls: { url: string; options: RequestInit }[];

  beforeEach(() => {
    fetchCalls = [];
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  function mockFetch(saResponse: Response) {
    return async (url: string | URL | Request, options?: RequestInit) => {
      const u = String(url);
      fetchCalls.push({ url: u, options: options ?? {} });
      if (u.includes('generateIdToken')) {
        return new Response(JSON.stringify({ token: 'mock-token' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return saResponse;
    };
  }

  function okJson(body: unknown): Response {
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  function saCall(): { url: string; options: RequestInit } {
    // Call 0 = IAM token mint, call 1 = SA endpoint.
    assert.equal(fetchCalls.length, 2, `expected 2 fetches, got ${fetchCalls.map(c => c.url)}`);
    return fetchCalls[1];
  }

  describe('callPartnerIvMetrics', () => {
    it('GETs {host}/partnerIvMetricsV2 with symbol/from/to params and Bearer auth', async () => {
      globalThis.fetch = mockFetch(okJson(METRICS_RESPONSE));

      const result = await callPartnerIvMetrics(METRICS_REQUEST);

      const call = saCall();
      const url = new URL(call.url);
      assert.equal(url.origin + url.pathname, METRICS_PATH);
      assert.equal(url.searchParams.get('symbol'), 'QQQ');
      assert.equal(url.searchParams.get('from'), '2026-10-01');
      assert.equal(url.searchParams.get('to'), '2026-11-01');
      assert.equal(url.searchParams.get('metrics'), null);
      assert.equal(
        (call.options.headers as Record<string, string>)['Authorization'],
        'Bearer mock-token',
      );
      assert.equal(call.options.method ?? 'GET', 'GET');
      assert.deepEqual(result, METRICS_RESPONSE);
    });

    it('joins the metrics whitelist to a single CSV param', async () => {
      globalThis.fetch = mockFetch(okJson(METRICS_RESPONSE));

      await callPartnerIvMetrics({
        ...METRICS_REQUEST,
        metrics: ['iv30', 'ivRank360', 'ivN360'],
      });

      const url = new URL(saCall().url);
      assert.equal(url.searchParams.get('metrics'), 'iv30,ivRank360,ivN360');
    });

    it('returns the response verbatim — absent keys stay absent', async () => {
      // A row with no rank fields must not gain synthesized zeros.
      const sparse: IvMetricsResponse = {
        ...METRICS_RESPONSE,
        rows: [{ date: '2026-10-30', iv30: 0.2 }],
      };
      globalThis.fetch = mockFetch(okJson(sparse));

      const result = await callPartnerIvMetrics(METRICS_REQUEST);

      assert.equal(result.rows[0].ivRank30, undefined);
      assert.equal('ivRank30' in result.rows[0], false);
    });

    it('uppercases a lowercase symbol like other partner callers', async () => {
      globalThis.fetch = mockFetch(okJson(METRICS_RESPONSE));

      await callPartnerIvMetrics({ ...METRICS_REQUEST, symbol: 'qqq' });

      assert.equal(new URL(saCall().url).searchParams.get('symbol'), 'QQQ');
    });

    const badMetricsRequests: [string, IvMetricsRequest][] = [
      ['blank symbol', { ...METRICS_REQUEST, symbol: '  ' }],
      ['malformed from', { ...METRICS_REQUEST, from: '10/01/2026' }],
      ['malformed to', { ...METRICS_REQUEST, to: '2026-1-1' }],
      ['impossible date — NaN parse', { ...METRICS_REQUEST, from: '2026-13-45' }],
      ['impossible date — rollover', { ...METRICS_REQUEST, from: '2026-02-30' }],
      ['inverted range', { ...METRICS_REQUEST, from: '2026-11-01', to: '2026-10-01' }],
      ['span over 10 years', { ...METRICS_REQUEST, from: '2010-01-01', to: '2026-11-01' }],
    ];

    for (const [label, req] of badMetricsRequests) {
      it(`rejects ${label} with PartnerHttpError 400 BAD_REQUEST before any fetch`, async () => {
        globalThis.fetch = mockFetch(okJson(METRICS_RESPONSE));

        await assert.rejects(
          callPartnerIvMetrics(req),
          (e: unknown) => e instanceof PartnerHttpError
            && e.status === 400 && e.partnerCode === 'BAD_REQUEST',
        );
        assert.equal(fetchCalls.length, 0);
      });
    }
  });

  describe('callPartnerIvRank', () => {
    it('GETs the bare endpoint when called with no params', async () => {
      globalThis.fetch = mockFetch(okJson(RANK_RESPONSE));

      const result = await callPartnerIvRank();

      const call = saCall();
      const url = new URL(call.url);
      assert.equal(url.origin + url.pathname, RANK_PATH);
      assert.equal([...url.searchParams.keys()].length, 0);
      assert.equal(
        (call.options.headers as Record<string, string>)['Authorization'],
        'Bearer mock-token',
      );
      assert.deepEqual(result, RANK_RESPONSE);
    });

    it('forwards sort/dir/minN only when supplied', async () => {
      globalThis.fetch = mockFetch(okJson(RANK_RESPONSE));

      await callPartnerIvRank({ sort: 'ivRank360', dir: 'desc', minN: 20 });

      const url = new URL(saCall().url);
      assert.equal(url.searchParams.get('sort'), 'ivRank360');
      assert.equal(url.searchParams.get('dir'), 'desc');
      assert.equal(url.searchParams.get('minN'), '20');
    });

    it('accepts ivN{W} sorts — contract-legal fields must not be locally rejected', async () => {
      // sort by data maturity + floor on the same window is a legitimate query.
      globalThis.fetch = mockFetch(okJson(RANK_RESPONSE));

      await callPartnerIvRank({ sort: 'ivN360', minN: 20 });

      const url = new URL(saCall().url);
      assert.equal(url.searchParams.get('sort'), 'ivN360');
      assert.equal(url.searchParams.get('minN'), '20');
    });

    it('omits absent params rather than defaulting them', async () => {
      globalThis.fetch = mockFetch(okJson(RANK_RESPONSE));

      await callPartnerIvRank({ minN: 5 });

      const url = new URL(saCall().url);
      assert.equal(url.searchParams.get('sort'), null);
      assert.equal(url.searchParams.get('dir'), null);
      assert.equal(url.searchParams.get('minN'), '5');
    });

    const badRankRequests: [string, IvRankRequest][] = [
      ['non-whitelist sort', { sort: 'symbol' as IvRankRequest['sort'] }],
      ['bad dir', { dir: 'sideways' as IvRankRequest['dir'] }],
      ['negative minN', { minN: -1 }],
      ['non-integer minN', { minN: 2.5 }],
    ];

    for (const [label, req] of badRankRequests) {
      it(`rejects ${label} with PartnerHttpError 400 BAD_REQUEST before any fetch`, async () => {
        globalThis.fetch = mockFetch(okJson(RANK_RESPONSE));

        await assert.rejects(
          callPartnerIvRank(req),
          (e: unknown) => e instanceof PartnerHttpError
            && e.status === 400 && e.partnerCode === 'BAD_REQUEST',
        );
        assert.equal(fetchCalls.length, 0);
      });
    }

    it('accepts a minN of 0 — non-negative floor', async () => {
      globalThis.fetch = mockFetch(okJson(RANK_RESPONSE));

      await callPartnerIvRank({ minN: 0 });

      assert.equal(new URL(saCall().url).searchParams.get('minN'), '0');
    });
  });

  describe('error propagation', () => {
    const errorCases: [string, number, string, string | undefined][] = [
      ['404 NOT_FOUND', 404, '{"code":"NOT_FOUND"}', 'NOT_FOUND'],
      ['400 OPTIONS_NOT_ENABLED', 400, '{"code":"OPTIONS_NOT_ENABLED"}', 'OPTIONS_NOT_ENABLED'],
      ['413 RESPONSE_TOO_LARGE', 413, '{"code":"RESPONSE_TOO_LARGE"}', 'RESPONSE_TOO_LARGE'],
      ['503 with non-JSON body', 503, 'upstream timeout', undefined],
    ];

    for (const [label, status, body, code] of errorCases) {
      it(`${label} → PartnerHttpError carrying status ${status} and code ${code ?? '∅'}`, async () => {
        // One static response per attempt is fine — fetchWithRetry retries
        // 5xx/429 but the mock answers every call identically.
        globalThis.fetch = mockFetch(new Response(body, { status }));

        const err = await callPartnerIvMetrics(METRICS_REQUEST).catch((e: unknown) => e);
        assert.ok(err instanceof PartnerHttpError, `expected PartnerHttpError, got ${err}`);
        assert.equal(err.status, status);
        assert.equal(err.partnerCode, code);
      });
    }

    it('callPartnerIvRank propagates non-2xx the same way', async () => {
      // The two error blocks are duplicated code — pin the rank half too.
      globalThis.fetch = mockFetch(new Response('{"code":"NOT_FOUND"}', { status: 404 }));

      const err = await callPartnerIvRank().catch((e: unknown) => e);
      assert.ok(err instanceof PartnerHttpError);
      assert.equal(err.status, 404);
      assert.equal(err.partnerCode, 'NOT_FOUND');
    });

    it('retries a retriable 503 through fetchWithRetry before throwing', async () => {
      // fetchWithRetry's own matrix lives in fetch-with-retry.test.ts — here we
      // pin only that the proxy goes through it (2 SA attempts on persistent 503).
      globalThis.fetch = mockFetch(new Response('still down', { status: 503 }));

      const err = await callPartnerIvMetrics(METRICS_REQUEST).catch((e: unknown) => e);
      assert.ok(err instanceof PartnerHttpError);
      const saAttempts = fetchCalls.filter(c => !c.url.includes('generateIdToken'));
      assert.equal(saAttempts.length, 3, 'fetchWithRetry default maxAttempts');
    });
  });
});
