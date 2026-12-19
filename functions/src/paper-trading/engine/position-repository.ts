/**
 * @topic #553 — Paper Trading Infra (task #562)
 *
 * Position view repository — same API surface the engine passes have always
 * used (`getPosition`, `listOpenPositions`, `markPositionLegs`, …) but backed by
 * `st-paper-trading/trades/items` + `st-paper-trading/raw-quotes/items`
 * (`paper-trading/*` pre-#1007) instead of the legacy
 * `options-strategy-positions` tree.
 *
 * The trade doc is authoritative; `Position` is a derived view produced by
 * `engine/trade-adapter.ts`. New opens go through the ledger
 * (`applyEntryFill`) so the paper account cash/equity/counts update in the
 * same transaction that creates the trade.
 */

import { OptionQuoteSource, OptionType } from '@options/common';
import { TradeSide } from '@common';
import { isOpenOptionPosition } from '@options/position-math';
import { PaperTradeSource, PaperTradingKind, PaperTradeStatus } from '@paper-trading/contracts';
import type { PaperAccount, PaperMark, PaperTrade } from '@paper-trading/contracts';
import { buildAccountId, buildRawQuoteId } from '@paper-trading/ids';
import { db } from '../../firebase-admin-init';
import { calendarDaysBetween } from '../../common/pt-date-utils';
import { assertProdWritesAllowed } from '../../common/prod-write-guard';
import { paperDocRef, paperItemsRef } from '../collections';
import { applyEntryFill, computeExitPnl, positionValue, signedCashDelta } from '../ledger';
import { CaptureEvent } from '@screenshot-capture/contracts';
import {
  ledgerDepsWithCapture,
  makeTradeLifecycleHook,
  settlementCapturesPositionClosed,
} from '../screenshot-lifecycle';
import { createLogger } from './logging';
import {
  incrementStatsOnTransition,
  statsDeltasOnSettle,
  statsInputFor,
} from './stats-increments';
import {
  governingVariantForInstance,
  LEGACY_GOVERNING_VARIANT,
  expressionForLeg,
  legacyToPaperStatus,
  paperLegToPositionLeg,
  positionLegToPaper,
  rawQuoteToDoc,
  tradeToPosition,
} from './trade-adapter';
import { getInstance, strategyInstanceRef } from './strategy-instance-repository';
import type { ManageInstance } from '@manage/instance-contracts';
import type {
  DailyUpdate,
  Position,
  PositionLeg,
  PositionMarkUpdate,
  RawQuote,
  SettlementData,
  LegOutcomeUpdate,
} from './types';
import { PositionStatus, SHARES_PER_CONTRACT } from './types';

const logger = createLogger('PositionRepository');

/** Lifecycle screenshot hook (Topic #746 / task #847) — lazily wires the
 *  intake deps on first fire; never throws, never blocks settlement. */
const lifecycleHook = makeTradeLifecycleHook(db);

// ── ID helpers ───────────────────────────────────────────────────────────────

export {
  buildLegId,
  buildPositionId,
} from './position-ids';
export type { PositionIdConfig } from './position-ids';

// ── Internals ────────────────────────────────────────────────────────────────

function tradeRef(tradeId: string) {
  return paperDocRef(db, PaperTradingKind.TRADE, tradeId);
}

async function readTrade(tradeId: string): Promise<PaperTrade | null> {
  const snap = await tradeRef(tradeId).get();
  if (!snap.exists) return null;
  const doc = { ...(snap.data() as object), id: snap.id } as PaperTrade;
  return doc.kind === PaperTradingKind.TRADE ? doc : null;
}

async function queryTrades(
  filters: Array<{ field: string; value: string }>,
): Promise<PaperTrade[]> {
  let q: FirebaseFirestore.Query = paperItemsRef(db, PaperTradingKind.TRADE);
  for (const f of filters) {
    q = q.where(f.field, '==', f.value);
  }
  const snap = await q.get();
  return snap.docs.map(
    (doc) => ({ ...(doc.data() as object), id: doc.id }) as PaperTrade,
  );
}

// ── Read ─────────────────────────────────────────────────────────────────────

export async function getPosition(positionId: string): Promise<Position | null> {
  const trade = await readTrade(positionId);
  return trade ? tradeToPosition(trade) : null;
}

export async function listOpenPositions(instanceId?: string): Promise<Position[]> {
  const filters = [
    { field: 'status', value: PaperTradeStatus.OPEN },
    { field: 'source', value: PaperTradeSource.STRATEGY },
    ...(instanceId ? [{ field: 'strategyInstanceId', value: instanceId }] : []),
  ];
  const trades = await queryTrades(filters);
  return trades.map(tradeToPosition);
}

export async function getLegs(positionId: string): Promise<PositionLeg[]> {
  const trade = await readTrade(positionId);
  return trade ? trade.legs.map(paperLegToPositionLeg) : [];
}

export async function listPositionsByInstance(instanceId: string): Promise<Position[]> {
  const trades = await queryTrades([
    { field: 'strategyInstanceId', value: instanceId },
    { field: 'source', value: PaperTradeSource.STRATEGY },
  ]);
  return trades
    .map(tradeToPosition)
    .sort((a, b) => b.openDate.localeCompare(a.openDate));
}

/** All strategy positions, newest first (legs embedded — no N+1). */
export async function listAllPositions(instanceId?: string): Promise<Position[]> {
  const filters = [
    { field: 'source', value: PaperTradeSource.STRATEGY },
    ...(instanceId ? [{ field: 'strategyInstanceId', value: instanceId }] : []),
  ];
  const trades = await queryTrades(filters);
  return trades
    .map((t) => ({ ...tradeToPosition(t), legs: t.legs.map(paperLegToPositionLeg) }))
    .sort((a, b) => b.openDate.localeCompare(a.openDate));
}

/**
 * The unified mark pass's selection (#1712): every OPEN trade carrying at
 * least one option leg. Era-agnostic (legacy + manage docs share the
 * PaperTrade shape) and source-agnostic — instance enumeration is
 * deliberately absent so manage positions mark on the same pass. Legs are
 * embedded on the trade doc — no N+1 fetch.
 */
export async function listOpenOptionTrades(): Promise<PaperTrade[]> {
  const trades = await queryTrades([
    { field: 'status', value: PaperTradeStatus.OPEN },
  ]);
  return trades.filter(isOpenOptionPosition);
}

/**
 * Cohort members (#1847): OPEN option trades in one position group —
 * the exit eval pass closes these when the group's governing trade
 * exits. The status filter excludes settled/EXPIRED members; the legs
 * filter excludes the governing member itself (share legs).
 */
export async function listOpenOptionTradesByGroup(
  groupId: string,
): Promise<PaperTrade[]> {
  const trades = await queryTrades([
    { field: 'positionGroupId', value: groupId },
    { field: 'status', value: PaperTradeStatus.OPEN },
  ]);
  return trades.filter(isOpenOptionPosition);
}

/**
 * The held-shares pass's selection (#1714): every ASSIGNED trade except
 * signal-owned ones — signal positions' marks stay with the signal
 * machinery, disjoint by source the same way settlement is. Era-agnostic:
 * legacy docs missing `source` sweep in. Trade docs returned raw (the pass
 * maps `tradeToPosition` for the `shares`/`symbol` view).
 */
export async function listAssignedTrades(): Promise<PaperTrade[]> {
  const trades = await queryTrades([
    { field: 'status', value: PaperTradeStatus.ASSIGNED },
  ]);
  return trades.filter((t) => t.source !== PaperTradeSource.SIGNAL);
}

// ── Write ──────────────────────────────────────────────────────────────────────

/**
 * Create a position — goes through `applyEntryFill` so the paper account's
 * cash/equity/openTradeCount update in the same transaction as the trade doc.
 * The instance doc supplies the account userId.
 */
export async function createPosition(
  position: Omit<Position, 'id'>,
  legs: PositionLeg[],
  rawQuote: RawQuote,
  positionId?: string,
): Promise<Position> {
  assertProdWritesAllowed('position-repository.createPosition');
  const id = positionId ?? `${position.instanceId}-${position.openDate}`;
  const instance = await getInstance(position.instanceId);
  if (!instance) {
    throw new Error(`createPosition: instance ${position.instanceId} not found`);
  }
  const now = new Date().toISOString();
  const paperLegs = legs.map(positionLegToPaper);

  const { trade } = await applyEntryFill(
    {
      userId: instance.userId,
      tradeId: id,
      order: {
        side: paperLegs[0]?.side ?? TradeSide.SHORT,
        type: 'MARKET',
        quantity: 1,
      },
      legs: paperLegs,
      fill: {
        fillId: `entry-${id}`,
        role: 'entry',
        date: position.openDate,
        price: paperLegs[0]?.entryMark ?? 0,
        quantity: 1,
        quoteSource: OptionQuoteSource.RH_MCP,
      },
      dims: {
        source: PaperTradeSource.STRATEGY,
        symbol: position.symbol,
        expression: paperLegs.length ? expressionForLeg(paperLegs[0]) : 'UNK',
        governingVariant: governingVariantForInstance(instance),
        strategyInstanceId: position.instanceId,
      },
      tradeOverrides: {
        capitalRequired: position.capitalRequired,
        lastMarkedAt: position.currentValueAsOf,
      },
      now,
    },
    ledgerDepsWithCapture(db),
  );

  await writeRawQuote(id, rawQuote);
  return tradeToPosition(trade);
}

/**
 * Manage-domain variant of `createPosition` (#1539) — takes the resolved
 * `ManageInstance` directly instead of re-reading it through the legacy
 * `getInstance` validator (which rejects the manage doc shape outright).
 *
 * `governingVariant` seeds `NONE`: paper manage runs are observational —
 * positions track every exit to expiry via the #1544 exit-scan pass, so no
 * seeded variant run may fire a real exit on them.
 *
 * The order-level fill books the position's NET premium — per-contract
 * absolute value with the order side carrying the cash direction (credit
 * structures SHORT/cash-in, debit structures LONG/cash-out). Booking a
 * single leg's mark would settle the wrong cash on multi-leg spreads.
 */
export async function createManagePosition(
  position: Omit<Position, 'id'>,
  legs: PositionLeg[],
  rawQuote: RawQuote,
  instance: Pick<ManageInstance, 'id' | 'userId' | 'variant'>,
  positionId?: string,
): Promise<Position> {
  assertProdWritesAllowed('position-repository.createManagePosition');
  const id = positionId ?? `${position.instanceId}-${position.openDate}`;
  const now = new Date().toISOString();
  const paperLegs = legs.map(positionLegToPaper);
  const netPremium = paperLegs.reduce(
    (acc, l) => acc + (l.side === TradeSide.SHORT ? l.entryMark : -l.entryMark),
    0,
  );

  const { trade } = await applyEntryFill(
    {
      userId: instance.userId,
      tradeId: id,
      order: {
        side: netPremium >= 0 ? TradeSide.SHORT : TradeSide.LONG,
        type: 'MARKET',
        quantity: 1,
      },
      legs: paperLegs,
      fill: {
        fillId: `entry-${id}`,
        role: 'entry',
        date: position.openDate,
        price: Math.abs(netPremium),
        quantity: 1,
        quoteSource: OptionQuoteSource.RH_MCP,
      },
      dims: {
        source: PaperTradeSource.STRATEGY,
        symbol: position.symbol,
        // Multi-leg spreads have no single-leg expression — stamp the
        // template code (same SPREAD segment the instance id carries).
        expression: instance.variant.templateId.toUpperCase(),
        governingVariant: LEGACY_GOVERNING_VARIANT,
        strategyInstanceId: position.instanceId,
      },
      tradeOverrides: {
        capitalRequired: position.capitalRequired,
        lastMarkedAt: position.currentValueAsOf,
      },
      now,
    },
    ledgerDepsWithCapture(db),
  );

  await writeRawQuote(id, rawQuote);
  return tradeToPosition(trade);
}

export async function writeRawQuote(
  positionId: string,
  rawQuote: RawQuote,
): Promise<void> {
  assertProdWritesAllowed('position-repository.writeRawQuote');
  const now = new Date().toISOString();
  const doc = rawQuoteToDoc(
    positionId,
    rawQuote,
    buildRawQuoteId(positionId, new Date(`${rawQuote.date}T00:00:00Z`)),
    now,
  );
  const { id: _id, ...data } = doc;
  await paperDocRef(db, PaperTradingKind.RAW_QUOTE, doc.id).set(data, { merge: true });
}

/**
 * Unified mark pass write (#1712): stamp each option leg's OWN lastMark
 * (`legMarks` keyed by OCC contractID — a leg absent from the map keeps its
 * stored mark), the position mark (order-level exit price — the convention
 * eval/settlement/live-snapshot readers consume) on `marks[date].mark`,
 * plus unrealizedPnl, lastMarkedAt, and the raw quote doc — all in one
 * transaction.
 */
export async function markPositionLegs(
  positionId: string,
  update: PositionMarkUpdate,
  rawQuote: RawQuote,
): Promise<void> {
  assertProdWritesAllowed('position-repository.markPositionLegs');
  const now = new Date().toISOString();
  const rqDoc = rawQuoteToDoc(
    positionId,
    rawQuote,
    buildRawQuoteId(positionId, new Date(`${rawQuote.date}T00:00:00Z`)),
    now,
  );
  const { id: _rq, ...rqData } = rqDoc;

  await db.runTransaction(async (txn) => {
    const ref = tradeRef(positionId);
    const snap = await txn.get(ref);
    if (!snap.exists) {
      throw new Error(`position ${positionId} not found`);
    }
    // Stored docs never persist `id` — stamp it (#1774 invariant).
    const trade = { ...(snap.data() as object), id: snap.id } as PaperTrade;
    const marks = { ...(trade.marks ?? {}) };
    marks[rawQuote.date] = {
      ...marks[rawQuote.date],
      mark: update.mark,
    } as PaperMark;
    txn.update(ref, {
      legs: trade.legs.map((leg) =>
        leg.kind === 'option' && update.legMarks[leg.contractID] !== undefined
          ? { ...leg, lastMark: update.legMarks[leg.contractID] }
          : leg,
      ),
      marks,
      unrealizedPnl: update.unrealizedPnl,
      lastMarkedAt: update.currentValueAsOf,
      updatedAt: now,
    });
    txn.set(paperDocRef(db, PaperTradingKind.RAW_QUOTE, rqDoc.id), rqData, { merge: true });
  });
}

// ── Settlement helpers ───────────────────────────────────────────────────────

export async function markPositionSettled(
  positionId: string,
  settlement: SettlementData,
  legOutcomes: LegOutcomeUpdate[],
  dailyUpdate?: DailyUpdate,
): Promise<void> {
  assertProdWritesAllowed('position-repository.markPositionSettled');
  const now = new Date().toISOString();
  let settledTrade: PaperTrade | undefined;
  // Hoisted for the post-commit stats increment — the same signed premium
  // the txn banks into realizedPnl (#1563).
  let settledRealized = 0;
  await db.runTransaction(async (txn) => {
    // All reads before all writes: trade → instance → account.
    const ref = tradeRef(positionId);
    const snap = await txn.get(ref);
    if (!snap.exists) {
      throw new Error(`position ${positionId} not found`);
    }
    // Stored docs never carry `id` (setItem strips it — the doc id IS the
    // id); stamp it from snap like readTrade does (#1774 — an id-less
    // trade built the carrier path 'trades/items/undefined'). snap.id
    // lands last so a hypothetical stored `id` can never shadow it.
    const trade = { ...(snap.data() as object), id: snap.id } as PaperTrade;
    settledTrade = trade;
    // OPEN only — every caller enumerates OPEN populations, and settlement
    // is not idempotent: a second call would re-book premium/strike cash.
    if (trade.status !== PaperTradeStatus.OPEN) {
      throw new Error(`position ${positionId} is not open (status ${trade.status}) — settlement is not idempotent-safe on terminal trades`);
    }

    const instRef = trade.strategyInstanceId
      ? strategyInstanceRef(trade.strategyInstanceId, db)
      : null;
    const instSnap = instRef ? await txn.get(instRef) : null;
    const instUserId = instSnap?.exists
      ? (instSnap.data() as { userId?: string }).userId
      : undefined;
    // Signal-source trades carry no strategyInstanceId — resolve the account
    // from the trade's own userId before giving up on bookkeeping (#720).
    const ownerId = instUserId ?? trade.userId;
    const acctRef = ownerId
      ? paperDocRef(db, PaperTradingKind.ACCOUNT, buildAccountId(ownerId))
      : null;
    const acctSnap = acctRef ? await txn.get(acctRef) : null;

    const outcomeByLegId = new Map(legOutcomes.map((o) => [o.legId, o]));
    const legs = trade.legs.map((leg) => {
      // Id-less legs never look up by '' — several would collide on the key
      // and silently adopt each other's outcome. Leave them unstamped.
      const outcome = leg.id ? outcomeByLegId.get(leg.id) : undefined;
      return outcome
        ? { ...leg, outcome: outcome.outcome, closeDate: outcome.closeDate, lastMark: 0 }
        : leg;
    });

    const marks = { ...(trade.marks ?? {}) };
    if (dailyUpdate) {
      marks[dailyUpdate.date] = {
        ...marks[dailyUpdate.date],
        underlyingClose: dailyUpdate.underlyingClose,
        ...(dailyUpdate.markPrice !== undefined ? { mark: dailyUpdate.markPrice } : {}),
      };
    }

    const expired = settlement.status === PositionStatus.EXPIRED_WORTHLESS;
    // Premium is realized income whenever the option expires — worthless or
    // by assignment (same convention as migrated trade docs and the account).
    // signedCashDelta is signed by order side: +premium for SHORT, −cost for LONG.
    const entryFill = trade.fills.find((f) => f.role === 'entry');
    const premium = entryFill
      ? signedCashDelta(entryFill, trade.order.side, trade.legs)
      : 0;
    // Liquidation value carried before the close (short legs negative).
    const markedValue = positionValue(trade.legs);
    // Delivered-strike cash moves whenever legs settle into shares — even
    // when legs offset to flat (a fully-ITM spread pays the width; it is
    // not cash-neutral). +deliveryCash = shares delivered to the account
    // (cash debited); − = shares delivered away (cash credited). Falls
    // back to the single-leg assignment derivation for callers that don't
    // supply it (#1714).
    const deliveryCashContracts =
      settlement.deliveryCash ??
      (settlement.assignment?.strikePrice ?? 0) *
        (settlement.shares?.quantity ?? 0);
    const cashDelta = -deliveryCashContracts * SHARES_PER_CONTRACT;
    const shareValue = expired
      ? 0
      : (dailyUpdate?.underlyingClose ?? settlement.assignment?.strikePrice ?? 0) *
        SHARES_PER_CONTRACT *
        (settlement.shares?.quantity ?? 0);
    // Realized books premium plus the delivery cash when no shares stay on
    // the book — offsetting assignments settle the spread's intrinsic
    // loss in cash, not in a share position. When shares are held, the
    // delivery is an asset purchase (cost basis), premium-only realized.
    const realizedDelta = premium + (settlement.shares ? 0 : cashDelta);
    settledRealized = realizedDelta;

    // Finalize the governing variant run honestly: settlement decides the
    // real lifecycle. Expired options exit at 0; assigned options exit at
    // intrinsic value (the ITM option is worth strike−underlying at
    // assignment — recording premium-only would hide the assignment loss).
    // Shadow runs stay ACTIVE — counterfactual eval only continues if marks
    // land (they don't on settled trades; the runs are inert, not dropped).
    const settleDate =
      dailyUpdate?.date ?? legOutcomes[0]?.closeDate ?? now.slice(0, 10);
    const settledLeg = legOutcomes[0]?.closeDate
      ? trade.legs.find((l) => l.id === legOutcomes[0].legId)
      : undefined;
    const ulClose =
      dailyUpdate?.underlyingClose ?? settlement.assignment?.strikePrice ?? 0;
    const exitPrice =
      settlement.orderExitPrice ??
      (expired
      ? 0
      : Math.max(
          0,
          settledLeg?.kind === 'option' && settledLeg.type === OptionType.CALL
            ? ulClose - (settlement.assignment?.strikePrice ?? 0)
            : (settlement.assignment?.strikePrice ?? 0) - ulClose,
        ));
    const variantRuns = trade.variantRuns.map((r) =>
      r.governing && r.state === 'ACTIVE'
        ? {
            ...r,
            state: 'EXITED' as const,
            exitEvent: r.exitEvent ?? {
              date: settleDate,
              price: exitPrice,
              pnl: entryFill
                ? computeExitPnl(entryFill, exitPrice, trade.order.side, trade.legs)
                : premium,
              daysHeld: entryFill ? calendarDaysBetween(entryFill.date, settleDate) : 0,
            },
          }
        : r,
    );

    txn.update(ref, {
      variantRuns,
      status: legacyToPaperStatus(settlement.status),
      legacyStatus: settlement.status,
      legs,
      marks,
      // Ledger convention: unrealized is 0 once the position is closed;
      // assignment keeps share P&L unrealized while the position stays open.
      unrealizedPnl: expired ? 0 : settlement.unrealizedPnl,
      realizedPnl: trade.realizedPnl + realizedDelta,
      lastMarkedAt: settlement.currentValueAsOf,
      ...(settlement.assignment ? { assignment: settlement.assignment } : {}),
      ...(settlement.shares ? { shares: settlement.shares } : {}),
      updatedAt: now,
    });

    // Account bookkeeping mirrors applyExitFill: cash/equity/counts change in
    // the same txn as the close. Missing account → warn, don't fail the close.
    if (acctSnap?.exists) {
      const acct = { ...(acctSnap.data() as object), id: acctSnap.id } as PaperAccount;
      txn.update(acctSnap.ref, {
        cash: acct.cash + cashDelta,
        equity: acct.equity + cashDelta - markedValue + shareValue,
        realizedPnl: acct.realizedPnl + realizedDelta,
        ...(expired
          ? { openTradeCount: Math.max(0, acct.openTradeCount - 1) }
          : {}),
        updatedAt: now,
      });
    } else {
      // Missing instance doc, userId, or account — surface all of them.
      logger.warn(`settlement skipped account bookkeeping (position ${positionId}, instance ${trade.strategyInstanceId ?? 'none'}, user ${ownerId ?? 'none'})`);
    }
  });

  // Lifecycle capture (Topic #746): terminal settlements fire
  // `position-closed` — a committed close is the chart-worthy moment, and
  // the leg shape on the pre-update snapshot is unchanged by settlement.
  if (settledTrade && settlementCapturesPositionClosed(settlement.status)) {
    await lifecycleHook(settledTrade, CaptureEvent.POSITION_CLOSED);
  }

  // Stats rollup (#1563): the same transition the recompute counts —
  // EXPIRED closes + books realized (premium net of offsetting delivery
  // cash, #1714); ASSIGNED bumps assignedCount only.
  // Post-commit, self-swallowing — a stats failure can't fail a settle.
  // Called directly (not through LedgerDeps) — consistent with this
  // file's module-`db` architecture; the impl swallows internally.
  if (settledTrade) {
    const settleStatus = settlement.status;
    const realized = settledRealized;
    const trade = settledTrade;
    await incrementStatsOnTransition(() =>
      statsInputFor(trade, statsDeltasOnSettle(settleStatus, realized)),
    );
  }
}

/** Atomically update a held-shares position's mark + daily-update.
 *  Only these fields persist — `currentValue` is a Position-view
 *  computation, not a doc field, so callers must not claim it writes. */
export async function markHeldSharesPosition(
  positionId: string,
  update: { unrealizedPnl?: number; currentValueAsOf?: string },
  dailyUpdate: DailyUpdate,
): Promise<void> {
  assertProdWritesAllowed('position-repository.markHeldSharesPosition');
  const now = new Date().toISOString();
  await db.runTransaction(async (txn) => {
    const ref = tradeRef(positionId);
    const snap = await txn.get(ref);
    if (!snap.exists) {
      throw new Error(`position ${positionId} not found`);
    }
    // Stored docs never persist `id` — stamp it (#1774 invariant).
    const trade = { ...(snap.data() as object), id: snap.id } as PaperTrade;
    const marks = { ...(trade.marks ?? {}) };
    marks[dailyUpdate.date] = {
      ...marks[dailyUpdate.date],
      underlyingClose: dailyUpdate.underlyingClose,
      ...(dailyUpdate.markPrice !== undefined ? { mark: dailyUpdate.markPrice } : {}),
    };
    txn.update(ref, {
      marks,
      unrealizedPnl: update.unrealizedPnl ?? trade.unrealizedPnl,
      lastMarkedAt: update.currentValueAsOf ?? now,
      updatedAt: now,
    });
  });
}
