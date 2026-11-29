/**
 * @topic #553 — Paper Trading Infra (task #562)
 *
 * Unit tests for the Position ↔ PaperTrade adapters that let the engine
 * passes keep their existing view while storage lives on `paper-trading`
 * collections.
 */

import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';
import { OptionType, StrategyFrequency } from '../../../shared/options-common';
import { TradeSide } from '../../../shared/common';
import {
  PaperTradeStatus,
  PaperTradeSource,
  PaperTradingKind,
  type PaperTrade,
} from '../../../shared/paper-trading-contracts';
import {
  expressionForLeg,
  governingVariantForInstance,
  legacyToPaperStatus,
  paperLegToPositionLeg,
  paperToLegacyStatus,
  positionLegToPaper,
  positionToTrade,
  tradeToPosition,
} from '../../../functions/src/paper-trading/engine/trade-adapter';
import {
  LifecycleState,
  type StrategyInstanceConfig,
} from '../../../shared/options-strategy-engine-contracts';
import {
  LegOutcome,
  PositionStatus,
  type DailyUpdate,
  type Position,
  type PositionLeg,
} from '../../../functions/src/paper-trading/engine/types';

function makePosition(overrides: Partial<Position> = {}): Position {
  return {
    id: '260820-QQQM-CSP-020-30-D-1200',
    instanceId: 'inst-1',
    symbol: 'QQQM',
    status: PositionStatus.OPEN,
    premiumCollected: 210,
    capitalRequired: 9750,
    openDate: '2026-08-20',
    currentValue: 210,
    currentValueAsOf: '2026-08-20T19:30:00Z',
    unrealizedPnl: 0,
    ...overrides,
  };
}

function makeLeg(overrides: Partial<PositionLeg> = {}): PositionLeg {
  return {
    id: 'PUT-97.50-2026-09-26',
    type: OptionType.PUT,
    side: TradeSide.SHORT,
    strike: 97.5,
    expiration: '2026-09-26',
    openDate: '2026-08-20',
    contractID: 'QQQM260926P00097500',
    premium: 2.1,
    ...overrides,
  };
}

describe('status mapping', () => {
  it('maps every legacy status to a paper status and back', () => {
    assert.equal(legacyToPaperStatus(PositionStatus.OPEN), PaperTradeStatus.OPEN);
    assert.equal(legacyToPaperStatus(PositionStatus.COVERED_CALL_OPEN), PaperTradeStatus.OPEN);
    assert.equal(legacyToPaperStatus(PositionStatus.EXPIRED_WORTHLESS), PaperTradeStatus.EXPIRED);
    assert.equal(legacyToPaperStatus(PositionStatus.ASSIGNED_HOLDING_SHARES), PaperTradeStatus.ASSIGNED);
    assert.equal(legacyToPaperStatus(PositionStatus.CLOSED), PaperTradeStatus.CLOSED);

    assert.equal(paperToLegacyStatus(PaperTradeStatus.OPEN), PositionStatus.OPEN);
    assert.equal(paperToLegacyStatus(PaperTradeStatus.PENDING), PositionStatus.OPEN);
    assert.equal(paperToLegacyStatus(PaperTradeStatus.EXPIRED), PositionStatus.EXPIRED_WORTHLESS);
    assert.equal(paperToLegacyStatus(PaperTradeStatus.ASSIGNED), PositionStatus.ASSIGNED_HOLDING_SHARES);
    assert.equal(paperToLegacyStatus(PaperTradeStatus.CLOSED), PositionStatus.CLOSED);
    // CANCELLED has no legacy equivalent — a cancelled trade never held a
    // position; CLOSED is the honest terminal mapping (#652).
    assert.equal(paperToLegacyStatus(PaperTradeStatus.CANCELLED), PositionStatus.CLOSED);
  });
});

function makeInstance(overrides: Partial<StrategyInstanceConfig> = {}): StrategyInstanceConfig {
  return {
    id: 'inst-1',
    symbol: 'QQQM',
    optionType: OptionType.PUT,
    side: TradeSide.SHORT,
    phases: [],
    frequency: StrategyFrequency.DAILY,
    openTimePT: '12:00',
    exitPolicies: [],
    lifecycleState: LifecycleState.ACTIVE,
    userId: 'user1',
    createdAt: '2026-08-20T12:00:00Z',
    updatedAt: '2026-08-20T12:00:00Z',
    ...overrides,
  };
}

describe('governingVariantForInstance', () => {
  it('honors the instance\'s stored governingVariant key', () => {
    const inst = makeInstance({ governingVariant: 'trailing-15' });
    assert.equal(governingVariantForInstance(inst), 'trailing-15');
  });

  it('defaults to trailing-8 when the field is missing or none', () => {
    assert.equal(governingVariantForInstance(makeInstance()), 'trailing-8');
    assert.equal(
      governingVariantForInstance(makeInstance({ governingVariant: 'none' })),
      'trailing-8',
    );
  });

  it('falls back to trailing-8 — with a warn — when a stored key is non-terminal or unparseable', () => {
    // The builder UI can store keys the seeding guard would reject (e.g.
    // 'time-30d') — launch resolution must not crash the nightly pass.
    const warn = mock.method(console, 'warn', () => undefined);
    try {
      const timeStop = makeInstance({ governingVariant: 'time-30d' });
      assert.equal(governingVariantForInstance(timeStop), 'trailing-8');
      const garbage = makeInstance({ governingVariant: 'bogus-key' });
      assert.equal(governingVariantForInstance(garbage), 'trailing-8');
      // Degenerate-but-parseable params are also ineligible.
      assert.equal(
        governingVariantForInstance(makeInstance({ governingVariant: 'trailing-0' })),
        'trailing-8',
      );
      assert.equal(warn.mock.callCount(), 3);
    } finally {
      warn.mock.restore();
    }
  });

  it('survives non-string governingVariant data (Firestore is schema-free)', () => {
    const inst = makeInstance();
    (inst as { governingVariant?: unknown }).governingVariant = 42;
    assert.equal(governingVariantForInstance(inst), 'trailing-8');
  });
});

describe('positionToTrade', () => {
  it('produces a PaperTrade with embedded legs + synthesized entry fill', () => {
    const trade = positionToTrade(makePosition(), [makeLeg()], []);
    assert.equal(trade.kind, PaperTradingKind.TRADE);
    assert.equal(trade.source, PaperTradeSource.STRATEGY);
    assert.equal(trade.status, PaperTradeStatus.OPEN);
    assert.equal(trade.strategyInstanceId, 'inst-1');
    assert.equal(trade.expression, 'CSP');
    assert.equal(trade.fills.length, 1);
    assert.equal(trade.fills[0].role, 'entry');
    assert.equal(trade.fills[0].price, 2.1);
    assert.equal(trade.fills[0].date, '2026-08-20');
    assert.equal(trade.legs[0].kind, 'option');
    assert.equal(trade.legs[0].strike, 97.5);
    assert.equal(trade.legs[0].entryMark, 2.1);
    assert.equal(trade.capitalRequired, 9750);
  });

  it('merges daily-updates into marks and keeps the latest mark', () => {
    const dus: DailyUpdate[] = [
      { date: '2026-08-21', underlyingClose: 99.1 },
      { date: '2026-08-22', underlyingClose: 98.7, markPrice: 1.8 },
    ];
    const pos = makePosition({ currentValueAsOf: '2026-08-22T20:00:00Z', currentValue: 180 });
    const trade = positionToTrade(pos, [makeLeg()], dus);
    assert.equal(trade.marks['2026-08-21'].underlyingClose, 99.1);
    assert.equal(trade.marks['2026-08-22'].underlyingClose, 98.7);
    // latest mark = currentValue / 100 overwrites that date's mark
    assert.equal(trade.marks['2026-08-22'].mark, 1.8);
  });

  it('carries assignment + shares for assigned positions', () => {
    const pos = makePosition({
      status: PositionStatus.ASSIGNED_HOLDING_SHARES,
      assignment: { strikePrice: 97.5, underlyingCloseAtExpiration: 95, assignedAt: '2026-09-26' },
      shares: { quantity: 1, costBasis: 97.5 },
    });
    const trade = positionToTrade(pos, [makeLeg({ outcome: LegOutcome.ASSIGNED, closeDate: '2026-09-26' })], []);
    assert.equal(trade.status, PaperTradeStatus.ASSIGNED);
    assert.equal(trade.assignment?.strikePrice, 97.5);
    assert.equal(trade.shares?.quantity, 1);
    assert.equal(trade.legs[0].outcome, 'ASSIGNED');
  });
});

describe('positionToTrade realized P&L + legacy status', () => {
  it('maps realizedPnl from premium for expired positions', () => {
    const trade = positionToTrade(
      makePosition({ status: PositionStatus.EXPIRED_WORTHLESS, unrealizedPnl: 210 }),
      [makeLeg({ outcome: LegOutcome.EXPIRED_WORTHLESS, closeDate: '2026-09-26' })],
      [],
    );
    assert.equal(trade.realizedPnl, 210);
    assert.equal(trade.status, PaperTradeStatus.EXPIRED);
    assert.equal(trade.legacyStatus, 'EXPIRED_WORTHLESS');
  });

  it('maps realizedPnl from unrealized-at-close for CLOSED positions', () => {
    const trade = positionToTrade(
      makePosition({ status: PositionStatus.CLOSED, unrealizedPnl: 95 }),
      [makeLeg()],
      [],
    );
    assert.equal(trade.realizedPnl, 95);
  });

  it('preserves COVERED_CALL_OPEN through the round-trip via legacyStatus', () => {
    const trade = positionToTrade(
      makePosition({ status: PositionStatus.COVERED_CALL_OPEN }),
      [makeLeg({ type: OptionType.CALL })],
      [],
    );
    assert.equal(trade.status, PaperTradeStatus.OPEN);
    assert.equal(trade.legacyStatus, 'COVERED_CALL_OPEN');
    const back = tradeToPosition(trade);
    assert.equal(back.status, PositionStatus.COVERED_CALL_OPEN);
  });
});

describe('tradeToPosition', () => {
  it('derives premiumCollected and capitalRequired for a SHORT trade', () => {
    const trade = positionToTrade(makePosition(), [makeLeg()], []);
    const back = tradeToPosition(trade);
    assert.equal(back.premiumCollected, 210);
    assert.equal(back.capitalRequired, 9750);
    assert.equal(back.unrealizedPnl, 0);
    assert.equal(back.openDate, '2026-08-20');
    assert.equal(back.status, PositionStatus.OPEN);
  });

  it('emits strategy from the trade\'s expression — the readable strategy column (#1716)', () => {
    const trade = positionToTrade(makePosition(), [makeLeg()], []);
    const back = tradeToPosition(trade);
    assert.equal(back.strategy, 'CSP'); // SHORT PUT leg → expressionForLeg 'CSP'
  });

  it('derives signed netMark currentValue — SHORT leg marks negative (#1712)', () => {
    const trade = positionToTrade(makePosition(), [makeLeg()], []);
    const marked: PaperTrade = {
      ...trade,
      legs: trade.legs.map((l) => ({ ...l, lastMark: 1.5 })),
    };
    const back = tradeToPosition(marked);
    assert.equal(back.currentValue, -150);
  });

  it('derives netCost — SHORT entry is positive money-in (#1716)', () => {
    const trade = positionToTrade(makePosition(), [makeLeg()], []);
    const back = tradeToPosition(trade);
    // Sold the $97.5 put for 2.1 → +$210 collected (matches premiumCollected
    // on credit postures; netCost exists so debit postures aren't $0.00).
    assert.equal(back.netCost, 210);
  });

  it('derives netCost — LONG entry is negative money-out (#1716)', () => {
    const trade = positionToTrade(
      makePosition(),
      [makeLeg({ type: OptionType.CALL, side: TradeSide.LONG, premium: 3.2 })],
      [],
    );
    const back = tradeToPosition(trade);
    assert.equal(back.netCost, -320);
    // The $0.00 debit bug: premiumCollected stays 0 for LONG entries.
    assert.equal(back.premiumCollected, 0);
  });

  it('netCost nets multi-leg entries — credit spread +, debit spread −', () => {
    const creditShort = makeLeg({ contractID: 'SHORT-C', premium: 0.75 });
    const creditLong = makeLeg({ contractID: 'LONG-C', side: TradeSide.LONG, premium: 0.25 });
    const back1 = tradeToPosition(positionToTrade(makePosition(), [creditShort, creditLong], []));
    // collected 0.75 − paid 0.25 → +$50
    assert.equal(back1.netCost, 50);

    const debitShort = makeLeg({ contractID: 'SHORT-D', premium: 0.25 });
    const debitLong = makeLeg({ contractID: 'LONG-D', side: TradeSide.LONG, premium: 0.75 });
    const back2 = tradeToPosition(positionToTrade(makePosition(), [debitShort, debitLong], []));
    // paid 0.75 − collected 0.25 → −$50
    assert.equal(back2.netCost, -50);
  });

  it('netCost honors per-leg multiplier + quantity — never hardcoded ×100', () => {
    const trade = positionToTrade(makePosition(), [makeLeg()], []);
    const doubled: PaperTrade = {
      ...trade,
      legs: trade.legs.map((l) => ({ ...l, quantity: 2 })),
    };
    const back = tradeToPosition(doubled);
    assert.equal(back.netCost, 420);
  });

  it('netCost is ABSENT — not zero-filled — when the trade is unpriceable', () => {
    // The shared math module's rule: a missing mark never fabricates a
    // net value (options-position-math.ts). A leg-less PENDING trade maps
    // to OPEN on the legacy view — netCost must propagate undefined so
    // the FE renders '—' instead of the $0.00 wart this field kills.
    const legless: PaperTrade = {
      ...positionToTrade(makePosition(), [makeLeg()], []),
      legs: [],
    };
    const back = tradeToPosition(legless);
    assert.equal(back.netCost, undefined);
    // Firestore is schema-free — a doc missing entryMark is the malformed
    // case (same convention as the governingVariant spec above).
    const noEntryMark: PaperTrade = {
      ...positionToTrade(makePosition(), [makeLeg()], []),
      legs: positionToTrade(makePosition(), [makeLeg()], []).legs.map((l) => {
        (l as { entryMark?: unknown }).entryMark = undefined;
        return l;
      }),
    };
    assert.equal(tradeToPosition(noEntryMark).netCost, undefined);
  });

  it('nets multi-leg marks — credit spread marks negative, debit positive', () => {
    const short = makeLeg({ contractID: 'SHORT-C', premium: 0.6 });
    const long = makeLeg({ contractID: 'LONG-C', side: TradeSide.LONG, premium: 0.35 });
    const trade = positionToTrade(makePosition(), [short, long], []);
    const marked: PaperTrade = {
      ...trade,
      legs: trade.legs.map((l) => ({
        ...l,
        lastMark: l.kind === 'option' && l.contractID === 'SHORT-C' ? 0.5 : 0.3,
      })),
    };
    const back = tradeToPosition(marked);
    // −0.50×100 + 0.30×100 = −20 (a credit liability)
    assert.equal(back.currentValue, -20);
  });

  it('maps realizedPnl into unrealizedPnl for ledger-closed trades (engine stats convention)', () => {
    // applyExitFill writes realizedPnl + unrealizedPnl:0; the engine's
    // stats-utils reads a closed Position's realized P&L from
    // `unrealizedPnl` — the adapter bridges the two conventions.
    const trade: PaperTrade = {
      ...positionToTrade(makePosition(), [makeLeg()], []),
      status: PaperTradeStatus.CLOSED,
      legacyStatus: undefined, // ledger exits clear stale legacyStatus
      realizedPnl: -45,
      unrealizedPnl: 0,
    };
    const back = tradeToPosition(trade);
    assert.equal(back.status, PositionStatus.CLOSED);
    assert.equal(back.unrealizedPnl, -45);
  });
});

describe('round-trip', () => {
  it('preserves the P&L-relevant fields through position → trade → position', () => {
    const pos = makePosition({ unrealizedPnl: 60 });
    const leg = makeLeg();
    const back = tradeToPosition(positionToTrade(pos, [leg], []));
    assert.equal(back.premiumCollected, pos.premiumCollected);
    assert.equal(back.capitalRequired, pos.capitalRequired);
    assert.equal(back.unrealizedPnl, pos.unrealizedPnl);
    assert.equal(back.openDate, pos.openDate);
    assert.equal(back.instanceId, pos.instanceId);
    assert.equal(back.symbol, pos.symbol);
    assert.equal(back.status, pos.status);
  });

  it('round-trips realized P&L for CLOSED positions (stats convention both ways)', () => {
    // CLOSED positions carry realized P&L in pos.unrealizedPnl →
    // positionToTrade writes it to trade.realizedPnl → tradeToPosition
    // maps it back. Symmetric for migration round-trips.
    const pos = makePosition({ status: PositionStatus.CLOSED, unrealizedPnl: 95 });
    const back = tradeToPosition(positionToTrade(pos, [makeLeg()], []));
    assert.equal(back.unrealizedPnl, 95);
    assert.equal(back.status, PositionStatus.CLOSED);
  });

  it('preserves leg fields through positionLegToPaper → paperLegToPositionLeg', () => {
    const leg = makeLeg({ outcome: LegOutcome.EXPIRED_WORTHLESS, closeDate: '2026-09-26' });
    const back = paperLegToPositionLeg(positionLegToPaper(leg));
    assert.equal(back.id, leg.id);
    assert.equal(back.type, leg.type);
    assert.equal(back.strike, leg.strike);
    assert.equal(back.premium, leg.premium);
    assert.equal(back.contractID, leg.contractID);
    assert.equal(back.outcome, LegOutcome.EXPIRED_WORTHLESS);
    assert.equal(back.closeDate, '2026-09-26');
  });
});

describe('expressionForLeg', () => {
  it('maps short put → CSP, long call → CC', () => {
    assert.equal(
      expressionForLeg(positionLegToPaper(makeLeg())),
      'CSP',
    );
    assert.equal(
      expressionForLeg(positionLegToPaper(makeLeg({ type: OptionType.CALL, side: TradeSide.LONG }))),
      'CC',
    );
  });
});
