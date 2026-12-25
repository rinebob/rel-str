/**
 * @topic #465 — Watchlist management, Thread #1345 Add to Tracked (task #1779)
 *
 * Specs for the processSymbolAdded per-symbol seam (`handleAddedSymbol`).
 * The NEW-landing gate keys on our own `promotion` marker on the
 * pre-existing `st-symbols` doc — ANY `promotion.status`
 * (pending/rejected/enrolled) means the user already filed the symbol, so
 * `addSymbolToDefaultList` must be skipped and the upgrade merge must
 * stamp `promotion.status:'enrolled'` (requestedAt carried through,
 * stale rejectReason dropped). A publish for a symbol with no promotion
 * field behaves exactly as before (SA-initiated adds still land in NEW)
 * — the gate deliberately ignores the publish's `source`, because
 * `normalizeSource` maps every non-'partner-universe'/missing value to
 * MANUAL_ADD and could not distinguish an SA-initiated add.
 *
 * Firestore + backfill + list write + overview + run trigger are all
 * injected — these pin the per-symbol contract without an emulator.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { FieldValue } from '../../functions/src/firebase-admin-init';

import { StSymbolSource, type StSymbol, type StSymbolPatch } from '../../functions/src/common/st-collections';
import type { SymbolAddedPayloadV1 } from '../../functions/src/common/st-symbol-added-helpers';
import {
  handleAddedSymbol,
  handleFailedSymbol,
  type AddedSymbolDeps,
} from '../../functions/src/symbol-data-sync/symbol-data-symbol-added';

const BODY: SymbolAddedPayloadV1 = {
  version: 'v1',
  symbols: ['ZZZT'],
  addedAtUTC: '2026-11-28T20:00:00Z',
  status: 'ready',
  availableIntervals: ['D', 'W', 'M'],
  source: 'manual-add',
};

/** Async onboarding reject (#1839): SA emits status:'failed' with a
 *  failureReason enum, no usable intervals. */
const FAILED_BODY: SymbolAddedPayloadV1 = {
  ...BODY,
  status: 'failed',
  failureReason: 'SYMBOL_NOT_FOUND',
  availableIntervals: [],
};

interface SeededDeps extends AddedSymbolDeps {
  listCalls: string[];
  overviewCalls: string[];
  runCalls: string[];
  syncCalls: string[];
  writes: Array<{ symbol: string; doc: StSymbolPatch }>;
}

/** Deps recording every leg, seeded from a doc map. `writeSymbol` simulates
 *  Firestore's real merge semantics — merge:true deep-merges the promotion
 *  map (omitted keys persist) and FieldValue sentinels delete — so a stale
 *  rejectReason can only be dropped via the sentinel, matching prod. */
function depsFor(
  docs: Record<string, Partial<StSymbol>>,
  opts: { syncStatus?: 'ok' | 'error' | 'skipped'; listFails?: boolean } = {},
): SeededDeps {
  const listCalls: string[] = [];
  const overviewCalls: string[] = [];
  const runCalls: string[] = [];
  const syncCalls: string[] = [];
  const writes: SeededDeps['writes'] = [];
  return {
    listCalls,
    overviewCalls,
    runCalls,
    syncCalls,
    writes,
    readSymbol: async (symbol) => docs[symbol],
    writeSymbol: async (symbol, doc) => {
      writes.push({ symbol, doc });
      const prev = docs[symbol];
      // promotion is merged separately — its patch-type union (FieldValue
      // sentinels) doesn't overlap the stored StSymbolPromotion type, so
      // it comes out of the spread by destructuring (delete keeps the key
      // in the type).
      const { promotion: docPromotion, ...docRest } = doc;
      const merged: Partial<StSymbol> = { ...prev, ...docRest };
      if (docPromotion) {
        const promotion: Record<string, unknown> = { ...(prev?.promotion ?? {}) };
        for (const [k, v] of Object.entries(docPromotion)) {
          if (v instanceof FieldValue) delete promotion[k];
          else promotion[k] = v;
        }
        merged.promotion = promotion as unknown as StSymbol['promotion'];
      }
      docs[symbol] = merged;
    },
    syncSymbol: async (symbol) => {
      syncCalls.push(symbol);
      return { status: opts.syncStatus ?? 'ok', dailyCount: 10, weeklyCount: 2, monthlyCount: 1 };
    },
    addToNewList: async (symbol) => {
      listCalls.push(symbol);
      if (opts.listFails) throw new Error('list write blew up');
    },
    writeOverview: async (symbol) => { overviewCalls.push(symbol); },
    triggerRun: async (symbol) => { runCalls.push(symbol); },
  };
}

describe('handleAddedSymbol — NEW-landing gate', () => {
  it('pending marker → NEW-list write skipped; enrolled stamped with requestedAt carried', async () => {
    const docs = {
      ZZZT: {
        symbol: 'ZZZT',
        enabled: false,
        source: StSymbolSource.MANUAL_ADD,
        createdAt: '2026-11-28T19:00:00Z',
        promotion: { requestedAt: '2026-11-28T19:00:00Z', status: 'pending' as const },
      },
    };
    const deps = depsFor(docs);
    const res = await handleAddedSymbol('ZZZT', BODY, deps);

    assert.equal(res.ok, true);
    assert.equal(deps.listCalls.length, 0);
    assert.equal(deps.overviewCalls.length, 1);
    assert.equal(deps.runCalls.length, 1);
    const written = deps.writes[0].doc;
    assert.equal(written.enabled, true);
    // Assert the merged doc state — the delete-sentinel patch is only
    // meaningful after Firestore applies it.
    assert.deepEqual(docs.ZZZT.promotion, {
      requestedAt: '2026-11-28T19:00:00Z',
      status: 'enrolled',
    });
    // createdAt preserved — the marker doc's own stamp survives the upgrade.
    assert.equal(written.createdAt, undefined);
  });

  it('no promotion marker → NEW-landing preserved (SA-initiated regression pin)', async () => {
    for (const source of [undefined, 'partner-universe', 'some-new-sa-source']) {
      const deps = depsFor({}, {});
      const res = await handleAddedSymbol('NEWSYM', { ...BODY, source }, deps);
      assert.equal(res.ok, true);
      assert.deepEqual(deps.listCalls, ['NEWSYM'], `source=${source} must land in NEW`);
      assert.equal(deps.writes[0].doc.promotion, undefined);
    }
  });

  it('existing doc without promotion → NEW-landing preserved (pre-feature doc)', async () => {
    const deps = depsFor({ OLDSYM: { symbol: 'OLDSYM', enabled: false, createdAt: '2020-01-01T00:00:00Z' } });
    const res = await handleAddedSymbol('OLDSYM', BODY, deps);
    assert.equal(res.ok, true);
    assert.equal(deps.listCalls.length, 1);
    assert.equal(deps.writes[0].doc.promotion, undefined);
  });

  it('rejected marker (SA published anyway) → upgrade to enabled+enrolled, NEW still skipped', async () => {
    const docs = {
      RJCT: {
        symbol: 'RJCT',
        enabled: false,
        promotion: {
          requestedAt: '2026-11-28T19:30:00Z',
          status: 'rejected' as const,
          rejectReason: 'upstream said no',
        },
      },
    };
    const deps = depsFor(docs);
    const res = await handleAddedSymbol('RJCT', BODY, deps);
    assert.equal(res.ok, true);
    assert.equal(deps.listCalls.length, 0);
    // merge:true deep-merges the promotion map — the enrolled stamp must
    // carry the delete sentinel or the stale rejectReason survives (prod bug
    // class caught by the --live leg; here the merge simulator proves it).
    const promotion = docs.RJCT.promotion;
    assert.equal(promotion?.status, 'enrolled');
    assert.equal(promotion?.requestedAt, '2026-11-28T19:30:00Z');
    assert.equal(promotion?.rejectReason, undefined);
    assert.ok(deps.writes[0].doc.promotion?.rejectReason instanceof FieldValue);
  });

  it('already-enrolled marker → idempotent republish still skips NEW', async () => {
    const deps = depsFor({
      DONE: {
        symbol: 'DONE',
        enabled: true,
        promotion: { requestedAt: '2026-11-20T00:00:00Z', status: 'enrolled' as const },
      },
    });
    const res = await handleAddedSymbol('DONE', BODY, deps);
    assert.equal(res.ok, true);
    assert.equal(deps.listCalls.length, 0);
    assert.equal(deps.writes[0].doc.promotion?.status, 'enrolled');
  });

  it('single existingSnap read — no extra doc read for the gate', async () => {
    let reads = 0;
    const docs = {
      ZZZT: { symbol: 'ZZZT', promotion: { requestedAt: 't', status: 'pending' as const } },
    };
    const deps = depsFor(docs);
    const origRead = deps.readSymbol;
    deps.readSymbol = async (s) => { reads++; return origRead(s); };
    await handleAddedSymbol('ZZZT', BODY, deps);
    assert.equal(reads, 1);
  });

  it('marker wins over publish source — partner-universe publish on a marker doc still skips NEW', async () => {
    // The gate keys on marker PRESENCE, never the publish's source: SA
    // labeling a user-promoted symbol 'partner-universe' must not land it
    // in NEW (would undo the user's PRIMARY/SECONDARY filing).
    const docs = {
      ZZZT: {
        symbol: 'ZZZT',
        enabled: false,
        source: StSymbolSource.MANUAL_ADD,
        promotion: { requestedAt: '2026-11-28T19:00:00Z', status: 'pending' as const },
      },
    };
    const deps = depsFor(docs);
    const res = await handleAddedSymbol('ZZZT', { ...BODY, source: 'partner-universe' }, deps);
    assert.equal(res.ok, true);
    assert.equal(deps.listCalls.length, 0);
    // And the doc's promote provenance survives — source is not rewritten
    // from the publish on a marker doc.
    assert.equal(deps.writes[0].doc.source, StSymbolSource.MANUAL_ADD);
    assert.equal(docs.ZZZT.promotion?.status, 'enrolled');
  });

  it('malformed marker without requestedAt → enrolled stamp falls back to addedAtUTC', async () => {
    // Hand-edited / partial marker — the fallback keeps a real audit
    // timestamp instead of dropping the key (ignoreUndefinedProperties).
    const docs = {
      WEIRD: {
        symbol: 'WEIRD',
        enabled: false,
        promotion: { status: 'pending' as const } as StSymbol['promotion'],
      },
    };
    const deps = depsFor(docs);
    const res = await handleAddedSymbol('WEIRD', BODY, deps);
    assert.equal(res.ok, true);
    assert.equal(deps.listCalls.length, 0);
    assert.equal(docs.WEIRD.promotion?.requestedAt, '2026-11-28T20:00:00Z');
    assert.equal(docs.WEIRD.promotion?.status, 'enrolled');
  });
});

describe('handleAddedSymbol — preserved behavior', () => {
  it('creates absent doc with createdAt from addedAtUTC; preserves existing createdAt', async () => {
    const fresh = depsFor({});
    await handleAddedSymbol('NEW', BODY, fresh);
    assert.equal(fresh.writes[0].doc.createdAt, '2026-11-28T20:00:00Z');

    const existing = depsFor({ OLD: { createdAt: '1999-01-01T00:00:00Z' } });
    await handleAddedSymbol('OLD', BODY, existing);
    assert.equal(existing.writes[0].doc.createdAt, undefined);
  });

  it('source normalized into the merge; partner-universe + unknown both honored', async () => {
    const pu = depsFor({});
    await handleAddedSymbol('S1', { ...BODY, source: 'partner-universe' }, pu);
    assert.equal(pu.writes[0].doc.source, StSymbolSource.PARTNER_UNIVERSE);

    const unknown = depsFor({});
    await handleAddedSymbol('S2', { ...BODY, source: 'garbage' }, unknown);
    assert.equal(unknown.writes[0].doc.source, StSymbolSource.MANUAL_ADD);
  });

  it('non-ok backfill → early return, zero doc writes and zero follow-ups', async () => {
    const deps = depsFor({}, { syncStatus: 'skipped' });
    const res = await handleAddedSymbol('ZZZT', BODY, deps);
    assert.equal(res.ok, false);
    assert.equal(deps.writes.length, 0);
    assert.equal(deps.listCalls.length, 0);
    assert.equal(deps.overviewCalls.length, 0);
    assert.equal(deps.runCalls.length, 0);
  });

  it('backfill throw → caught, {ok:false, error}, no writes', async () => {
    const deps = depsFor({});
    deps.syncSymbol = async () => { throw new Error('backfill exploded'); };
    const res = await handleAddedSymbol('ZZZT', BODY, deps);
    assert.equal(res.ok, false);
    assert.match(res.error ?? '', /backfill exploded/);
    assert.equal(deps.writes.length, 0);
  });

  it('NEW-list write failure does not fail the symbol (best-effort leg)', async () => {
    const deps = depsFor({}, { listFails: true });
    const res = await handleAddedSymbol('OKSYM', BODY, deps);
    assert.equal(res.ok, true);
    assert.equal(deps.listCalls.length, 1);
    assert.equal(deps.runCalls.length, 1);
  });
});

describe('handleFailedSymbol — async onboarding reject (#1839)', () => {
  it('pending marker → promotion stamped rejected with SA failureReason; no other legs run', async () => {
    const docs = {
      BADTKR: {
        symbol: 'BADTKR',
        enabled: false,
        source: StSymbolSource.MANUAL_ADD,
        createdAt: '2026-11-28T19:00:00Z',
        promotion: { requestedAt: '2026-11-28T19:00:00Z', status: 'pending' as const },
      },
    };
    const deps = depsFor(docs);
    const res = await handleFailedSymbol('BADTKR', FAILED_BODY, deps);

    assert.equal(res.ok, true);
    // The rejected stamp is the only write — no backfill, no list add, no
    // overview, no run. The symbol was never enrolled.
    assert.equal(deps.writes.length, 1);
    assert.equal(deps.syncCalls.length, 0);
    assert.equal(deps.listCalls.length, 0);
    assert.equal(deps.overviewCalls.length, 0);
    assert.equal(deps.runCalls.length, 0);
    // merge preserves requestedAt; rejectReason carries SA's enum verbatim
    // so the failure is diagnosable and a re-file can recover.
    assert.deepEqual(docs.BADTKR.promotion, {
      requestedAt: '2026-11-28T19:00:00Z',
      status: 'rejected',
      rejectReason: 'SYMBOL_NOT_FOUND',
    });
  });

  it('failed event without failureReason → rejectReason defaults', async () => {
    const docs: Record<string, Partial<StSymbol>> = {
      NOWHY: {
        symbol: 'NOWHY',
        enabled: false,
        promotion: { requestedAt: '2026-11-28T19:00:00Z', status: 'pending' },
      },
    };
    const deps = depsFor(docs);
    await handleFailedSymbol('NOWHY', { ...FAILED_BODY, failureReason: undefined }, deps);
    assert.equal(docs.NOWHY.promotion?.status, 'rejected');
    assert.equal(docs.NOWHY.promotion?.rejectReason, 'onboarding_failed');
  });

  it('no st-symbols doc → no-op, ok (SA-initiated add that failed)', async () => {
    const deps = depsFor({});
    const res = await handleFailedSymbol('GHOST', FAILED_BODY, deps);
    assert.equal(res.ok, true);
    assert.equal(deps.writes.length, 0);
  });

  it('enrolled marker → no-op (out-of-order/redelivery tolerance)', async () => {
    const deps = depsFor({
      DONE: {
        symbol: 'DONE',
        enabled: true,
        promotion: { requestedAt: '2026-11-20T00:00:00Z', status: 'enrolled' as const },
      },
    });
    const res = await handleFailedSymbol('DONE', FAILED_BODY, deps);
    assert.equal(res.ok, true);
    assert.equal(deps.writes.length, 0);
    assert.equal(deps.readSymbol !== undefined, true);
  });

  it('already-rejected marker → no-op (idempotent redelivery)', async () => {
    const deps = depsFor({
      RJCT: {
        symbol: 'RJCT',
        enabled: false,
        promotion: { requestedAt: '2026-11-28T19:30:00Z', status: 'rejected' as const, rejectReason: 'upstream said no' },
      },
    });
    const res = await handleFailedSymbol('RJCT', FAILED_BODY, deps);
    assert.equal(res.ok, true);
    assert.equal(deps.writes.length, 0);
  });
});
