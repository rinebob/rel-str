/**
 * Specs for position-gallery card mapping utilities (#926/#950).
 *
 * buildPositionCards joins the dashboard store's equity positions (withPnL)
 * with quotes, live orders, symbol profiles, and allocation bucket names
 * into PositionCard view-models. Every input is nullable-degraded — a
 * missing quote/profile/bucket produces null fields, never a missing card.
 */
import { EquityPositionWithPnL } from '../../../portfolio-dashboard.types';
import {
  EquityQuote,
  BrokerOrder,
} from '../../../../../core/robinhood-mcp/types/robinhood-mcp.types';
import type { StSymbolProfile } from '../../../../savant-trader/services/types';
import {
  makeEquityPosition,
  makeEquityQuote,
  makeOrder,
} from '../../../portfolio-dashboard.spec-fixtures';
import { computeProtectedSymbols } from '../../../utils/portfolio-pnl.util';
import {
  buildPositionCards,
  filterPositionCards,
  sortFlatPositionCards,
  groupPositionCards,
  classifyCardOrders,
  orderLineLabel,
  daysHeldFromEntry,
  PositionCard,
  PositionCardFilter,
  PositionGroupDimension,
} from './position-cards.util';

const NOW = new Date('2026-10-11T18:00:00Z');

function makePosition(overrides: Partial<EquityPositionWithPnL> = {}): EquityPositionWithPnL {
  return {
    ...makeEquityPosition(),
    currentPrice: 155,
    pnl: 500,
    pnlPercent: 3.333,
    closed: false,
    entryDate: '2026-10-01T14:00:00Z',
    ...overrides,
  };
}

function makeProfile(overrides: Partial<StSymbolProfile> = {}): StSymbolProfile {
  return {
    symbol: 'AAPL',
    enabled: true,
    createdAt: '2026-01-01T00:00:00Z',
    name: 'Apple Inc.',
    sector: 'Technology',
    industry: 'Consumer Electronics',
    marketCap: 3.5e12,
    marketCapTier: 'mega',
    ...overrides,
  };
}

const NO_FILTERS: PositionCardFilter = { side: 'all', listFilter: 'ALL' };
const NO_LISTS = { symbolLists: {}, exclusiveListKeys: [] as string[], optionsEnabledSymbols: new Set<string>() };

function buildOne(overrides: {
  position?: Partial<EquityPositionWithPnL>;
  quote?: EquityQuote | null;
  orders?: BrokerOrder[];
  profile?: StSymbolProfile | null;
  bucketName?: string | null;
} = {}): PositionCard {
  const position = makePosition(overrides.position);
  const quote = overrides.quote === undefined ? makeEquityQuote() : overrides.quote;
  const profile = overrides.profile === undefined ? makeProfile() : overrides.profile;
  const profiles = profile ? new Map([[profile.symbol.toUpperCase(), profile]]) : new Map<string, StSymbolProfile>();
  const buckets = overrides.bucketName ? new Map([[position.symbol, overrides.bucketName]]) : new Map<string, string>();
  return buildPositionCards(
    '123456789',
    [position],
    quote ? new Map([[quote.symbol, quote]]) : null,
    overrides.orders ?? [],
    profiles,
    buckets,
    NOW,
  )[0];
}

describe('daysHeldFromEntry', () => {
  it('returns calendar days between entry and now', () => {
    expect(daysHeldFromEntry('2026-10-01T14:00:00Z', NOW)).toBe(10);
    expect(daysHeldFromEntry('2026-10-11T00:00:00Z', NOW)).toBe(0);
  });

  it('counts across a month boundary', () => {
    expect(daysHeldFromEntry('2026-09-28T14:00:00Z', NOW)).toBe(13);
  });

  it('returns null without an entry date', () => {
    expect(daysHeldFromEntry(null, NOW)).toBeNull();
  });
});

describe('buildPositionCards', () => {
  it('joins position, quote, profile, and bucket into one card', () => {
    const card = buildOne({ bucketName: 'Growth' });
    expect(card.key).toBe('123456789:AAPL');
    expect(card.symbol).toBe('AAPL');
    expect(card.side).toBe('long');
    expect(card.quantity).toBe(100);
    expect(card.averageCost).toBe(150);
    expect(card.marketPrice).toBe(155);
    expect(card.unrealizedPnl).toBe(500);
    expect(card.unrealizedPnlPct).toBe(3.333);
    expect(card.marketValue).toBe(15500);
    expect(card.daysHeld).toBe(10);
    expect(card.bucketName).toBe('Growth');
    expect(card.companyName).toBe('Apple Inc.');
    expect(card.sector).toBe('Technology');
    expect(card.industry).toBe('Consumer Electronics');
    expect(card.capTier).toBe('mega');
    expect(card.marketCap).toBe(3.5e12);
  });

  it('computes day change from lastTradePrice vs previousClose', () => {
    const card = buildOne();
    expect(card.dayChange).toBeCloseTo(3);
    expect(card.dayChangePct).toBeCloseTo((3 / 152) * 100);
  });

  it('derives side from quantity sign', () => {
    const card = buildOne({ position: { quantity: -40 } });
    expect(card.side).toBe('short');
  });

  it('keeps dayChange instrument-signed for shorts — the component negates at render', () => {
    // lastTradePrice 155 vs previousClose 152 → +3 for the instrument; the
    // facade's dayPnl = dayChange × signed qty depends on the raw sign.
    const card = buildOne({ position: { quantity: -40 } });
    expect(card.dayChange).toBeCloseTo(3);
    expect(card.dayChangePct).toBeCloseTo((3 / 152) * 100);
  });

  it('degrades to null price fields when the quote is missing', () => {
    const card = buildOne({ quote: null, position: { currentPrice: null, pnl: null, pnlPercent: null } });
    expect(card.marketPrice).toBeNull();
    expect(card.dayChange).toBeNull();
    expect(card.dayChangePct).toBeNull();
    expect(card.marketValue).toBeNull();
    expect(card.unrealizedPnl).toBeNull();
  });

  it('degrades day change when previousClose is null', () => {
    const card = buildOne({ quote: makeEquityQuote({ previousClose: null }) });
    expect(card.dayChange).toBeNull();
    expect(card.dayChangePct).toBeNull();
  });

  it('degrades day change when previousClose is zero — full price is not a "change"', () => {
    const card = buildOne({ quote: makeEquityQuote({ previousClose: 0 }) });
    expect(card.dayChange).toBeNull();
    expect(card.dayChangePct).toBeNull();
  });

  it('degrades meta fields when the profile is missing — card still builds', () => {
    const card = buildOne({ profile: null });
    expect(card.companyName).toBeNull();
    expect(card.sector).toBeNull();
    expect(card.marketCap).toBeNull();
    expect(card.marketPrice).toBe(155);
  });

  it('reports bucketName null when the position is unattributed', () => {
    const card = buildOne();
    expect(card.bucketName).toBeNull();
  });

  it('marks the card protected with stop price and distance when a protective stop rests', () => {
    const stop = makeOrder({ side: 'sell', type: 'stop_market', state: 'confirmed', price: null, stopPrice: 145 });
    const card = buildOne({ orders: [stop] });
    expect(card.protected).toBe(true);
    expect(card.stopPrice).toBe(145);
    expect(card.stopDistancePct).toBeCloseTo(((155 - 145) / 155) * 100);
  });

  it('a short is never protected — sell-side stop detection is long-only', () => {
    const stop = makeOrder({ side: 'sell', type: 'stop_market', state: 'confirmed', stopPrice: 140 });
    const cards = buildPositionCards(
      'acct',
      [makePosition({ symbol: 'TSLA', quantity: -5, currentPrice: 155 })],
      null,
      [stop],
      new Map(),
      new Map(),
      NOW,
    );
    expect(cards[0].side).toBe('short');
    expect(cards[0].protected).toBe(false);
    expect(cards[0].stopPrice).toBeNull();
  });

  it('marks the card unprotected when only non-stop orders rest', () => {
    const limit = makeOrder({ side: 'sell', type: 'limit', state: 'confirmed', price: 170 });
    const card = buildOne({ orders: [limit] });
    expect(card.protected).toBe(false);
    expect(card.stopPrice).toBeNull();
    expect(card.stopDistancePct).toBeNull();
  });

  it('carries the symbol live equity orders for the orders popup', () => {
    const stop = makeOrder({ orderId: 'o1', side: 'sell', type: 'stop_market', state: 'confirmed', stopPrice: 145 });
    const limit = makeOrder({ orderId: 'o2', side: 'sell', type: 'limit', state: 'confirmed', price: 170 });
    const otherSymbol = makeOrder({ orderId: 'o3', symbol: 'MSFT', side: 'sell', type: 'limit', state: 'confirmed' });
    const optionOrder = makeOrder({ orderId: 'o4', instrumentType: 'option', side: 'sell', type: 'limit', state: 'confirmed' });
    const card = buildOne({ orders: [stop, limit, otherSymbol, optionOrder] });
    expect(card.openOrders.map((o) => o.orderId)).toEqual(['o1', 'o2']);
  });

  it('returns a card for every position including missing-everything ones', () => {
    const cards = buildPositionCards(
      'acct',
      [makePosition({ symbol: 'AAPL' }), makePosition({ symbol: 'MSFT', entryDate: null, currentPrice: null })],
      null,
      [],
      new Map(),
      new Map(),
      NOW,
    );
    expect(cards.length).toBe(2);
    expect(cards[1].daysHeld).toBeNull();
    expect(cards[1].marketPrice).toBeNull();
  });

  it('produces no card for closed positions — a card exists while shares are held', () => {
    const cards = buildPositionCards(
      'acct',
      [
        makePosition({ symbol: 'AAPL' }),
        makePosition({ symbol: 'MU', quantity: 0, closed: true, averageBuyPrice: null }),
        makePosition({ symbol: 'LRCX', quantity: null, closed: true }),
      ],
      null,
      [],
      new Map(),
      new Map(),
      NOW,
    );
    expect(cards.map((c) => c.symbol)).toEqual(['AAPL']);
  });
});

describe('filterPositionCards', () => {
  const cards = [
    buildPositionCards('a', [makePosition({ symbol: 'AAPL', quantity: 10 })], null, [], new Map(), new Map(), NOW),
    buildPositionCards('a', [makePosition({ symbol: 'MSFT', quantity: -5 })], null, [], new Map(), new Map(), NOW),
  ].flat();

  it('filters by side', () => {
    expect(filterPositionCards(cards, { ...NO_FILTERS, side: 'long' }, NO_LISTS).map((c) => c.symbol)).toEqual(['AAPL']);
    expect(filterPositionCards(cards, { ...NO_FILTERS, side: 'short' }, NO_LISTS).map((c) => c.symbol)).toEqual(['MSFT']);
    expect(filterPositionCards(cards, NO_FILTERS, NO_LISTS).length).toBe(2);
  });

  it('filters by symbol-list membership', () => {
    const lists = { symbolLists: { PRIMARY: ['AAPL'] }, exclusiveListKeys: ['PRIMARY'], optionsEnabledSymbols: new Set<string>() };
    const out = filterPositionCards(cards, { ...NO_FILTERS, listFilter: 'PRIMARY' }, lists);
    expect(out.map((c) => c.symbol)).toEqual(['AAPL']);
  });

  it('derivedSymbols narrows the list pick — intersect, not override (#1988)', () => {
    const lists = {
      symbolLists: { PRIMARY: ['AAPL', 'MSFT'] },
      exclusiveListKeys: ['PRIMARY'],
      optionsEnabledSymbols: new Set<string>(),
      derivedSymbols: new Set(['MSFT']),
    };
    const out = filterPositionCards(cards, { ...NO_FILTERS, listFilter: 'PRIMARY' }, lists);
    expect(out.map((c) => c.symbol)).toEqual(['MSFT']);
    // No derived pick → the same list context yields both members.
    const wide = filterPositionCards(cards, { ...NO_FILTERS, listFilter: 'PRIMARY' }, { ...lists, derivedSymbols: undefined });
    expect(wide.map((c) => c.symbol).sort()).toEqual(['AAPL', 'MSFT']);
  });

  it('empty derived set drops every card — no fallback to the list pool (#1988)', () => {
    const lists = {
      symbolLists: {},
      exclusiveListKeys: [] as string[],
      optionsEnabledSymbols: new Set<string>(),
      derivedSymbols: new Set<string>(),
    };
    expect(filterPositionCards(cards, NO_FILTERS, lists)).toEqual([]);
  });
});

describe('sortFlatPositionCards', () => {
  it('orders by company market cap desc — not position market value', () => {
    const small = buildPositionCards(
      'a', [makePosition({ symbol: 'SMALL', quantity: 10000 })], null, [],
      new Map([['SMALL', makeProfile({ symbol: 'SMALL', marketCap: 1e9 })]]),
      new Map(), NOW,
    )[0];
    const big = buildPositionCards(
      'a', [makePosition({ symbol: 'BIG', quantity: 1 })], null, [],
      new Map([['BIG', makeProfile({ symbol: 'BIG', marketCap: 3e12 })]]),
      new Map(), NOW,
    )[0];
    const out = sortFlatPositionCards([small, big]);
    expect(out.map((c) => c.symbol)).toEqual(['BIG', 'SMALL']);
  });

  it('sorts null marketCap last and ties by symbol', () => {
    const noCap = buildPositionCards(
      'a', [makePosition({ symbol: 'NOCAP' })], null, [], new Map(), new Map(), NOW,
    )[0];
    const a = buildPositionCards(
      'a', [makePosition({ symbol: 'AAA' })], null, [],
      new Map([['AAA', makeProfile({ symbol: 'AAA', marketCap: 5e9 })]]), new Map(), NOW,
    )[0];
    const out = sortFlatPositionCards([noCap, a]);
    expect(out.map((c) => c.symbol)).toEqual(['AAA', 'NOCAP']);
  });

  it('breaks equal market caps by symbol ascending', () => {
    const out = sortFlatPositionCards([
      buildOne({ position: { symbol: 'BETA' }, profile: makeProfile({ symbol: 'BETA', marketCap: 1e9 }) }),
      buildOne({ position: { symbol: 'ALPHA' }, profile: makeProfile({ symbol: 'ALPHA', marketCap: 1e9 }) }),
    ]);
    expect(out.map((c) => c.symbol)).toEqual(['ALPHA', 'BETA']);
  });
});

describe('groupPositionCards', () => {
  const DIM = PositionGroupDimension;

  /** One card per symbol with the given profile/bucket overrides. */
  function card(
    symbol: string,
    opts: { profile?: Partial<StSymbolProfile> | null; bucketName?: string } = {},
  ): PositionCard {
    const profile =
      opts.profile === null ? null : makeProfile({ symbol, ...(opts.profile ?? {}) });
    const profiles = profile
      ? new Map([[symbol.toUpperCase(), profile]])
      : new Map<string, StSymbolProfile>();
    const buckets = opts.bucketName
      ? new Map([[symbol, opts.bucketName]])
      : new Map<string, string>();
    return buildPositionCards('a', [makePosition({ symbol })], null, [], profiles, buckets, NOW)[0];
  }

  it('NONE returns no groups — flat mode renders flatCards', () => {
    expect(groupPositionCards([card('AAPL')], DIM.NONE)).toEqual([]);
  });

  it('BUCKET groups by bucketName, unattributed into (Unassigned)', () => {
    const groups = groupPositionCards(
      [card('AAPL', { bucketName: 'Growth' }), card('MSFT', { bucketName: 'Income' }), card('XYZ')],
      DIM.BUCKET,
    );
    expect(groups.map((g) => g.label)).toEqual(['Growth', 'Income', '(Unassigned)']);
    expect(groups.find((g) => g.label === '(Unassigned)')!.cards.map((c) => c.symbol)).toEqual(['XYZ']);
  });

  it('SECTOR/INDUSTRY/CAP_TIER group by profile field, missing into (Unknown)', () => {
    const cards = [card('AAPL', { profile: { sector: 'Technology' } }), card('NOPROF', { profile: null })];
    expect(groupPositionCards(cards, DIM.SECTOR).map((g) => g.label)).toEqual(['Technology', '(Unknown)']);
    expect(
      groupPositionCards(
        [card('AAPL', { profile: { industry: 'Consumer Electronics' } }), card('NOPROF', { profile: null })],
        DIM.INDUSTRY,
      ).map((g) => g.label),
    ).toEqual(['Consumer Electronics', '(Unknown)']);
    expect(
      groupPositionCards(
        [card('AAPL', { profile: { marketCapTier: 'mega' } }), card('NOPROF', { profile: null })],
        DIM.CAP_TIER,
      ).map((g) => g.label),
    ).toEqual(['MEGA', '(Unknown)']);
  });

  it('uses the display label for cap-tier groups — MEGA, not the raw tier key', () => {
    const groups = groupPositionCards([card('AAPL', { profile: { marketCapTier: 'mega' } })], DIM.CAP_TIER);
    expect(groups[0].label).toBe('MEGA');
    expect(groups[0].key).toBe('CAP_TIER:MEGA');
  });

  it('sinks (Unassigned)/(Unknown) groups last even when their top card ranks first', () => {
    const cards = sortFlatPositionCards([
      card('UNBUCKETED', { profile: { marketCap: 3e12 } }),
      card('SMALL', { bucketName: 'Growth', profile: { marketCap: 1e9 } }),
    ]);
    expect(groupPositionCards(cards, DIM.BUCKET).map((g) => g.label)).toEqual(['Growth', '(Unassigned)']);
    expect(
      groupPositionCards(
        sortFlatPositionCards([
          card('NOSECTOR', { profile: { sector: undefined, marketCap: 3e12 } }),
          card('SMALL', { profile: { sector: 'Technology', marketCap: 1e9 } }),
        ]),
        DIM.SECTOR,
      ).map((g) => g.label),
    ).toEqual(['Technology', '(Unknown)']);
  });

  it('treats empty-string profile fields as missing — (Unknown) sink, not a blank label', () => {
    expect(
      groupPositionCards([card('AAPL', { profile: { sector: '' } })], DIM.SECTOR).map((g) => g.label),
    ).toEqual(['(Unknown)']);
  });

  it('throws on an unhandled dimension rather than collapsing into one unlabeled group', () => {
    expect(() =>
      groupPositionCards([card('AAPL')], 'BOGUS' as PositionGroupDimension),
    ).toThrow('unhandled dimension');
  });

  it('orders groups by dimension value (not top-card cap) and cards within by the flat sort', () => {
    // Flat order: BIG (mega-cap, sector T) > MID (small-cap, sector H) > LOW
    // (mid-cap, sector T) > NOCAP (sector T). Alphabetical labels → H
    // leads even though T holds the mega-cap; within a group the flat
    // cap-desc ranking still applies.
    const cards = sortFlatPositionCards([
      card('BIG', { profile: { sector: 'T', marketCap: 3e12 } }),
      card('MID', { profile: { sector: 'H', marketCap: 5e9 } }),
      card('LOW', { profile: { sector: 'T', marketCap: 1e12 } }),
      card('NOCAP', { profile: { sector: 'T', marketCap: undefined } }),
    ]);
    const groups = groupPositionCards(cards, DIM.SECTOR);
    expect(groups.map((g) => g.label)).toEqual(['H', 'T']);
    expect(groups[0].cards.map((c) => c.symbol)).toEqual(['MID']);
    expect(groups[1].cards.map((c) => c.symbol)).toEqual(['BIG', 'LOW', 'NOCAP']);
  });

  it('orders cap-tier groups by tier rank — a bigger cap in a lower tier does not lead', () => {
    const cards = sortFlatPositionCards([
      card('HUGE_MICRO', { profile: { marketCapTier: 'micro', marketCap: 4e12 } }),
      card('TINY_MEGA', { profile: { marketCapTier: 'mega', marketCap: 1 } }),
      card('LARGE_CO', { profile: { marketCapTier: 'large', marketCap: 5e11 } }),
    ]);
    expect(groupPositionCards(cards, DIM.CAP_TIER).map((g) => g.label)).toEqual([
      'MEGA', 'LG', 'µ',
    ]);
  });

  it('keys groups by dimension:label so expando state survives a dim switch', () => {
    const groups = groupPositionCards([card('AAPL', { bucketName: 'Growth' })], DIM.BUCKET);
    expect(groups[0].key).toBe('BUCKET:Growth');
  });
});

describe('classifyCardOrders', () => {
  it('puts protective stops in stopOrders and other resting orders in otherOrders', () => {
    const stop = makeOrder({ orderId: 'o1', side: 'sell', type: 'stop_market', state: 'confirmed', stopPrice: 145 });
    const limit = makeOrder({ orderId: 'o2', side: 'sell', type: 'limit', state: 'confirmed', price: 170 });
    const out = classifyCardOrders([stop, limit], { symbol: 'AAPL', quantity: 100 });
    expect(out.stopOrders.map((o) => o.orderId)).toEqual(['o1']);
    expect(out.otherOrders.map((o) => o.orderId)).toEqual(['o2']);
  });

  it('agrees with the protected badge — terminal stops and non-stops never classify', () => {
    const filledStop = makeOrder({ orderId: 'o1', side: 'sell', type: 'stop_market', state: 'filled', stopPrice: 145 });
    const buyStop = makeOrder({ orderId: 'o2', side: 'buy', type: 'stop_market', state: 'confirmed', stopPrice: 165 });
    const out = classifyCardOrders([filledStop, buyStop], { symbol: 'AAPL', quantity: 100 });
    expect(out.stopOrders).toEqual([]);
    expect(out.otherOrders.length).toBe(2);
  });

  it('a long classifies iff computeProtectedSymbols marks the symbol — shared predicate', () => {
    const stop = makeOrder({ orderId: 'o1', side: 'sell', type: 'stop_market', state: 'confirmed', stopPrice: 145 });
    const out = classifyCardOrders([stop], { symbol: 'AAPL', quantity: 100 });
    const protectedSymbols = computeProtectedSymbols(
      [stop],
      [makePosition({ symbol: 'AAPL', quantity: 100 })],
    );
    expect(out.stopOrders.length > 0).toBe(protectedSymbols.has('AAPL'));
  });

  it('a sell stop on a shorted symbol is not protection — mirrors the card badge', () => {
    const stop = makeOrder({ orderId: 'o1', side: 'sell', type: 'stop_market', state: 'confirmed', stopPrice: 145 });
    const out = classifyCardOrders([stop], { symbol: 'AAPL', quantity: -100 });
    expect(out.stopOrders).toEqual([]);
    expect(out.otherOrders.map((o) => o.orderId)).toEqual(['o1']);
  });
});

describe('orderLineLabel (#953)', () => {
  it('a classified stop row renders its trigger — STOP @ price · qty', () => {
    const stop = makeOrder({ side: 'sell', type: 'stop_market', state: 'confirmed', stopPrice: 145, quantity: 10 });
    expect(orderLineLabel(stop, { stop: true })).toBe('STOP @ $145.00 · 10');
  });

  it('a limit order renders TYPE SIDE qty @ price', () => {
    const limit = makeOrder({ side: 'sell', type: 'limit', state: 'confirmed', price: 170, quantity: 10 });
    expect(orderLineLabel(limit)).toBe('LIMIT SELL 10 @ $170.00');
  });

  it('a market order omits the price part when none is carried', () => {
    const mkt = makeOrder({ side: 'buy', type: 'market', state: 'confirmed', price: null, stopPrice: null, quantity: 5 });
    expect(orderLineLabel(mkt)).toBe('MARKET BUY 5');
  });

  it('a non-protective stop order in otherOrders still reads as a stop — STOP SIDE qty @ trigger', () => {
    const buyStop = makeOrder({ side: 'buy', type: 'stop_market', state: 'confirmed', stopPrice: 165, quantity: 3 });
    expect(orderLineLabel(buyStop)).toBe('STOP BUY 3 @ $165.00');
  });

  it('a stop_limit in otherOrders renders STOP LIMIT with trigger / limit', () => {
    const stopLimit = makeOrder({ side: 'buy', type: 'stop_limit', state: 'confirmed', stopPrice: 165, price: 166, quantity: 3 });
    expect(orderLineLabel(stopLimit)).toBe('STOP LIMIT BUY 3 @ $165.00 / $166.00');
  });

  it('a protective stop_limit keeps its limit leg — STOP LIMIT @ trigger / price · qty', () => {
    const stopLimit = makeOrder({ side: 'sell', type: 'stop_limit', state: 'confirmed', stopPrice: 145, price: 144, quantity: 10 });
    expect(orderLineLabel(stopLimit, { stop: true })).toBe('STOP LIMIT @ $145.00 / $144.00 · 10');
  });

  it('a protective sell typed limit+stopPrice (wire alias for stop-limit) quotes the limit leg too', () => {
    const aliased = makeOrder({ side: 'sell', type: 'limit', state: 'confirmed', stopPrice: 145, price: 144, quantity: 10 });
    expect(orderLineLabel(aliased, { stop: true })).toBe('STOP LIMIT @ $145.00 / $144.00 · 10');
  });
});
