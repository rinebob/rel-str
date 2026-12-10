/**
 * @topic #1852 — Interpolated OHLC Options (task #1887)
 *
 * Handler-level specs for the getSpreadTimeSeriesBatch callable. The
 * partner-facing proxy caller is stubbed through injected deps — these
 * pin the callable-layer contract: validation throws
 * HttpsError('invalid-argument') BEFORE any proxy call (non-empty array,
 * ≤200 ceiling, per-member shape incl. named spreadType and ≥2 legs),
 * the request is forwarded verbatim, the response returns verbatim
 * (mixed per-item ok/failure results untouched), and PartnerHttpError
 * surfaces as the mapped callable code via partnerHttpErrorToCallableCode.
 *
 * Mirrors tests/functions/iv-metrics-callables.test.ts.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { PartnerHttpError } from '../../functions/src/partner-infrastructure';
import {
  handleGetSpreadTimeSeriesBatch,
  type SpreadCallablesDeps,
} from '../../functions/src/spread.callables';
import { SpreadType, DebitOrCredit, SpreadErrorCode } from '../../shared/spread-contracts';
import { OptionType } from '../../shared/options-common';
import type { SpreadBatchRequest, SpreadBatchResponse } from '../../shared/spread-contracts';

const req = (data: unknown) => ({ data });

const VERTICAL_LEG_QQQ = {
  spreadType: SpreadType.VERTICAL,
  symbol: 'QQQ',
  legs: [
    { optionType: OptionType.CALL, strike: 710, expiration: '2026-10-16', direction: 'long' },
    { optionType: OptionType.CALL, strike: 720, expiration: '2026-10-16', direction: 'short' },
  ],
  entryDate: '2026-06-01',
};

const STRADDLE_SPY = {
  spreadType: SpreadType.STRADDLE,
  symbol: 'SPY',
  legs: [
    { optionType: OptionType.CALL, strike: 600, expiration: '2026-06-19', direction: 'long' },
    { optionType: OptionType.PUT, strike: 600, expiration: '2026-06-19', direction: 'long' },
  ],
};

const BATCH_OK: SpreadBatchResponse = {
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

function okDeps(): SpreadCallablesDeps & { calls: SpreadBatchRequest[] } {
  const calls: SpreadBatchRequest[] = [];
  return {
    calls,
    callSpreadBatch: async (r) => { calls.push(r); return BATCH_OK; },
  };
}

function failingDeps(err: unknown): SpreadCallablesDeps {
  return { callSpreadBatch: async () => { throw err; } };
}

async function codeOf(p: Promise<unknown>): Promise<string | undefined> {
  try {
    await p;
    return undefined;
  } catch (e) {
    return (e as { code?: string }).code;
  }
}

const spreadsOf = (n: number) => Array.from({ length: n }, () => ({ ...VERTICAL_LEG_QQQ }));

describe('handleGetSpreadTimeSeriesBatch — validation', () => {
  const cases: Array<[string, unknown]> = [
    ['missing spreads', {}],
    ['spreads not an array', { spreads: 'QQQ' }],
    ['spreads empty', { spreads: [] }],
    ['201 spreads (over ceiling)', { spreads: spreadsOf(201) }],
    ['data not an object', null],
    ['data is a string', 'QQQ'],
    ['data is an array', [VERTICAL_LEG_QQQ]],
    ['member missing spreadType', { spreads: [{ symbol: 'QQQ', legs: VERTICAL_LEG_QQQ.legs }] }],
    ['member unknown spreadType', { spreads: [{ ...VERTICAL_LEG_QQQ, spreadType: 'condor' }] }],
    ['member deprecated custom type', { spreads: [{ ...VERTICAL_LEG_QQQ, spreadType: 'custom' }] }],
    ['member missing symbol', { spreads: [{ spreadType: 'vertical', legs: VERTICAL_LEG_QQQ.legs }] }],
    ['member blank symbol', { spreads: [{ ...VERTICAL_LEG_QQQ, symbol: '  ' }] }],
    ['member missing legs', { spreads: [{ spreadType: 'vertical', symbol: 'QQQ' }] }],
    ['member legs < 2', { spreads: [{ ...VERTICAL_LEG_QQQ, legs: [VERTICAL_LEG_QQQ.legs[0]] }] }],
    ['member legs not array', { spreads: [{ ...VERTICAL_LEG_QQQ, legs: 'x' }] }],
    ['leg missing direction', { spreads: [{ ...VERTICAL_LEG_QQQ, legs: [{ optionType: 'C', strike: 710, expiration: '2026-10-16' }, VERTICAL_LEG_QQQ.legs[1]] }] }],
    ['leg bad direction', { spreads: [{ ...VERTICAL_LEG_QQQ, legs: [{ ...VERTICAL_LEG_QQQ.legs[0], direction: 'buy' }, VERTICAL_LEG_QQQ.legs[1]] }] }],
    ['leg bad optionType', { spreads: [{ ...VERTICAL_LEG_QQQ, legs: [{ ...VERTICAL_LEG_QQQ.legs[0], optionType: 'X' }, VERTICAL_LEG_QQQ.legs[1]] }] }],
    ['leg non-number strike', { spreads: [{ ...VERTICAL_LEG_QQQ, legs: [{ ...VERTICAL_LEG_QQQ.legs[0], strike: '710' }, VERTICAL_LEG_QQQ.legs[1]] }] }],
    ['leg missing expiration', { spreads: [{ ...VERTICAL_LEG_QQQ, legs: [{ optionType: 'C', strike: 710, direction: 'long' }, VERTICAL_LEG_QQQ.legs[1]] }] }],
    ['startDate bad shape', { spreads: [VERTICAL_LEG_QQQ], startDate: '06/01/2026' }],
    ['endDate bad shape', { spreads: [VERTICAL_LEG_QQQ], endDate: 'Oct 16' }],
  ];
  for (const [name, data] of cases) {
    it(`rejects ${name} with invalid-argument before any proxy call`, async () => {
      const deps = okDeps();
      const code = await codeOf(handleGetSpreadTimeSeriesBatch(req(data), deps));
      assert.equal(code, 'invalid-argument', `expected invalid-argument for ${name}`);
      assert.equal(deps.calls.length, 0);
    });
  }

  it('accepts exactly 200 spreads (boundary)', async () => {
    const deps = okDeps();
    const out = await handleGetSpreadTimeSeriesBatch(req({ spreads: spreadsOf(200) }), deps);
    assert.equal(deps.calls.length, 1);
    assert.equal(deps.calls[0].spreads.length, 200);
    assert.deepEqual(out, BATCH_OK);
  });
});

describe('handleGetSpreadTimeSeriesBatch — forwarding + result mapping', () => {
  it('forwards the request verbatim — spreads + optional dates untouched', async () => {
    const deps = okDeps();
    const body = { spreads: [VERTICAL_LEG_QQQ, STRADDLE_SPY], startDate: '2026-06-01', endDate: '2026-10-16' };
    await handleGetSpreadTimeSeriesBatch(req(body), deps);
    assert.deepEqual(deps.calls[0], body);
  });

  it('returns the response verbatim — mixed ok/failure results untouched, no reordering', async () => {
    const out = await handleGetSpreadTimeSeriesBatch(req({ spreads: [VERTICAL_LEG_QQQ, STRADDLE_SPY] }), okDeps());
    assert.deepEqual(out, BATCH_OK);
  });

  it('maps PartnerHttpError to the upstream callable code with status + partnerCode suffix', async () => {
    let caught: (Error & { code?: string }) | undefined;
    try {
      await handleGetSpreadTimeSeriesBatch(
        req({ spreads: [VERTICAL_LEG_QQQ] }),
        failingDeps(new PartnerHttpError('boom', 502, 'INTERNAL_ERROR')),
      );
    } catch (e) {
      caught = e as Error & { code?: string };
    }
    assert.equal(caught?.code, 'unavailable');
    assert.match(String(caught?.message), /partner 502 code=INTERNAL_ERROR: boom/);
  });

  it('maps non-partner errors to internal', async () => {
    const code = await codeOf(
      handleGetSpreadTimeSeriesBatch(req({ spreads: [VERTICAL_LEG_QQQ] }), failingDeps(new Error('disk full'))),
    );
    assert.equal(code, 'internal');
  });
});
