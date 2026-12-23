/**
 * Gallery cards util — unit tests (#754, #2006).
 *
 * Covers the pure seams: computed-occurrence → symbol-grain card
 * aggregation (one card per symbol — all sides/types/days merge,
 * #2006), timeframe/direction trimming, list filtering, and dimension
 * grouping (#783).
 */
import {
  actionedGalleryCards,
  buildGalleryCards,
  filterGalleryCards,
  galleryOccurrenceFromItem,
  groupGalleryCards,
  retainGalleryCards,
  GalleryActionContext,
  GalleryCardStatus,
  GalleryFilter,
  GalleryListContext,
  GalleryOccurrence,
} from './gallery-cards.util';
import {
  canRejectCard,
  canRequeueCard,
  canTradeCard,
  cardMintKey,
  enrichGalleryCards,
  isActionedCard,
} from './gallery-card-actions.util';
import { signalDedupeKey } from '@paper-trading/ids';
import { StSignalItem, StSymbolProfile } from '../services/types';
import { buildStOccurrenceDecisionId } from '../services/firestore-helpers';
import {
  EquityOrderTicket,
  InstrumentType,
  OptionOrderTicket,
  OrderSource,
  OrderTicket,
  OrderTicketStatus,
} from '../services/order-ticket.types';
import {
  GroupDimension,
  NO_MEMBERSHIP,
  SignalDirection,
  SignalStatus,
  SignalTimeframe,
} from '../common/constants';

const RUN_ID = 'run-1';

function profile(symbol: string, extra: Partial<StSymbolProfile> = {}): StSymbolProfile {
  return { symbol, enabled: true, createdAt: '2026-01-01', ...extra };
}

function occurrence(
  symbol: string,
  direction: SignalDirection,
  extra: Partial<GalleryOccurrence> = {},
): GalleryOccurrence {
  const signalType = direction === SignalDirection.SHORT
    ? 'D_ST_TREND_RIDER_V1_SHORT'
    : 'D_ST_TREND_RIDER_V1_LONG';
  return {
    occurrenceId: `${symbol}_2026-08-25_${signalType}`,
    symbol,
    signalType,
    barDate: '2026-08-25',
    timeframe: SignalTimeframe.DAILY,
    direction,
    suppressed: false,
    mintable: true,
    ...extra,
  };
}

const noLists: GalleryListContext = {
  symbolLists: {},
  exclusiveListKeys: [],
  optionsEnabledSymbols: new Set<string>(),
};

const allFilter: GalleryFilter = {
  timeframe: SignalTimeframe.ALL,
  direction: SignalDirection.ALL,
  listFilter: 'ALL',
};

/** No session rejections — satisfies the required `rejected` param. */
const noRejections: ReadonlyMap<string, string> = new Map();

describe('galleryOccurrenceFromItem — st-signals item → card occurrence (#2006 QA)', () => {
  const item = (over: Partial<StSignalItem> = {}): StSignalItem => ({
    id: '2026-08-20',
    symbol: 'AAPL',
    barDate: '2026-08-20',
    marketDate: '2026-08-25',
    runId: RUN_ID,
    timeframe: SignalTimeframe.DAILY,
    direction: SignalDirection.LONG,
    signalType: 'D_ST_TREND_RIDER_V2_LONG',
    status: SignalStatus.CONFIRMED,
    indicators: {},
    ...over,
  });

  it('maps the doc fields onto the card row — occurrenceId derives', () => {
    const o = galleryOccurrenceFromItem(item({ closePrice: 210.5 }))!;
    expect(o).toMatchObject({
      occurrenceId: 'AAPL_2026-08-20_D_ST_TREND_RIDER_V2_LONG',
      symbol: 'AAPL',
      signalType: 'D_ST_TREND_RIDER_V2_LONG',
      barDate: '2026-08-20',
      timeframe: SignalTimeframe.DAILY,
      direction: SignalDirection.LONG,
      suppressed: false,
      mintable: true,
      closePrice: 210.5,
    });
  });

  it('omits closePrice when the item carries none', () => {
    expect(galleryOccurrenceFromItem(item())!.closePrice).toBeUndefined();
  });

  it('a non-trend-rider signalType is not mintable', () => {
    expect(galleryOccurrenceFromItem(item({ signalType: 'D_SOMETHING_ELSE_LONG' }))!.mintable).toBe(false);
  });

  it('returns null on a malformed item rather than sinking the history', () => {
    expect(galleryOccurrenceFromItem(item({ signalType: '' }))).toBeNull();
  });
});

describe('buildGalleryCards — one card per symbol (#2006)', () => {
  it('merges multi-day multi-side multi-type occurrences into ONE card per symbol', () => {
    // AAPL fired V1-LONG Mon, V2-LONG Wed, V1-SHORT Fri — the lookback's
    // core grain: one card, three occurrences, no per-side split.
    const cards = buildGalleryCards(
      [profile('AAPL')],
      {
        AAPL: [
          occurrence('AAPL', SignalDirection.LONG, { barDate: '2026-08-18', signalType: 'D_ST_TREND_RIDER_V1_LONG' }),
          occurrence('AAPL', SignalDirection.LONG, { barDate: '2026-08-20', signalType: 'D_ST_TREND_RIDER_V2_LONG' }),
          occurrence('AAPL', SignalDirection.SHORT, { barDate: '2026-08-21', signalType: 'D_ST_TREND_RIDER_V1_SHORT' }),
        ],
      },
    );

    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ key: 'AAPL', symbol: 'AAPL' });
    expect(cards[0].occurrences).toHaveLength(3);
    expect(cards[0].allOccurrences).toHaveLength(3);
  });

  it('orders occurrences newest-first and derives side/direction from the head', () => {
    const cards = buildGalleryCards(
      [profile('AAPL')],
      {
        AAPL: [
          occurrence('AAPL', SignalDirection.LONG, { barDate: '2026-08-20' }),
          occurrence('AAPL', SignalDirection.SHORT, { barDate: '2026-08-22', signalType: 'D_ST_TREND_RIDER_V1_SHORT' }),
        ],
      },
    );
    expect(cards[0].occurrences.map((o) => o.barDate)).toEqual(['2026-08-22', '2026-08-20']);
    // Head is the newest firing — SHORT → sell side.
    expect(cards[0].side).toBe('sell');
    expect(cards[0].direction).toBe(SignalDirection.SHORT);
  });

  it('skips symbols with no occurrences in the window', () => {
    const cards = buildGalleryCards(
      [profile('MSFT'), profile('AAPL')],
      { AAPL: [occurrence('AAPL', SignalDirection.LONG)] },
    );
    expect(cards.map((c) => c.symbol)).toEqual(['AAPL']);
  });
});

describe('filterGalleryCards', () => {
  const cards = buildGalleryCards(
    [profile('AAPL'), profile('TSLA'), profile('MSFT')],
    {
      AAPL: [
        occurrence('AAPL', SignalDirection.LONG),
        occurrence('AAPL', SignalDirection.LONG, { timeframe: SignalTimeframe.WEEKLY, signalType: 'W_ST_TREND_RIDER_V1_LONG' }),
      ],
      TSLA: [occurrence('TSLA', SignalDirection.SHORT, { timeframe: SignalTimeframe.WEEKLY, signalType: 'W_ST_TREND_RIDER_V1_SHORT' })],
      MSFT: [occurrence('MSFT', SignalDirection.SHORT)],
    },
  );

  it('returns all cards under the ALL/ALL/ALL filter', () => {
    expect(filterGalleryCards(cards, allFilter, noLists, noRejections)).toHaveLength(3);
  });

  it('direction trims occurrences and drops cards with no matching firing (#2006)', () => {
    // Symbol grain: the direction filter can no longer drop whole
    // symbol+side cards — it trims the card's occurrence set.
    const out = filterGalleryCards(cards, { ...allFilter, direction: SignalDirection.SHORT }, noLists, noRejections);
    expect(out.map((c) => c.symbol).sort()).toEqual(['MSFT', 'TSLA']);
    expect(out.every((c) => c.occurrences.every((o) => o.direction === SignalDirection.SHORT))).toBe(true);
  });

  it('a mixed-direction card keeps only the filtered-direction firings', () => {
    const mixed = buildGalleryCards(
      [profile('AAPL')],
      {
        AAPL: [
          occurrence('AAPL', SignalDirection.SHORT, { barDate: '2026-08-22', signalType: 'D_ST_TREND_RIDER_V1_SHORT' }),
          occurrence('AAPL', SignalDirection.LONG, { barDate: '2026-08-20' }),
        ],
      },
    );
    const [card] = filterGalleryCards(mixed, { ...allFilter, direction: SignalDirection.LONG }, noLists, noRejections);
    expect(card.occurrences).toHaveLength(1);
    expect(card.occurrences[0].direction).toBe(SignalDirection.LONG);
    // The card's side/direction re-derive from the trimmed head — the
    // badge and mint pick follow the displayed firing set.
    expect(card.side).toBe('buy');
    expect(card.direction).toBe(SignalDirection.LONG);
    // allOccurrences keeps the full set — the chart still draws both sides.
    expect(card.allOccurrences).toHaveLength(2);
  });

  it('caps the displayed rows at the newest two matching occurrences (#2006 QA)', () => {
    // Full-history rows would bury the card — the display list caps at
    // GALLERY_CARD_ROW_LIMIT while allOccurrences keeps every firing.
    const deep = buildGalleryCards(
      [profile('AAPL')],
      {
        AAPL: [
          occurrence('AAPL', SignalDirection.LONG, { barDate: '2026-08-22' }),
          occurrence('AAPL', SignalDirection.LONG, { barDate: '2026-08-21', signalType: 'D_ST_TREND_RIDER_V2_LONG' }),
          occurrence('AAPL', SignalDirection.LONG, { barDate: '2026-08-20', signalType: '2D_ST_TREND_RIDER_V2_LONG' }),
          occurrence('AAPL', SignalDirection.LONG, { barDate: '2026-08-19', signalType: 'W_ST_TREND_RIDER_V1_LONG', timeframe: SignalTimeframe.WEEKLY }),
        ],
      },
    );

    const [card] = filterGalleryCards(deep, allFilter, noLists, noRejections);
    expect(card.occurrences.map((o) => o.barDate)).toEqual(['2026-08-22', '2026-08-21']);
    expect(card.allOccurrences).toHaveLength(4);

    // The cap applies to the matching set — direction/timeframe trims run first.
    const [weekly] = filterGalleryCards(
      deep,
      { ...allFilter, timeframe: SignalTimeframe.WEEKLY },
      noLists,
      noRejections,
    );
    expect(weekly.occurrences.map((o) => o.barDate)).toEqual(['2026-08-19']);
  });

  it('windowStart gate drops a card whose newest MATCHING firing predates the window (#2006 QA)', () => {
    // AAPL earned the slot via a 08-25 SHORT (in-window), but its newest
    // LONG firing is pre-window — under direction=LONG the card must
    // drop, not surface a stale November-style row.
    const stale = buildGalleryCards(
      [profile('AAPL'), profile('TSLA')],
      {
        AAPL: [
          occurrence('AAPL', SignalDirection.SHORT, { barDate: '2026-08-25', signalType: 'D_ST_TREND_RIDER_V1_SHORT' }),
          occurrence('AAPL', SignalDirection.LONG, { barDate: '2026-08-14' }), // pre-window
        ],
        // TSLA's newest LONG firing IS in-window — survives.
        TSLA: [
          occurrence('TSLA', SignalDirection.LONG, { barDate: '2026-08-21' }),
          occurrence('TSLA', SignalDirection.SHORT, { barDate: '2026-08-20', signalType: 'D_ST_TREND_RIDER_V1_SHORT' }),
        ],
      },
    );
    const longOnly = filterGalleryCards(
      stale,
      { ...allFilter, direction: SignalDirection.LONG, windowStart: '2026-08-19' },
      noLists,
      noRejections,
    );
    expect(longOnly.map((c) => c.symbol)).toEqual(['TSLA']);

    // Same cards under ALL — both survive (any firing in-window matches).
    const all = filterGalleryCards(
      stale,
      { ...allFilter, windowStart: '2026-08-19' },
      noLists,
      noRejections,
    );
    expect(all.map((c) => c.symbol).sort()).toEqual(['AAPL', 'TSLA']);

    // No windowStart → no gate (pre-window render state).
    expect(
      filterGalleryCards(stale, { ...allFilter, direction: SignalDirection.LONG }, noLists, noRejections)
        .map((c) => c.symbol),
    ).toEqual(['AAPL', 'TSLA']);
  });

  it('trims occurrences to the matching timeframe and drops empty cards', () => {
    const out = filterGalleryCards(cards, { ...allFilter, timeframe: SignalTimeframe.WEEKLY }, noLists, noRejections);
    expect(out.map((c) => c.symbol).sort()).toEqual(['AAPL', 'TSLA']);
    const aapl = out.find((c) => c.symbol === 'AAPL')!;
    expect(aapl.occurrences).toHaveLength(1);
    expect(aapl.occurrences[0].timeframe).toBe(SignalTimeframe.WEEKLY);
  });

  it('filters by named list membership', () => {
    const lists: GalleryListContext = {
      symbolLists: { PRIMARY: ['AAPL'], MONITOR: ['TSLA'] },
      exclusiveListKeys: ['PRIMARY'],
      optionsEnabledSymbols: new Set<string>(),
    };
    const out = filterGalleryCards(cards, { ...allFilter, listFilter: 'PRIMARY' }, lists, noRejections);
    expect(out.map((c) => c.symbol)).toEqual(['AAPL']);
  });

  it('NO_MEMBERSHIP keeps only symbols in zero exclusive lists', () => {
    // Untriaged is derived from exclusive-list membership — no separate
    // tracked-symbols load is required (#754 review finding).
    const lists: GalleryListContext = {
      symbolLists: { PRIMARY: ['AAPL', 'MSFT'], MONITOR: ['TSLA'] },
      exclusiveListKeys: ['PRIMARY'],
      optionsEnabledSymbols: new Set<string>(),
    };
    const out = filterGalleryCards(cards, { ...allFilter, listFilter: NO_MEMBERSHIP }, lists, noRejections);
    expect(out.map((c) => c.symbol)).toEqual(['TSLA']);
  });

  it('derivedSymbols narrows the list pick — intersect, not override (#1988)', () => {
    const lists: GalleryListContext = {
      symbolLists: { PRIMARY: ['AAPL', 'TSLA'] },
      exclusiveListKeys: ['PRIMARY'],
      optionsEnabledSymbols: new Set<string>(),
      derivedSymbols: new Set(['AAPL']),
    };
    const out = filterGalleryCards(cards, { ...allFilter, listFilter: 'PRIMARY' }, lists, noRejections);
    expect(out.map((c) => c.symbol)).toEqual(['AAPL']);
    // No derived pick → the same list context yields both members.
    const wide = filterGalleryCards(cards, { ...allFilter, listFilter: 'PRIMARY' }, { ...lists, derivedSymbols: undefined }, noRejections);
    expect(wide.map((c) => c.symbol).sort()).toEqual(['AAPL', 'TSLA']);
  });

  it('empty derived set drops every card — no fallback to the list pool (#1988)', () => {
    const lists: GalleryListContext = {
      symbolLists: { PRIMARY: ['AAPL'] },
      exclusiveListKeys: ['PRIMARY'],
      optionsEnabledSymbols: new Set<string>(),
      derivedSymbols: new Set<string>(),
    };
    expect(filterGalleryCards(cards, { ...allFilter, listFilter: 'ALL' }, lists, noRejections)).toEqual([]);
  });
});

describe('groupGalleryCards (#783) — mirrors signal-review buildSymbolGroups', () => {
  const cards = (syms: { s: string; p?: Partial<StSymbolProfile> }[]) =>
    buildGalleryCards(
      syms.map(({ s, p }) => profile(s, p)),
      Object.fromEntries(syms.map(({ s }) => [s, [occurrence(s, SignalDirection.LONG)]])),
    );

  it('sector: one group per sector value, alphabetical, unknown last', () => {
    const groups = groupGalleryCards(
      cards([
        { s: 'ZZZ', p: { sector: 'Tech' } },
        { s: 'AAA', p: { sector: 'Energy' } },
        { s: 'BBB', p: { sector: 'Energy' } },
        { s: 'NOSEC' },
      ]),
      GroupDimension.SECTOR,
    );
    expect(groups.map((g) => g.label)).toEqual(['Energy', 'Tech', '(Unknown)']);
    expect(groups[0].cards.map((c) => c.symbol).sort()).toEqual(['AAA', 'BBB']);
    expect(groups.map((g) => g.key)).toEqual(['sector:Energy', 'sector:Tech', 'sector:(Unknown)']);
  });

  it('industry: groups by industry value', () => {
    const groups = groupGalleryCards(
      cards([
        { s: 'AAA', p: { industry: 'Software' } },
        { s: 'BBB', p: { industry: 'Oil' } },
      ]),
      GroupDimension.INDUSTRY,
    );
    expect(groups.map((g) => g.label)).toEqual(['Oil', 'Software']);
  });

  it('marketCapTier: orders groups by tier rank and uppercases labels', () => {
    const groups = groupGalleryCards(
      cards([
        { s: 'SML', p: { marketCapTier: 'small' } },
        { s: 'MEG', p: { marketCapTier: 'mega' } },
        { s: 'NOCAP' },
      ]),
      GroupDimension.MARKET_CAP_TIER,
    );
    expect(groups.map((g) => g.label)).toEqual(['MEGA', 'SMALL', '(Unknown)']);
  });

  it('orders cards within a group by marketCap desc — same as signal-review rows', () => {
    const groups = groupGalleryCards(
      cards([
        { s: 'SMALL1', p: { sector: 'Tech', marketCap: 1 } },
        { s: 'BIG1', p: { sector: 'Tech', marketCap: 100 } },
        { s: 'NOCAP', p: { sector: 'Tech' } },
      ]),
      GroupDimension.SECTOR,
    );
    expect(groups[0].cards.map((c) => c.symbol)).toEqual(['BIG1', 'SMALL1', 'NOCAP']);
  });

  it('returns no groups for empty input', () => {
    expect(groupGalleryCards([], GroupDimension.SECTOR)).toEqual([]);
  });

  it('a mixed-direction symbol contributes one card to its group (#2006)', () => {
    const twoDir = buildGalleryCards(
      [profile('TSLA', { sector: 'Auto' })],
      {
        TSLA: [
          occurrence('TSLA', SignalDirection.LONG),
          occurrence('TSLA', SignalDirection.SHORT, { signalType: 'D_ST_TREND_RIDER_V1_SHORT' }),
        ],
      },
    );
    const groups = groupGalleryCards(twoDir, GroupDimension.SECTOR);
    expect(groups).toHaveLength(1);
    expect(groups[0].cards).toHaveLength(1);
  });
});

describe('action context (#755) — session reject, status derivation, actioned model', () => {
  function ticket(
    symbol: string,
    side: 'buy' | 'sell',
    status: OrderTicketStatus,
    extra: Partial<EquityOrderTicket> = {},
  ): OrderTicket {
    return {
      id: `t-${symbol}-${side}`,
      refId: 'ref-1',
      source: OrderSource.SIGNAL_PIPELINE,
      status,
      accountNumber: 'acct-1',
      side,
      orderType: 'limit',
      timeInForce: 'gfd',
      marketHours: 'regular_hours',
      instrumentType: InstrumentType.EQUITY,
      symbol,
      signalContext: {
        signalType: 'D_ST_TREND_RIDER_V1_LONG',
        barDate: '2026-08-25',
        timeframe: 'D',
        direction: 'LONG',
        decisionId: buildStOccurrenceDecisionId(RUN_ID, symbol, 'D', 'D_ST_TREND_RIDER_V1_LONG'),
      },
      createdAt: '2026-08-25T00:00:00Z',
      updatedAt: '2026-08-26T00:00:00Z',
      ...extra,
    };
  }

  const noActions: GalleryActionContext = {
    runId: RUN_ID,
    rejectedCards: new Map(),
    ticketsBySymbol: {},
  };

  function ctx(over: Partial<GalleryActionContext>): GalleryActionContext {
    return { ...noActions, ...over };
  }

  describe('filterGalleryCards — session-rejected cards (#1017)', () => {
    const cards = buildGalleryCards(
      [profile('AAPL'), profile('TSLA')],
      {
        AAPL: [
          occurrence('AAPL', SignalDirection.LONG),
          occurrence('AAPL', SignalDirection.LONG, { timeframe: SignalTimeframe.WEEKLY, signalType: 'W_ST_TREND_RIDER_V1_LONG' }),
        ],
        TSLA: [occurrence('TSLA', SignalDirection.LONG)],
      },
    );

    it('marks a rejected card allRejected while keeping its occurrences reachable', () => {
      // Card-level session reject (#1017): the whole card sinks — no
      // per-occurrence trim. The occurrences stay on the card so its
      // context (signals, chart dots) remains reachable in the sink.
      // Card keys are the bare symbol at the lookback's grain (#2006).
      const rejected = new Map([['AAPL', '2026-08-26T00:00:00Z']]);
      const out = filterGalleryCards(cards, allFilter, noLists, rejected);
      const aapl = out.find((c) => c.symbol === 'AAPL')!;
      expect(aapl.allRejected).toBe(true);
      expect(aapl.occurrences).toHaveLength(2);
    });

    it('a session-rejected card sinks as rejected + actioned', () => {
      const rejected = new Map([['TSLA', '2026-08-26T00:00:00Z']]);
      const out = filterGalleryCards(cards, allFilter, noLists, rejected);
      const tsla = out.find((c) => c.symbol === 'TSLA')!;
      const [enriched] = enrichGalleryCards([tsla], ctx({ rejectedCards: rejected }));
      expect(enriched.status).toBe('rejected');
      expect(isActionedCard(enriched)).toBe(true);
    });

    it('does not mark an un-rejected card', () => {
      const out = filterGalleryCards(cards, allFilter, noLists, noRejections);
      expect(out.every((c) => !c.allRejected)).toBe(true);
    });
  });

  describe('enrichGalleryCards — status derivation', () => {
    const cards = buildGalleryCards(
      [profile('AAPL')],
      { AAPL: [occurrence('AAPL', SignalDirection.LONG)] },
    );

    it('pending when no ticket', () => {
      const [c] = enrichGalleryCards(cards, noActions);
      expect(c.status).toBe('pending');
      expect(c.ticket).toBeUndefined();
    });

    it('maps ticket statuses to card statuses', () => {
      const cases: [OrderTicketStatus, string][] = [
        [OrderTicketStatus.SUBMITTING, 'submitting'],
        [OrderTicketStatus.SUBMITTED, 'resting'],
        [OrderTicketStatus.QUEUED, 'resting'],
        [OrderTicketStatus.RESTING, 'resting'],
        [OrderTicketStatus.FILLED, 'settled'],
        [OrderTicketStatus.PAPER, 'settled'],
        [OrderTicketStatus.FAILED, 'failed'],
        [OrderTicketStatus.CANCELLED, 'failed'],
        [OrderTicketStatus.STAGED, 'pending'],
      ];
      for (const [ticketStatus, expected] of cases) {
        const [c] = enrichGalleryCards(
          cards,
          ctx({ ticketsBySymbol: { AAPL: [ticket('AAPL', 'buy', ticketStatus)] } }),
        );
        expect(c.status).toBe(expected);
      }
    });

    it('rejected card derives rejected — untradeable, restorable (#1017)', () => {
      const rejected = new Map([['AAPL', '2026-08-26T00:00:00Z']]);
      const [c] = enrichGalleryCards(
        filterGalleryCards(cards, allFilter, noLists, rejected),
        ctx({ rejectedCards: rejected }),
      );
      expect(c.status).toBe('rejected');
      expect(c.allRejected).toBe(true);
      expect(canTradeCard(c)).toBe(false);
      expect(canRejectCard(c)).toBe(true); // Restore stays reachable
    });

    it('an un-rejected card stays pending + tradeable', () => {
      const [c] = enrichGalleryCards(
        filterGalleryCards(cards, allFilter, noLists, noRejections),
        ctx({ rejectedCards: new Map() }),
      );
      expect(c.allRejected).toBe(false);
      expect(c.status).toBe('pending');
      expect(canTradeCard(c)).toBe(true);
    });

    it('a sell ticket statuses the card via a SHORT occurrence — symbol grain has no per-side split (#2006)', () => {
      const mixed = buildGalleryCards(
        [profile('AAPL')],
        {
          AAPL: [
            occurrence('AAPL', SignalDirection.LONG),
            occurrence('AAPL', SignalDirection.SHORT, { barDate: '2026-08-20', signalType: 'D_ST_TREND_RIDER_V1_SHORT' }),
          ],
        },
      );
      const sellTicket = ticket('AAPL', 'sell', OrderTicketStatus.RESTING, {
        signalContext: {
          signalType: 'D_ST_TREND_RIDER_V1_SHORT',
          barDate: '2026-08-20',
          timeframe: 'D',
          direction: 'SHORT',
          decisionId: buildStOccurrenceDecisionId(RUN_ID, 'AAPL', 'D', 'D_ST_TREND_RIDER_V1_SHORT'),
        },
      });
      const [c] = enrichGalleryCards(mixed, ctx({ ticketsBySymbol: { AAPL: [sellTicket] } }));
      expect(c.status).toBe('resting');
      expect(c.ticket?.id).toBe(sellTicket.id);
    });

    it('still does not status on a foreign-side ticket with no matching occurrence', () => {
      const [c] = enrichGalleryCards(
        cards,
        ctx({ ticketsBySymbol: { AAPL: [ticket('AAPL', 'sell', OrderTicketStatus.FILLED)] } }),
      );
      expect(c.status).toBe('pending');
    });

    it('ignores tickets whose decisionId belongs to a different run', () => {
      const stale = ticket('AAPL', 'buy', OrderTicketStatus.FILLED, {
        signalContext: {
          signalType: 'D_ST_TREND_RIDER_V1_LONG',
          barDate: '2026-08-25',
          timeframe: 'D',
          direction: 'LONG',
          decisionId: buildStOccurrenceDecisionId('run-old', 'AAPL', 'D', 'D_ST_TREND_RIDER_V1_LONG'),
        },
      });
      const [c] = enrichGalleryCards(cards, ctx({ ticketsBySymbol: { AAPL: [stale] } }));
      expect(c.status).toBe('pending');
    });

    it('picks the latest ticket when several match the card', () => {
      const older = ticket('AAPL', 'buy', OrderTicketStatus.FAILED, { updatedAt: '2026-08-20T00:00:00Z' });
      const newer = ticket('AAPL', 'buy', OrderTicketStatus.RESTING, { updatedAt: '2026-08-26T00:00:00Z' });
      const [c] = enrichGalleryCards(cards, ctx({ ticketsBySymbol: { AAPL: [older, newer] } }));
      expect(c.status).toBe('resting');
      expect(c.ticket?.id).toBe(newer.id);
    });

    it('actionedAt prefers terminalAt, falls back to updatedAt, empty without a ticket', () => {
      const terminal = ticket('AAPL', 'buy', OrderTicketStatus.FILLED, {
        updatedAt: '2026-08-26T00:00:00Z',
        terminalAt: '2026-08-27T00:00:00Z',
      });
      const [c] = enrichGalleryCards(cards, ctx({ ticketsBySymbol: { AAPL: [terminal] } }));
      expect(c.actionedAt).toBe('2026-08-27T00:00:00Z');
      expect(enrichGalleryCards(cards, noActions)[0].actionedAt).toBe('');
    });

    it('matches via the decisionIds array when the scalar decisionId does not match', () => {
      const multi = ticket('AAPL', 'buy', OrderTicketStatus.RESTING, {
        signalContext: {
          signalType: 'D_ST_TREND_RIDER_V1_LONG',
          barDate: '2026-08-25',
          timeframe: 'D',
          direction: 'LONG',
          decisionId: buildStOccurrenceDecisionId(RUN_ID, 'AAPL', 'D', 'OTHER'),
          decisionIds: [
            buildStOccurrenceDecisionId(RUN_ID, 'AAPL', 'D', 'OTHER'),
            buildStOccurrenceDecisionId(RUN_ID, 'AAPL', 'D', 'D_ST_TREND_RIDER_V1_LONG'),
          ],
        },
      });
      const [c] = enrichGalleryCards(cards, ctx({ ticketsBySymbol: { AAPL: [multi] } }));
      expect(c.status).toBe('resting');
    });

    it('falls back to the scalar decisionId when decisionIds is an empty array', () => {
      const empty = ticket('AAPL', 'buy', OrderTicketStatus.RESTING, {
        signalContext: {
          signalType: 'D_ST_TREND_RIDER_V1_LONG',
          barDate: '2026-08-25',
          timeframe: 'D',
          direction: 'LONG',
          decisionId: buildStOccurrenceDecisionId(RUN_ID, 'AAPL', 'D', 'D_ST_TREND_RIDER_V1_LONG'),
          decisionIds: [],
        },
      });
      const [c] = enrichGalleryCards(cards, ctx({ ticketsBySymbol: { AAPL: [empty] } }));
      expect(c.status).toBe('resting');
    });

    it('ignores tickets with no signalContext (manual orders)', () => {
      const manual = ticket('AAPL', 'buy', OrderTicketStatus.RESTING, { signalContext: undefined });
      const [c] = enrichGalleryCards(cards, ctx({ ticketsBySymbol: { AAPL: [manual] } }));
      expect(c.status).toBe('pending');
    });

    it('statuses the card from an OPTION ticket via decisionIds (#964)', () => {
      const opt: OrderTicket = {
        ...ticket('AAPL', 'buy', OrderTicketStatus.RESTING),
        instrumentType: InstrumentType.OPTION,
        legs: [{ side: 'buy', symbol: 'AAPL260116C00200000', optionId: 'opt-1', positionEffect: 'open' }],
        quantity: '1',
      } as OptionOrderTicket;
      const [c] = enrichGalleryCards(cards, ctx({ ticketsBySymbol: { AAPL: [opt] } }));
      expect(c.status).toBe('resting');
      expect(c.ticket?.id).toBe(opt.id);
    });

    it('matches an OPTION ticket on a SHORT-headed card — a long put is side buy (#964)', () => {
      const shortCards = buildGalleryCards(
        [profile('AAPL')],
        { AAPL: [occurrence('AAPL', SignalDirection.SHORT, { signalType: 'D_ST_TREND_RIDER_V1_SHORT' })] },
      );
      const opt: OrderTicket = {
        ...ticket('AAPL', 'buy', OrderTicketStatus.SUBMITTED, {
          signalContext: {
            signalType: 'D_ST_TREND_RIDER_V1_SHORT',
            barDate: '2026-08-25',
            timeframe: 'D',
            direction: 'SHORT',
            decisionId: buildStOccurrenceDecisionId(RUN_ID, 'AAPL', 'D', 'D_ST_TREND_RIDER_V1_SHORT'),
          },
        }),
        instrumentType: InstrumentType.OPTION,
        legs: [{ side: 'buy', symbol: 'AAPL260116P00200000', optionId: 'opt-1', positionEffect: 'open' }],
        quantity: '1',
      } as OptionOrderTicket;
      const [c] = enrichGalleryCards(shortCards, ctx({ ticketsBySymbol: { AAPL: [opt] } }));
      expect(c.status).toBe('resting');
    });

    it('ignores option tickets without signalContext', () => {
      const opt = {
        ...ticket('AAPL', 'buy', OrderTicketStatus.RESTING),
        instrumentType: InstrumentType.OPTION,
        legs: [{ side: 'buy', symbol: 'AAPL260116C00200000', optionId: 'opt-1', positionEffect: 'open' }],
        quantity: '1',
        signalContext: undefined,
      } as OptionOrderTicket;
      const [c] = enrichGalleryCards(cards, ctx({ ticketsBySymbol: { AAPL: [opt] } }));
      expect(c.status).toBe('pending');
    });

    it('a live option ticket outranks a newer STAGED equity ticket — the card stays resting (#964)', () => {
      const opt = {
        ...ticket('AAPL', 'buy', OrderTicketStatus.RESTING),
        id: 'opt-live',
        instrumentType: InstrumentType.OPTION,
        legs: [{ side: 'buy', symbol: 'AAPL260116C00200000', optionId: 'opt-1', positionEffect: 'open' }],
        quantity: '1',
        updatedAt: '2026-08-25T00:00:00Z',
      } as OptionOrderTicket;
      const staged = ticket('AAPL', 'buy', OrderTicketStatus.STAGED, {
        id: 'eq-staged',
        updatedAt: '2026-08-27T00:00:00Z', // newer — would win on updatedAt alone
      });
      const [c] = enrichGalleryCards(cards, ctx({ ticketsBySymbol: { AAPL: [staged, opt] } }));
      expect(c.status).toBe('resting');
      expect(c.ticket?.id).toBe('opt-live');
      expect(canTradeCard(c)).toBe(false);
    });

    it('a STAGED option ticket leaves the card pending and tradeable (Trade reopens it)', () => {
      const opt = {
        ...ticket('AAPL', 'buy', OrderTicketStatus.STAGED),
        instrumentType: InstrumentType.OPTION,
        legs: [{ side: 'buy', symbol: 'AAPL260116C00200000', optionId: 'opt-1', positionEffect: 'open' }],
        quantity: '1',
      } as OptionOrderTicket;
      const [c] = enrichGalleryCards(cards, ctx({ ticketsBySymbol: { AAPL: [opt] } }));
      expect(c.status).toBe('pending');
      expect(canTradeCard(c)).toBe(true);
    });

    it('ignores a same-run ticket whose decision is not one of the card\'s occurrences', () => {
      // Exact-membership match: `runId`-prefixed is not enough — the decision
      // must be for an occurrence actually on the card (a bare startsWith
      // would match this).
      const other = ticket('AAPL', 'buy', OrderTicketStatus.RESTING, {
        signalContext: {
          signalType: 'OTHER',
          barDate: '2026-08-25',
          timeframe: 'D',
          direction: 'LONG',
          decisionId: buildStOccurrenceDecisionId(RUN_ID, 'AAPL', 'D', 'OTHER'),
        },
      });
      const [c] = enrichGalleryCards(cards, ctx({ ticketsBySymbol: { AAPL: [other] } }));
      expect(c.status).toBe('pending');
    });

    it('matches a legacy hyphen-format decisionId after canonicalization', () => {
      const legacy = ticket('AAPL', 'buy', OrderTicketStatus.RESTING, {
        signalContext: {
          signalType: 'D_ST_TREND_RIDER_V1_LONG',
          barDate: '2026-08-25',
          timeframe: 'D',
          direction: 'LONG',
          decisionId: `${RUN_ID}-AAPL-D-D_ST_TREND_RIDER_V1_LONG`,
        },
      });
      const [c] = enrichGalleryCards(cards, ctx({ ticketsBySymbol: { AAPL: [legacy] } }));
      expect(c.status).toBe('resting');
    });

    it('a ticket staged from a filter-hidden occurrence still statuses the card (#819 r2)', () => {
      const multi = buildGalleryCards(
        [profile('AAPL')],
        {
          AAPL: [
            occurrence('AAPL', SignalDirection.LONG),
            occurrence('AAPL', SignalDirection.LONG, { timeframe: SignalTimeframe.WEEKLY, signalType: 'W_ST_TREND_RIDER_V1_LONG' }),
          ],
        },
      );
      const [trimmed] = filterGalleryCards(
        multi,
        { ...allFilter, timeframe: SignalTimeframe.DAILY },
        noLists,
        noRejections,
      );
      expect(trimmed.occurrences).toHaveLength(1); // weekly leg hidden

      const weeklyTicket = ticket('AAPL', 'buy', OrderTicketStatus.RESTING, {
        signalContext: {
          signalType: 'W_ST_TREND_RIDER_V1_LONG',
          barDate: '2026-08-25',
          timeframe: 'W',
          direction: 'LONG',
          decisionId: buildStOccurrenceDecisionId(RUN_ID, 'AAPL', 'W', 'W_ST_TREND_RIDER_V1_LONG'),
        },
      });
      const [c] = enrichGalleryCards([trimmed], ctx({ ticketsBySymbol: { AAPL: [weeklyTicket] } }));
      expect(c.ticket?.id).toBe(weeklyTicket.id);
      expect(c.status).toBe('resting');
    });
  });

  describe('actioned model', () => {
    function cardWith(status: GalleryCardStatus, actionedAt = '') {
      const [c] = enrichGalleryCards(
        buildGalleryCards([profile('X')], { X: [occurrence('X', SignalDirection.LONG)] }),
        noActions,
      );
      return { ...c, status, actionedAt };
    }

    it('isActionedCard: settled/failed/rejected collect; pending/submitting/resting stay', () => {
      expect(isActionedCard(cardWith('settled'))).toBe(true);
      expect(isActionedCard(cardWith('failed'))).toBe(true);
      expect(isActionedCard(cardWith('rejected'))).toBe(true);
      expect(isActionedCard(cardWith('pending'))).toBe(false);
      expect(isActionedCard(cardWith('submitting'))).toBe(false);
      expect(isActionedCard(cardWith('resting'))).toBe(false);
    });

    it('actionedGalleryCards orders by actionedAt desc with untimestamped cards last', () => {
      const cards = actionedGalleryCards([
        cardWith('rejected'),
        cardWith('settled', '2026-08-26T00:00:00Z'),
        cardWith('failed', '2026-08-27T00:00:00Z'),
      ]);
      expect(cards.map((c) => c.status)).toEqual(['failed', 'settled', 'rejected']);
    });

    it('each actioned status exposes only its own exit', () => {
      // rejected → Restore (the Reject button's toggle label)
      const rejected = cardWith('rejected');
      expect(canRejectCard(rejected)).toBe(true);
      expect(canRequeueCard(rejected)).toBe(false);
      expect(canTradeCard(rejected)).toBe(false);
      // failed → Requeue or Reject
      const failed = cardWith('failed');
      expect(canRequeueCard(failed)).toBe(true);
      expect(canRejectCard(failed)).toBe(true);
      expect(canTradeCard(failed)).toBe(false);
      // settled → terminal, no exit
      const settled = cardWith('settled');
      expect(canRequeueCard(settled)).toBe(false);
      expect(canRejectCard(settled)).toBe(false);
      expect(canTradeCard(settled)).toBe(false);
    });
  });

  describe('enrichGalleryCards — actionedAt fallback (#1017)', () => {
    const cards = buildGalleryCards(
      [profile('AAPL'), profile('TSLA')],
      {
        AAPL: [
          occurrence('AAPL', SignalDirection.LONG),
          occurrence('AAPL', SignalDirection.LONG, { timeframe: SignalTimeframe.WEEKLY, signalType: 'W_ST_TREND_RIDER_V1_LONG' }),
        ],
        TSLA: [occurrence('TSLA', SignalDirection.LONG)],
      },
    );

    it('actionedAt falls back to the session-reject timestamp without a ticket', () => {
      const rejected = new Map([['TSLA', '2026-08-20T00:00:00Z']]);
      const filtered = filterGalleryCards(
        cards.filter((x) => x.symbol === 'TSLA'),
        allFilter,
        noLists,
        rejected,
      );
      const [c] = enrichGalleryCards(filtered, ctx({ rejectedCards: rejected }));
      expect(c.actionedAt).toBe('2026-08-20T00:00:00Z');
      expect(c.status).toBe('rejected');
    });

    it('a rejected card timestamps even under a timeframe filter', () => {
      // The session reject is card-level (#1017), so the filter can't
      // hide the rejection — the card sinks regardless.
      const rejected = new Map([['AAPL', '2026-08-27T00:00:00Z']]);
      const [trimmed] = filterGalleryCards(
        cards.filter((x) => x.symbol === 'AAPL'),
        { ...allFilter, timeframe: SignalTimeframe.DAILY },
        noLists,
        rejected,
      );
      const [c] = enrichGalleryCards([trimmed], ctx({ rejectedCards: rejected }));
      expect(c.actionedAt).toBe('2026-08-27T00:00:00Z');
    });
  });
});

describe('retainGalleryCards — identity retention across pipeline rebuilds', () => {
  const actions: GalleryActionContext = {
    runId: RUN_ID, rejectedCards: new Map(), ticketsBySymbol: {},
  };
  const profiles = [
    profile('AAPL', { sector: 'Tech', marketCap: 100 }),
    profile('TSLA', { sector: 'Auto', marketCap: 50 }),
  ];
  const occurrencesBySymbol = {
    AAPL: [occurrence('AAPL', SignalDirection.LONG)],
    TSLA: [occurrence('TSLA', SignalDirection.SHORT, { signalType: 'D_ST_TREND_RIDER_V1_SHORT' })],
  };

  it('reuses card objects when nothing rendered-relevant changed', () => {
    const prev = enrichGalleryCards(
      filterGalleryCards(buildGalleryCards(profiles, occurrencesBySymbol), allFilter, noLists, actions.rejectedCards),
      actions,
    );
    // Simulate a fresh pipeline pass producing new object identities with
    // equivalent content (the ticket patch path).
    const next = enrichGalleryCards(
      filterGalleryCards(buildGalleryCards(profiles, occurrencesBySymbol), allFilter, noLists, actions.rejectedCards),
      actions,
    );
    expect(next[0]).not.toBe(prev[0]); // pipeline mints fresh objects…

    const retained = retainGalleryCards(prev, next);
    expect(retained[0]).toBe(prev[0]); // …but retention restores identity
    expect(retained[1]).toBe(prev[1]);
  });

  it('emits a new object for the card whose ticket/status changed', () => {
    const ctx = { runId: RUN_ID, rejectedCards: new Map(), ticketsBySymbol: {} };
    const prev = enrichGalleryCards(
      filterGalleryCards(buildGalleryCards(profiles, occurrencesBySymbol), allFilter, noLists, ctx.rejectedCards),
      ctx,
    );
    const ticket = {
      id: 't-1',
      symbol: 'AAPL',
      side: 'buy',
      source: OrderSource.SIGNAL_PIPELINE,
      status: OrderTicketStatus.SUBMITTING,
      signalContext: {
        signalType: 'D_ST_TREND_RIDER_V1_LONG',
        barDate: '2026-08-25',
        timeframe: 'D',
        direction: 'LONG',
        decisionId: buildStOccurrenceDecisionId(RUN_ID, 'AAPL', 'D', 'D_ST_TREND_RIDER_V1_LONG'),
      },
    } as unknown as EquityOrderTicket;
    const ctx2 = { ...ctx, ticketsBySymbol: { AAPL: [ticket] } };
    const next = enrichGalleryCards(
      filterGalleryCards(buildGalleryCards(profiles, occurrencesBySymbol), allFilter, noLists, ctx2.rejectedCards),
      ctx2,
    );
    const retained = retainGalleryCards(prev, next);
    const aapl = retained.find((c) => c.symbol === 'AAPL')!;
    const tsla = retained.find((c) => c.symbol === 'TSLA')!;
    expect(aapl).not.toBe(prev.find((c) => c.symbol === 'AAPL'));
    expect(tsla).toBe(prev.find((c) => c.symbol === 'TSLA'));
  });

  it('empty prev passes next through untouched', () => {
    const next = buildGalleryCards(profiles, occurrencesBySymbol);
    expect(retainGalleryCards([], next)).toBe(next);
  });
});

describe('cardMintKey (#1952) — the dedupe key a mint would write for this card', () => {
  it('returns signalDedupeKey of occurrences[0] — the newest visible signal', () => {
    const [c] = buildGalleryCards([profile('AAPL')], {
      AAPL: [occurrence('AAPL', SignalDirection.LONG)],
    });
    expect(cardMintKey(c)).toBe(signalDedupeKey('AAPL', 'D_ST_TREND_RIDER_V1_LONG', '2026-08-25'));
    expect(cardMintKey(c)).toBe('AAPL_D_ST_TREND_RIDER_V1_LONG_2026-08-25');
  });

  it('reads occurrences[0], not allOccurrences — the key tracks the trimmed head', () => {
    const [c] = buildGalleryCards([profile('AAPL')], {
      AAPL: [
        occurrence('AAPL', SignalDirection.LONG),
        occurrence('AAPL', SignalDirection.LONG, {
          barDate: '2026-08-22',
          signalType: 'D_ST_TREND_RIDER_V2_LONG',
        }),
      ],
    });
    // A timeframe/direction trim drops the head — the key follows the
    // visible head, matching paperCard's pick.
    const trimmed = { ...c, occurrences: [c.allOccurrences[1]] };
    expect(cardMintKey(trimmed)).toBe('AAPL_D_ST_TREND_RIDER_V2_LONG_2026-08-22');
  });

  it('returns null on a zero-occurrence card', () => {
    const [c] = buildGalleryCards([profile('AAPL')], {
      AAPL: [occurrence('AAPL', SignalDirection.LONG)],
    });
    expect(cardMintKey({ ...c, occurrences: [] })).toBeNull();
  });
});
