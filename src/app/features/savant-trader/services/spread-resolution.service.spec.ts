/**
 * SpreadResolutionService specs (Topic #942 / task #2033, IMPL-FE §2).
 *
 * The service adapts RobinhoodMcpClient to the shared
 * `LiveOptionFetchers` contract and drives `resolveOptionLegsLive` —
 * the spec stubs the MCP client and asserts through the REAL
 * orchestrator + real SpreadOrderStore (TEST-FE: highest seam).
 */
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { OptionType } from '@options/common';
import { TradeSide } from '@common';
import { getManageVariant } from '@manage/variant-catalog';
import type { ManageVariant } from '@manage/variant-contracts';
import { RobinhoodMcpClient } from '../../../core/robinhood-mcp/robinhood-mcp-client.service';
import type {
  OptionChain,
  OptionInstrument,
  OptionQuote,
} from '../../../core/robinhood-mcp/types/robinhood-mcp.types';
import { SpreadOrderStore } from '../stores/spread-order.store';
import {
  SpreadResolutionService,
  feLiveOptionFetchers,
  paramLegs,
} from './spread-resolution.service';

const SYMBOL = 'QQQ';
const MARKET_DATE = '2026-12-22';
const EXPIRATION = '2027-01-15'; // 24 calendar days out — nearest to dte 30

function chain(): OptionChain[] {
  return [{ chainId: 'chain-1', symbol: SYMBOL, expirationDates: [EXPIRATION] }];
}

function instrument(id: string, strike: number, type: 'call' | 'put' = 'call'): OptionInstrument {
  return {
    instrumentId: id,
    chainId: 'chain-1',
    chainSymbol: SYMBOL,
    expirationDate: EXPIRATION,
    strikePrice: strike,
    type,
  };
}

function quote(id: string, delta: number, mark: number): OptionQuote {
  return { instrumentId: id, lastTradePrice: mark, markPrice: mark, previousClose: null, bidPrice: mark - 0.05, askPrice: mark + 0.05, delta };
}

describe('feLiveOptionFetchers (adapter seam — the SDK arg/row mapping)', () => {
  const mcp = {
    getOptionChains: jest.fn(),
    getOptionInstruments: jest.fn(),
    getOptionQuotes: jest.fn(),
  };

  beforeEach(() => jest.clearAllMocks());

  it('fetchExpirations uppercases, filters sibling chains, flattens dates', async () => {
    mcp.getOptionChains.mockResolvedValue([
      { chainId: 'c1', symbol: SYMBOL, expirationDates: ['2027-01-15', '2027-02-19'] },
      { chainId: 'c2', symbol: 'SPY', expirationDates: ['2026-01-01'] },
    ]);
    const exps = await feLiveOptionFetchers(mcp).fetchExpirations('qqq');
    expect(mcp.getOptionChains).toHaveBeenCalledWith(SYMBOL);
    expect(exps).toEqual(['2027-01-15', '2027-02-19']);
  });

  it('fetchInstruments passes the coordinate args + maps wire rows to LiveInstrumentRow', async () => {
    mcp.getOptionInstruments.mockResolvedValue([instrument('opt-710', 710)]);
    const rows = await feLiveOptionFetchers(mcp).fetchInstruments('qqq', EXPIRATION, OptionType.CALL);
    expect(mcp.getOptionInstruments).toHaveBeenCalledWith({
      chainSymbol: SYMBOL,
      expirationDates: [EXPIRATION],
      type: 'call',
    });
    expect(rows).toEqual([{ id: 'opt-710', expiration_date: EXPIRATION, strike_price: '710' }]);
  });

  it('fetchQuotes maps mark BE-style — adjusted → mark → last trade', async () => {
    mcp.getOptionQuotes.mockResolvedValue(
      new Map<string, OptionQuote>([
        ['a', { instrumentId: 'a', lastTradePrice: 1, markPrice: 2, adjustedMarkPrice: 3, previousClose: null }],
        ['b', { instrumentId: 'b', lastTradePrice: 1, markPrice: 2, previousClose: null }],
        ['c', { instrumentId: 'c', lastTradePrice: 1, previousClose: null }],
      ]),
    );
    const rows = await feLiveOptionFetchers(mcp).fetchQuotes(['a', 'b', 'c']);
    expect(rows.get('a')!.mark).toBe(3);
    expect(rows.get('b')!.mark).toBe(2);
    expect(rows.get('c')!.mark).toBe(1);
  });
});

describe('paramLegs', () => {
  it('builds [long, short] OptionLegs with positive signed deltas for calls', () => {
    const legs = paramLegs({ type: 'call', dte: 30, longDelta: 0.5, shortDelta: 0.4 });
    expect(legs).toEqual([
      { kind: 'option', type: OptionType.CALL, targetDelta: 0.5, dte: 30, side: TradeSide.LONG },
      { kind: 'option', type: OptionType.CALL, targetDelta: 0.4, dte: 30, side: TradeSide.SHORT },
    ]);
  });

  it('signs deltas negative for puts — SA wire convention', () => {
    const legs = paramLegs({ type: 'put', dte: 45, longDelta: 0.5, shortDelta: 0.4 });
    expect(legs[0]).toMatchObject({ type: OptionType.PUT, targetDelta: -0.5, dte: 45 });
    expect(legs[1]).toMatchObject({ type: OptionType.PUT, targetDelta: -0.4, dte: 45 });
  });
});

describe('SpreadResolutionService', () => {
  let service: SpreadResolutionService;
  let store: InstanceType<typeof SpreadOrderStore>;
  const mcp = {
    getOptionChains: jest.fn(),
    getOptionInstruments: jest.fn(),
    getOptionQuotes: jest.fn(),
  };

  /** Classic call chain: 50Δ target → 710 (0.47Δ nearest), 40Δ → 715 (0.39Δ). */
  function stubCallChain(): void {
    mcp.getOptionChains.mockResolvedValue(chain());
    mcp.getOptionInstruments.mockResolvedValue([
      instrument('opt-700', 700),
      instrument('opt-710', 710),
      instrument('opt-715', 715),
      instrument('opt-720', 720),
    ]);
    mcp.getOptionQuotes.mockResolvedValue(
      new Map<string, OptionQuote>([
        ['opt-700', quote('opt-700', 0.55, 6.1)],
        ['opt-710', quote('opt-710', 0.47, 4.8)],
        ['opt-715', quote('opt-715', 0.39, 4.05)],
        ['opt-720', quote('opt-720', 0.3, 3.3)],
      ]),
    );
  }

  beforeEach(async () => {
    jest.clearAllMocks();
    await TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        SpreadOrderStore,
        SpreadResolutionService,
        { provide: RobinhoodMcpClient, useValue: mcp },
      ],
    }).compileComponents();
    service = TestBed.inject(SpreadResolutionService);
    store = TestBed.inject(SpreadOrderStore);
  });

  it('resolves call params into concrete legs on the store — editable + stageable', async () => {
    stubCallChain();
    await service.resolveFromParams(SYMBOL, MARKET_DATE);

    const [long, short] = store.legs();
    expect(long).toMatchObject({
      side: 'buy',
      optionType: 'call',
      expiration: EXPIRATION,
      strike: 710,
      source: 'resolved',
      contract: { occSymbol: 'QQQ270115C00710000', optionId: 'opt-710' },
    });
    expect(short).toMatchObject({
      side: 'sell',
      optionType: 'call',
      expiration: EXPIRATION,
      strike: 715,
      contract: { occSymbol: 'QQQ270115C00715000', optionId: 'opt-715' },
    });
    // Resolved pair is a legal CDS — the stage gate agrees.
    expect(store.kind()).toBe('cds');
    expect(store.stageable()).toBe(true);
    // Still editable — a manual row edit flips the slot's source flag.
    store.editLeg(0, { strike: 705 });
    expect(store.legs()[0].source).toBe('manual');
    expect(store.legs()[0].contract).toBeNull();
  });

  it('exposes observed deltas + marks on the resolution results for the readout', async () => {
    stubCallChain();
    await service.resolveFromParams(SYMBOL, MARKET_DATE);
    const results = service.resolution().results!;
    expect(results[0]).toMatchObject({ kind: 'resolved', strike: 710, delta: 0.47, mark: 4.8 });
    expect(results[1]).toMatchObject({ kind: 'resolved', strike: 715, delta: 0.39 });
  });

  it('resolves put params to a PDS with signed (negative) delta targeting', async () => {
    mcp.getOptionChains.mockResolvedValue(chain());
    mcp.getOptionInstruments.mockResolvedValue([
      instrument('opt-710', 710, 'put'),
      instrument('opt-715', 715, 'put'),
    ]);
    mcp.getOptionQuotes.mockResolvedValue(
      new Map<string, OptionQuote>([
        ['opt-710', quote('opt-710', -0.39, 4.0)],
        ['opt-715', quote('opt-715', -0.47, 5.0)],
      ]),
    );
    store.setParam({ type: 'put' });
    await service.resolveFromParams(SYMBOL, MARKET_DATE);

    expect(store.kind()).toBe('pds');
    expect(store.legs()[0].strike).toBe(715); // long leg = higher strike
    expect(store.legs()[1].strike).toBe(710);
    expect(store.stageable()).toBe(true);
  });

  it('no_contract legs land with null contract + a named reason — resolved sibling still lands', async () => {
    // One instrument only: the long leg takes it; the short leg's pool is
    // empty after multi-leg exclusion.
    mcp.getOptionChains.mockResolvedValue(chain());
    mcp.getOptionInstruments.mockResolvedValue([instrument('opt-710', 710)]);
    mcp.getOptionQuotes.mockResolvedValue(
      new Map<string, OptionQuote>([['opt-710', quote('opt-710', 0.5, 4.8)]]),
    );
    await service.resolveFromParams(SYMBOL, MARKET_DATE);

    expect(store.legs()[0].contract).not.toBeNull();
    expect(store.legs()[1].contract).toBeNull();
    const errors = service.resolution().errors;
    expect(errors[0]).toBeNull();
    expect(errors[1]).toContain('no selectable contract');
    expect(store.stageable()).toBe(false);
  });

  it('a thrown fetch leaves the leg list untouched and surfaces a state error', async () => {
    stubCallChain();
    await service.resolveFromParams(SYMBOL, MARKET_DATE);
    const landed = store.legs();

    mcp.getOptionChains.mockRejectedValue(new Error('upstream 503'));
    await service.resolveFromParams(SYMBOL, MARKET_DATE);

    expect(store.legs()).toBe(landed); // same array — no overwrite on failure
    expect(service.resolution().loading).toBe(false);
    expect(service.resolution().errors.join(' ')).toContain('503');
  });

  it('marks resolved legs stale on a param edit and clears it after re-resolve', async () => {
    stubCallChain();
    await service.resolveFromParams(SYMBOL, MARKET_DATE);
    expect(store.stale()).toBe(false);

    store.setParam({ longDelta: 0.55 });
    expect(store.stale()).toBe(true);

    await service.resolveFromParams(SYMBOL, MARKET_DATE);
    expect(store.stale()).toBe(false);
    expect(store.legs()[0].strike).toBe(700); // 0.55Δ is now the nearest
  });

  it('debounces — rapid schedules collapse into one resolve', async () => {
    jest.useFakeTimers();
    try {
      stubCallChain();
      const p1 = service.scheduleResolveFromParams(SYMBOL, 300);
      store.setParam({ dte: 45 });
      const p2 = service.scheduleResolveFromParams(SYMBOL, 300);
      expect(mcp.getOptionChains).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(400);
      await Promise.all([p1, p2]);
      expect(mcp.getOptionChains).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('cancelPending stops a scheduled resolve from firing', async () => {
    jest.useFakeTimers();
    try {
      stubCallChain();
      service.scheduleResolveFromParams(SYMBOL, 300);
      service.cancelPending();
      await jest.advanceTimersByTimeAsync(400);
      expect(mcp.getOptionChains).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('a direct resolve cancels an armed debounce — no redundant second round', async () => {
    jest.useFakeTimers();
    try {
      stubCallChain();
      service.scheduleResolveFromParams(SYMBOL, 300);
      await service.resolveFromParams(SYMBOL, MARKET_DATE);
      await jest.advanceTimersByTimeAsync(400);
      expect(mcp.getOptionChains).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('a superseded in-flight round never overwrites the newer resolution (seq guard)', async () => {
    // Round A: chains call held in-flight.
    let releaseChains!: (v: OptionChain[]) => void;
    mcp.getOptionChains.mockReturnValueOnce(
      new Promise<OptionChain[]>((r) => (releaseChains = r)),
    );
    store.setParam({ longDelta: 0.55 }); // A resolves toward 700 (0.55Δ)
    const staleRound = service.resolveFromParams(SYMBOL, MARKET_DATE);
    expect(service.resolution().loading).toBe(true);

    // Round B (newer) runs to completion — 0.5Δ → 710/715.
    store.setParam({ longDelta: 0.5 });
    stubCallChain();
    await service.resolveFromParams(SYMBOL, MARKET_DATE);
    expect(store.legs()[0].strike).toBe(710);

    // Release A — its drafts must not land, its state must not set.
    releaseChains(chain());
    await staleRound;
    expect(store.legs()[0].strike).toBe(710);
    expect(service.resolution().results?.[0]).toMatchObject({ strike: 710 });
  });

  it('reset() clears the readout and voids any in-flight round (symbol change)', async () => {
    stubCallChain();
    await service.resolveFromParams(SYMBOL, MARKET_DATE);
    expect(service.resolution().results).not.toBeNull();

    service.reset();
    expect(service.resolution()).toEqual({
      loading: false,
      errors: [null, null],
      results: null,
    });
  });

  describe('resolveFromTemplate (F3 — #2034)', () => {
    const cds = () => getManageVariant('cds-30-50-40')!;
    const pds = () => getManageVariant('pds-30-50-40')!;

    it('a catalog CDS template lands the SAME leg list as the param builder for equal coordinates', async () => {
      stubCallChain();
      await service.resolveFromTemplate(cds(), SYMBOL, MARKET_DATE);

      const [long, short] = store.legs();
      expect(long).toMatchObject({
        side: 'buy',
        optionType: 'call',
        expiration: EXPIRATION,
        strike: 710,
        source: 'resolved',
        contract: { occSymbol: 'QQQ270115C00710000', optionId: 'opt-710' },
      });
      expect(short).toMatchObject({
        side: 'sell',
        optionType: 'call',
        expiration: EXPIRATION,
        strike: 715,
        contract: { occSymbol: 'QQQ270115C00715000', optionId: 'opt-715' },
      });
      expect(store.templateId()).toBe('cds-30-50-40');
      expect(store.kind()).toBe('cds');
      expect(store.stageable()).toBe(true);
    });

    it('a catalog PDS template resolves puts with signed (negative) delta targeting', async () => {
      mcp.getOptionChains.mockResolvedValue(chain());
      mcp.getOptionInstruments.mockResolvedValue([
        instrument('opt-710', 710, 'put'),
        instrument('opt-715', 715, 'put'),
      ]);
      mcp.getOptionQuotes.mockResolvedValue(
        new Map<string, OptionQuote>([
          ['opt-710', quote('opt-710', -0.39, 4.0)],
          ['opt-715', quote('opt-715', -0.47, 5.0)],
        ]),
      );
      await service.resolveFromTemplate(pds(), SYMBOL, MARKET_DATE);
      expect(store.legs()[0]).toMatchObject({ side: 'buy', optionType: 'put', strike: 715 });
      expect(store.legs()[1]).toMatchObject({ side: 'sell', optionType: 'put', strike: 710 });
      expect(store.kind()).toBe('pds');
      expect(store.templateId()).toBe('pds-30-50-40');
    });

    it('a session (non-catalog) variant resolves identically — no registry lookup', async () => {
      const session: ManageVariant = {
        id: 'session-cds-45-55-45',
        name: 'call debit spread 45 55-45',
        templateId: 'cds',
        dte: 45,
        legs: [
          { kind: 'option', type: OptionType.CALL, side: TradeSide.LONG, targetDelta: 0.55, dte: 45 },
          { kind: 'option', type: OptionType.CALL, side: TradeSide.SHORT, targetDelta: 0.45, dte: 45 },
        ],
      };
      stubCallChain();
      await service.resolveFromTemplate(session, SYMBOL, MARKET_DATE);
      // 0.55Δ → 700, 0.45Δ → 710 (nearest observed Δ in the stubbed chain).
      expect(store.legs()[0].strike).toBe(700);
      expect(store.legs()[1].strike).toBe(710);
      expect(store.templateId()).toBe('session-cds-45-55-45');
    });

    it('a malformed variant (non-option leg) reports a named error and leaves the leg list untouched', async () => {
      store.editLeg(0, { optionType: 'call', strike: 700 });
      const bad: ManageVariant = {
        id: 'hybrid-1',
        name: 'covered hybrid',
        templateId: 'custom',
        dte: 30,
        legs: [
          { kind: 'option', type: OptionType.CALL, side: TradeSide.LONG, targetDelta: 0.5, dte: 30 },
          { kind: 'stock', side: TradeSide.LONG },
        ],
      };
      await service.resolveFromTemplate(bad, SYMBOL, MARKET_DATE);
      expect(service.resolution().errors.every((e) => typeof e === 'string')).toBe(true);
      expect(store.legs()[0].strike).toBe(700);
      expect(store.templateId()).toBeNull();
      expect(mcp.getOptionChains).not.toHaveBeenCalled();
    });

    it('a variant authored short-first still lands the [buy, sell] store invariant', async () => {
      // Session variants carry no catalog ordering guarantee — the
      // shared round normalizes coordinates long-first before
      // resolving so drafts always land [long, short].
      const reversed: ManageVariant = {
        id: 'session-cds-30-rev',
        name: 'reversed pick',
        templateId: 'cds',
        dte: 30,
        legs: [
          { kind: 'option', type: OptionType.CALL, side: TradeSide.SHORT, targetDelta: 0.4, dte: 30 },
          { kind: 'option', type: OptionType.CALL, side: TradeSide.LONG, targetDelta: 0.5, dte: 30 },
        ],
      };
      stubCallChain();
      await service.resolveFromTemplate(reversed, SYMBOL, MARKET_DATE);
      expect(store.legs().map((l) => l.side)).toEqual(['buy', 'sell']);
      expect(store.legs()[0].strike).toBe(710); // long 0.50Δ lands first
      expect(store.legs()[1].strike).toBe(715); // short 0.40Δ second
    });

    it('a param round after a template pick clears the provenance stamp', async () => {
      stubCallChain();
      await service.resolveFromTemplate(cds(), SYMBOL, MARKET_DATE);
      expect(store.templateId()).toBe('cds-30-50-40');

      await service.resolveFromParams(SYMBOL, MARKET_DATE);
      expect(store.templateId()).toBeNull();
    });
  });
});
