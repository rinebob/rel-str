/**
 * Unit tests for tracked-symbols-proxy.ts — callPartnerAddTrackedSymbol
 * (#1778). Fetch-mocked at globalThis.fetch (iv-metrics-proxy.test.ts
 * precedent): the IAM generateIdToken call is stubbed by URL match; the SA
 * call captures its URL + headers + body. Pins: endpoint path, Bearer auth,
 * POST payload {symbol, source:'manual-add'}, response normalization
 * (rejected vs accepted), and PartnerHttpError on non-2xx.
 */

import assert from 'node:assert/strict';
import { describe, it, beforeEach, afterEach } from 'node:test';

import { callPartnerAddTrackedSymbol } from '../../functions/src/tracked-symbols-proxy.ts';
import { PartnerHttpError } from '../../functions/src/partner-infrastructure.ts';

const SA_BASE = 'https://us-central1-alpha-vantage-proxy-api.cloudfunctions.net';
const ADD_PATH = `${SA_BASE}/partnerAddTrackedSymbolV2`;

const jsonResp = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

describe('callPartnerAddTrackedSymbol', () => {
  let originalFetch: typeof globalThis.fetch;
  let fetchCalls: { url: string; options: RequestInit }[];

  beforeEach(() => {
    fetchCalls = [];
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  /** Stub IAM token mint + capture the SA call — saResp is a factory so a
   *  retried call gets a fresh (unconsumed) Response. */
  function stubFetch(saResp: Response | (() => Response)) {
    globalThis.fetch = async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      fetchCalls.push({ url, options: init ?? {} });
      if (url.includes('generateIdToken')) {
        return jsonResp({ token: 'stub-id-token' });
      }
      return typeof saResp === 'function' ? saResp() : saResp;
    };
  }

  it('rejects a blank symbol with PartnerHttpError 400 before any fetch', async () => {
    stubFetch(jsonResp({ ok: true }));
    await assert.rejects(
      callPartnerAddTrackedSymbol('   '),
      (e: unknown) => e instanceof PartnerHttpError && (e as PartnerHttpError).status === 400,
    );
    assert.equal(fetchCalls.length, 0);
  });

  it('POSTs {symbol, source:"manual-add"} with a Bearer token to the V2 path (#1839)', async () => {
    stubFetch(jsonResp({ ok: true, status: 'accepted' }));
    const res = await callPartnerAddTrackedSymbol('  zzzt ');
    assert.deepEqual(res, { status: 'accepted' });

    // Exactly two fetches — IAM token mint + the SA call (iv-metrics pin).
    assert.equal(fetchCalls.length, 2, JSON.stringify(fetchCalls.map((c) => c.url)));
    const saCall = fetchCalls.find((c) => c.url === ADD_PATH);
    assert.ok(saCall, `expected a call to ${ADD_PATH}, got ${JSON.stringify(fetchCalls.map((c) => c.url))}`);
    assert.equal(saCall.options.method, 'POST');
    const headers = saCall.options.headers as Record<string, string>;
    assert.equal(headers.Authorization, 'Bearer stub-id-token');
    assert.equal(headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(String(saCall.options.body)), {
      symbol: 'ZZZT',
      source: 'manual-add',
    });
  });

  it('normalizes status:"rejected" bodies to a rejected result with reason passthrough', async () => {
    stubFetch(jsonResp({ status: 'rejected', reason: 'delisted' }));
    const res = await callPartnerAddTrackedSymbol('DEAD');
    assert.deepEqual(res, { status: 'rejected', reason: 'delisted' });
  });

  it('normalizes ok:false bodies to a rejected result', async () => {
    stubFetch(jsonResp({ ok: false, reason: 'not-an-equity' }));
    const res = await callPartnerAddTrackedSymbol('EURUSD');
    assert.deepEqual(res, { status: 'rejected', reason: 'not-an-equity' });
  });

  it('treats a bare ok:true body as accepted', async () => {
    stubFetch(jsonResp({ ok: true }));
    const res = await callPartnerAddTrackedSymbol('ZZZT');
    assert.deepEqual(res, { status: 'accepted' });
  });

  it('treats status:"accepted" as accepted', async () => {
    stubFetch(jsonResp({ status: 'accepted' }));
    const res = await callPartnerAddTrackedSymbol('ZZZT');
    assert.deepEqual(res, { status: 'accepted' });
  });

  // Fail-closed: an unparseable-by-contract 2xx must NOT read as accepted —
  // a misreported accept silently strands the symbol while a misreported
  // reject still self-heals if a real enrollment publishes.
  it('normalizes an empty 2xx body to rejected (fail-closed)', async () => {
    stubFetch(jsonResp({}));
    const res = await callPartnerAddTrackedSymbol('ZZZT');
    assert.equal(res.status, 'rejected');
    assert.ok(res.reason?.startsWith('unrecognized response'));
  });

  it('normalizes an error-shaped 2xx body to rejected (fail-closed)', async () => {
    stubFetch(jsonResp({ status: 'failed', reason: 'unknown-symbol' }));
    const res = await callPartnerAddTrackedSymbol('ZZZT');
    assert.deepEqual(res, { status: 'rejected', reason: 'unknown-symbol' });
  });

  it('throws PartnerHttpError with status and partner code on non-2xx', async () => {
    stubFetch(new Response(JSON.stringify({ code: 'BAD_SYMBOL', message: 'nope' }), { status: 400 }));
    await assert.rejects(
      callPartnerAddTrackedSymbol('ZZZT'),
      (e: unknown) => {
        const err = e as PartnerHttpError;
        return e instanceof PartnerHttpError && err.status === 400 && err.partnerCode === 'BAD_SYMBOL';
      },
    );
  });
});
