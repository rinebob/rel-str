/**
 * @topic #1737 — SA IV Data (task #1749)
 *
 * Handler-level specs for the getIvMetrics/getIvRank callables. The
 * partner-facing proxy callers are stubbed through the injected deps —
 * these pin the callable-layer contract: validation throws
 * HttpsError('invalid-argument') BEFORE any proxy call, good params are
 * forwarded normalized (symbol trimmed + uppercased), the response is
 * returned verbatim, and PartnerHttpError surfaces as the mapped
 * callable code via partnerHttpErrorToCallableCode.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

import { PartnerHttpError } from '../../functions/src/partner-infrastructure';

// firebase-functions lives under functions/node_modules — anchor resolution there.
const fnRequire = createRequire(new URL('../../functions/package.json', import.meta.url));
const { HttpsError } = fnRequire('firebase-functions/v2/https') as {
  HttpsError: new (code: string, message: string) => Error;
};
import {
  handleGetIvMetrics,
  handleGetIvRank,
  type IvMetricsCallablesDeps,
} from '../../functions/src/iv-metrics.callables';
import type { IvMetricsResponse, IvRankResponse } from '../../shared/iv-metrics-contracts';

const req = (data: unknown) => ({ data });

const IV_METRICS_OK: IvMetricsResponse = {
  ok: true,
  symbol: 'AAPL',
  from: '2026-10-01',
  to: '2026-10-31',
  metrics: ['iv30'],
  rows: [
    { date: '2026-10-01', iv30: 0.28, ivRank360: 0.42, ivN360: 147 },
  ],
  timestamp: '2026-11-01T00:00:00Z',
  processingTimeMs: 12,
};

const IV_RANK_OK: IvRankResponse = {
  ok: true,
  count: 1,
  sort: 'ivRank360',
  dir: 'desc',
  minN: 20,
  rows: [
    {
      symbol: 'QQQ',
      asOfDate: '2026-10-31',
      ivRank30: 0.5, ivRank60: 0.6, ivRank180: 0.7, ivRank360: 0.8,
      ivPct30: 0.4, ivPct60: 0.5, ivPct180: 0.6, ivPct360: 0.7,
      ivN30: 21, ivN60: 42, ivN180: 120, ivN360: 147,
      updatedAt: '2026-10-31T20:00:00Z',
    },
  ],
  timestamp: '2026-11-01T00:00:00Z',
  processingTimeMs: 9,
};

/** Deps that record forwarded params and return canned responses. */
function okDeps(): IvMetricsCallablesDeps & {
  metricsCalls: unknown[];
  rankCalls: unknown[];
} {
  const metricsCalls: unknown[] = [];
  const rankCalls: unknown[] = [];
  return {
    metricsCalls,
    rankCalls,
    callIvMetrics: async (p) => { metricsCalls.push(p); return IV_METRICS_OK; },
    callIvRank: async (p) => { rankCalls.push(p); return IV_RANK_OK; },
  };
}

function failingDeps(err: unknown): IvMetricsCallablesDeps {
  return {
    callIvMetrics: async () => { throw err; },
    callIvRank: async () => { throw err; },
  };
}

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
    return undefined;
  } catch (e) {
    return (e as { code?: string }).code;
  }
}

describe('handleGetIvMetrics — validation', () => {
  const cases: Array<[string, unknown]> = [
    ['missing symbol', { from: '2026-10-01', to: '2026-10-31' }],
    ['blank symbol', { symbol: '   ', from: '2026-10-01', to: '2026-10-31' }],
    ['non-string symbol', { symbol: ['AAPL'], from: '2026-10-01', to: '2026-10-31' }],
    ['falsy non-string symbol', { symbol: 0, from: '2026-10-01', to: '2026-10-31' }],
    ['non-ticker symbol', { symbol: 'AAPL!', from: '2026-10-01', to: '2026-10-31' }],
    ['missing from', { symbol: 'AAPL', to: '2026-10-31' }],
    ['bad from shape', { symbol: 'AAPL', from: '10/01/2026', to: '2026-10-31' }],
    ['bad to shape', { symbol: 'AAPL', from: '2026-10-01', to: 'Oct 31' }],
    ['impossible date', { symbol: 'AAPL', from: '2026-02-30', to: '2026-10-31' }],
    ['inverted range', { symbol: 'AAPL', from: '2026-10-31', to: '2026-10-01' }],
    ['span over 10 years', { symbol: 'AAPL', from: '2000-01-01', to: '2026-10-31' }],
    ['metrics not an array', { symbol: 'AAPL', from: '2026-10-01', to: '2026-10-31', metrics: 'iv30' }],
    ['metrics null', { symbol: 'AAPL', from: '2026-10-01', to: '2026-10-31', metrics: null }],
    ['metrics nested array', { symbol: 'AAPL', from: '2026-10-01', to: '2026-10-31', metrics: [['iv30']] }],
    ['metrics unknown member', { symbol: 'AAPL', from: '2026-10-01', to: '2026-10-31', metrics: ['iv30', 'bogus'] }],
    ['data not an object', null],
    ['data is a string', 'AAPL'],
    ['data is an array', [{ symbol: 'AAPL' }]],
  ];
  for (const [name, data] of cases) {
    it(`rejects ${name} with invalid-argument before any proxy call`, async () => {
      const deps = okDeps();
      const code = await codeOf(handleGetIvMetrics(req(data), deps));
      assert.equal(code, 'invalid-argument', `expected invalid-argument for ${name}`);
      assert.equal(deps.metricsCalls.length, 0);
    });
  }

  it('forwards normalized params verbatim — symbol trimmed+uppercased, metrics untouched', async () => {
    const deps = okDeps();
    const out = await handleGetIvMetrics(
      req({ symbol: ' aapl ', from: '2026-10-01', to: '2026-10-31', metrics: ['iv30', 'ivRank360', 'ivN360'] }),
      deps,
    );
    assert.deepEqual(deps.metricsCalls[0], {
      symbol: 'AAPL',
      from: '2026-10-01',
      to: '2026-10-31',
      metrics: ['iv30', 'ivRank360', 'ivN360'],
    });
    assert.deepEqual(out, IV_METRICS_OK);
  });

  it('omitted metrics forwards undefined — the proxy omits the param', async () => {
    const deps = okDeps();
    await handleGetIvMetrics(req({ symbol: 'AAPL', from: '2026-10-01', to: '2026-10-31' }), deps);
    assert.equal((deps.metricsCalls[0] as { metrics?: unknown }).metrics, undefined);
  });

  it('empty metrics array forwards as-is — the proxy treats it as omitted', async () => {
    const deps = okDeps();
    await handleGetIvMetrics(
      req({ symbol: 'AAPL', from: '2026-10-01', to: '2026-10-31', metrics: [] }),
      deps,
    );
    assert.deepEqual((deps.metricsCalls[0] as { metrics?: unknown }).metrics, []);
  });

  it('a same-day from/to is a legal single-bar request', async () => {
    const deps = okDeps();
    await handleGetIvMetrics(req({ symbol: 'AAPL', from: '2026-10-31', to: '2026-10-31' }), deps);
    assert.equal(deps.metricsCalls.length, 1);
  });
});

describe('handleGetIvRank — validation', () => {
  const cases: Array<[string, unknown]> = [
    ['sort outside whitelist', { sort: 'marketCap' }],
    ['sort wrong window', { sort: 'ivRank90' }],
    ['non-string sort', { sort: ['ivRank360'] }],
    ['dir outside asc|desc', { dir: 'up' }],
    ['non-string dir', { dir: ['asc'] }],
    ['minN negative', { minN: -1 }],
    ['minN non-integer', { minN: 1.5 }],
    ['minN not a number', { minN: '20' }],
    ['data is an array', [{ sort: 'ivRank360' }]],
    ['data is a scalar', 42],
  ];
  for (const [name, data] of cases) {
    it(`rejects ${name} with invalid-argument before any proxy call`, async () => {
      const deps = okDeps();
      const code = await codeOf(handleGetIvRank(req(data), deps));
      assert.equal(code, 'invalid-argument', `expected invalid-argument for ${name}`);
      assert.equal(deps.rankCalls.length, 0);
    });
  }

  it('empty data forwards {} — SA defaults apply', async () => {
    const deps = okDeps();
    const out = await handleGetIvRank(req({}), deps);
    assert.deepEqual(deps.rankCalls[0], {});
    assert.deepEqual(out, IV_RANK_OK);
  });

  it('forwards sort/dir/minN; minN 0 honored', async () => {
    const deps = okDeps();
    await handleGetIvRank(req({ sort: 'ivRank360', dir: 'desc', minN: 0 }), deps);
    assert.deepEqual(deps.rankCalls[0], { sort: 'ivRank360', dir: 'desc', minN: 0 });
  });

  it('every windowed sort field is accepted', async () => {
    const deps = okDeps();
    for (const sort of ['ivRank30', 'ivPct60', 'ivN180', 'ivN360']) {
      await handleGetIvRank(req({ sort }), deps);
    }
    assert.equal(deps.rankCalls.length, 4);
  });
});

describe('error mapping — partnerHttpErrorToCallableCode', () => {
  const cases: Array<[string, PartnerHttpError, string]> = [
    ['OPTIONS_NOT_ENABLED → failed-precondition', new PartnerHttpError('x', 403, 'OPTIONS_NOT_ENABLED'), 'failed-precondition'],
    ['404 → not-found', new PartnerHttpError('x', 404, 'NOT_FOUND'), 'not-found'],
    ['429 → resource-exhausted', new PartnerHttpError('x', 429), 'resource-exhausted'],
    ['503 → unavailable', new PartnerHttpError('x', 503), 'unavailable'],
    ['400 upstream → invalid-argument', new PartnerHttpError('x', 400, 'BAD_REQUEST'), 'invalid-argument'],
  ];
  for (const [name, err, want] of cases) {
    it(`getIvMetrics: ${name}`, async () => {
      const code = await codeOf(
        handleGetIvMetrics(req({ symbol: 'AAPL', from: '2026-10-01', to: '2026-10-31' }), failingDeps(err)),
      );
      assert.equal(code, want);
    });
    it(`getIvRank: ${name}`, async () => {
      const code = await codeOf(handleGetIvRank(req({}), failingDeps(err)));
      assert.equal(code, want);
    });
  }

  it('non-partner errors map to internal', async () => {
    const code = await codeOf(handleGetIvRank(req({}), failingDeps(new Error('boom'))));
    assert.equal(code, 'internal');
  });

  it('a dep-thrown HttpsError passes through untouched', async () => {
    const httpsErr = new HttpsError('unavailable', 'pre-mapped');
    const code = await codeOf(handleGetIvRank(req({}), failingDeps(httpsErr)));
    assert.equal(code, 'unavailable');
  });
});
