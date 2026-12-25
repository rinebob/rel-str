/**
 * GalleryCardActionsService unit tests (#755).
 *
 * Card mutations extracted from GalleryFacade: Trade stages a quantity
 * ticket (pessimistically — `stageTicketAndWait`), Reject parks the card
 * in Actioned for the session (ephemeral `rejectedCards` map — no
 * writes; #1017) and removes its staged tickets, Paper mints the curated
 * signal cohort through `generatePaperSignalTrades` (#1935), and
 * `busyCardKeys`/`isActionableRun` guard re-entry.
 */
import { computed, signal, Signal } from '@angular/core';
import { DsToastService } from '../../../shared/ds/ds-toast.service';
import { TestBed } from '@angular/core/testing';

import { of, Subject, throwError } from 'rxjs';

import { GalleryCardActionsService } from './gallery-card-actions.service';
import { GroupStore } from './group.store';

import { OrderTicketStore } from './order-ticket.store';
import { EquityPriceService } from '../services/equity-price.service';
import { TradingConfigService } from '../services/trading-config.service';
import { SignalDirection, SignalTimeframe } from '../common/constants';
import { StSymbolProfile } from '../services/types';
import {
  EquityOrderTicket,
  InstrumentType,
  OptionOrderTicket,
  OrderSource,
  OrderTicket,
  OrderTicketStatus,
  TradingConfig,
} from '../services/order-ticket.types';
import { buildStOccurrenceDecisionId } from '../services/firestore-helpers';
import { stDocId } from '../services/order-ticket-st-mapper';
import { SignalReviewService } from '../services/signal-review.service';
import { signalDedupeKey } from '@paper-trading/ids';
import type { MintResult } from '@paper-trading/contracts';
import { todayDate } from '../utils/utils';

import { GalleryCard, GalleryOccurrence } from '../utils/gallery-cards.util';
import { findCardTickets } from '../utils/gallery-card-actions.util';

const RUN_ID = 'run-1';
const MARKET_DATE = '2026-08-25';

function makeProfile(symbol: string): StSymbolProfile {
  return { symbol, enabled: true, createdAt: '2026-01-01' };
}

function makeSignal(
  symbol: string,
  timeframe: SignalTimeframe,
  direction: SignalDirection,
  extra: Partial<GalleryOccurrence> = {},
): GalleryOccurrence {
  return {
    occurrenceId: `${symbol}_${MARKET_DATE}_${extra.signalType ?? 'RS_RISE'}`,
    symbol,
    signalType: 'RS_RISE',
    barDate: MARKET_DATE,
    timeframe,
    direction,
    suppressed: false,
    mintable: true,
    ...extra,
  };
}

function makeTicket(
  symbol: string,
  side: 'buy' | 'sell',
  status: OrderTicketStatus,
  extra: Partial<EquityOrderTicket> = {},
): EquityOrderTicket {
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
      signalType: 'RS_RISE',
      barDate: MARKET_DATE,
      timeframe: 'D',
      direction: side === 'buy' ? 'LONG' : 'SHORT',
      decisionId: buildStOccurrenceDecisionId(RUN_ID, symbol, 'D', 'RS_RISE'),
    },
    createdAt: '2026-08-25T00:00:00Z',
    updatedAt: '2026-08-26T00:00:00Z',
    ...extra,
  } as EquityOrderTicket;
}

function makeOptionTicket(
  symbol: string,
  status: OrderTicketStatus,
  direction: 'LONG' | 'SHORT' = 'LONG',
): OptionOrderTicket {
  return {
    id: `opt-${symbol}`,
    refId: 'ref-opt',
    source: OrderSource.SIGNAL_PIPELINE,
    status,
    accountNumber: 'acct-1',
    side: 'buy',
    orderType: 'limit',
    timeInForce: 'gfd',
    marketHours: 'regular_hours',
    instrumentType: InstrumentType.OPTION,
    symbol,
    legs: [{ side: 'buy', symbol: `${symbol}260116C00200000`, optionId: 'opt-1', positionEffect: 'open' }],
    quantity: '1',
    price: '1.25',
    signalContext: {
      signalType: 'RS_RISE',
      barDate: MARKET_DATE,
      timeframe: 'D',
      direction,
      decisionId: buildStOccurrenceDecisionId(RUN_ID, symbol, 'D', 'RS_RISE'),
    },
    createdAt: '2026-08-25T00:00:00Z',
    updatedAt: '2026-08-26T00:00:00Z',
  };
}

function makeCard(
  symbol: string,
  side: 'buy' | 'sell',
  signals: GalleryOccurrence[],
  status: GalleryCard['status'] = 'pending',
  extra: Partial<GalleryCard> = {},
): GalleryCard {
  return {
    key: symbol,
    symbol,
    side,
    direction: side === 'buy' ? SignalDirection.LONG : SignalDirection.SHORT,
    profile: makeProfile(symbol),
    occurrences: signals,
    allOccurrences: signals,
    status,
    allRejected: false,
    actionedAt: '',
    ...extra,
  };
}

describe('GalleryCardActionsService', () => {
  let actions: GalleryCardActionsService;
  let snackBarMock: { open: jest.Mock };
  let groupStoreMock: {
    activeRunId: ReturnType<typeof signal<string | null>>;
    activeRunMarketDate: ReturnType<typeof signal<string | null>>;
    isActionableRun: ReturnType<typeof signal<boolean>>;
  };
  let ticketStoreMock: {
    ticketsBySymbol: ReturnType<typeof computed<Record<string, OrderTicket[]>>>;
    tickets: ReturnType<typeof signal<Record<string, OrderTicket>>>;
    stageTicketAndWait: jest.Mock;
    sendTicketToPaper: jest.Mock;
    removeTicket: jest.Mock;
    discardIfStaged: jest.Mock;
    updateTicketAndWait: jest.Mock;
  };
  let priceServiceMock: {
    prices: ReturnType<typeof signal<Record<string, number>>>;
    fetchPrices: jest.Mock;
  };
  let configServiceMock: {
    config: Signal<TradingConfig | null>;
    ensureConfig: jest.Mock;
    warmConfig: jest.Mock;
  };
  let signalReviewMock: {
    generatePaperSignalTrades$: jest.Mock;
    getSignalTradeClaims$: jest.Mock;
  };

  /** Write tickets into the store map — ticketsBySymbol derives from
   *  it exactly like the real store, so the two views can't drift. */
  const seedTickets = (...list: OrderTicket[]) => {
    ticketStoreMock.tickets.set(Object.fromEntries(list.map((t) => [t.id, t])));
  };

  beforeEach(async () => {
    snackBarMock = { open: jest.fn() };
    groupStoreMock = {
      activeRunId: signal<string | null>(RUN_ID),
      activeRunMarketDate: signal<string | null>(MARKET_DATE),
      isActionableRun: signal(true),
    };
    ticketStoreMock = {
      ticketsBySymbol: computed((): Record<string, OrderTicket[]> => {
        const grouped: Record<string, OrderTicket[]> = {};
        for (const t of Object.values(ticketStoreMock.tickets())) {
          (grouped[t.symbol] ??= []).push(t);
        }
        return grouped;
      }),
      tickets: signal<Record<string, OrderTicket>>({}),
      // Pessimistic stage: the service awaits the write, so the mock must
      // actually land the ticket in the store maps (a later tickets()[id]
      // re-read depends on it).
      stageTicketAndWait: jest.fn(async (t: EquityOrderTicket) => {
        ticketStoreMock.tickets.update((m) => ({ ...m, [t.id]: t }));
        return true;
      }),
      sendTicketToPaper: jest.fn().mockResolvedValue({ positionGroupId: 'grp-1', expressionTradeIds: [] }),
      removeTicket: jest.fn((id: string) => {
        ticketStoreMock.tickets.update((m) => {
          const next = { ...m };
          delete next[id];
          return next;
        });
      }),
      // Mirror the store's STAGED-only discard guard, dual-key probe and
      // all — the map is mixed bare/liv_-keyed, same as production (#1177).
      discardIfStaged: jest.fn((id: string) => {
        const key = ticketStoreMock.tickets()[id] ? id : stDocId(id);
        if (ticketStoreMock.tickets()[key]?.status === OrderTicketStatus.STAGED) {
          ticketStoreMock.removeTicket(key);
        }
      }),
      updateTicketAndWait: jest.fn().mockResolvedValue(true),
    };
    priceServiceMock = {
      prices: signal<Record<string, number>>({}),
      fetchPrices: jest.fn().mockResolvedValue(undefined),
    };
    configServiceMock = {
      config: signal<TradingConfig | null>(null).asReadonly(),
      ensureConfig: jest.fn(async () => ({ accountNumber: '123' }) as TradingConfig),
      warmConfig: jest.fn(),
    };
    signalReviewMock = {
      generatePaperSignalTrades$: jest.fn(),
      getSignalTradeClaims$: jest.fn().mockReturnValue(of([])),
    };

    await TestBed.configureTestingModule({
      providers: [
        { provide: GroupStore, useValue: groupStoreMock },
        { provide: OrderTicketStore, useValue: ticketStoreMock },
        { provide: EquityPriceService, useValue: priceServiceMock },
        { provide: TradingConfigService, useValue: configServiceMock },
        { provide: SignalReviewService, useValue: signalReviewMock },
        { provide: DsToastService, useValue: snackBarMock },
      ],
    });
    actions = TestBed.inject(GalleryCardActionsService);
  });

  /** A resolved MintResult envelope for the card's single pick. */
  const mintResp = (r: MintResult) => ({ results: [r] });
  const createdResult = (symbol = 'AAPL', signalType = 'RS_RISE', barDate = MARKET_DATE): MintResult => ({
    signalId: signalDedupeKey(symbol, signalType, barDate),
    tradeId: 'sig_t-1',
    status: 'created',
  });

  const tslaSell = () =>
    makeCard('TSLA', 'sell', [makeSignal('TSLA', SignalTimeframe.DAILY, SignalDirection.SHORT)]);
  const aaplBuy = () =>
    makeCard('AAPL', 'buy', [makeSignal('AAPL', SignalTimeframe.DAILY, SignalDirection.LONG)]);

  it('reject marks the card session-rejected and removes its side\'s staged tickets', () => {
    const staged = makeTicket('TSLA', 'sell', OrderTicketStatus.STAGED);
    seedTickets(staged);

    actions.rejectCard(tslaSell());

    expect(actions.rejectedCards().has('TSLA')).toBe(true);
    expect(ticketStoreMock.removeTicket).toHaveBeenCalledWith(staged.id);
  });

  it('reject toggles off: restoring a rejected card returns it to the actionable set', () => {
    const signal = makeSignal('TSLA', SignalTimeframe.DAILY, SignalDirection.SHORT);

    actions.rejectCard(makeCard('TSLA', 'sell', [signal], 'rejected'));

    expect(actions.rejectedCards().has('TSLA')).toBe(false);
  });

  it('session rejects are run-scoped — a card rejected under one run does not sink the same card under the next run (#1017 r1)', () => {
    actions.rejectCard(tslaSell());
    expect(actions.rejectedCards().has('TSLA')).toBe(true);

    groupStoreMock.activeRunId.set('run-next');
    expect(actions.rejectedCards().has('TSLA')).toBe(false);

    groupStoreMock.activeRunId.set(RUN_ID);
    expect(actions.rejectedCards().has('TSLA')).toBe(true);
  });

  it('trade stages a quantity ticket sized on the signal close — no decision writes (#759)', async () => {
    const card = makeCard('AAPL', 'buy', [
      makeSignal('AAPL', SignalTimeframe.DAILY, SignalDirection.LONG, { closePrice: 50 }),
    ]);

    const result = await actions.tradeCard(card);

    expect(result?.created).toBe(true);
    expect(ticketStoreMock.stageTicketAndWait).toHaveBeenCalledTimes(1);
    const staged = ticketStoreMock.stageTicketAndWait.mock.calls[0][0] as EquityOrderTicket;
    expect(result?.ticket).toBe(staged);
    expect(staged.side).toBe('buy');
    expect(staged.symbol).toBe('AAPL');
    expect(staged.status).toBe(OrderTicketStatus.STAGED);
    expect(staged.quantity).toBe('2'); // $100 default ÷ $50 close
    expect(staged.dollarAmount).toBeUndefined();
    expect(staged.signalContext?.decisionId).toBe(
      buildStOccurrenceDecisionId(RUN_ID, 'AAPL', 'D', 'RS_RISE'),
    );
  });

  it('trade falls back to a live quote when the signal has no close price', async () => {
    priceServiceMock.prices.set({ TSLA: 25 });

    const result = await actions.tradeCard(tslaSell());

    expect(priceServiceMock.fetchPrices).toHaveBeenCalledWith(['TSLA']);
    const staged = result?.ticket as EquityOrderTicket;
    expect(staged.quantity).toBe('4'); // $100 ÷ $25 live quote
  });

  it('trade reopens an existing staged ticket instead of duplicating (#759)', async () => {
    const staged = makeTicket('TSLA', 'sell', OrderTicketStatus.STAGED);
    seedTickets(staged);

    const result = await actions.tradeCard(tslaSell());

    expect(result).toEqual({ ticket: staged, created: false });
    expect(ticketStoreMock.stageTicketAndWait).not.toHaveBeenCalled();
  });

  it('trade does not stage when no price is available', async () => {
    const result = await actions.tradeCard(tslaSell());

    expect(result).toBeNull();
    expect(ticketStoreMock.stageTicketAndWait).not.toHaveBeenCalled();
  });

  describe('paperCard — cohort mint (#1951)', () => {
    beforeEach(() => {
      signalReviewMock.generatePaperSignalTrades$.mockReturnValue(of(mintResp(createdResult())));
    });

    it("mints from the card's NEWEST occurrence (occurrences[0], barDate-desc) — one callable, no liv_ staging", async () => {
      const newest = makeSignal('AAPL', SignalTimeframe.DAILY, SignalDirection.LONG, { signalType: 'D_ST_TREND_RIDER_V2_LONG' });
      const older = makeSignal('AAPL', SignalTimeframe.WEEKLY, SignalDirection.LONG, {
        signalType: 'W_ST_TREND_RIDER_V2_LONG',
        barDate: '2026-08-18',
      });
      const card = makeCard('AAPL', 'buy', [newest, older]);

      await actions.paperCard(card);

      expect(signalReviewMock.generatePaperSignalTrades$).toHaveBeenCalledTimes(1);
      expect(signalReviewMock.generatePaperSignalTrades$).toHaveBeenCalledWith({
        items: [{ symbol: 'AAPL', signalType: 'D_ST_TREND_RIDER_V2_LONG', signalBarDate: MARKET_DATE }],
      });
      // The mint stages no liv_ ticket — the accountNumber requirement and
      // the sizing/price path are gone with it.
      expect(ticketStoreMock.stageTicketAndWait).not.toHaveBeenCalled();
      expect(ticketStoreMock.sendTicketToPaper).not.toHaveBeenCalled();
      expect(configServiceMock.ensureConfig).not.toHaveBeenCalled();
      expect(priceServiceMock.fetchPrices).not.toHaveBeenCalled();
    });

    it('created + backdated barDate → filled-marks snackbar; dedupe key joins mintedSignalIds', async () => {
      await actions.paperCard(aaplBuy());

      expect(snackBarMock.open).toHaveBeenCalledWith(
        `AAPL paper cohort minted — filled at ${MARKET_DATE} marks`, 'Dismiss', { duration: 3000 },
      );
      expect(actions.mintedSignalIds().has(signalDedupeKey('AAPL', 'RS_RISE', MARKET_DATE))).toBe(true);
    });

    it('created + same-day barDate → noon-PT staged snackbar', async () => {
      const card = makeCard('AAPL', 'buy', [
        makeSignal('AAPL', SignalTimeframe.DAILY, SignalDirection.LONG, { barDate: todayDate() }),
      ]);

      await actions.paperCard(card);

      expect(snackBarMock.open).toHaveBeenCalledWith(
        'AAPL paper cohort minted — options fill at the noon-PT pass', 'Dismiss', { duration: 3000 },
      );
    });

    it('deduped → already-papered snackbar + set insert — the adopt path, not an error', async () => {
      signalReviewMock.generatePaperSignalTrades$.mockReturnValue(
        of(mintResp({ signalId: signalDedupeKey('AAPL', 'RS_RISE', MARKET_DATE), tradeId: 'sig_t-1', status: 'deduped' })),
      );

      await actions.paperCard(aaplBuy());

      expect(snackBarMock.open).toHaveBeenCalledWith('AAPL already papered', 'Dismiss', { duration: 3000 });
      expect(actions.mintedSignalIds().has(signalDedupeKey('AAPL', 'RS_RISE', MARKET_DATE))).toBe(true);
    });

    it('no visible mintable occurrence → explanatory snackbar, no dead click (#2082)', async () => {
      const card = makeCard('TSLA', 'sell', [
        makeSignal('TSLA', SignalTimeframe.WEEKLY, SignalDirection.SHORT, { mintable: false }),
      ]);

      await actions.paperCard(card);

      expect(snackBarMock.open).toHaveBeenCalledWith(
        'TSLA: no mintable signal on this card', 'Dismiss', { duration: 3000 },
      );
      expect(signalReviewMock.generatePaperSignalTrades$).not.toHaveBeenCalled();
    });

    it("error result → error snackbar, NO set insert — a failed mint isn't papered", async () => {
      signalReviewMock.generatePaperSignalTrades$.mockReturnValue(
        of(mintResp({ signalId: signalDedupeKey('AAPL', 'RS_RISE', MARKET_DATE), status: 'error', error: 'no st-signals doc' })),
      );

      await actions.paperCard(aaplBuy());

      expect(snackBarMock.open).toHaveBeenCalledWith(
        expect.stringContaining('paper mint failed'), 'Dismiss', { duration: 5000 },
      );
      expect(actions.mintedSignalIds().size).toBe(0);
    });

    it('empty results → treated as error path, no set insert', async () => {
      signalReviewMock.generatePaperSignalTrades$.mockReturnValue(of({ results: [] }));

      await actions.paperCard(aaplBuy());

      expect(snackBarMock.open).toHaveBeenCalledWith(
        expect.stringContaining('paper mint failed'), 'Dismiss', { duration: 5000 },
      );
      expect(actions.mintedSignalIds().size).toBe(0);
    });

    it('callable throw → error snackbar, no set insert, busy key released', async () => {
      signalReviewMock.generatePaperSignalTrades$.mockImplementation(() => {
        throw new Error('unauthenticated');
      });

      await actions.paperCard(aaplBuy());

      expect(snackBarMock.open).toHaveBeenCalledWith(
        expect.stringContaining('paper mint failed'), 'Dismiss', { duration: 5000 },
      );
      expect(actions.mintedSignalIds().size).toBe(0);
      expect(actions.busyCardKeys().has('AAPL')).toBe(false);
    });

    it('a second paperCard while the mint is in flight is busy-guarded — one callable fire (#755)', async () => {
      const pending = new Subject<unknown>();
      signalReviewMock.generatePaperSignalTrades$.mockReturnValue(pending.asObservable());

      const first = actions.paperCard(aaplBuy());
      await new Promise<void>((r) => setTimeout(r, 0));
      expect(actions.busyCardKeys().has('AAPL')).toBe(true);
      await actions.paperCard(aaplBuy()); // busy-guarded

      expect(signalReviewMock.generatePaperSignalTrades$).toHaveBeenCalledTimes(1);
      pending.next(mintResp(createdResult()));
      pending.complete();
      await first;
    });

    it('zero-occurrence card no-ops — no callable fire', async () => {
      await actions.paperCard(makeCard('AAPL', 'buy', []));

      expect(signalReviewMock.generatePaperSignalTrades$).not.toHaveBeenCalled();
    });

    it('a session-rejected card mints nothing — stale-snapshot guard inside the busy window (#1017 r1)', async () => {
      actions.rejectCard(aaplBuy());
      const rejected = makeCard('AAPL', 'buy', [makeSignal('AAPL', SignalTimeframe.DAILY, SignalDirection.LONG)], 'rejected');

      await actions.paperCard(rejected);

      expect(signalReviewMock.generatePaperSignalTrades$).not.toHaveBeenCalled();
    });

    it("pap_-shaped artifacts can't match findCardTickets — a minted cohort can't sink the card (#1951)", async () => {
      // Mint artifacts carry AUTO_PAPER_USER_ID — loadAllTickets'
      // where('userId','==',uid) filter already keeps them out. This pins
      // the second layer: even if a pap_ ticket reached the store, its
      // signalId provenance matches no occurrence decisionId.
      const pap = makeTicket('AAPL', 'buy', OrderTicketStatus.PAPER, {
        id: 'pap_sig_t-1',
        signalContext: {
          signalType: 'RS_RISE',
          barDate: MARKET_DATE,
          timeframe: 'D',
          direction: 'LONG',
          decisionId: 'sig_AAPL_RS_RISE_2026-08-25', // signalId layout, not a decisionId
        },
      });
      seedTickets(pap);
      const card = aaplBuy();

      expect(findCardTickets(card, actions.actionContext())).toEqual([]);
      // …so the card stays paperable — the mint doesn't sink it.
      await actions.paperCard(card);
      expect(signalReviewMock.generatePaperSignalTrades$).toHaveBeenCalled();
    });

    it('per-signal keying — papering one card leaves a same-symbol sibling occurrence unminted', async () => {
      await actions.paperCard(aaplBuy());

      expect(actions.mintedSignalIds().has(signalDedupeKey('AAPL', 'RS_RISE', MARKET_DATE))).toBe(true);
      // A different occurrence (barDate/signalType) is a different dedupe key.
      expect(actions.mintedSignalIds().has(signalDedupeKey('AAPL', 'RS_RISE', '2026-08-18'))).toBe(false);
      expect(actions.mintedSignalIds().has(signalDedupeKey('AAPL', 'W_ST_TREND_RIDER_V2_LONG', MARKET_DATE))).toBe(false);
    });
  });

  it('delegates config warmup and the staged-discard guard to the canonical services (#1177)', () => {
    actions.warmConfig();
    expect(configServiceMock.warmConfig).toHaveBeenCalled();

    actions.discardStagedTicket('any-id');
    expect(ticketStoreMock.discardIfStaged).toHaveBeenCalledWith('any-id');
  });

  it('discardStagedTicket removes a still-staged ticket but keeps a submitted one', () => {
    const staged = makeTicket('AAPL', 'buy', OrderTicketStatus.STAGED);
    const submitted = makeTicket('TSLA', 'sell', OrderTicketStatus.SUBMITTED);
    ticketStoreMock.tickets.set({ [staged.id]: staged, [submitted.id]: submitted });

    actions.discardStagedTicket(staged.id);
    actions.discardStagedTicket(submitted.id);

    expect(ticketStoreMock.removeTicket).toHaveBeenCalledWith(staged.id);
    expect(ticketStoreMock.removeTicket).toHaveBeenCalledTimes(1);
  });

  it('no-ops every mutation when the viewed run is not actionable', async () => {
    groupStoreMock.isActionableRun.set(false);

    actions.rejectCard(tslaSell());
    const trade = await actions.tradeCard(aaplBuy());
    await actions.paperCard(aaplBuy());
    await actions.requeueCard(makeCard('MSFT', 'buy', [makeSignal('MSFT', SignalTimeframe.DAILY, SignalDirection.LONG)], 'failed'));

    expect(ticketStoreMock.stageTicketAndWait).not.toHaveBeenCalled();
    expect(ticketStoreMock.sendTicketToPaper).not.toHaveBeenCalled();
    expect(ticketStoreMock.updateTicketAndWait).not.toHaveBeenCalled();
    expect(signalReviewMock.generatePaperSignalTrades$).not.toHaveBeenCalled();
    expect(trade).toBeNull();
  });

  describe('#755 review fixes', () => {
    it('reject removes staged tickets matched on the card\'s FULL occurrence set — a hidden leg\'s ticket is still removed', () => {
      const daily = makeSignal('AAPL', SignalTimeframe.DAILY, SignalDirection.LONG);
      const weekly = { ...makeSignal('AAPL', SignalTimeframe.WEEKLY, SignalDirection.LONG), signalType: 'RS_WEEKLY' };
      // The Daily page filter trims `occurrences` to the daily leg; the
      // staged ticket's provenance is the hidden WEEKLY leg — it must
      // still be found via allOccurrences and removed (#819 r2).
      const card = makeCard('AAPL', 'buy', [daily], 'pending', { allOccurrences: [daily, weekly] });
      const weeklyTicket = makeTicket('AAPL', 'buy', OrderTicketStatus.STAGED, {
        signalContext: {
          signalType: 'RS_WEEKLY',
          barDate: MARKET_DATE,
          timeframe: 'W',
          direction: 'LONG',
          decisionId: buildStOccurrenceDecisionId(RUN_ID, 'AAPL', 'W', 'RS_WEEKLY'),
        },
      });
      seedTickets(weeklyTicket);

      actions.rejectCard(card);

      expect(actions.rejectedCards().has('AAPL')).toBe(true);
      expect(ticketStoreMock.removeTicket).toHaveBeenCalledWith(weeklyTicket.id);
    });

    it('actioned cards cannot be traded or papered directly — they exit first', async () => {
      const rejected = makeCard('AAPL', 'buy', [makeSignal('AAPL', SignalTimeframe.DAILY, SignalDirection.LONG)], 'rejected');
      const settled = makeCard('TSLA', 'sell', [makeSignal('TSLA', SignalTimeframe.DAILY, SignalDirection.SHORT)], 'settled');

      expect(await actions.tradeCard(rejected)).toBeNull();
      expect(await actions.tradeCard(settled)).toBeNull();
      await actions.paperCard(rejected);
      await actions.paperCard(settled);

      expect(ticketStoreMock.stageTicketAndWait).not.toHaveBeenCalled();
      expect(ticketStoreMock.sendTicketToPaper).not.toHaveBeenCalled();
    });

    it('a second tradeCard while staging cannot double-stage (#755 review)', async () => {
      const card = makeCard('AAPL', 'buy', [
        makeSignal('AAPL', SignalTimeframe.DAILY, SignalDirection.LONG, { closePrice: 50 }),
      ]);
      let releaseStage!: (t: OrderTicket) => void;
      ticketStoreMock.stageTicketAndWait.mockImplementationOnce(
        (t: OrderTicket) => new Promise<OrderTicket>((r) => { releaseStage = () => r(t); }),
      );

      const first = actions.tradeCard(card);
      // Macrotask flush lets the first call's config await reach the
      // deferred stage persist — busy stays held until it resolves.
      await new Promise<void>((r) => setTimeout(r, 0));
      expect(actions.busyCardKeys().has('AAPL')).toBe(true);
      const second = await actions.tradeCard(card);
      expect(second).toBeNull();

      releaseStage(ticketStoreMock.stageTicketAndWait.mock.calls[0][0]);
      await first;
      expect(ticketStoreMock.stageTicketAndWait).toHaveBeenCalledTimes(1);
    });

  });

  describe('actioned-section exits', () => {
    it('requeue regenerates the failed ticket to STAGED with a fresh refId', async () => {
      const failed = makeTicket('TSLA', 'sell', OrderTicketStatus.FAILED);
      seedTickets(failed);

      await actions.requeueCard(
        makeCard('TSLA', 'sell', [makeSignal('TSLA', SignalTimeframe.DAILY, SignalDirection.SHORT)], 'failed'),
      );

      expect(ticketStoreMock.updateTicketAndWait).toHaveBeenCalledTimes(1);
      const [id, patch] = ticketStoreMock.updateTicketAndWait.mock.calls[0];
      expect(id).toBe(failed.id);
      expect(patch.status).toBe(OrderTicketStatus.STAGED);
      expect(patch.refId).toBeTruthy();
      expect(patch.refId).not.toBe('ref-1'); // fresh — the terminal order burned it
      expect(patch.result).toBeUndefined();
      expect(patch.error).toBeUndefined();
      expect(patch.terminalAt).toBeUndefined();
    });

    it('requeue no-ops when the card has no terminal ticket or is not failed', async () => {
      await actions.requeueCard(
        makeCard('TSLA', 'sell', [makeSignal('TSLA', SignalTimeframe.DAILY, SignalDirection.SHORT)], 'failed'),
      ); // no ticket seeded
      await actions.requeueCard(tslaSell()); // pending card

      expect(ticketStoreMock.updateTicketAndWait).not.toHaveBeenCalled();
    });

    it('a failed card can be rejected — sinks for the session, but the failed ticket stays', () => {
      seedTickets(makeTicket('TSLA', 'sell', OrderTicketStatus.FAILED));

      actions.rejectCard(
        makeCard('TSLA', 'sell', [makeSignal('TSLA', SignalTimeframe.DAILY, SignalDirection.SHORT)], 'failed'),
      );

      expect(actions.rejectedCards().has('TSLA')).toBe(true);
      expect(ticketStoreMock.removeTicket).not.toHaveBeenCalled(); // only STAGED tickets are removed
    });
  });

  describe('#755 review round 2', () => {
    it('a rejected card cannot trade — Restore returns it to actionable', async () => {
      const signal = makeSignal('AAPL', SignalTimeframe.DAILY, SignalDirection.LONG, { closePrice: 50 });
      actions.rejectCard(makeCard('AAPL', 'buy', [signal]));
      const card = makeCard('AAPL', 'buy', [signal], 'rejected', { allRejected: true });

      expect(await actions.tradeCard(card)).toBeNull();
      await actions.paperCard(card);
      expect(ticketStoreMock.stageTicketAndWait).not.toHaveBeenCalled();
      expect(signalReviewMock.generatePaperSignalTrades$).not.toHaveBeenCalled();

      // Reject button reads Restore for this card — clears the session reject.
      actions.rejectCard(card);
      expect(actions.rejectedCards().has('AAPL')).toBe(false);
    });

    it('reject removes only THIS run\'s staged ticket — a same-side ticket from another run survives', () => {
      const signal = makeSignal('TSLA', SignalTimeframe.DAILY, SignalDirection.SHORT);
      const mine = makeTicket('TSLA', 'sell', OrderTicketStatus.STAGED);
      const otherRun = makeTicket('TSLA', 'sell', OrderTicketStatus.STAGED, {
        id: 't-TSLA-sell-other',
        signalContext: {
          signalType: 'RS_RISE',
          barDate: MARKET_DATE,
          timeframe: 'D',
          direction: 'SHORT',
          decisionId: buildStOccurrenceDecisionId('run-other', 'TSLA', 'D', 'RS_RISE'),
        },
      });
      seedTickets(mine, otherRun);

      actions.rejectCard(makeCard('TSLA', 'sell', [signal]));

      expect(ticketStoreMock.removeTicket).toHaveBeenCalledWith(mine.id);
      expect(ticketStoreMock.removeTicket).toHaveBeenCalledTimes(1);
    });

    it('two rapid trade clicks on an existing ticket open one dialog — busy covers the reopen path', async () => {
      const staged = makeTicket('TSLA', 'sell', OrderTicketStatus.STAGED);
      seedTickets(staged);

      // Same-tick double-click: the first call registers busy synchronously
      // before its reopen-check resolves, so the second sees the busy key.
      const first = actions.tradeCard(tslaSell());
      const second = actions.tradeCard(tslaSell());

      expect(await second).toBeNull();
      expect(await first).toEqual({ ticket: staged, created: false });
    });
  });

  describe('#755 review round 3', () => {
    it('warmConfig does NOT release a busy key held by an in-flight action', async () => {
      const card = makeCard('AAPL', 'buy', [
        makeSignal('AAPL', SignalTimeframe.DAILY, SignalDirection.LONG, { closePrice: 50 }),
      ]);
      let releaseStage!: (t: OrderTicket) => void;
      ticketStoreMock.stageTicketAndWait.mockImplementationOnce(
        (t: OrderTicket) => new Promise<OrderTicket>((r) => { releaseStage = () => r(t); }),
      );

      const first = actions.tradeCard(card);
      await new Promise<void>((r) => setTimeout(r, 0)); // first reaches the stage await
      expect(actions.busyCardKeys().has('AAPL')).toBe(true);

      // Navigating away and back calls warmConfig — it must not clear the
      // key the in-flight action still holds.
      actions.warmConfig();
      expect(actions.busyCardKeys().has('AAPL')).toBe(true);
      expect(await actions.tradeCard(card)).toBeNull();

      releaseStage(ticketStoreMock.stageTicketAndWait.mock.calls[0][0]);
      await first;
      expect(actions.busyCardKeys().has('AAPL')).toBe(false);
    });

    it('trade bails when the card snapshot is stale — a matching non-STAGED ticket exists (#755 review r3)', async () => {
      // Rendered card has no ticket, but another surface submitted one
      // for this run+side between render and click.
      const submitted = makeTicket('TSLA', 'sell', OrderTicketStatus.SUBMITTED);
      seedTickets(submitted);
      priceServiceMock.prices.set({ TSLA: 25 });

      const result = await actions.tradeCard(tslaSell());

      expect(result).toBeNull();
      expect(ticketStoreMock.stageTicketAndWait).not.toHaveBeenCalled();
    });

    it('paper bails on the same stale-snapshot guard — a live matching ticket means the card moved on (#755 r3)', async () => {
      const submitted = makeTicket('TSLA', 'sell', OrderTicketStatus.SUBMITTED);
      seedTickets(submitted);

      await actions.paperCard(tslaSell());

      expect(signalReviewMock.generatePaperSignalTrades$).not.toHaveBeenCalled();
    });
  });

  describe('#964 option tickets', () => {
    it('trade stages a fresh equity ticket when only a STAGED OPTION ticket exists — the option ticket is not the stock-tab reopen', async () => {
      const card = makeCard('AAPL', 'buy', [
        makeSignal('AAPL', SignalTimeframe.DAILY, SignalDirection.LONG, { closePrice: 50 }),
      ]);
      seedTickets(makeOptionTicket('AAPL', OrderTicketStatus.STAGED));

      const result = await actions.tradeCard(card);

      expect(result?.created).toBe(true);
      expect(result?.ticket.instrumentType).toBe(InstrumentType.EQUITY);
      expect(ticketStoreMock.stageTicketAndWait).toHaveBeenCalled();
    });

    it('paper mints even with a STAGED OPTION ticket present — the mint adopts nothing from the ticket lane (#964/#1951)', async () => {
      signalReviewMock.generatePaperSignalTrades$.mockReturnValue(of(mintResp(createdResult('TSLA'))));
      seedTickets(makeOptionTicket('TSLA', OrderTicketStatus.STAGED, 'SHORT'));

      await actions.paperCard(tslaSell());

      expect(signalReviewMock.generatePaperSignalTrades$).toHaveBeenCalledWith({
        items: [{ symbol: 'TSLA', signalType: 'RS_RISE', signalBarDate: MARKET_DATE }],
      });
    });

    it('reject removes the card\'s STAGED option ticket alongside the equity one', () => {
      const stagedEq = makeTicket('TSLA', 'sell', OrderTicketStatus.STAGED);
      const stagedOpt = makeOptionTicket('TSLA', OrderTicketStatus.STAGED, 'SHORT');
      seedTickets(stagedEq, stagedOpt);

      actions.rejectCard(tslaSell());

      expect(ticketStoreMock.removeTicket).toHaveBeenCalledWith(stagedEq.id);
      expect(ticketStoreMock.removeTicket).toHaveBeenCalledWith(stagedOpt.id);
    });

    it('exposes the live run id for the option-tab seed', () => {
      expect(actions.activeRunId()).toBe(RUN_ID);
    });
  });

  describe('warmPaperClaims — cross-session papered state (#2082)', () => {
    const claim = (signalId: string, tradeId = 'sig_t-1') => ({
      signalId, tradeId, status: 'OPEN' as const,
    });
    const settle = () => new Promise<void>((r) => setTimeout(r, 0));

    it('seeds mintedSignalIds from ledger claims — a card papered on an earlier run reads as claimed', async () => {
      const key = signalDedupeKey('AAPL', 'RS_RISE', MARKET_DATE);
      signalReviewMock.getSignalTradeClaims$.mockReturnValue(of([claim(key, 'sig_t-9')]));

      actions.warmPaperClaims();
      await settle();

      expect(actions.paperClaims().get(key)?.tradeId).toBe('sig_t-9');
      expect(actions.mintedSignalIds().has(key)).toBe(true);
    });

    it('unions session mints with warmed claims — both keys read as papered', async () => {
      const warmedKey = signalDedupeKey('MSFT', 'RS_RISE', MARKET_DATE);
      signalReviewMock.getSignalTradeClaims$.mockReturnValue(of([claim(warmedKey)]));
      actions.warmPaperClaims();
      await settle();

      signalReviewMock.generatePaperSignalTrades$.mockReturnValue(of(mintResp(createdResult())));
      await actions.paperCard(aaplBuy());

      expect(actions.mintedSignalIds().has(warmedKey)).toBe(true);
      expect(actions.mintedSignalIds().has(signalDedupeKey('AAPL', 'RS_RISE', MARKET_DATE))).toBe(true);
    });

    it('is session-guarded — repeat calls skip the read, force re-reads', async () => {
      actions.warmPaperClaims();
      actions.warmPaperClaims();
      await settle();
      expect(signalReviewMock.getSignalTradeClaims$).toHaveBeenCalledTimes(1);

      actions.warmPaperClaims(true);
      await settle();
      expect(signalReviewMock.getSignalTradeClaims$).toHaveBeenCalledTimes(2);
    });

    it('a forced re-read REPLACES the map — a deleted trade\'s claim drops (#2082 review)', async () => {
      const key = signalDedupeKey('AAPL', 'RS_RISE', MARKET_DATE);
      signalReviewMock.getSignalTradeClaims$.mockReturnValue(of([claim(key, 'sig_t-9')]));
      actions.warmPaperClaims();
      await settle();
      expect(actions.paperClaims().has(key)).toBe(true);

      // The trade was deleted server-side — the re-read returns nothing.
      signalReviewMock.getSignalTradeClaims$.mockReturnValue(of([]));
      actions.warmPaperClaims(true);
      await settle();
      expect(actions.paperClaims().has(key)).toBe(false);
      expect(actions.mintedSignalIds().has(key)).toBe(false);
    });

    it('a created mint seeds the claims map — the row-level join sees the freshest mint (#2082 review)', async () => {
      signalReviewMock.generatePaperSignalTrades$.mockReturnValue(of(mintResp(createdResult())));
      await actions.paperCard(aaplBuy());
      const key = signalDedupeKey('AAPL', 'RS_RISE', MARKET_DATE);
      expect(actions.paperClaims().get(key)).toEqual({ signalId: key, tradeId: 'sig_t-1', status: 'OPEN' });
    });

    it('a deduped mint does NOT seed a fabricated status — the warm owns ledger truth', async () => {
      signalReviewMock.generatePaperSignalTrades$.mockReturnValue(
        of(mintResp({ signalId: signalDedupeKey('AAPL', 'RS_RISE', MARKET_DATE), tradeId: 'sig_t-1', status: 'deduped' })),
      );
      await actions.paperCard(aaplBuy());
      expect(actions.paperClaims().size).toBe(0);
      expect(actions.mintedSignalIds().has(signalDedupeKey('AAPL', 'RS_RISE', MARKET_DATE))).toBe(true);
    });

    it('a failed read re-arms the guard so the next call retries', async () => {
      signalReviewMock.getSignalTradeClaims$
        .mockReturnValueOnce(throwError(() => new Error('denied')))
        .mockReturnValueOnce(of([]));
      const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

      actions.warmPaperClaims();
      await settle();
      actions.warmPaperClaims();
      await settle();

      expect(signalReviewMock.getSignalTradeClaims$).toHaveBeenCalledTimes(2);
      errSpy.mockRestore();
    });
  });
});
