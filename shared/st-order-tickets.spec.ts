/**
 * @topic #984 — ST Firestore Reorg (tasks #998/#999)
 *
 * Shape pins for the canonical `st-order-tickets` contract. Doc-level
 * coverage — literal value sets, structural keys, terms validation.
 */
import {
  ST_TICKET_ORIGIN_TYPES,
  ST_TICKET_STATES,
  ST_TICKET_SIDES,
  ST_TICKET_INSTRUMENTS,
  mapLegacyTicketStatus,
  mapOrderSourceToOriginType,
  validateStTicketTerms,
  StOrderTicket,
  StTicketState,
  StTicketTerms,
} from './st-order-tickets';
import { OptionType } from './options-common';
import { ST_MODES } from './st-types';
import { SIGNAL_EXPRESSION_TEMPLATES } from './paper-trading-contracts';
import { TradeSide } from './common';

const TICKET: StOrderTicket = {
  id: 'pap_abc123',
  origin: { type: 'signal', signalId: 'ADPT_2026-10-15_D_ST_TREND_RIDER_V1_LONG' },
  auto: true,
  mode: 'paper',
  terms: { symbol: 'ADPT', side: 'buy', quantity: 2 },
  state: 'staged',
  refId: 'rs-paper-abc123',
  accountTarget: 'acct-paper-u1',
  userId: 'u1',
  createdAt: '2026-10-15T14:00:00.000Z',
  updatedAt: '2026-10-15T14:00:00.000Z',
};

/** Live option ticket — legs carry the RH ordering identity. */
const OPTION_TICKET: StOrderTicket = {
  ...TICKET,
  id: 'liv_def456',
  mode: 'live',
  terms: {
    symbol: 'ADPT',
    side: 'sell',
    instrument: 'option',
    quantity: 1,
    orderType: 'limit',
    timeInForce: 'gfd',
    limits: { limitPrice: 0.25 },
    legs: [{
      side: 'sell',
      occSymbol: 'ADPT 260116P00010000',
      optionId: 'opt-uuid-1',
      positionEffect: 'open',
    }],
  },
};

describe('StOrderTicket value sets', () => {
  it('origin types match the planned sig/prg/man/mgmt vocabulary', () => {
    expect(ST_TICKET_ORIGIN_TYPES).toEqual(['signal', 'program', 'manual', 'management']);
  });

  it('ticket states cover staging through terminal, incl. failed', () => {
    expect(ST_TICKET_STATES).toEqual([
      'staged', 'submitted', 'cancel_pending', 'filled', 'cancelled', 'expired',
      'failed', 'unfillable',
    ]);
  });

  it('side/instrument value sets match the legacy order enums', () => {
    expect(ST_TICKET_SIDES).toEqual(['buy', 'sell']);
    expect(ST_TICKET_INSTRUMENTS).toEqual(['equity', 'etf', 'option']);
  });

  it('StMode covers live + paper', () => {
    expect(ST_MODES).toEqual(['live', 'paper']);
  });
});

describe('StOrderTicket shape', () => {
  it('key set stays stable', () => {
    expect(Object.keys(TICKET).sort()).toEqual([
      'accountTarget', 'auto', 'createdAt', 'id', 'mode', 'origin', 'refId',
      'state', 'terms', 'updatedAt', 'userId',
    ]);
  });

  it('doc-id prefix mirrors mode', () => {
    for (const mode of ST_MODES) {
      const t: StOrderTicket = { ...TICKET, id: `${mode === 'live' ? 'liv' : 'pap'}_x`, mode };
      expect(t.id.startsWith(mode === 'live' ? 'liv_' : 'pap_')).toBe(true);
    }
  });

  it('terms always carries the underlying symbol', () => {
    expect(TICKET.terms.symbol).toBe('ADPT');
    expect(OPTION_TICKET.terms.symbol).toBe('ADPT');
  });

  it('option tickets carry leg contract identity', () => {
    const leg = OPTION_TICKET.terms.legs![0];
    expect(leg.optionId).toBe('opt-uuid-1');
    expect(leg.positionEffect).toBe('open');
    expect(OPTION_TICKET.terms.orderType).toBe('limit');
  });
});

describe('order-intents migration mappers (#999)', () => {
  it('mapOrderSourceToOriginType maps the legacy OrderSource values', () => {
    expect(mapOrderSourceToOriginType('signal_pipeline')).toBe('signal');
    expect(mapOrderSourceToOriginType('manual')).toBe('manual');
    expect(mapOrderSourceToOriginType('position_management')).toBe('management');
  });

  it('mapOrderSourceToOriginType returns null for unknown sources', () => {
    expect(mapOrderSourceToOriginType('webhook')).toBeNull();
    expect(mapOrderSourceToOriginType('')).toBeNull();
  });

  it('legacy status "paper" derives mode=paper + submitted state', () => {
    expect(mapLegacyTicketStatus('paper')).toEqual({ mode: 'paper', state: 'submitted' });
  });

  it('non-paper legacy statuses derive mode=live + canonical state', () => {
    for (const [legacy, state] of [
      ['staged', 'staged'],
      ['submitting', 'submitted'],
      ['submitted', 'submitted'],
      ['queued', 'submitted'],
      ['resting', 'submitted'],
      ['filled', 'filled'],
      ['failed', 'failed'],
      ['cancelled', 'cancelled'],
      ['expired', 'expired'],
    ] as const) {
      expect(mapLegacyTicketStatus(legacy)).toEqual({ mode: 'live', state });
    }
  });

  it('unknown legacy status → null', () => {
    expect(mapLegacyTicketStatus('bogus')).toBeNull();
  });
});

describe('validateStTicketTerms', () => {
  it('accepts quantity-only and dollarAmount-only terms', () => {
    expect(() => validateStTicketTerms({ symbol: 'ADPT', side: 'buy', quantity: 2 })).not.toThrow();
    expect(() => validateStTicketTerms({ symbol: 'ADPT', side: 'buy', dollarAmount: 250 })).not.toThrow();
  });

  it('rejects both quantity and dollarAmount', () => {
    expect(() =>
      validateStTicketTerms({ symbol: 'ADPT', side: 'buy', quantity: 2, dollarAmount: 250 }),
    ).toThrow(/mutually exclusive/);
  });

  it('rejects neither quantity nor dollarAmount', () => {
    expect(() => validateStTicketTerms({ symbol: 'ADPT', side: 'buy' })).toThrow(/required/);
  });

  it('rejects non-positive and non-finite quantities', () => {
    for (const quantity of [0, -5, NaN, Infinity]) {
      expect(() => validateStTicketTerms({ symbol: 'ADPT', side: 'buy', quantity })).toThrow(/positive and finite/);
    }
  });

  it('allows fractional share quantity but requires integral option quantity (#1003)', () => {
    expect(() => validateStTicketTerms({ symbol: 'KMEM', side: 'sell', instrument: 'equity', quantity: 0.5 })).not.toThrow();
    expect(() => validateStTicketTerms({ symbol: 'SPY', side: 'buy', instrument: 'option', quantity: 1.5 })).toThrow(/positive integer/);
    // expressionLegs tickets resolve to option contracts — integral too
    // (signal fan-out, #1829).
    expect(() => validateStTicketTerms({
      symbol: 'ADPT',
      side: 'buy',
      quantity: 1.5,
      expressionLegs: [{
        kind: 'option', type: OptionType.CALL, targetDelta: 0.4, dte: 45, side: TradeSide.LONG,
      }],
    })).toThrow(/positive integer/);
    // expressionTemplate tickets resolve to option contracts — integral even
    // without an explicit instrument tag (pending-expression tickets carry none).
    expect(() => validateStTicketTerms({
      symbol: 'SPY', side: 'sell', quantity: 1.5,
      expressionTemplate: SIGNAL_EXPRESSION_TEMPLATES[TradeSide.LONG][0],
    })).toThrow(/positive integer/);
  });

  it('rejects non-positive and non-finite dollar amounts', () => {
    for (const dollarAmount of [0, -100, NaN, Infinity]) {
      expect(() => validateStTicketTerms({ symbol: 'ADPT', side: 'buy', dollarAmount })).toThrow(/positive and finite/);
    }
  });
});

describe('signal-expression ticket terms (#1829)', () => {
  it('carries the frozen multi-leg recipe + provenance + sizing fields', () => {
    const terms: StTicketTerms = {
      symbol: 'QQQ',
      side: 'buy',
      dollarAmount: 1000,
      expressionLegs: [
        { kind: 'option', type: OptionType.CALL, targetDelta: 0.4, dte: 45, side: TradeSide.LONG },
        { kind: 'option', type: OptionType.CALL, targetDelta: 0.15, dte: 45, side: TradeSide.SHORT },
      ],
      expressionVariantId: 'cds-45-40-15',
      signalDate: '2026-11-20',
      expression: 'CDS',
    };
    expect(terms.expressionLegs).toHaveLength(2);
    expect(terms.expressionVariantId).toBe('cds-45-40-15');
    expect(terms.signalDate).toBe('2026-11-20');
    expect(() => validateStTicketTerms(terms)).not.toThrow();
  });

  it('unfillable is a legal StTicketState value', () => {
    const state: StTicketState = 'unfillable';
    expect(ST_TICKET_STATES).toContain(state);
  });
});
