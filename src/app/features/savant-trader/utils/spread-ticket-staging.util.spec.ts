/**
 * Spread ticket staging builder (Topic #942 / task #2032) — two-leg
 * STAGED OptionOrderTicket with legIn minted at 'pending'; card-seeded
 * staging carries the same provenance semantics as the single-leg
 * signal builder (PRD US-9).
 */
import {
  InstrumentType,
  OrderSource,
  OrderTicketStatus,
} from '../services/order-ticket.types';
import { SignalDirection, SignalTimeframe } from '../common/constants';
import { buildStOccurrenceDecisionId } from '../services/firestore-helpers';
import { buildTicketId } from './signal-order-staging.util';
import { OptionLegDraft } from './spread-leg.util';
import { buildSpreadTicket } from './spread-ticket-staging.util';

const NOW = new Date('2026-12-19T18:30:00Z');

const ctx = () => ({
  accountNumber: 'acct-1',
  now: NOW,
  buildRefId: () => 'ref-1',
});

function leg(over: Partial<OptionLegDraft> = {}): OptionLegDraft {
  return {
    side: 'buy',
    optionType: 'call',
    expiration: '2027-01-15',
    strike: 560,
    positionEffect: 'open',
    contract: { occSymbol: 'QQQ270115C00560000', optionId: 'inst-560c' },
    source: 'manual',
    ...over,
  };
}

/** A valid CDS pair — long 560 / short 580. */
const pair = () => [
  leg(),
  leg({
    side: 'sell',
    strike: 580,
    contract: { occSymbol: 'QQQ270115C00580000', optionId: 'inst-580c' },
  }),
];

describe('buildSpreadTicket', () => {
  it('emits a STAGED MANUAL ticket with [long, short] legs and legIn pending', () => {
    const t = buildSpreadTicket('QQQ', pair(), ctx());

    expect(t).not.toBeNull();
    expect(t!.source).toBe(OrderSource.MANUAL);
    expect(t!.status).toBe(OrderTicketStatus.STAGED);
    expect(t!.instrumentType).toBe(InstrumentType.OPTION);
    expect(t!.legs).toEqual([
      {
        side: 'buy',
        symbol: 'QQQ270115C00560000',
        optionId: 'inst-560c',
        positionEffect: 'open',
      },
      {
        side: 'sell',
        symbol: 'QQQ270115C00580000',
        optionId: 'inst-580c',
        positionEffect: 'open',
      },
    ]);
    expect(t!.legIn).toEqual({
      phase: 'pending',
      legs: { long: {} },
      attempts: 0,
    });
  });

  it('mints an OPT-SPR-CDS id discriminated by both contracts', () => {
    const t = buildSpreadTicket('QQQ', pair(), ctx());

    expect(t!.id).toBe(
      buildTicketId(
        'QQQ',
        'OPT-SPR-CDS-QQQ270115C00560000-QQQ270115C00580000',
        NOW,
      ),
    );
  });

  it('mints an OPT-SPR-PDS id for a put pair', () => {
    const t = buildSpreadTicket(
      'QQQ',
      [
        leg({ optionType: 'put', strike: 580 }),
        leg({
          side: 'sell',
          optionType: 'put',
          strike: 560,
          contract: { occSymbol: 'QQQ270115P00560000', optionId: 'inst-560p' },
        }),
      ],
      ctx(),
    );

    expect(t!.id).toContain('OPT-SPR-PDS-');
  });

  it('carries signal provenance when staged from a card', () => {
    const signals = [
      {
        symbol: 'QQQ',
        direction: SignalDirection.LONG,
        timeframe: SignalTimeframe.DAILY,
        signalType: 'st-long-entry',
        barDate: '2026-12-19',
        closePrice: 601.5,
      },
    ];
    const t = buildSpreadTicket('QQQ', pair(), {
      ...ctx(),
      runId: 'run-7',
      signals,
    });

    const decisionId = buildStOccurrenceDecisionId(
      'run-7', 'QQQ', SignalTimeframe.DAILY, 'st-long-entry',
    );
    expect(t!.source).toBe(OrderSource.SIGNAL_PIPELINE);
    expect(t!.sourceRef).toEqual({ type: 'occurrence_decision', id: decisionId });
    expect(t!.signalContext).toEqual({
      signalType: 'st-long-entry',
      barDate: '2026-12-19',
      timeframe: SignalTimeframe.DAILY,
      direction: SignalDirection.LONG,
      decisionId,
      decisionIds: [decisionId],
      signalPrice: 601.5,
    });
  });

  it('refuses card staging with no occurrences — like the signal builder', () => {
    const t = buildSpreadTicket('QQQ', pair(), { ...ctx(), runId: 'run-7', signals: [] });

    expect(t).toBeNull();
  });

  it('refuses a structurally invalid draft', () => {
    // Inverted CDS strikes — validation fails, builder refuses.
    const t = buildSpreadTicket('QQQ', [
      leg({ strike: 580 }),
      leg({ side: 'sell', strike: 560 }),
    ], ctx());

    expect(t).toBeNull();
  });

  it('refuses unresolved legs — contract identity is load-bearing', () => {
    const t = buildSpreadTicket('QQQ', [
      leg({ contract: null }),
      leg({ side: 'sell', strike: 580 }),
    ], ctx());

    expect(t).toBeNull();
  });

  it('refuses a contract id that cannot live in a Firestore doc path', () => {
    const t = buildSpreadTicket('QQQ', [
      leg({ contract: { occSymbol: 'QQQ/560', optionId: 'inst-x' } }),
      leg({ side: 'sell', strike: 580 }),
    ], ctx());

    expect(t).toBeNull();
  });
});
