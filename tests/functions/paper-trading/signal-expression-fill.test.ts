/**
 * @topic #553 — Paper Trading Infra
 * @thread #1829 — Signal Option Expressions (task #1844)
 *
 * signal-expression-fill: per-ticket fill for staged `pap_*` tickets
 * carrying `terms.expressionLegs` (the frozen signal fan-out recipe).
 * Two resolution branches keyed on `signalDate` vs `marketDate`:
 *  - historical (`signalDate < marketDate`): per-leg SA pick-doc cell
 *    (`partnerOptionsDeltaPicksV1`, year-sharded on signalDate's year) →
 *    `days[signalDate]` → contract + mark + underlyingClose;
 *  - live (`signalDate == marketDate`): `selectContractAtCoordinate` per
 *    leg over RH `callTool` chains/instruments/quotes.
 * All-or-nothing mint via `applyEntryFill` (`floor(dollarAmount/netDebit)`
 * contracts; `oversize` → terminal `unfillable`), `groups.addMembers`,
 * then mark backfill over the pick-doc→today trading days via the AV EOD
 * provider.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { TradeSide } from '../../../shared/common';
import { OptionQuoteSource, OptionType } from '../../../shared/options-common';
import {
  PaperTradeSource,
  PaperTradeStatus,
  PaperTradingKind,
  type PaperMark,
  type PaperTrade,
} from '../../../shared/paper-trading-contracts';
import type { PickDocDayEntry, PickDocument } from '../../../shared/options-replay-contracts';
import type { PickDocShardRequest } from '../../../functions/src/options-replay/pick-doc-client';
import type { HistoricalOptionContract } from '../../../functions/src/types/partner';
import type { StOrderTicket } from '../../../shared/st-order-tickets';
import {
  fillSignalExpressionTickets,
  fillSignalExpressionTicketsByIds,
  type SignalExpressionFillDeps,
} from '../../../functions/src/paper-trading/passes/signal-expression-fill';
import type { EntryFillInput } from '../../../functions/src/paper-trading/ledger';

const MARKET_DATE = '2026-11-24'; // Tue
const SIGNAL_DATE = '2026-11-20'; // Fri — historical branch
const NOW = new Date('2026-11-24T19:30:00.000Z');
const SEED = 'QQQ_2026-11-20_D_SIG:cds-45-40-15';
const TICKET_ID = `pap_${SEED}`;
const GROUP_ID = 'QQQ-261120-grp-01';
const TRADE_ID = 'QQQ-261120-sig-CDS-45-40-15-01';

const CDS_LEGS = [
  { kind: 'option' as const, type: OptionType.CALL, targetDelta: 0.4, dte: 45, side: TradeSide.LONG },
  { kind: 'option' as const, type: OptionType.CALL, targetDelta: 0.15, dte: 45, side: TradeSide.SHORT },
];

function stagedTicket(overrides: Partial<StOrderTicket> = {}): StOrderTicket {
  return {
    id: TICKET_ID,
    origin: {
      type: 'signal',
      signalId: 'QQQ_2026-11-20_D_SIG',
      positionGroupId: GROUP_ID,
    },
    auto: false,
    mode: 'paper',
    terms: {
      symbol: 'QQQ',
      side: 'buy',
      instrument: 'option',
      dollarAmount: 1000,
      orderType: 'market',
      expressionLegs: CDS_LEGS,
      expressionVariantId: 'cds-45-40-15',
      signalDate: SIGNAL_DATE,
    },
    state: 'staged',
    refId: 'ref-1',
    accountTarget: 'acct-user1',
    userId: 'user1',
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    ...overrides,
  };
}

/** Pick-doc shard keyed on the leg's deltaPct — 40Δ pick vs 15Δ pick. */
function pickDoc(day: PickDocument['days']): PickDocument {
  return {
    symbol: 'QQQ',
    type: OptionType.CALL,
    targetDelta: 0.4,
    expiry: { mode: 'nearestDte', dte: 45 },
    gridVersion: 1,
    firstDate: '2026-01-02',
    lastDate: '2026-12-31',
    pickCount: 1,
    missCount: 0,
    days: day,
  };
}

const LEG40_PICK = {
  underlyingClose: 585.5,
  contractId: 'QQQ260102C00560000',
  expiration: '2026-01-02',
  dte: 43,
  strike: 560,
  delta: 0.41,
  iv: 0.31,
  mark: 5.2,
  bid: 5.1,
  ask: 5.3,
  volume: 1200,
  openInterest: 9000,
};
const LEG15_PICK = {
  underlyingClose: 585.5,
  contractId: 'QQQ260102C00580000',
  expiration: '2026-01-02',
  dte: 43,
  strike: 580,
  delta: 0.16,
  iv: 0.28,
  mark: 2.1,
  bid: 2.0,
  ask: 2.2,
  volume: 800,
  openInterest: 7000,
};

/** Default shard fixtures: 40Δ leg picks 560C@5.20, 15Δ leg picks 580C@2.10. */
function shardFor(
  req: PickDocShardRequest,
  leg40Day: PickDocDayEntry = LEG40_PICK,
  leg15Day: PickDocDayEntry = LEG15_PICK,
): PickDocument {
  const day = req.deltaPct === 40 ? { [SIGNAL_DATE]: leg40Day } : { [SIGNAL_DATE]: leg15Day };
  return pickDoc(day);
}

// ── Live-branch MCP fixtures (signalDate == marketDate) ────────────────────
const LIVE_CHAIN = {
  data: {
    chains: [
      { id: 'chain-1', symbol: 'QQQ', expiration_dates: ['2026-12-19', '2027-01-16'] },
    ],
  },
};
const LIVE_INSTRUMENTS = {
  data: {
    instruments: [
      { id: 'inst-560c', chain_symbol: 'QQQ', expiration_date: '2027-01-16', strike_price: '560', type: 'call' },
      { id: 'inst-580c', chain_symbol: 'QQQ', expiration_date: '2027-01-16', strike_price: '580', type: 'call' },
      { id: 'inst-600c', chain_symbol: 'QQQ', expiration_date: '2027-01-16', strike_price: '600', type: 'call' },
    ],
  },
};
const LIVE_QUOTES = {
  data: {
    results: [
      { instrument_id: 'inst-560c', quote: { adjusted_mark_price: '6.00', delta: '0.41' } },
      { instrument_id: 'inst-580c', quote: { adjusted_mark_price: '4.00', delta: '0.31' } },
      { instrument_id: 'inst-600c', quote: { adjusted_mark_price: '2.50', delta: '0.16' } },
    ],
  },
};

function makeDeps(overrides: Partial<SignalExpressionFillDeps> = {}) {
  const shardCalls: PickDocShardRequest[] = [];
  const toolCalls: { name: string; args: Record<string, unknown> }[] = [];
  const entryFills: EntryFillInput[] = [];
  const ticketFills: { ticketId: string; price: number; qty: number }[] = [];
  const ticketUnfillable: { ticketId: string; category: string }[] = [];
  const ticketErrors: { ticketId: string; category: string }[] = [];
  const memberAdds: { groupId: string; tradeIds?: string[] }[] = [];
  const marksAppended: { tradeId: string; date: string; mark: PaperMark }[] = [];
  const eodCalls: { symbol: string; date?: string }[] = [];

  const deps: SignalExpressionFillDeps = {
    pickDoc: async (req) => shardFor(req),
    avProvider: {
      getEodChain: async (symbol, asOfDate) => {
        eodCalls.push({ symbol, date: asOfDate });
        const marks: Record<string, { m40: string; m15: string }> = {
          '2026-11-23': { m40: '5.50', m15: '2.20' },
          '2026-11-24': { m40: '5.80', m15: '2.30' },
        };
        const m = marks[asOfDate ?? ''];
        if (!m) return [];
        return [
          { contractID: 'QQQ260102C00560000', mark: m.m40 },
          { contractID: 'QQQ260102C00580000', mark: m.m15 },
        ] as HistoricalOptionContract[];
      },
    },
    callTool: async (name, args) => {
      toolCalls.push({ name, args });
      if (name.endsWith('get_option_chains')) return LIVE_CHAIN;
      if (name.endsWith('get_option_instruments')) return LIVE_INSTRUMENTS;
      if (name.endsWith('get_option_quotes')) return LIVE_QUOTES;
      throw new Error(`unexpected tool ${name}`);
    },
    applyEntryFill: async (input) => {
      entryFills.push(input);
      return {};
    },
    listTradesByTicketId: overrides.listTradesByTicketId ?? (async () => []),
    listTradeDocIdsByPrefix: overrides.listTradeDocIdsByPrefix ?? (async () => []),
    getTicket: overrides.getTicket ?? (async (ticketId) => ({ ...stagedTicket(), id: ticketId })),
    recordTicketError: async (ticketId, error) => {
      ticketErrors.push({ ticketId, category: error.category });
    },
    markTicketFilled: async (ticketId, fill) => {
      ticketFills.push({ ticketId, price: fill.averagePrice, qty: fill.filledQty });
    },
    markTicketUnfillable: async (ticketId, error) => {
      ticketUnfillable.push({ ticketId, category: error.category });
    },
    groups: {
      addMembers: async (groupId, members) => {
        memberAdds.push({ groupId, tradeIds: members.tradeIds });
        return true;
      },
    },
    listTradingDays: async (fromExclusive, throughInclusive) => {
      if (fromExclusive === SIGNAL_DATE && throughInclusive === MARKET_DATE) {
        return ['2026-11-23', '2026-11-24'];
      }
      return [];
    },
    appendMark: async (tradeId, date, mark) => {
      marksAppended.push({ tradeId, date, mark });
    },
    now: () => NOW,
    ...overrides,
  };
  // Recording wraps the RESOLVED impl — assigned post-spread so an
  // overriding pickDoc is still tracked in `shardCalls`.
  const resolvedPickDoc = deps.pickDoc;
  if (resolvedPickDoc) {
    deps.pickDoc = async (req) => {
      shardCalls.push(req);
      return resolvedPickDoc(req);
    };
  }
  return {
    deps,
    shardCalls,
    toolCalls,
    entryFills,
    ticketFills,
    ticketUnfillable,
    ticketErrors,
    memberAdds,
    marksAppended,
    eodCalls,
  };
}

describe('fillSignalExpressionTickets — pick-doc branch (#1844)', () => {
  it('resolves both legs, mints one multi-leg trade, joins the group, fills the ticket', async () => {
    const { deps, entryFills, ticketFills, memberAdds } = makeDeps();
    const summary = await fillSignalExpressionTickets([stagedTicket()], MARKET_DATE, deps);

    assert.equal(summary.filled, 1);
    assert.equal(summary.errors.length, 0);
    assert.equal(entryFills.length, 1);

    const entry = entryFills[0];
    // Signal-date mint — the contract segment is omitted (no single contract).
    assert.equal(entry.tradeId, TRADE_ID);
    assert.equal(entry.userId, 'user1');
    assert.equal(entry.order.side, TradeSide.LONG);
    assert.equal(entry.order.quantity, 3); // floor(1000 / (3.10 × 100))
    assert.equal(entry.fill.price, 3.1); // net debit/share
    assert.equal(entry.fill.quantity, 3);
    assert.equal(entry.fill.date, SIGNAL_DATE);
    assert.equal(entry.fill.quoteSource, OptionQuoteSource.AV_EOD);
    // legs carry the resolved contracts with signed sides
    assert.equal(entry.legs.length, 2);
    const [l1, l2] = entry.legs;
    if (l1.kind === 'option') {
      assert.equal(l1.contractID, 'QQQ260102C00560000');
      assert.equal(l1.side, TradeSide.LONG);
      assert.equal(l1.quantity, 3);
      assert.equal(l1.entryMark, 5.2);
    }
    if (l2.kind === 'option') {
      assert.equal(l2.contractID, 'QQQ260102C00580000');
      assert.equal(l2.side, TradeSide.SHORT);
      assert.equal(l2.entryMark, 2.1);
    }
    // signalDate's marks seed via the pick-doc underlying close
    assert.equal(entry.underlyingClose, 585.5);
    // dims — lineage + group stamp
    assert.equal(entry.dims.source, PaperTradeSource.SIGNAL);
    assert.equal(entry.dims.symbol, 'QQQ');
    assert.equal(entry.dims.expression, 'cds-45-40-15');
    assert.equal(entry.dims.positionGroupId, GROUP_ID);
    assert.equal(entry.dims.ticket?.ticketId, TICKET_ID);
    assert.equal(entry.dims.ticket?.refId, 'ref-1');

    assert.deepEqual(memberAdds, [{ groupId: GROUP_ID, tradeIds: [TRADE_ID] }]);
    assert.deepEqual(ticketFills, [{ ticketId: TICKET_ID, price: 3.1, qty: 3 }]);
  });

  it('fetches each leg shard keyed on the leg coordinate + signalDate year', async () => {
    const { deps, shardCalls } = makeDeps();
    await fillSignalExpressionTickets([stagedTicket()], MARKET_DATE, deps);

    assert.deepEqual(
      shardCalls.map((r) => ({ ...r })),
      [
        { symbol: 'QQQ', type: OptionType.CALL, deltaPct: 40, dte: 45, year: 2026 },
        { symbol: 'QQQ', type: OptionType.CALL, deltaPct: 15, dte: 45, year: 2026 },
      ],
    );
  });

  it('keys the shard on signalDate’s year, not the market year (Dec-31 boundary)', async () => {
    const ticket = stagedTicket({
      terms: { ...stagedTicket().terms, signalDate: '2025-12-31' },
    });
    const { deps, shardCalls, entryFills } = makeDeps({
      pickDoc: async (req) => {
        const pick = req.deltaPct === 40 ? LEG40_PICK : LEG15_PICK;
        return pickDoc({ '2025-12-31': pick });
      },
    });
    await fillSignalExpressionTickets([ticket], '2026-01-05', deps);

    assert.ok(shardCalls.length > 0);
    for (const req of shardCalls) assert.equal(req.year, 2025);
    assert.equal(entryFills[0].fill.date, '2025-12-31');
  });

  it('leaves the ticket staged when the day-entry is absent (SA publishes overnight)', async () => {
    const { deps, ticketErrors, ticketUnfillable, entryFills } = makeDeps({
      pickDoc: async () => pickDoc({}), // no entry for signalDate
    });
    const summary = await fillSignalExpressionTickets([stagedTicket()], MARKET_DATE, deps);

    assert.equal(summary.skipped, 1);
    assert.equal(summary.unfillable, 0);
    assert.equal(entryFills.length, 0);
    assert.deepEqual(ticketErrors, [{ ticketId: TICKET_ID, category: 'no_day_entry' }]);
    assert.equal(ticketUnfillable.length, 0);
  });

  it('marks the ticket unfillable when a leg reports no_chain', async () => {
    const { deps, ticketUnfillable, entryFills, ticketFills } = makeDeps({
      pickDoc: async (req) =>
        shardFor(req, LEG40_PICK, { status: 'no_chain', underlyingClose: 585.5 }),
    });
    const summary = await fillSignalExpressionTickets([stagedTicket()], MARKET_DATE, deps);

    assert.equal(summary.unfillable, 1);
    assert.equal(entryFills.length, 0);
    assert.equal(ticketFills.length, 0);
    assert.deepEqual(ticketUnfillable, [{ ticketId: TICKET_ID, category: 'no_chain' }]);
  });

  it('marks the ticket unfillable when a leg reports no_match', async () => {
    const { deps, ticketUnfillable } = makeDeps({
      pickDoc: async (req) => shardFor(req, { status: 'no_match' }, LEG15_PICK),
    });
    const summary = await fillSignalExpressionTickets([stagedTicket()], MARKET_DATE, deps);

    assert.equal(summary.unfillable, 1);
    assert.deepEqual(ticketUnfillable, [{ ticketId: TICKET_ID, category: 'no_match' }]);
  });

  it('sizes an exact-boundary debit at the full contract count ($2.50 → qty 4)', async () => {
    const { deps, entryFills } = makeDeps({
      pickDoc: async (req) =>
        shardFor(req, { ...LEG40_PICK, mark: 3.5 }, { ...LEG15_PICK, mark: 1 }),
    });
    await fillSignalExpressionTickets([stagedTicket()], MARKET_DATE, deps);

    // 3.50 − 1.00 = 2.50/share → $250/contract → floor(1000/250) = 4
    assert.equal(entryFills[0].order.quantity, 4);
    assert.equal(entryFills[0].fill.quantity, 4);
  });

  it('marks the ticket unfillable oversize when netDebit > $1000/contract', async () => {
    const { deps, ticketUnfillable, entryFills } = makeDeps({
      pickDoc: async (req) =>
        shardFor(
          req,
          { ...LEG40_PICK, mark: 12 },
          { ...LEG15_PICK, mark: 1 },
        ),
    });
    const summary = await fillSignalExpressionTickets([stagedTicket()], MARKET_DATE, deps);

    assert.equal(summary.unfillable, 1);
    assert.equal(entryFills.length, 0);
    assert.deepEqual(ticketUnfillable, [{ ticketId: TICKET_ID, category: 'oversize' }]);
  });

  it('backfills marks for each trading day after signalDate via the AV provider', async () => {
    const { deps, marksAppended, eodCalls } = makeDeps();
    await fillSignalExpressionTickets([stagedTicket()], MARKET_DATE, deps);

    assert.deepEqual(eodCalls.map((c) => c.date), ['2026-11-23', '2026-11-24']);
    // position mark = Σ signed leg marks (LONG +, SHORT −)
    assert.deepEqual(marksAppended, [
      { tradeId: TRADE_ID, date: '2026-11-23', mark: { mark: 3.3 } },
      { tradeId: TRADE_ID, date: '2026-11-24', mark: { mark: 3.5 } },
    ]);
  });

  it('heals a stamped trade instead of re-minting (resume after markFilled failure)', async () => {
    const stamped: PaperTrade = {
      kind: PaperTradingKind.TRADE,
      id: TRADE_ID,
      status: PaperTradeStatus.OPEN,
      userId: 'user1',
      source: PaperTradeSource.SIGNAL,
      symbol: 'QQQ',
      expression: 'cds-45-40-15',
      governingVariant: 'trailing-8',
      positionGroupId: GROUP_ID,
      order: { side: TradeSide.LONG, type: 'MARKET', quantity: 3 },
      fills: [
        {
          fillId: `entry-${TRADE_ID}`,
          role: 'entry',
          date: SIGNAL_DATE,
          price: 3.1,
          quantity: 3,
          quoteSource: OptionQuoteSource.AV_EOD,
        },
      ],
      legs: [],
      marks: {},
      variantRuns: [],
      variantKeys: [],
      realizedPnl: 0,
      unrealizedPnl: 0,
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
    };
    const { deps, entryFills, ticketFills, memberAdds } = makeDeps({
      listTradesByTicketId: async () => [stamped],
    });
    const summary = await fillSignalExpressionTickets([stagedTicket()], MARKET_DATE, deps);

    assert.equal(summary.filled, 1);
    assert.equal(entryFills.length, 0);
    assert.deepEqual(memberAdds, [{ groupId: GROUP_ID, tradeIds: [TRADE_ID] }]);
    assert.deepEqual(ticketFills, [{ ticketId: TICKET_ID, price: 3.1, qty: 3 }]);
  });

  it('skips a ticket that left staged before the fill (cancel/state wins)', async () => {
    const { deps, entryFills } = makeDeps({
      getTicket: async () => ({ ...stagedTicket(), state: 'filled' }),
    });
    const summary = await fillSignalExpressionTickets([stagedTicket()], MARKET_DATE, deps);

    assert.equal(summary.skipped, 1);
    assert.equal(entryFills.length, 0);
  });
});

describe('fillSignalExpressionTickets — live branch (#1844)', () => {
  const liveTicket = () =>
    stagedTicket({
      terms: { ...stagedTicket().terms, signalDate: MARKET_DATE },
    });

  it('selects contracts over callTool chains, never the pick doc', async () => {
    const { deps, toolCalls, shardCalls, entryFills, ticketFills } = makeDeps();
    const summary = await fillSignalExpressionTickets([liveTicket()], MARKET_DATE, deps);

    assert.equal(summary.filled, 1);
    assert.equal(shardCalls.length, 0);
    assert.ok(toolCalls.some((c) => c.name.endsWith('get_option_chains')));
    assert.ok(toolCalls.some((c) => c.name.endsWith('get_option_quotes')));

    const entry = entryFills[0];
    assert.equal(entry.tradeId, 'QQQ-261124-sig-CDS-45-40-15-01');
    assert.equal(entry.fill.date, MARKET_DATE);
    assert.equal(entry.fill.quoteSource, OptionQuoteSource.RH_MCP);
    // 40Δ leg → 560C@6.00; 15Δ leg → 600C@2.50; net 3.50 → qty 2
    assert.equal(entry.fill.price, 3.5);
    assert.equal(entry.order.quantity, 2);
    const [l1, l2] = entry.legs;
    if (l1.kind === 'option') assert.equal(l1.contractID, 'QQQ270116C00560000');
    if (l2.kind === 'option') assert.equal(l2.contractID, 'QQQ270116C00600000');
    assert.deepEqual(ticketFills, [{ ticketId: TICKET_ID, price: 3.5, qty: 2 }]);
  });

  it('leaves the ticket staged on a live no-contract miss (retry semantics)', async () => {
    const { deps, ticketErrors, ticketUnfillable, entryFills } = makeDeps({
      callTool: async () => ({ data: { chains: [] } }), // no expirations at all
    });
    const summary = await fillSignalExpressionTickets([liveTicket()], MARKET_DATE, deps);

    assert.equal(summary.skipped, 1);
    assert.equal(entryFills.length, 0);
    assert.equal(ticketUnfillable.length, 0);
    assert.deepEqual(ticketErrors, [{ ticketId: TICKET_ID, category: 'no_contract' }]);
  });

  it('does not run the mark backfill for a same-day mint', async () => {
    const { deps, marksAppended } = makeDeps();
    await fillSignalExpressionTickets([liveTicket()], MARKET_DATE, deps);
    assert.equal(marksAppended.length, 0);
  });
});

describe('fillSignalExpressionTickets — guards (#1844)', () => {
  it('stays staged on missing expressionLegs terms', async () => {
    const ticket = stagedTicket({
      terms: { ...stagedTicket().terms, expressionLegs: undefined },
    });
    const { deps, ticketErrors, entryFills } = makeDeps();
    const summary = await fillSignalExpressionTickets([ticket], MARKET_DATE, deps);

    assert.equal(summary.skipped, 1);
    assert.equal(entryFills.length, 0);
    assert.deepEqual(ticketErrors, [{ ticketId: TICKET_ID, category: 'invalid_terms' }]);
  });

  it('surfaces a provider error in the summary without throwing', async () => {
    const { deps } = makeDeps({
      pickDoc: async () => {
        throw new Error('partnerOptionsDeltaPicksV1 upstream 502');
      },
    });
    const summary = await fillSignalExpressionTickets([stagedTicket()], MARKET_DATE, deps);

    assert.equal(summary.errors.length, 1);
    assert.match(summary.errors[0].error, /upstream 502/);
    assert.equal(summary.errors[0].id, TICKET_ID);
  });
});

// ── ByIds adapter — accept-time drain seam (#1846) ─────────────────────────

describe('fillSignalExpressionTicketsByIds (#1846)', () => {
  it('fetches each id via getTicket and drains the resolved tickets', async () => {
    const fetched: string[] = [];
    // Distinct variants per ticket — the real fan-out emits one staged
    // ticket per variant; identical terms would mint colliding trade ids.
    const variants: Record<string, string> = {
      'pap_QQQ_2026-11-20_D_SIG:cds-45-40-15': 'cds-45-40-15',
      'pap_QQQ_2026-11-20_D_SIG:lp-45-30': 'lp-45-30',
    };
    const { deps, entryFills, ticketFills } = makeDeps({
      getTicket: async (ticketId) => {
        fetched.push(ticketId);
        return stagedTicket({
          id: ticketId,
          terms: { ...stagedTicket().terms, expressionVariantId: variants[ticketId] },
        });
      },
    });
    const ids = Object.keys(variants);
    const summary = await fillSignalExpressionTicketsByIds(ids, MARKET_DATE, deps);

    // Adapter fetches once per id; the module's cancel-race re-check
    // fetches each resolved ticket a second time — both observed here.
    assert.deepEqual([...new Set(fetched)].sort(), [...ids].sort());
    assert.equal(summary.filled, 2);
    assert.deepEqual(entryFills.length, 2);
    assert.deepEqual(ticketFills.map((f) => f.ticketId), ids);
  });

  it('skips ids whose ticket is gone — the rest still drain', async () => {
    const { deps, ticketFills } = makeDeps({
      getTicket: async (ticketId) =>
        ticketId === 'pap_gone' ? null : stagedTicket({ id: ticketId }),
    });
    const summary = await fillSignalExpressionTicketsByIds(
      ['pap_gone', TICKET_ID], MARKET_DATE, deps);

    assert.equal(summary.filled, 1);
    assert.deepEqual(ticketFills.map((f) => f.ticketId), [TICKET_ID]);
    assert.equal(summary.errors.length, 0, 'a missing ticket is not an error');
  });

  it('all-miss run is a silent empty summary — no providers touched', async () => {
    const { deps, entryFills } = makeDeps({
      getTicket: async () => null,
    });
    const summary = await fillSignalExpressionTicketsByIds(['pap_gone'], MARKET_DATE, deps);

    assert.deepEqual(summary, { filled: 0, skipped: 0, unfillable: 0, errors: [] });
    assert.equal(entryFills.length, 0);
  });
});

