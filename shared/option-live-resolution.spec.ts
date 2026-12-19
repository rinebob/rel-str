/**
 * @topic #942 — Options Trading Support
 * @thread #2020 — Option spread orders (task #2030)
 *
 * Live leg resolution spec — fetcher-injected orchestrator over
 * `selectContractAtCoordinate`. Mirrors the behavior the BE fill pass's
 * private `resolveLegLive` carried (#1844): nearest-DTE expiration bound,
 * instrument→candidate mapping exclusions, signed-delta selection.
 */

import {
  resolveOptionLegLive,
  resolveOptionLegsLive,
  type LiveInstrumentRow,
  type LiveOptionFetchers,
  type LiveQuoteRow,
} from './option-live-resolution';
import { OptionType } from './options-common';
import { TradeSide } from './common';
import type { OptionLeg } from './options-replay-contracts';

const MARKET = '2026-12-17';
const SYM = 'XYZ';

function leg(over: Partial<OptionLeg> = {}): OptionLeg {
  return {
    kind: 'option',
    type: OptionType.CALL,
    targetDelta: 0.5,
    dte: 30,
    side: TradeSide.LONG,
    ...over,
  };
}

function inst(over: Partial<LiveInstrumentRow> = {}): LiveInstrumentRow {
  return {
    id: 'inst-1',
    expiration_date: '2027-01-16',
    strike_price: '100',
    ...over,
  };
}

function quote(over: Partial<LiveQuoteRow> = {}): LiveQuoteRow {
  return { mark: 5, delta: 0.5, bid: 4.9, ask: 5.1, ...over };
}

interface FetchCalls {
  expirations: string[];
  instruments: { symbol: string; expiration: string; type: 'call' | 'put' }[];
  quotes: string[][];
}

function makeFetchers(args: {
  expirations: string[];
  instruments?: LiveInstrumentRow[];
  instrumentsByType?: Partial<Record<'call' | 'put', LiveInstrumentRow[]>>;
  quotes?: Map<string, LiveQuoteRow>;
  quotesByType?: Partial<Record<'call' | 'put', Map<string, LiveQuoteRow>>>;
}): { fetchers: LiveOptionFetchers; calls: FetchCalls } {
  const calls: FetchCalls = { expirations: [], instruments: [], quotes: [] };
  let lastType: 'call' | 'put' = 'call';
  return {
    calls,
    fetchers: {
      fetchExpirations: async (symbol) => {
        calls.expirations.push(symbol);
        return args.expirations;
      },
      fetchInstruments: async (symbol, expiration, type) => {
        calls.instruments.push({ symbol, expiration, type });
        lastType = type;
        return args.instrumentsByType?.[type] ?? args.instruments ?? [];
      },
      fetchQuotes: async (ids) => {
        calls.quotes.push(ids);
        return args.quotesByType?.[lastType] ?? args.quotes ?? new Map();
      },
    },
  };
}

/** Expirations at calendar-day offsets from MARKET. */
function expsAt(dtes: number[]): string[] {
  return dtes.map((d) =>
    new Date(Date.parse(`${MARKET}T00:00:00Z`) + d * 86_400_000)
      .toISOString()
      .slice(0, 10),
  );
}

describe('resolveOptionLegLive', () => {
  it('resolves the nearest-delta contract inside the nearest-DTE expiration', async () => {
    const { fetchers } = makeFetchers({
      expirations: expsAt([2, 30, 65]),
      instruments: [
        inst({ id: 'i-far', strike_price: '100' }),
        inst({ id: 'i-near', strike_price: '90' }),
      ],
      quotes: new Map([
        ['i-far', quote({ delta: 0.72 })],
        ['i-near', quote({ delta: 0.51, mark: 3.2 })],
      ]),
    });
    const res = await resolveOptionLegLive(fetchers, MARKET, SYM, leg());
    if (res.kind !== 'resolved') throw new Error(`expected resolved, got ${res.kind}`);
    expect(res.optionId).toBe('i-near');
    expect(res.contractId).toBe('XYZ270116C00090000');
    expect(res.strike).toBe(90);
    expect(res.expiration).toBe('2027-01-16');
    expect(res.mark).toBe(3.2);
    expect(res.delta).toBe(0.51);
  });

  it('caps the expiration scan at 4 nearest DTEs; an equidistant pair keeps the longer DTE', async () => {
    // diffs to target 30: 5, 5, 10, 20, 20 — the 20-diff pair {50,10} ties at
    // the cut; the larger-DTE member (50) must be the one fetched.
    const exps = expsAt([35, 25, 40, 50, 10]);
    const { fetchers, calls } = makeFetchers({
      expirations: exps,
      instruments: [inst()],
      quotes: new Map([['inst-1', quote()]]),
    });
    await resolveOptionLegLive(fetchers, MARKET, SYM, leg());
    const fetched = calls.instruments.map((c) => c.expiration).sort();
    expect(fetched).toEqual([exps[0], exps[1], exps[2], exps[3]].sort());
    expect(fetched).toContain(exps[3]); // dte 50 kept
    expect(fetched).not.toContain(exps[4]); // dte 10 dropped
    expect(calls.instruments.every((c) => c.type === 'call')).toBe(true);
  });

  it('excludes instruments missing id/expiration/strike or a quote', async () => {
    const { fetchers } = makeFetchers({
      expirations: expsAt([30]),
      instruments: [
        inst({ id: undefined }), // no id → can't quote
        inst({ id: 'i-noexp', expiration_date: undefined }),
        inst({ id: 'i-badstrike', strike_price: 'n/a' }),
        inst({ id: 'i-noquote' }), // no quote row
      ],
      quotes: new Map([['i-badstrike', quote()]]), // i-noquote absent
    });
    const res = await resolveOptionLegLive(fetchers, MARKET, SYM, leg());
    expect(res.kind).toBe('no_contract');
    if (res.kind !== 'no_contract') throw new Error('unreachable');
    expect(res.reason).toContain('0 candidates');
  });

  it('excludes quote rows with unparseable delta — select finds nothing eligible', async () => {
    const { fetchers } = makeFetchers({
      expirations: expsAt([30]),
      instruments: [inst({ id: 'i-nodelta' })],
      quotes: new Map([['i-nodelta', { mark: 5 }]]),
    });
    const res = await resolveOptionLegLive(fetchers, MARKET, SYM, leg());
    expect(res.kind).toBe('no_contract');
  });

  it('returns no_contract when the symbol has no usable expirations', async () => {
    const { fetchers } = makeFetchers({
      expirations: expsAt([-5, 0]), // all expired or today (dte <= 0)
    });
    const res = await resolveOptionLegLive(fetchers, MARKET, SYM, leg());
    expect(res).toEqual({
      kind: 'no_contract',
      reason: expect.stringContaining('expiration'),
    });
    const empty = await resolveOptionLegLive(
      makeFetchers({ expirations: [] }).fetchers,
      MARKET,
      SYM,
      leg(),
    );
    expect(empty.kind).toBe('no_contract');
  });

  it('selects puts by signed delta (negative targets)', async () => {
    const put = leg({ type: OptionType.PUT, targetDelta: -0.4 });
    const { fetchers, calls } = makeFetchers({
      expirations: expsAt([30]),
      instruments: [
        inst({ id: 'i-shallow', strike_price: '95' }),
        inst({ id: 'i-deep', strike_price: '105' }),
      ],
      quotes: new Map([
        ['i-shallow', quote({ delta: -0.1 })],
        ['i-deep', quote({ delta: -0.42 })],
      ]),
    });
    const res = await resolveOptionLegLive(fetchers, MARKET, SYM, put);
    if (res.kind !== 'resolved') throw new Error(`expected resolved, got ${res.kind}`);
    expect(res.contractId).toBe('XYZ270116P00105000');
    expect(calls.instruments.every((c) => c.type === 'put')).toBe(true);
  });

  it('mark is absent (not fabricated) when the quote carries none', async () => {
    const { fetchers } = makeFetchers({
      expirations: expsAt([30]),
      instruments: [inst()],
      quotes: new Map([['inst-1', { delta: 0.5 }]]),
    });
    const res = await resolveOptionLegLive(fetchers, MARKET, SYM, leg());
    if (res.kind !== 'resolved') throw new Error(`expected resolved, got ${res.kind}`);
    expect(res.mark).toBeUndefined();
  });

  it('throws on a malformed marketDate (SA parity)', async () => {
    const { fetchers } = makeFetchers({ expirations: expsAt([30]) });
    await expect(
      resolveOptionLegLive(fetchers, '2026-02-30', SYM, leg()),
    ).rejects.toThrow('marketDate');
  });
});

describe('resolveOptionLegsLive', () => {
  it('resolves each leg and never reuses a contract across legs', async () => {
    // Both legs target the same contract — the second must land next-nearest.
    const legs = [leg(), leg({ targetDelta: 0.5, side: TradeSide.SHORT })];
    const { fetchers } = makeFetchers({
      expirations: expsAt([30]),
      instruments: [
        inst({ id: 'i-a', strike_price: '100' }),
        inst({ id: 'i-b', strike_price: '90' }),
      ],
      quotes: new Map([
        ['i-a', quote({ delta: 0.5 })],
        ['i-b', quote({ delta: 0.48 })],
      ]),
    });
    const res = await resolveOptionLegsLive(fetchers, MARKET, SYM, legs);
    expect(res).toHaveLength(2);
    const ids = res.map((r) => (r.kind === 'resolved' ? r.contractId : null));
    expect(ids[0]).toBe('XYZ270116C00100000');
    expect(ids[1]).toBe('XYZ270116C00090000');
    expect(new Set(ids).size).toBe(2);
  });

  it('legs sharing a {type,dte} coordinate fetch the chain once', async () => {
    const legs = [leg(), leg({ side: TradeSide.SHORT })];
    const { fetchers, calls } = makeFetchers({
      expirations: expsAt([30]),
      instruments: [inst()],
      quotes: new Map([['inst-1', quote()]]),
    });
    await resolveOptionLegsLive(fetchers, MARKET, SYM, legs);
    expect(calls.expirations).toHaveLength(1);
    expect(calls.instruments).toHaveLength(1);
    expect(calls.quotes).toHaveLength(1);
  });

  it('a no_contract leg does not block reporting the resolved sibling', async () => {
    const legs = [leg(), leg({ type: OptionType.PUT, targetDelta: -0.4 })];
    const { fetchers } = makeFetchers({
      expirations: expsAt([30]),
      instrumentsByType: { call: [inst()], put: [] },
      quotesByType: { call: new Map([['inst-1', quote()]]) },
    });
    const res = await resolveOptionLegsLive(fetchers, MARKET, SYM, legs);
    expect(res[0].kind).toBe('resolved');
    expect(res[1].kind).toBe('no_contract');
  });
});
