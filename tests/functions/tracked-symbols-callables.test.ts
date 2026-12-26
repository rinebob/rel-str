/**
 * @topic #465 — Watchlist management, Thread #1345 Add to Tracked (task #1778)
 *
 * Handler-level specs for the promoteToTracked callable. The SA transport
 * caller and the st-symbols doc read/write are stubbed through injected deps
 * — these pin the callable-layer contract: validation throws
 * HttpsError('invalid-argument') BEFORE any doc read or partner call, the
 * dedupe matrix short-circuits tracked/pending symbols without an SA call,
 * the pending record is written before the SA call (durable audit seam), a
 * synchronous SA reject flips the doc to rejected and returns the reason,
 * and transport failures propagate as mapped callable codes with the doc
 * left pending for a later retry.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { PartnerHttpError } from '../../functions/src/partner-infrastructure';
import { StSymbolSource, type StSymbol } from '../../functions/src/common/st-collections';
import type { PartnerAddTrackedSymbolResult } from '../../functions/src/tracked-symbols-proxy';

import {
  handlePromoteToTracked,
  type PromoteToTrackedDeps,
  type StSymbolPatch,
} from '../../functions/src/tracked-symbols.callables';

const req = (data: unknown) => ({ data, auth: { uid: 'u1' } });
const reqNoAuth = (data: unknown) => ({ data });

interface DocWrite {
  symbol: string;
  patch: StSymbolPatch;
}

/** Deps that record doc reads/writes and SA calls, seeded from a doc map. */
function depsFor(
  docs: Record<string, StSymbol>,
  result: PartnerAddTrackedSymbolResult = { status: 'accepted' },
): PromoteToTrackedDeps & { saCalls: string[]; writes: DocWrite[] } {
  const saCalls: string[] = [];
  const writes: DocWrite[] = [];
  return {
    saCalls,
    writes,
    readSymbol: async (symbol) => docs[symbol],
    writeSymbol: async (symbol, patch) => { writes.push({ symbol, patch }); },
    callAddTrackedSymbol: async (symbol) => { saCalls.push(symbol); return result; },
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

describe('handlePromoteToTracked — auth', () => {
  it('rejects an unauthenticated request before any doc read or SA call', async () => {
    const deps = depsFor({});
    const code = await codeOf(handlePromoteToTracked(reqNoAuth({ symbol: 'ZZZT' }), deps));
    assert.equal(code, 'unauthenticated');
    assert.equal(deps.saCalls.length, 0);
    assert.equal(deps.writes.length, 0);
  });
});

describe('handlePromoteToTracked — validation', () => {
  const cases: Array<[string, unknown]> = [
    ['missing symbol', {}],
    ['blank symbol', { symbol: '   ' }],
    ['non-string symbol', { symbol: ['AAPL'] }],
    ['falsy non-string symbol', { symbol: 0 }],
    ['non-ticker symbol', { symbol: 'AAPL!' }],
    ['overlong symbol', { symbol: 'ABCDEFGHIJKLM' }],
    ['data not an object', null],
    ['data is a string', 'AAPL'],
    ['data is an array', [{ symbol: 'AAPL' }]],
  ];
  for (const [name, data] of cases) {
    it(`rejects ${name} with invalid-argument before any doc read or SA call`, async () => {
      const deps = depsFor({});
      const code = await codeOf(handlePromoteToTracked(req(data), deps));
      assert.equal(code, 'invalid-argument');
      assert.equal(deps.saCalls.length, 0);
      assert.equal(deps.writes.length, 0);
    });
  }
});

describe('handlePromoteToTracked — dedupe matrix', () => {
  it('returns already-tracked for an enabled doc without calling SA', async () => {
    const deps = depsFor({
      AAPL: { symbol: 'AAPL', enabled: true, createdAt: '2026-01-01T00:00:00Z' },
    });
    const res = await handlePromoteToTracked(req({ symbol: 'AAPL' }), deps);
    assert.equal(res.status, 'already-tracked');
    assert.equal(deps.saCalls.length, 0);
    assert.equal(deps.writes.length, 0);
  });

  it('returns already-pending for a pending doc without calling SA', async () => {
    const deps = depsFor({
      PEND: {
        symbol: 'PEND', enabled: false, createdAt: '2026-01-01T00:00:00Z',
        source: StSymbolSource.MANUAL_ADD,
        promotion: { requestedAt: new Date().toISOString(), status: 'pending' },
      },
    });
    const res = await handlePromoteToTracked(req({ symbol: 'PEND' }), deps);
    assert.equal(res.status, 'already-pending');
    assert.equal(deps.saCalls.length, 0);
    assert.equal(deps.writes.length, 0);
  });

  it('re-fires SA when the pending marker is stale (lease expired)', async () => {
    const deps = depsFor({
      OLD: {
        symbol: 'OLD', enabled: false, createdAt: '2026-01-01T00:00:00Z',
        source: StSymbolSource.MANUAL_ADD,
        promotion: { requestedAt: '2020-01-01T00:00:00Z', status: 'pending' },
      },
    });
    const res = await handlePromoteToTracked(req({ symbol: 'OLD' }), deps);
    assert.equal(res.status, 'accepted');
    assert.deepEqual(deps.saCalls, ['OLD']);
    assert.equal(deps.writes.length, 1);
    assert.equal(deps.writes[0].patch.promotion?.status, 'pending');
    assert.notEqual(deps.writes[0].patch.promotion?.requestedAt, '2020-01-01T00:00:00Z');
  });

  it('returns already-tracked for an enabled doc that also carries a pending marker', async () => {
    const deps = depsFor({
      BOTH: {
        symbol: 'BOTH', enabled: true, createdAt: '2026-01-01T00:00:00Z',
        promotion: { requestedAt: new Date().toISOString(), status: 'pending' },
      },
    });
    const res = await handlePromoteToTracked(req({ symbol: 'BOTH' }), deps);
    assert.equal(res.status, 'already-tracked');
    assert.equal(deps.saCalls.length, 0);
    assert.equal(deps.writes.length, 0);
  });

  it('retries a rejected doc — fresh pending write plus a new SA call', async () => {
    const deps = depsFor({
      RJCT: {
        symbol: 'RJCT', enabled: false, createdAt: '2026-01-01T00:00:00Z',
        source: StSymbolSource.MANUAL_ADD,
        promotion: {
          requestedAt: '2026-11-27T00:00:00Z', status: 'rejected', rejectReason: 'delisted',
        },
      },
    });
    const res = await handlePromoteToTracked(req({ symbol: 'RJCT' }), deps);
    assert.equal(res.status, 'accepted');
    assert.deepEqual(deps.saCalls, ['RJCT']);
    assert.equal(deps.writes.length, 1);
    assert.equal(deps.writes[0].patch.promotion?.status, 'pending');
    assert.notEqual(
      deps.writes[0].patch.promotion?.requestedAt,
      '2026-11-27T00:00:00Z',
    );
  });
});

describe('handlePromoteToTracked — pending write', () => {
  it('writes the pending record for an absent doc, then calls SA with the symbol', async () => {
    const deps = depsFor({});
    const res = await handlePromoteToTracked(req({ symbol: 'ZZZT' }), deps);
    assert.equal(res.status, 'accepted');
    assert.deepEqual(deps.saCalls, ['ZZZT']);
    assert.equal(deps.writes.length, 1);
    const patch = deps.writes[0].patch;
    assert.equal(patch.symbol, 'ZZZT');
    assert.equal(patch.enabled, false);
    assert.equal(patch.source, StSymbolSource.MANUAL_ADD);
    assert.equal(patch.promotion?.status, 'pending');
    assert.ok(typeof patch.promotion?.requestedAt === 'string' && patch.promotion.requestedAt.length > 0);
    assert.ok(patch.createdAt !== undefined);
    // Stale-key cleanup — rejectReason carries the delete sentinel so a
    // rejected→retry doc doesn't keep an old reason on its new pending.
    assert.ok(patch.promotion?.rejectReason !== undefined);
  });

  it('normalizes the symbol (trim + uppercase) before the doc and SA call', async () => {
    const deps = depsFor({});
    await handlePromoteToTracked(req({ symbol: '  zzzt ' }), deps);
    assert.equal(deps.writes[0].symbol, 'ZZZT');
    assert.equal(deps.writes[0].patch.symbol, 'ZZZT');
    assert.deepEqual(deps.saCalls, ['ZZZT']);
  });

  it('preserves createdAt when a non-enabled doc already exists', async () => {
    const deps = depsFor({
      OLD: { symbol: 'OLD', enabled: false, createdAt: '2020-05-01T00:00:00Z' },
    });
    await handlePromoteToTracked(req({ symbol: 'OLD' }), deps);
    assert.equal(deps.writes[0].patch.createdAt, '2020-05-01T00:00:00Z');
  });

  it('omits `enabled` from the pending patch for an existing doc — a mid-flight consumer enable survives the merge (#1787)', async () => {
    // The race this guards: readSymbol returns the pre-enable snapshot, the
    // partner-symbol-added consumer then merges enabled:true, and our
    // pending write lands after it. A hard-coded enabled:false clobbers the
    // enablement — silently excluding the symbol from every enabled scan.
    const deps = depsFor({
      RJCT: {
        symbol: 'RJCT', enabled: false, createdAt: '2026-01-01T00:00:00Z',
        source: StSymbolSource.MANUAL_ADD,
        promotion: {
          requestedAt: '2026-11-27T00:00:00Z', status: 'rejected', rejectReason: 'delisted',
        },
      },
    });
    const res = await handlePromoteToTracked(req({ symbol: 'RJCT' }), deps);
    assert.equal(res.status, 'accepted');
    const patch = deps.writes[0].patch;
    assert.ok(
      !('enabled' in patch),
      'pending patch must not carry `enabled` for an existing doc — merge preserves whatever landed mid-flight',
    );
    // An absent doc still gets the explicit not-enabled create (covered by
    // the ZZZT spec above — patch.enabled === false).
  });

  it('writes the pending doc before the SA call (durable audit seam)', async () => {
    const order: string[] = [];
    const deps: PromoteToTrackedDeps = {
      readSymbol: async () => undefined,
      writeSymbol: async () => { order.push('write'); },
      callAddTrackedSymbol: async () => { order.push('sa'); return { status: 'accepted' }; },
    };
    await handlePromoteToTracked(req({ symbol: 'ZZZT' }), deps);
    assert.deepEqual(order, ['write', 'sa']);
  });
});

describe('handlePromoteToTracked — SA outcome', () => {
  it('marks the doc rejected and returns the reason on a synchronous SA reject', async () => {
    const deps = depsFor({}, { status: 'rejected', reason: 'delisted' });
    const res = await handlePromoteToTracked(req({ symbol: 'ZZZT' }), deps);
    assert.equal(res.status, 'rejected');
    assert.equal(res.reason, 'delisted');
    assert.equal(deps.writes.length, 2);
    assert.equal(deps.writes[1].patch.promotion?.status, 'rejected');
    assert.equal(deps.writes[1].patch.promotion?.rejectReason, 'delisted');
    // The pending requestedAt carries through to the rejected stamp.
    assert.equal(
      deps.writes[1].patch.promotion?.requestedAt,
      deps.writes[0].patch.promotion?.requestedAt,
    );
  });

  it('maps a PartnerHttpError to a callable code and leaves the doc pending', async () => {
    const saCalls: string[] = [];
    const writes: DocWrite[] = [];
    const deps: PromoteToTrackedDeps = {
      readSymbol: async () => undefined,
      writeSymbol: async (symbol, patch) => { writes.push({ symbol, patch }); },
      callAddTrackedSymbol: async (symbol) => {
        saCalls.push(symbol);
        throw new PartnerHttpError('upstream 503', 503);
      },
    };
    const code = await codeOf(handlePromoteToTracked(req({ symbol: 'ZZZT' }), deps));
    assert.equal(code, 'unavailable');
    assert.equal(writes.length, 1);
    assert.equal(writes[0].patch.promotion?.status, 'pending');
  });

  it('maps a 4xx PartnerHttpError to invalid-argument', async () => {
    const deps: PromoteToTrackedDeps = {
      readSymbol: async () => undefined,
      writeSymbol: async () => {},
      callAddTrackedSymbol: async () => { throw new PartnerHttpError('upstream 400', 400); },
    };
    const code = await codeOf(handlePromoteToTracked(req({ symbol: 'ZZZT' }), deps));
    assert.equal(code, 'invalid-argument');
  });

  it('maps a non-partner throw to internal', async () => {
    const deps: PromoteToTrackedDeps = {
      readSymbol: async () => undefined,
      writeSymbol: async () => {},
      callAddTrackedSymbol: async () => { throw new Error('oidc mint blew up'); },
    };
    const code = await codeOf(handlePromoteToTracked(req({ symbol: 'ZZZT' }), deps));
    assert.equal(code, 'internal');
  });
});
