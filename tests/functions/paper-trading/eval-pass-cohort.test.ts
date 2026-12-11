/**
 * @topic #553 — Paper Trading Infra
 * @thread #1829 — Signal Option Expressions (task #1847)
 *
 * Cohort exit: a real ledger close on a trade carrying `positionGroupId`
 * sweeps the group's OPEN option members at the same day's mark — the
 * stock's exit IS their exit (option members carry no variantRuns).
 * Covers both the live governing close and the straggler heal: a CLOSED
 * stock whose members were minted after its exit (already-exited stock
 * at accept) closes them at the exit fill's date mark on the next pass.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { TradeSide } from '../../../shared/common';
import { OptionType, OptionQuoteSource } from '../../../shared/options-common';
import {
  CURATED_GOVERNING_POLICY,
  PaperTradeSource,
  PaperTradeStatus,
  PaperTradingKind,
  type PaperAccount,
  type PaperTrade,
  type VariantRun,
} from '../../../shared/paper-trading-contracts';
import {
  runExitEvalPass,
  type ExitEvalDeps,
} from '../../../functions/src/paper-trading/exits/eval-pass';
import type { ExitFillInput } from '../../../functions/src/paper-trading/ledger';

const DATE = '2026-09-10';
const STOCK_EXIT = '2026-09-05';
const GROUP = 'QQQM-260901-grp-01';

function run(variantKey: string, governing: boolean): VariantRun {
  return { variantKey, governing, state: 'ACTIVE', workingState: {} };
}

/** The cohort's governing member — a share-legs signal trade. */
function stock(overrides: Partial<PaperTrade> = {}): PaperTrade {
  return {
    kind: PaperTradingKind.TRADE,
    id: 'stock-1',
    status: PaperTradeStatus.OPEN,
    source: PaperTradeSource.SIGNAL,
    userId: 'auto-paper',
    strategyInstanceId: '',
    symbol: 'QQQM',
    expression: 'SIGNAL_LONG',
    governingVariant: 'initial-stop-10',
    positionGroupId: GROUP,
    order: { side: TradeSide.LONG, type: 'MARKET', quantity: 7 },
    fills: [
      { fillId: 'entry-stock-1', role: 'entry', date: '2026-09-01', price: 100, quantity: 7, quoteSource: OptionQuoteSource.SDS_BARS },
    ],
    legs: [
      { kind: 'share', side: TradeSide.LONG, quantity: 7, multiplier: 1, entryMark: 100, lastMark: 100 },
    ],
    // -11% vs entry → initial-stop-10 fires on LONG.
    marks: { [DATE]: { mark: 89, underlyingClose: 89 } },
    variantRuns: [run('initial-stop-10', true)],
    variantKeys: ['initial-stop-10'],
    realizedPnl: 0,
    unrealizedPnl: 0,
    createdAt: '2026-09-01T12:00:00Z',
    updatedAt: '2026-09-01T12:00:00Z',
    ...overrides,
  };
}

/** A minted expression member — OPEN option trade, NO variantRuns. */
function member(
  id: string,
  marks: Record<string, { mark: number }>,
  overrides: Partial<PaperTrade> = {},
): PaperTrade {
  return {
    kind: PaperTradingKind.TRADE,
    id,
    status: PaperTradeStatus.OPEN,
    source: PaperTradeSource.SIGNAL,
    userId: 'auto-paper',
    strategyInstanceId: '',
    symbol: 'QQQM',
    expression: 'cds-45-40-15',
    governingVariant: 'none',
    positionGroupId: GROUP,
    order: { side: TradeSide.LONG, type: 'MARKET', quantity: 4 },
    fills: [
      { fillId: `entry-${id}`, role: 'entry', date: '2026-09-01', price: 4.0, quantity: 4, quoteSource: OptionQuoteSource.AV_EOD },
    ],
    legs: [
      {
        kind: 'option',
        side: TradeSide.LONG,
        quantity: 4,
        multiplier: 100,
        entryMark: 4.0,
        lastMark: 4.0,
        contractID: 'QQQM261016C00100000',
        type: OptionType.CALL,
        strike: 100,
        expiration: '2026-10-16',
      },
    ],
    marks,
    variantRuns: [],
    variantKeys: [],
    realizedPnl: 0,
    unrealizedPnl: 0,
    createdAt: '2026-09-01T12:00:00Z',
    updatedAt: '2026-09-01T12:00:00Z',
    ...overrides,
  };
}

interface Spy {
  exits: ExitFillInput[];
  runUpdates: { tradeId: string; run: VariantRun }[];
  cohortLookups: string[];
}

const exitFor = (spy: Spy, tradeId: string) =>
  spy.exits.find((e) => e.tradeId === tradeId);

function makeDeps(
  trades: PaperTrade[],
  membersByGroup: Record<string, PaperTrade[]>,
  spy: Spy,
  overrides: Partial<ExitEvalDeps> = {},
): ExitEvalDeps {
  return {
    listTrades: async () => trades,
    applyExit: async (input) => {
      spy.exits.push(input);
      const account: PaperAccount = {
        kind: PaperTradingKind.ACCOUNT,
        id: `acct-${input.userId}`,
        userId: input.userId,
        cash: 0,
        equity: 0,
        realizedPnl: 0,
        openTradeCount: 0,
        createdAt: input.now,
        updatedAt: input.now,
      };
      return { trade: trades.find((t) => t.id === input.tradeId)!, account, cashDelta: 0 };
    },
    updateRun: async (tradeId, r) => {
      spy.runUpdates.push({ tradeId, run: r });
    },
    resolveUserId: async (t) => t.userId,
    listOpenOptionTradesByGroup: async (groupId) => {
      spy.cohortLookups.push(groupId);
      return membersByGroup[groupId] ?? [];
    },
    ...overrides,
  };
}

function spy(): Spy {
  return { exits: [], runUpdates: [], cohortLookups: [] };
}

// ── Live governing close sweeps the cohort ───────────────────────────────────

describe('eval-pass cohort exit (#1847)', () => {
  it('governing close on a grouped stock sweeps OPEN option members at their own same-day marks', async () => {
    const m1 = member('mem-1', { [DATE]: { mark: 5.0 } });
    const m2 = member('mem-2', { [DATE]: { mark: 3.0 } });
    const s = spy();
    const deps = makeDeps([stock()], { [GROUP]: [m1, m2] }, s);

    const summary = await runExitEvalPass(DATE, deps);

    assert.equal(summary.governingCloses, 1);
    assert.equal(summary.cohortCloses, 2);
    assert.equal(s.cohortLookups.length, 1);
    assert.equal(s.cohortLookups[0], GROUP);

    const stockExit = exitFor(s, 'stock-1')!;
    assert.equal(stockExit.fill.price, 89);
    const e1 = exitFor(s, 'mem-1')!;
    assert.equal(e1.fill.date, DATE);
    assert.equal(e1.fill.price, 5.0, 'member exits at ITS mark, not the stock\'s');
    assert.equal(e1.fill.quantity, 4);
    assert.equal(e1.fill.role, 'exit');
    assert.equal(e1.userId, 'auto-paper');
    assert.equal(exitFor(s, 'mem-2')!.fill.price, 3.0);
  });

  it('no positionGroupId → no cohort lookup (regression pin)', async () => {
    const s = spy();
    const deps = makeDeps(
      [stock({ positionGroupId: undefined })],
      { [GROUP]: [member('mem-1', { [DATE]: { mark: 5 } })] },
      s,
    );

    const summary = await runExitEvalPass(DATE, deps);

    assert.equal(summary.governingCloses, 1);
    assert.equal(summary.cohortCloses, 0);
    assert.equal(s.cohortLookups.length, 0);
  });

  it('dep absent → grouped stock still closes, silently ungrouped (pre-#1847 callers)', async () => {
    const s = spy();
    const deps = makeDeps([stock()], {}, s, {
      listOpenOptionTradesByGroup: undefined,
    });

    const summary = await runExitEvalPass(DATE, deps);

    assert.equal(summary.governingCloses, 1);
    assert.equal(summary.cohortCloses, 0);
    assert.equal(s.exits.length, 1);
    assert.deepEqual(summary.errors, []);
  });

  it('member without a mark on the exit day stays OPEN (error, retryable) — others still close', async () => {
    const m1 = member('mem-1', { [DATE]: { mark: 5.0 } });
    const m2 = member('mem-2', {}); // mark gap → cannot honestly price
    const s = spy();
    const deps = makeDeps([stock()], { [GROUP]: [m1, m2] }, s);

    const summary = await runExitEvalPass(DATE, deps);

    assert.equal(summary.cohortCloses, 1);
    assert.ok(exitFor(s, 'mem-1'));
    assert.equal(exitFor(s, 'mem-2'), undefined);
    assert.ok(summary.errors.some((e) => e.includes('mem-2') && e.includes('mark')));
  });

  it('member close failure is per-member isolated — remaining members still close', async () => {
    const m1 = member('mem-1', { [DATE]: { mark: 5.0 } });
    const m2 = member('mem-2', { [DATE]: { mark: 3.0 } });
    const s = spy();
    const deps = makeDeps([stock()], { [GROUP]: [m1, m2] }, s);
    const inner = deps.applyExit;
    deps.applyExit = async (input) =>
      input.tradeId === 'mem-1' ? Promise.reject(new Error('not open')) : inner(input);

    const summary = await runExitEvalPass(DATE, deps);

    assert.equal(summary.cohortCloses, 1);
    assert.ok(exitFor(s, 'mem-2'));
    assert.ok(summary.errors.some((e) => e.includes('mem-1')));
  });

  it('policy independent closer also sweeps the cohort (any real close, not only governing fires)', async () => {
    const s = spy();
    const s1 = stock({
      governingPolicy: CURATED_GOVERNING_POLICY,
      governingVariant: 'trailing-8',
      variantRuns: [run('trailing-8', true), run('target-50', false)],
      variantKeys: ['trailing-8', 'target-50'],
      marks: { [DATE]: { mark: 150, underlyingClose: 150 } }, // +50% → target-50 fires
    });
    const deps = makeDeps([s1], { [GROUP]: [member('mem-1', { [DATE]: { mark: 6 } })] }, s);

    const summary = await runExitEvalPass(DATE, deps);

    assert.equal(summary.governingCloses, 1);
    assert.equal(summary.cohortCloses, 1);
    assert.ok(exitFor(s, 'mem-1'));
  });
});

// ── Straggler heal: stock already CLOSED before members minted ───────────────

describe('eval-pass cohort exit — straggler heal (#1847)', () => {
  function closedStock(overrides: Partial<PaperTrade> = {}): PaperTrade {
    return stock({
      status: PaperTradeStatus.CLOSED,
      governingVariant: 'target-50',
      fills: [
        { fillId: 'entry-stock-1', role: 'entry', date: '2026-09-01', price: 100, quantity: 7, quoteSource: OptionQuoteSource.SDS_BARS },
        { fillId: 'exit-stock-1', role: 'exit', date: STOCK_EXIT, price: 150, quantity: 7, quoteSource: OptionQuoteSource.RH_MCP },
      ],
      variantRuns: [
        { variantKey: 'target-50', governing: true, state: 'EXITED', workingState: {}, exitEvent: { date: STOCK_EXIT, price: 150, pnl: 350, daysHeld: 4 } },
        run('trailing-8', false),
      ],
      variantKeys: ['target-50', 'trailing-8'],
      ...overrides,
    });
  }

  it('CLOSED stock with stragglers → members close at the stock\'s exit-date mark (already-exited stock at accept)', async () => {
    const m1 = member('mem-1', { [STOCK_EXIT]: { mark: 6.5 }, [DATE]: { mark: 7.0 } });
    const s = spy();
    const deps = makeDeps([closedStock()], { [GROUP]: [m1] }, s);

    const summary = await runExitEvalPass(DATE, deps);

    assert.equal(summary.cohortCloses, 1);
    const e = exitFor(s, 'mem-1')!;
    assert.equal(e.fill.date, STOCK_EXIT, 'member exits ON the stock\'s historical exit date');
    assert.equal(e.fill.price, 6.5, 'priced at the member\'s mark on that date, not today\'s');
    assert.equal(e.fill.quoteSource, OptionQuoteSource.AV_EOD, 'historical marks come from the AV backfill');
    assert.equal(summary.errors.length, 0);
    // Members carry no variantRuns — they never appear in run updates.
    assert.equal(s.runUpdates.filter((u) => u.tradeId === 'mem-1').length, 0);
  });

  it('straggler without a mark on the exit date is skipped loudly (retries next pass)', async () => {
    const m1 = member('mem-1', { [DATE]: { mark: 7.0 } }); // no mark at STOCK_EXIT
    const s = spy();
    const deps = makeDeps([closedStock()], { [GROUP]: [m1] }, s);

    const summary = await runExitEvalPass(DATE, deps);

    assert.equal(summary.cohortCloses, 0);
    assert.equal(exitFor(s, 'mem-1'), undefined);
    assert.ok(summary.errors.some((e) => e.includes('mem-1') && e.includes(STOCK_EXIT)));
  });

  it('rerun-safe: dep returns only OPEN members — a second pass finds none to close', async () => {
    const m1 = member('mem-1', { [STOCK_EXIT]: { mark: 6.5 } });
    const live = { [GROUP]: [m1] };
    const s = spy();
    const deps = makeDeps([closedStock()], live, s, {
      // Mirror prod: members drop out of the listing once closed.
      listOpenOptionTradesByGroup: async (groupId) => {
        s.cohortLookups.push(groupId);
        return (live[groupId] ?? []).filter((t) => t.status === PaperTradeStatus.OPEN);
      },
    });
    const inner = deps.applyExit;
    deps.applyExit = async (input) => {
      const t = (live[GROUP] ?? []).find((m) => m.id === input.tradeId);
      if (t) t.status = PaperTradeStatus.CLOSED;
      return inner(input);
    };

    const first = await runExitEvalPass(DATE, deps);
    const second = await runExitEvalPass(DATE, deps);

    assert.equal(first.cohortCloses, 1);
    assert.equal(second.cohortCloses, 0);
    assert.equal(s.exits.filter((e) => e.tradeId === 'mem-1').length, 1, 'closed once total');
  });
});
