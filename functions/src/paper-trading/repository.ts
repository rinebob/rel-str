/**
 * @topic #553 — Paper Trading Infra (task #561)
 *
 * Firestore repository for the `{root}/{anchor}/items/{id}` layout —
 * account/trade/stats/raw-quote on `st-paper-trading` since the #1007
 * cutover, analysis-* since #1158; the cohort leg drained to
 * `st-position-groups` in #1661 — every kind now resolves the st- root.
 * CRUD for all six record kinds plus the single-write embedded mutations the
 * passes use (`appendMark`, `appendFill`, `updateVariantRun`). All functions
 * take `db` as the first parameter so unit tests can inject a fake.
 */

import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { FieldPath } from 'firebase-admin/firestore';
import { buildAccountId, buildRawQuoteId } from '@paper-trading/ids';
import {
  isPaperAccount,
  isPaperStats,
  isPaperTrade,
  isRawQuoteDoc,
  LIFECYCLE_OPEN_TRADE_STATUSES,
  PaperTradeSource,
  PaperTradingKind,
  PaperTradeStatus,
  type ListPaperTradesRequest,
  type PaperAccount,
  type PaperFill,
  type PaperMark,
  type PaperStats,
  type PaperTrade,
  type PaperTradeLeg,
  type PaperTradingDoc,
  type RawQuoteDoc,
  type VariantRun,
} from '@paper-trading/contracts';
import { paperDocRef, paperItemsRef } from './collections';
import type { LedgerDeps, LedgerTxn } from './ledger';
import { incrementStatsOnTransition } from './engine/stats-increments';
import { rawQuoteToDoc } from './engine/trade-adapter';
import {
  getInstance as getStrategyInstance,
  strategyInstanceRef,
} from './engine/strategy-instance-repository';
import type { StStrategyInstance } from '@st/strategy-instances';
import { stTicketId } from '@st/ids';
import { ST_ORDER_TICKETS_ROOT } from '../common/st-collections';
import { createLogger } from './engine/logging';
import type { RawQuote } from './engine/types';

const logger = createLogger('PaperTradingRepository');

// ── Generic get/set per kind ────────────────────────────────────────────────

async function getItem<T extends PaperTradingDoc>(
  db: Firestore,
  kind: PaperTradingKind,
  id: string,
  guard: (d: PaperTradingDoc) => d is T,
): Promise<T | null> {
  const snap = await paperDocRef(db, kind, id).get();
  if (!snap.exists) return null;
  const doc = { id: snap.id, ...(snap.data() as object) } as PaperTradingDoc;
  return guard(doc) ? doc : null;
}

async function setItem<T extends PaperTradingDoc>(
  db: Firestore,
  kind: PaperTradingKind,
  doc: T,
): Promise<void> {
  const { id: _id, ...data } = doc;
  await paperDocRef(db, kind, doc.id).set(data);
}

async function listItems<T extends PaperTradingDoc>(
  db: Firestore,
  kind: PaperTradingKind,
  guard: (d: PaperTradingDoc) => d is T,
): Promise<T[]> {
  const snap = await paperItemsRef(db, kind).get();
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as object) }) as PaperTradingDoc)
    .filter((d): d is T => guard(d));
}

// ── Accounts ────────────────────────────────────────────────────────────────

export function getAccount(db: Firestore, accountId: string): Promise<PaperAccount | null> {
  return getItem(db, PaperTradingKind.ACCOUNT, accountId, isPaperAccount);
}

export function setAccount(db: Firestore, account: PaperAccount): Promise<void> {
  return setItem(db, PaperTradingKind.ACCOUNT, account);
}

// ── Trades ──────────────────────────────────────────────────────────────────

export function getTrade(db: Firestore, tradeId: string): Promise<PaperTrade | null> {
  return getItem(db, PaperTradingKind.TRADE, tradeId, isPaperTrade);
}

export function setTrade(db: Firestore, trade: PaperTrade): Promise<void> {
  return setItem(db, PaperTradingKind.TRADE, trade);
}

/** All filters in the request are AND-combined; omitted fields match all. */
export async function listTrades(
  db: Firestore,
  filters: ListPaperTradesRequest = {},
): Promise<PaperTrade[]> {
  let query = paperItemsRef(db, PaperTradingKind.TRADE) as FirebaseFirestore.Query;
  const eq = (field: string, value: string) => {
    query = query.where(field, '==', value);
  };
  if (filters.status) eq('status', filters.status);
  if (filters.source) eq('source', filters.source);
  if (filters.strategyInstanceId) eq('strategyInstanceId', filters.strategyInstanceId);
  if (filters.signalId) eq('signalId', filters.signalId);
  if (filters.symbol) eq('symbol', filters.symbol);
  if (filters.expression) eq('expression', filters.expression);
  if (filters.variantKey) {
    query = query.where('variantKeys', 'array-contains', filters.variantKey);
  }
  if (filters.ticketId) eq('ticket.ticketId', filters.ticketId);
  const snap = await query.get();
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as object) }) as PaperTradingDoc)
    .filter(isPaperTrade);
}

// ── Instances / stats / raw quotes ──────────────────────────────────────────

// Strategy instances live in the flat `st-strategy-instances` root (#1006;
// canonical-only since #1013, when the legacy instances anchor retired).
export function getInstance(
  db: Firestore,
  instanceId: string,
): Promise<StStrategyInstance | null> {
  return getStrategyInstance(instanceId, db);
}

export async function setInstance(db: Firestore, instance: StStrategyInstance): Promise<void> {
  // The doc id lives in the path, not the payload — and the legacy anchor's
  // `kind` discriminator doesn't exist on the canonical shape.
  const { id, kind: _kind, ...data } = instance as StStrategyInstance & { kind?: unknown };
  await strategyInstanceRef(id, db).set(data, { merge: true });
}

export function getStats(db: Firestore, statsId: string): Promise<PaperStats | null> {
  return getItem(db, PaperTradingKind.STATS, statsId, isPaperStats);
}

export function setStats(db: Firestore, stats: PaperStats): Promise<void> {
  return setItem(db, PaperTradingKind.STATS, stats);
}

export function listStats(db: Firestore): Promise<PaperStats[]> {
  return listItems(db, PaperTradingKind.STATS, isPaperStats);
}

export function getRawQuote(db: Firestore, quoteId: string): Promise<RawQuoteDoc | null> {
  return getItem(db, PaperTradingKind.RAW_QUOTE, quoteId, isRawQuoteDoc);
}

export function setRawQuote(db: Firestore, rawQuote: RawQuoteDoc): Promise<void> {
  return setItem(db, PaperTradingKind.RAW_QUOTE, rawQuote);
}

export function listRawQuotes(db: Firestore): Promise<RawQuoteDoc[]> {
  return listItems(db, PaperTradingKind.RAW_QUOTE, isRawQuoteDoc);
}

// ── Single-write embedded mutations ─────────────────────────────────────────

/** One doc update: `marks.{date}` + `updatedAt`. */
export async function appendMark(
  db: Firestore,
  tradeId: string,
  date: string,
  mark: PaperMark,
  now: string,
): Promise<void> {
  await paperDocRef(db, PaperTradingKind.TRADE, tradeId).update({
    [`marks.${date}`]: mark,
    updatedAt: now,
  });
}

/**
 * Appends a fill inside a transaction (read-modify-write of the `fills`
 * array) so concurrent appends cannot drop each other. One commit per call.
 */
export async function appendFill(
  db: Firestore,
  tradeId: string,
  fill: PaperFill,
  now: string,
): Promise<void> {
  const ref = paperDocRef(db, PaperTradingKind.TRADE, tradeId);
  await db.runTransaction(async (txn) => {
    const snap = await txn.get(ref);
    if (!snap.exists) {
      throw new Error(`paper trade ${tradeId} not found`);
    }
    // Stored docs never persist `id` — stamp it (#1774 invariant).
    const trade = { ...(snap.data() as object), id: snap.id } as PaperTrade;
    const fills = [...(trade.fills ?? []), fill];
    txn.update(ref, { fills, updatedAt: now });
  });
}

/**
 * Replaces the `VariantRun` matching `run.variantKey` inside the embedded
 * `variantRuns` array (transactional read-modify-write — Firestore cannot
 * address array elements by index).
 */
export async function updateVariantRun(
  db: Firestore,
  tradeId: string,
  run: VariantRun,
  now: string,
): Promise<void> {
  const ref = paperDocRef(db, PaperTradingKind.TRADE, tradeId);
  await db.runTransaction(async (txn) => {
    const snap = await txn.get(ref);
    if (!snap.exists) {
      throw new Error(`paper trade ${tradeId} not found`);
    }
    // Stored docs never persist `id` — stamp it (#1774 invariant).
    const trade = { ...(snap.data() as object), id: snap.id } as PaperTrade;
    const idx = trade.variantRuns.findIndex((r) => r.variantKey === run.variantKey);
    if (idx === -1) {
      throw new Error(`variant run ${run.variantKey} not found on ${tradeId}`);
    }
    // EXITED is terminal: a stale read must never resurrect a finalized run
    // (eval-pass snapshots trades, then settlement may finalize the run
    // before eval's write lands — the txn re-read here is the guard).
    if (trade.variantRuns[idx].state === 'EXITED') {
      return;
    }
    const variantRuns = [...trade.variantRuns];
    variantRuns[idx] = run;
    // keep the denormalized key list in sync (needed for array-contains queries)
    const variantKeys = [...new Set(variantRuns.map((r) => r.variantKey))];
    txn.update(ref, { variantRuns, variantKeys, updatedAt: now });
  });
}

/**
 * Atomic governing write (#1574) — one `.update` carrying a corrected
 * `variantRuns` array AND the `governingVariant` mirror, so readers
 * never observe run state naming one variant while the mirror names
 * another. Two call sites: the daily pick (flag-corrected runs + pick
 * key) and a closing fire on policy trades (fired run → EXITED +
 * exitEvent + the closer/pick key for `exitReason` attribution).
 */
export async function applyGoverningPick(
  db: Firestore,
  tradeId: string,
  variantRuns: VariantRun[],
  governingVariant: string,
  now: string,
): Promise<void> {
  await paperDocRef(db, PaperTradingKind.TRADE, tradeId).update({
    variantRuns,
    governingVariant,
    updatedAt: now,
  });
}

/**
 * The backfilled-mint commit payload (task #1575): accumulated day-by-day
 * marks, leg last-mark walked to the final close, final variant-run array
 * + governing mirror, `lastMarkedAt` (the last walked bar's date — the
 * resume seam's walked/unwalked discriminator), and the open-position
 * `unrealizedPnl` (absent on a closed mint — the exit fill already
 * zeroed it).
 */
export interface CommitBackfilledTradeUpdate {
  marks: Record<string, PaperMark>;
  legs: PaperTradeLeg[];
  variantRuns: VariantRun[];
  governingVariant: string;
  lastMarkedAt: string;
  unrealizedPnl?: number;
  /** Group id stamped on resume of a doc minted before the accept fan-out
   *  (#1843) — fresh mints carry it via `dims.positionGroupId` at entry. */
  positionGroupId?: string;
}

/**
 * One-shot backfill commit: the whole walked state lands in a single
 * update after the (optional) ledger close — the doc never shows a
 * partially-walked history. `undefined` `unrealizedPnl` leaves the
 * stored value (a closed trade's stays 0).
 */
export async function commitBackfilledTrade(
  db: Firestore,
  tradeId: string,
  update: CommitBackfilledTradeUpdate,
  now: string,
): Promise<void> {
  await paperDocRef(db, PaperTradingKind.TRADE, tradeId).update({
    ...update,
    updatedAt: now,
  });
}

/**
 * Mark a signal-source trade (task #676): `marks[date].mark`, per-leg
 * `lastMark`, `unrealizedPnl`, `lastMarkedAt`, and the raw-quote audit doc in
 * one txn. Unlike `markPositionLegs` in the position-repository this takes the
 * order-level mark directly — share legs (multiplier 1) and option legs
 * (multiplier 100) both work. `unrealizedPnl` undefined → keep the stored
 * value (a trade with no entry fill keeps whatever it had rather than
 * silently zeroing).
 *
 * Guards mirrored from the ledger close path: the txn re-checks
 * `status === OPEN` (a trade closed between enumeration and write gets no
 * mark stamped onto a CLOSED doc — returns false instead) and the order-level
 * net mark is stamped onto `lastMark` only for single-leg trades (same guard
 * as `applyExitFill`; a net order price is not a per-leg mark on spreads).
 */
export async function markSignalTrade(
  db: Firestore,
  tradeId: string,
  update: {
    mark: number;
    unrealizedPnl?: number;
    asOf: string;
    /** EOD stamps (#983) also carry the SDS official close so eval
     *  variants see the same `underlyingClose` shape settlement writes. */
    underlyingClose?: number;
  },
  rawQuote: RawQuote,
): Promise<boolean> {
  const now = new Date().toISOString();
  const rqDoc = rawQuoteToDoc(
    tradeId,
    rawQuote,
    buildRawQuoteId(tradeId, new Date(`${rawQuote.date}T00:00:00Z`)),
    now,
  );
  const { id: _rq, ...rqData } = rqDoc;

  return db.runTransaction(async (txn) => {
    const ref = paperDocRef(db, PaperTradingKind.TRADE, tradeId);
    const snap = await txn.get(ref);
    if (!snap.exists) {
      throw new Error(`paper trade ${tradeId} not found`);
    }
    const trade = { id: snap.id, ...(snap.data() as object) } as PaperTrade;
    if (trade.status !== PaperTradeStatus.OPEN) {
      return false;
    }
    const marks = { ...(trade.marks ?? {}) };
    marks[rawQuote.date] = {
      ...marks[rawQuote.date],
      mark: update.mark,
      ...(update.underlyingClose !== undefined
        ? { underlyingClose: update.underlyingClose }
        : {}),
    };
    txn.update(ref, {
      legs:
        trade.legs.length === 1
          ? [{ ...trade.legs[0], lastMark: update.mark }]
          : trade.legs,
      marks,
      unrealizedPnl: update.unrealizedPnl ?? trade.unrealizedPnl,
      lastMarkedAt: update.asOf,
      updatedAt: now,
    });
    txn.set(paperDocRef(db, PaperTradingKind.RAW_QUOTE, rqDoc.id), rqData, {
      merge: true,
    });
    return true;
  });
}

/**
 * Trade doc ids under a prefix — used by the #1005 expression-fill pass to
 * allocate the trailing `{NN}` of a canonical `stTradeId`
 * (`{SYM}-{YYMMDD}-{origin}-{expr}[-{exp}-{strike}]-{NN}`). Document-id
 * range query, `select()` so only ids cross the wire. Advisory scan — the
 * ledger's entry-fill re-checks existence inside its transaction.
 */
export async function listTradeDocIdsByPrefix(
  db: Firestore,
  prefix: string,
): Promise<string[]> {
  const snap = await paperItemsRef(db, PaperTradingKind.TRADE)
    .select()
    .where(FieldPath.documentId(), '>=', prefix)
    .where(FieldPath.documentId(), '<=', `${prefix}\uffff`)
    .get();
  return snap.docs.map((d) => d.id);
}

// ── Delete cascade (task #1576) ────────────────────────────────────────────

export type DeleteTradeCascadeOutcome =
  | 'deleted'
  | 'notFound'
  | 'non-signal'
  | 'accept-flow';

/**
 * Hard-delete one curated signal trade and the artifacts it owns: the
 * trade doc inside a transaction (embedded marks/fills/runs die with
 * it), then post-txn best-effort removal of `rq-*` raw-quote docs
 * (`tradeId` query) and the `pap_{tradeId}` lifecycle ticket.
 *
 * Scope is narrower than `source=SIGNAL`:
 * - a strategy/manual id refuses inside the txn ('non-signal');
 * - an accept-flow trade refuses too ('accept-flow') — `cohortId`,
 *   `positionGroupId`, or `ticket` means staged member tickets and
 *   cohort/group membership live on other docs; deleting here would
 *   leave staged tickets minting zombie trades into a dangling cohort.
 *   Curated picks and auto-ingest captures carry none of those markers.
 *
 * A lifecycle-open delete also rewinds `acct-{userId}.openTradeCount`
 * in the same txn (entry incremented it — a groomed position must not
 * count open). Cash/equity/realizedPnl are NOT unwound — reversing them
 * needs the fill-accounting model; the book keeps the entry notional as
 * documented groom drift. Stats docs need no eager recompute — the
 * nightly stats pass drops the trade from its next snapshot.
 *
 * Idempotent: a missing id reports 'notFound' and ticket/quote deletes
 * on absent docs are no-ops. Post-txn cleanup failures are logged,
 * never rethrown — the trade delete is already committed.
 */
export async function deleteTradeCascade(
  db: Firestore,
  tradeId: string,
): Promise<DeleteTradeCascadeOutcome> {
  const ref = paperDocRef(db, PaperTradingKind.TRADE, tradeId);
  const outcome = await db.runTransaction(async (txn) => {
    const snap = await txn.get(ref);
    if (!snap.exists) return 'notFound';
    const trade = { id: snap.id, ...(snap.data() as object) } as PaperTrade;
    if (trade.source !== PaperTradeSource.SIGNAL) return 'non-signal';
    if (trade.cohortId || trade.positionGroupId || trade.ticket) {
      return 'accept-flow';
    }
    if (LIFECYCLE_OPEN_TRADE_STATUSES.has(trade.status) && trade.userId) {
      const accountRef = paperDocRef(
        db,
        PaperTradingKind.ACCOUNT,
        buildAccountId(trade.userId),
      );
      const acct = await txn.get(accountRef);
      if (acct.exists) {
        const count =
          (acct.data() as { openTradeCount?: number }).openTradeCount ?? 0;
        txn.update(accountRef, {
          openTradeCount: Math.max(0, count - 1),
          updatedAt: new Date().toISOString(),
        });
      }
    }
    txn.delete(ref);
    return 'deleted';
  });
  if (outcome !== 'deleted') return outcome;

  try {
    const rqSnap = await paperItemsRef(db, PaperTradingKind.RAW_QUOTE)
      .where('tradeId', '==', tradeId)
      .get();
    const batch = db.batch();
    for (const d of rqSnap.docs) batch.delete(d.ref);
    batch.delete(
      db.collection(ST_ORDER_TICKETS_ROOT).doc(stTicketId('paper', tradeId)),
    );
    await batch.commit();
  } catch (err) {
    logger.warn(
      `paper_delete_cascade_cleanup ${JSON.stringify({ tradeId, error: err instanceof Error ? err.message : String(err) })}`,
    );
  }
  return 'deleted';
}

// ── Trade-id collision ──────────────────────────────────────────────────────

/**
 * Returns `baseId` if free, else `baseId-{timeSuffix}`; if that is also
 * taken, `fallbackSuffix` is tried. Check-then-write is non-atomic (TOCTOU),
 * so callers must be serialized — the ledger's `applyEntryFill` re-checks
 * existence inside its transaction and throws on a stale id, so a lost race
 * fails loudly rather than silently overwriting.
 */
export async function resolveTradeId(
  db: Firestore,
  baseId: string,
  timeSuffix: string,
  fallbackSuffix?: string,
): Promise<string> {
  const ref = (id: string) => paperDocRef(db, PaperTradingKind.TRADE, id);
  if (!(await ref(baseId).get()).exists) {
    return baseId;
  }
  for (const suffix of [timeSuffix, fallbackSuffix].filter((s): s is string => !!s)) {
    const id = `${baseId}-${suffix}`;
    if (!(await ref(id).get()).exists) {
      return id;
    }
  }
  throw new Error(`trade id collision for ${baseId} (${timeSuffix}/${fallbackSuffix})`);
}

// ── Firestore-backed ledger deps ────────────────────────────────────────────

/**
 * Wire `ledger.applyFill` to Firestore. The whole apply runs inside one
 * `runTransaction`: account/trade reads (which include the entry-id
 * collision check) and both doc writes commit atomically — a concurrent
 * mark/fill touching the same docs forces a retry instead of a silent
 * overwrite.
 */
export function ledgerDeps(db: Firestore): LedgerDeps {
  return {
    transact: (work) =>
      db.runTransaction(async (txn: Transaction) => {
        const getDoc = async <T extends PaperTradingDoc>(
          kind: PaperTradingKind,
          id: string,
          guard: (d: PaperTradingDoc) => d is T,
        ): Promise<T | null> => {
          const snap = await txn.get(paperDocRef(db, kind, id));
          if (!snap.exists) return null;
          const doc = { id: snap.id, ...(snap.data() as object) } as PaperTradingDoc;
          return guard(doc) ? doc : null;
        };

        const ctx: LedgerTxn = {
          getAccount: (userId) =>
            getDoc(PaperTradingKind.ACCOUNT, buildAccountId(userId), isPaperAccount),
          getTrade: (tradeId) => getDoc(PaperTradingKind.TRADE, tradeId, isPaperTrade),
          write: (plan) => {
            const accountRef = paperDocRef(db, PaperTradingKind.ACCOUNT, plan.accountId);
            const tradeRef = paperDocRef(db, PaperTradingKind.TRADE, plan.tradeId);
            const { id: _a, ...accountData } = plan.account;
            const { id: _t, ...tradeData } = plan.trade;
            txn.set(accountRef, accountData);
            txn.set(tradeRef, tradeData);
          },
        };
        return work(ctx);
      }),
    // Stats rollup hook (#1563) — post-commit blind increments into the
    // canonical scopes; self-swallowing, so a stats outage can't fail a fill.
    onStatsTransition: (input) => incrementStatsOnTransition(input),
  };
}

