/**
 * @topic #553 — Paper Trading Infra (task #917)
 *
 * Auto-paper ingest pass gates: config doc presence/enabled and the
 * live-market-date check — the work (selection, quotes, fills) lands in
 * #918. These tests pin the gate contract that keeps historical/replay
 * runs and disabled deployments from touching quotes or trades.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  AUTO_PAPER_DEFAULT_SIGNAL_TYPES,
  resolveAutoPaperScope,
  runAutoPaperIngestFill,
  runAutoPaperIngestPass,
  type AutoPaperIngestDeps,
  type AutoPaperIngestFillDeps,
  type AutoPaperScope,
} from '../../../functions/src/paper-trading/passes/auto-paper-ingest-pass';
import type { AutoPaperConfig } from '../../../functions/src/common/st-collections';
import {
  StSignalDirection,
  type StSignalEntry,
} from '../../../functions/src/st-cloud-function/signals';
import type {
  EmitStOrderTicketInput,
  StTicketTransitionResult,
} from '../../../functions/src/order-tickets/st-order-ticket-writer';
import {
  AUTO_PAPER_USER_ID,
  CURATED_VARIANT_KEYS,
} from '../../../shared/paper-trading-contracts';

const TODAY = '2026-10-08';

function depsWith(config: AutoPaperConfig | null, todayPT = TODAY): AutoPaperIngestDeps {
  return {
    loadConfig: async () => config,
    todayPT: () => todayPT,
  };
}

const ENABLED: AutoPaperConfig = { enabled: true, lists: ['PRIMARY'] };

describe('runAutoPaperIngestPass gates', () => {
  // #980 — auto-paper is a POST-run lifecycle: only the end-of-day
  // ('nightly') run and explicit 'manual' dispatches ingest; intraday
  // 'pdr' and 'symbol-added' run completions must never mint trades.
  for (const triggeredBy of ['pdr', 'symbol-added'] as const) {
    it(`skips the ${triggeredBy} trigger — intraday runs never mint paper trades`, async () => {
      const result = await runAutoPaperIngestPass(
        { runId: 'r1', marketDate: TODAY, triggeredBy },
        depsWith(ENABLED),
      );
      assert.equal(result.status, 'skipped');
      assert.equal(result.reason, 'non-post-trigger');
    });
  }

  it('fails closed on a missing triggeredBy', async () => {
    const result = await runAutoPaperIngestPass(
      { runId: 'r1', marketDate: TODAY },
      depsWith(ENABLED),
    );
    assert.equal(result.status, 'skipped');
    assert.equal(result.reason, 'non-post-trigger');
  });

  for (const triggeredBy of ['nightly', 'manual'] as const) {
    it(`admits the ${triggeredBy} trigger`, async () => {
      const result = await runAutoPaperIngestPass(
        { runId: 'r1', marketDate: TODAY, triggeredBy },
        depsWith(ENABLED),
      );
      assert.equal(result.status, 'ready');
    });
  }

  it('skips cleanly when the config doc is missing', async () => {
    const result = await runAutoPaperIngestPass(
      { runId: 'r1', marketDate: TODAY, triggeredBy: 'nightly' },
      depsWith(null),
    );
    assert.equal(result.status, 'skipped');
    assert.equal(result.reason, 'missing-config');
    assert.equal(result.scope, undefined);
  });

  it('skips cleanly when disabled', async () => {
    const result = await runAutoPaperIngestPass(
      { runId: 'r1', marketDate: TODAY, triggeredBy: 'nightly' },
      depsWith({ enabled: false, lists: ['PRIMARY'] }),
    );
    assert.equal(result.status, 'skipped');
    assert.equal(result.reason, 'disabled');
  });

  it('skips historical/replay runs (marketDate ≠ today PT)', async () => {
    const result = await runAutoPaperIngestPass(
      { runId: 'r1', marketDate: '2020-01-02', triggeredBy: 'nightly' },
      depsWith(ENABLED),
    );
    assert.equal(result.status, 'skipped');
    assert.equal(result.reason, 'historical-run');
  });

  it('skips when the payload has no marketDate', async () => {
    const result = await runAutoPaperIngestPass(
      { runId: 'r1', triggeredBy: 'nightly' },
      depsWith(ENABLED),
    );
    assert.equal(result.status, 'skipped');
    assert.equal(result.reason, 'historical-run');
  });

  it('skips an enabled config with an empty lists scope', async () => {
    const result = await runAutoPaperIngestPass(
      { runId: 'r1', marketDate: TODAY, triggeredBy: 'nightly' },
      depsWith({ enabled: true, lists: [] }),
    );
    assert.equal(result.status, 'skipped');
    assert.equal(result.reason, 'empty-scope');
  });

  it('skips a malformed config whose lists field is not an array', async () => {
    const result = await runAutoPaperIngestPass(
      { runId: 'r1', marketDate: TODAY, triggeredBy: 'nightly' },
      depsWith({ enabled: true } as AutoPaperConfig),
    );
    assert.equal(result.status, 'skipped');
    assert.equal(result.reason, 'empty-scope');
  });

  it('passes the gates on a live-date enabled config', async () => {
    const result = await runAutoPaperIngestPass(
      { runId: 'r1', marketDate: TODAY, triggeredBy: 'nightly' },
      depsWith(ENABLED),
    );
    assert.equal(result.status, 'ready');
    assert.deepEqual(result.scope?.lists, ['PRIMARY']);
    assert.equal(result.scope?.global, false);
  });
});

describe('resolveAutoPaperScope', () => {
  it("treats lists: ['*'] as global capture", () => {
    const scope = resolveAutoPaperScope({ enabled: true, lists: ['*'] });
    assert.equal(scope.global, true);
    assert.deepEqual(scope.lists, []);
  });

  it("drops '*' from the list set when mixed with named lists", () => {
    const scope = resolveAutoPaperScope({ enabled: true, lists: ['PRIMARY', '*'] });
    assert.equal(scope.global, true);
    assert.deepEqual(scope.lists, ['PRIMARY']);
  });

  it('defaults signalTypes to the trend-rider daily + two-day types (#1825)', () => {
    const scope = resolveAutoPaperScope(ENABLED);
    assert.deepEqual(scope.signalTypes, [...AUTO_PAPER_DEFAULT_SIGNAL_TYPES]);
    assert.deepEqual(AUTO_PAPER_DEFAULT_SIGNAL_TYPES, [
      'D_ST_TREND_RIDER_V1_LONG',
      'D_ST_TREND_RIDER_V1_SHORT',
      'D_ST_TREND_RIDER_V2_LONG',
      'D_ST_TREND_RIDER_V2_SHORT',
      '2D_ST_TREND_RIDER_V1_LONG',
      '2D_ST_TREND_RIDER_V1_SHORT',
      '2D_ST_TREND_RIDER_V2_LONG',
      '2D_ST_TREND_RIDER_V2_SHORT',
    ]);
  });

  it('honors a config signalTypes override', () => {
    const scope = resolveAutoPaperScope({
      enabled: true,
      lists: ['PRIMARY'],
      signalTypes: ['D_ST_TREND_RIDER_V1_LONG'],
    });
    assert.deepEqual(scope.signalTypes, ['D_ST_TREND_RIDER_V1_LONG']);
  });

  it('carries ownerUid through to the scope', () => {
    const scope = resolveAutoPaperScope({ enabled: true, lists: ['PRIMARY'], ownerUid: 'u1' });
    assert.equal(scope.ownerUid, 'u1');
  });
});

// ── runAutoPaperIngestFill — selection → quote → fill (#918) ─────────────

const V1L = 'D_ST_TREND_RIDER_V1_LONG';
const V2S = 'D_ST_TREND_RIDER_V2_SHORT';
const BARDATE = '2026-10-08';
const NOW = new Date('2026-10-09T20:00:00Z');

const SCOPE: AutoPaperScope = { global: false, lists: ['PRIMARY'], signalTypes: [V1L, V2S] };
const GLOBAL: AutoPaperScope = { global: true, lists: [], signalTypes: [V1L, V2S] };

function entry(over: Partial<StSignalEntry> = {}): StSignalEntry {
  return {
    signalType: V1L,
    direction: StSignalDirection.LONG,
    status: 'CONFIRMED',
    timeframe: 'D',
    barDate: BARDATE,
    marketDate: TODAY,
    indicators: { zone: 2 },
    ...over,
  };
}

/** Quoted-wire shape extractEquityPrice reads. */
function quotesFor(prices: Record<string, number>) {
  return {
    results: Object.entries(prices).map(([symbol, p]) => ({
      quote: { symbol, last_trade_price: p },
    })),
  };
}

function fillDeps(over: Partial<AutoPaperIngestFillDeps> = {}) {
  const fills: any[] = [];
  const rawQuotes: any[] = [];
  const deps: AutoPaperIngestFillDeps = {
    listCandidates: async () => [],
    listMembers: async () => [],
    getSignals: async () => ({}),
    getSymbolMeta: async () => ({}),
    getEquityQuotes: async () => quotesFor({}),
    getTrade: async () => null,
    applyEntryFill: async (input) => {
      fills.push(input);
      return {} as any;
    },
    writeRawQuote: async (doc) => {
      rawQuotes.push(doc);
    },
    now: () => NOW,
    ...over,
  };
  return { deps, fills, rawQuotes };
}

describe('runAutoPaperIngestFill', () => {
  it('creates one OPEN 1-share trade per qualifying signal', async () => {
    const { deps, fills, rawQuotes } = fillDeps({
      listCandidates: async () => ['AAPL'],
      listMembers: async () => ['AAPL'],
      getSignals: async () => ({ [V1L]: entry() }),
      getSymbolMeta: async () => ({ sector: 'TECHNOLOGY', industry: 'SOFTWARE', marketCapTier: 'mega' }),
      getEquityQuotes: async () => quotesFor({ AAPL: 250.5 }),
    });
    const summary = await runAutoPaperIngestFill({ runId: 'r1', marketDate: TODAY }, SCOPE, deps);

    assert.equal(summary.created, 1);
    assert.equal(fills.length, 1);
    const f = fills[0];
    assert.equal(f.userId, AUTO_PAPER_USER_ID);
    assert.equal(f.order.quantity, 1);
    assert.equal(f.order.type, 'MARKET');
    assert.equal(f.order.side, 'long');
    assert.equal(f.legs.length, 1);
    assert.equal(f.legs[0].kind, 'share');
    assert.equal(f.fill.price, 250.5);
    assert.equal(f.fill.role, 'entry');
    assert.equal(f.fill.rawQuoteRef.startsWith('rq-'), true);
    assert.equal(f.underlyingClose, 250.5); // seeds marks[fill.date]
    assert.equal(f.dims.source, 'signal');
    // #1576 — live captures carry the same tracked set as minted picks:
    // the curated variant array + the dynamic governing-policy marker
    // (governingVariant seeds the policy's 'trailing-8' fallback).
    assert.equal(f.dims.governingVariant, 'trailing-8');
    assert.equal(f.dims.governingPolicy, 'deepest-stop-else-trailing-8');
    assert.deepEqual(f.dims.variantKeys, [...CURATED_VARIANT_KEYS]);
    assert.equal(f.dims.expression, 'EQ');
    assert.equal(f.dims.signalId, `AAPL_${V1L}_${BARDATE}`);
    // stamp fields
    assert.equal(f.tradeOverrides.signalType, V1L);
    assert.equal(f.tradeOverrides.signalTimeframe, 'D');
    assert.equal(f.tradeOverrides.signalBarDate, BARDATE);
    assert.equal(f.tradeOverrides.signalStatus, 'CONFIRMED');
    assert.equal(f.tradeOverrides.signalRunId, 'r1');
    assert.equal(f.tradeOverrides.sector, 'TECHNOLOGY');
    assert.equal(f.tradeOverrides.marketCapTier, 'mega');
    assert.equal(f.tradeOverrides.captureList, 'PRIMARY');
    // raw quote audit written per created trade — verbatim quote item,
    // id matches the fill's rawQuoteRef
    assert.equal(rawQuotes.length, 1);
    assert.equal(rawQuotes[0].id.startsWith('rq-'), true);
    assert.equal(rawQuotes[0].id, f.fill.rawQuoteRef);
    const rr = rawQuotes[0].rawResponse as any;
    assert.equal(rr.tool, 'mcp__robinhood-trading__get_equity_quotes');
    assert.deepEqual(rr.quote, { quote: { symbol: 'AAPL', last_trade_price: 250.5 } });
  });

  it('same symbol V1 + V2 same day → two trades', async () => {
    const { deps, fills } = fillDeps({
      listCandidates: async () => ['AAPL'],
      listMembers: async () => ['AAPL'],
      getSignals: async () => ({ [V1L]: entry(), [V2S]: entry({ direction: StSignalDirection.SHORT, signalType: V2S }) }),
      getEquityQuotes: async () => quotesFor({ AAPL: 250 }),
    });
    const summary = await runAutoPaperIngestFill({ runId: 'r1', marketDate: TODAY }, SCOPE, deps);
    assert.equal(summary.created, 2);
    assert.equal(fills[0].tradeId !== fills[1].tradeId, true);
    assert.equal(fills[0].order.side, 'long');
    assert.equal(fills[1].order.side, 'short');
  });

  it('2D_* signals mint — D + 2D same barDate produce two DISTINCT trades (#1825)', async () => {
    const TD_V1L = '2D_ST_TREND_RIDER_V1_LONG';
    const scope: AutoPaperScope = { global: false, lists: ['PRIMARY'], signalTypes: [V1L, TD_V1L] };
    const { deps, fills } = fillDeps({
      listCandidates: async () => ['AAPL'],
      listMembers: async () => ['AAPL'],
      getSignals: async () => ({
        [V1L]: entry(),
        // Same barDate as the daily firing — the pair end-date IS a
        // daily bar date, so only the desc keeps the tradeIds distinct.
        [TD_V1L]: entry({ signalType: TD_V1L, timeframe: '2D' }),
      }),
      getEquityQuotes: async () => quotesFor({ AAPL: 250 }),
    });
    const summary = await runAutoPaperIngestFill({ runId: 'r1', marketDate: TODAY }, scope, deps);
    assert.equal(summary.created, 2, 'D and 2D twins must not dedupe-collide');
    const td = fills.find((f) => f.tradeOverrides.signalType === TD_V1L)!;
    assert.equal(td.tradeId.endsWith('-EQV1L2D'), true, `2D desc on tradeId — got ${td.tradeId}`);
    assert.equal(td.tradeOverrides.signalTimeframe, '2D');
    assert.equal(td.dims.signalId, `AAPL_${TD_V1L}_${BARDATE}`);
    const d = fills.find((f) => f.tradeOverrides.signalType === V1L)!;
    assert.equal(d.tradeId.endsWith('-EQV1L'), true);
  });

  it('list membership filters candidates; global admits all', async () => {
    const { deps: d1, fills: f1 } = fillDeps({
      listCandidates: async () => ['AAPL', 'MSFT'],
      listMembers: async () => ['AAPL'],
      getSignals: async () => ({ [V1L]: entry() }),
      getEquityQuotes: async () => quotesFor({ AAPL: 1, MSFT: 1 }),
    });
    const s1 = await runAutoPaperIngestFill({ runId: 'r1', marketDate: TODAY }, SCOPE, d1);
    assert.equal(s1.created, 1);
    assert.equal(f1[0].dims.symbol, 'AAPL');

    const { deps: d2 } = fillDeps({
      listCandidates: async () => ['AAPL', 'MSFT'],
      getSignals: async () => ({ [V1L]: entry() }),
      getEquityQuotes: async () => quotesFor({ AAPL: 1, MSFT: 1 }),
    });
    const s2 = await runAutoPaperIngestFill({ runId: 'r1', marketDate: TODAY }, GLOBAL, d2);
    assert.equal(s2.created, 2);
  });

  // #1576 — PRIMARY+SECONDARY scope: a SECONDARY-only member is admitted
  // and stamped with its list; a candidate on neither list is filtered.
  it('a PRIMARY+SECONDARY scope admits SECONDARY members, skips the unlisted', async () => {
    const scope: AutoPaperScope = {
      global: false,
      lists: ['PRIMARY', 'SECONDARY'],
      signalTypes: [V1L, V2S],
    };
    const { deps, fills } = fillDeps({
      listCandidates: async () => ['AAPL', 'TSLA', 'NOPE'],
      listMembers: async (key) => (key === 'PRIMARY' ? ['AAPL'] : key === 'SECONDARY' ? ['TSLA'] : []),
      getSignals: async () => ({ [V1L]: entry() }),
      getEquityQuotes: async () => quotesFor({ AAPL: 1, TSLA: 1, NOPE: 1 }),
    });

    const s = await runAutoPaperIngestFill({ runId: 'r1', marketDate: TODAY }, scope, deps);

    assert.equal(s.created, 2);
    assert.equal(s.filtered, 1);
    const bySymbol = new Map(fills.map((f) => [f.dims.symbol, f]));
    assert.equal(bySymbol.get('AAPL')!.tradeOverrides.captureList, 'PRIMARY');
    assert.equal(bySymbol.get('TSLA')!.tradeOverrides.captureList, 'SECONDARY');
    assert.equal(bySymbol.has('NOPE'), false);
  });

  it('dedupes on existing tradeId — rerun creates nothing and burns no quote call', async () => {
    let quoteCalls = 0;
    const { deps, fills } = fillDeps({
      listCandidates: async () => ['AAPL'],
      listMembers: async () => ['AAPL'],
      getSignals: async () => ({ [V1L]: entry() }),
      getEquityQuotes: async () => {
        quoteCalls++;
        return quotesFor({ AAPL: 250 });
      },
      getTrade: async () => ({ id: 'exists' } as any),
    });
    const summary = await runAutoPaperIngestFill({ runId: 'r1', marketDate: TODAY }, SCOPE, deps);
    assert.equal(summary.created, 0);
    assert.equal(summary.deduped, 1);
    assert.equal(fills.length, 0);
    assert.equal(quoteCalls, 0); // dedupe runs before the batch quote
  });

  it('a getSignals failure errors that symbol, others proceed', async () => {
    const { deps, fills } = fillDeps({
      listCandidates: async () => ['AAPL', 'BADDOC'],
      listMembers: async () => ['AAPL', 'BADDOC'],
      getSignals: async (sym) => {
        if (sym === 'BADDOC') throw new Error('corrupt doc');
        return { [V1L]: entry() };
      },
      getEquityQuotes: async () => quotesFor({ AAPL: 250 }),
    });
    const summary = await runAutoPaperIngestFill({ runId: 'r1', marketDate: TODAY }, SCOPE, deps);
    assert.equal(summary.created, 1);
    assert.equal(summary.errors.length, 1);
    assert.equal(summary.errors[0].symbol, 'BADDOC');
    assert.equal(fills[0].dims.symbol, 'AAPL');
  });

  it('symbol meta fetched once per symbol across multiple signal types', async () => {
    let metaCalls = 0;
    const { deps } = fillDeps({
      listCandidates: async () => ['AAPL'],
      listMembers: async () => ['AAPL'],
      getSignals: async () => ({ [V1L]: entry(), [V2S]: entry({ direction: StSignalDirection.SHORT, signalType: V2S }) }),
      getSymbolMeta: async () => {
        metaCalls++;
        return { sector: 'TECHNOLOGY' };
      },
      getEquityQuotes: async () => quotesFor({ AAPL: 250 }),
    });
    const summary = await runAutoPaperIngestFill({ runId: 'r1', marketDate: TODAY }, SCOPE, deps);
    assert.equal(summary.created, 2);
    assert.equal(metaCalls, 1);
  });

  it('tradeId is keyed on barDate — a next-day re-dispatch dedupes', async () => {
    const lookedUp: string[] = [];
    const { deps, fills } = fillDeps({
      listCandidates: async () => ['AAPL'],
      listMembers: async () => ['AAPL'],
      getSignals: async () => ({ [V1L]: entry() }),
      getEquityQuotes: async () => quotesFor({ AAPL: 250 }),
      getTrade: async (id) => {
        lookedUp.push(id);
        return null;
      },
      now: () => new Date('2026-10-09T20:00:00Z'), // dispatch day ≠ bar day
    });
    await runAutoPaperIngestFill({ runId: 'r1', marketDate: TODAY }, SCOPE, deps);
    assert.equal(lookedUp[0], `261008-sig-AAPL-EQV1L`); // 261008 = barDate
    assert.equal(fills[0].tradeId, lookedUp[0]);
  });

  it('passes scope.ownerUid to listMembers (pin the user-scoped list doc)', async () => {
    const ownerUids: (string | undefined)[] = [];
    const { deps } = fillDeps({
      listCandidates: async () => ['AAPL'],
      listMembers: async (_key, uid) => {
        ownerUids.push(uid);
        return ['AAPL'];
      },
      getSignals: async () => ({ [V1L]: entry() }),
      getEquityQuotes: async () => quotesFor({ AAPL: 250 }),
    });
    await runAutoPaperIngestFill(
      { runId: 'r1', marketDate: TODAY },
      { ...SCOPE, ownerUid: 'u1' },
      deps,
    );
    assert.deepEqual(ownerUids, ['u1']);
  });

  it('a writeRawQuote failure blocks that signal (errors, no fill) — retry self-heals', async () => {
    const { deps, fills } = fillDeps({
      listCandidates: async () => ['AAPL'],
      listMembers: async () => ['AAPL'],
      getSignals: async () => ({ [V1L]: entry() }),
      getEquityQuotes: async () => quotesFor({ AAPL: 250 }),
      writeRawQuote: async () => {
        throw new Error('firestore unavailable');
      },
    });
    const summary = await runAutoPaperIngestFill({ runId: 'r1', marketDate: TODAY }, SCOPE, deps);
    assert.equal(summary.created, 0);
    assert.equal(summary.errors.length, 1);
    assert.equal(fills.length, 0); // no dangling rawQuoteRef on a committed trade
  });

  it('invalid barDate is filtered, not crashed on', async () => {
    const { deps, fills } = fillDeps({
      listCandidates: async () => ['AAPL'],
      listMembers: async () => ['AAPL'],
      getSignals: async () => ({ [V1L]: entry({ barDate: 'bogus' }) }),
      getEquityQuotes: async () => quotesFor({ AAPL: 250 }),
    });
    const summary = await runAutoPaperIngestFill({ runId: 'r1', marketDate: TODAY }, SCOPE, deps);
    assert.equal(summary.filtered, 1);
    assert.equal(fills.length, 0);
  });

  it('a concurrent-create throw counts as deduped, not a failure', async () => {
    const { deps } = fillDeps({
      listCandidates: async () => ['AAPL'],
      listMembers: async () => ['AAPL'],
      getSignals: async () => ({ [V1L]: entry() }),
      getEquityQuotes: async () => quotesFor({ AAPL: 250 }),
      applyEntryFill: async () => {
        throw new Error('paper trade x already exists');
      },
    });
    const summary = await runAutoPaperIngestFill({ runId: 'r1', marketDate: TODAY }, SCOPE, deps);
    assert.equal(summary.deduped, 1);
    assert.equal(summary.created, 0);
  });

  it('quote failure skips the symbol, others proceed', async () => {
    const { deps, fills } = fillDeps({
      listCandidates: async () => ['AAPL', 'NOPE'],
      listMembers: async () => ['AAPL', 'NOPE'],
      getSignals: async () => ({ [V1L]: entry() }),
      getEquityQuotes: async () => quotesFor({ AAPL: 250 }), // NOPE missing
    });
    const summary = await runAutoPaperIngestFill({ runId: 'r1', marketDate: TODAY }, SCOPE, deps);
    assert.equal(summary.created, 1);
    assert.equal(summary.quoteFailed, 1);
    assert.equal(fills[0].dims.symbol, 'AAPL');
  });

  it('global capture stamps captureList=*', async () => {
    const { deps, fills } = fillDeps({
      listCandidates: async () => ['AAPL'],
      getSignals: async () => ({ [V1L]: entry() }),
      getEquityQuotes: async () => quotesFor({ AAPL: 250 }),
    });
    await runAutoPaperIngestFill({ runId: 'r1', marketDate: TODAY }, GLOBAL, deps);
    assert.equal(fills[0].tradeOverrides.captureList, '*');
  });
});

// signalEntriesFromDoc specs moved to tests/functions/signal-entries-from-doc.test.ts (#931)

// ── #1002 — canonical st-order-tickets emission ────────────────────────────

type EmitCall = EmitStOrderTicketInput;

/** Spy tickets dep — records emit/markFilled/markFailed into `calls`. */
function spyTickets(calls: string[]) {
  const emits: EmitCall[] = [];
  const fills: string[] = [];
  const fails: string[] = [];
  return {
    emits,
    fills,
    fails,
    dep: {
      emit: async (input: EmitCall) => {
        calls.push('emit');
        emits.push(input);
        return `pap_${input.idSeed}`;
      },
      markFilled: async (id: string): Promise<StTicketTransitionResult> => {
        calls.push('markFilled');
        fills.push(id);
        return { applied: true, ticketId: id, to: 'filled' };
      },
      markFailed: async (id: string): Promise<StTicketTransitionResult> => {
        calls.push('markFailed');
        fails.push(id);
        return { applied: true, ticketId: id, to: 'failed' };
      },
    },
  };
}

function ticketDeps(calls: string[], over: Parameters<typeof fillDeps>[0] = {}) {
  const spy = spyTickets(calls);
  return { spy, ...fillDeps({ tickets: spy.dep, ...over }) };
}

describe('runAutoPaperIngestFill — st-order-tickets emission (#1002)', () => {
  const base = () => ({
    listCandidates: async () => ['AAPL'],
    listMembers: async () => ['AAPL'],
    getSignals: async () => ({ [V1L]: entry() }),
    getEquityQuotes: async () => quotesFor({ AAPL: 250.5 }),
  });

  it('stages a signal/auto/paper ticket BEFORE the ledger write, marks it filled', async () => {
    const calls: string[] = [];
    const { deps, spy } = ticketDeps(calls, base());
    // Wrap the default fill dep — asserts ordering at the seam itself.
    const origFill = deps.applyEntryFill;
    deps.applyEntryFill = (input) => {
      assert.ok(spy.emits.length > 0, 'ticket emitted before the ledger write');
      calls.push('applyEntryFill');
      return origFill(input);
    };
    await runAutoPaperIngestFill({ runId: 'r1', marketDate: TODAY }, SCOPE, deps);

    assert.deepEqual(calls, ['emit', 'applyEntryFill', 'markFilled']);
    assert.equal(spy.emits.length, 1);
    const t = spy.emits[0];
    assert.equal(t.mode, 'paper');
    assert.equal(t.auto, true);
    assert.deepEqual(t.origin, {
      type: 'signal',
      signalId: `AAPL_${BARDATE}_${V1L}`,
      runId: 'r1',
    });
    assert.equal(t.terms.symbol, 'AAPL');
    assert.equal(t.terms.side, 'buy');
    assert.equal(t.terms.quantity, 1);
    assert.equal(t.accountTarget, 'acct-auto-paper');
    assert.equal(t.userId, AUTO_PAPER_USER_ID);
    assert.equal(t.signalContext?.signalType, V1L);
    assert.equal(t.signalContext?.barDate, BARDATE);
    // idSeed is the tradeId → the pap_ id is deterministic across retries
    assert.equal(spy.fills[0], `pap_${spy.emits[0].idSeed}`);
  });

  it('emits one ticket per signal (V1 + V2 same symbol → two tickets)', async () => {
    const calls: string[] = [];
    const { deps, spy } = ticketDeps(calls, {
      ...base(),
      getSignals: async () => ({ [V1L]: entry(), [V2S]: entry({ direction: StSignalDirection.SHORT, signalType: V2S }) }),
    });
    await runAutoPaperIngestFill({ runId: 'r1', marketDate: TODAY }, SCOPE, deps);
    assert.equal(spy.emits.length, 2);
    assert.deepEqual(
      calls.filter((c) => c === 'markFilled').length,
      2,
      'each emitted ticket is filled',
    );
  });

  it('emit failure is fail-soft — the ledger fill still runs', async () => {
    const calls: string[] = [];
    const spy = spyTickets(calls);
    spy.dep.emit = async () => {
      calls.push('emit');
      throw new Error('canonical write down');
    };
    const { deps, fills } = fillDeps({ ...base(), tickets: spy.dep });
    const summary = await runAutoPaperIngestFill({ runId: 'r1', marketDate: TODAY }, SCOPE, deps);
    assert.equal(summary.created, 1, 'fill proceeds despite emit throw');
    assert.equal(fills.length, 1);
    assert.equal(spy.fails.length, 0, 'no ticket id → no markFailed');
  });

  it('fill failure flips the emitted ticket to failed with lastError', async () => {
    const calls: string[] = [];
    const { deps, spy } = ticketDeps(calls, {
      ...base(),
      applyEntryFill: async () => {
        calls.push('applyEntryFill');
        throw new Error('ledger blew up');
      },
    });
    const summary = await runAutoPaperIngestFill({ runId: 'r1', marketDate: TODAY }, SCOPE, deps);
    assert.equal(summary.errors.length, 1);
    assert.equal(spy.fails.length, 1);
    assert.deepEqual(calls, ['emit', 'applyEntryFill', 'markFailed']);
  });

  it('already-existing trade race still resolves the ticket as filled', async () => {
    const calls: string[] = [];
    const { deps, spy } = ticketDeps(calls, {
      ...base(),
      applyEntryFill: async () => {
        throw new Error('trade already exists');
      },
    });
    const summary = await runAutoPaperIngestFill({ runId: 'r1', marketDate: TODAY }, SCOPE, deps);
    assert.equal(summary.deduped, 1);
    assert.equal(spy.fills.length, 1, 'concurrent creator won → ticket filled, not failed');
    assert.equal(spy.fails.length, 0);
  });
});
