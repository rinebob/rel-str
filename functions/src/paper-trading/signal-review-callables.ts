/**
 * @topic #553 — Paper Trading Infra (task #1650)
 *
 * `getSignalReviewQueue` + `getSignalReviewBundle` + `openSignalReview`
 * — the pane-facing read surface for the Thread #1117 signal-selection
 * review.
 *
 * `openSignalReview` (#1765, under #1759's computed-source pivot): the
 * slim per-symbol open — claims + the divider stamps only, with NO
 * `st-signals` read. The pane's occurrence rows come from the computed
 * indicator payload, so the bundle's occurrence join is no longer the
 * pane's path; `getSignalReviewBundle` stays deployed for compat.
 *
 * Bundle: `st-signals` occurrences for one symbol (daily only,
 * newest-first) reshaped to `SignalReviewOccurrence` and joined to
 * `source=SIGNAL` ledger trades via `signalDedupeKey`. `checked` means
 * **curation-mint membership** — the scoped semantic decided at the
 * #1649 review gate: accept-flow trades stamped
 * `canonicalOccurrenceDecisionId` carry no barDate and join as
 * `checked:false` (they were never pane-checkable anyway). The same
 * read then stamps `st-config/signalReview.lastOpenedAt[symbol]`,
 * returning the pre-stamp value as `previousOpenedAt` — the divider
 * anchor for this render.
 *
 * Queue: `st-config/autoPaper.ownerUid` resolves which user's
 * `{uid}_PRIMARY` / `{uid}_SECONDARY` list docs define the review
 * universe; each member merges `st-symbols.lastDailySignalDate` and its
 * review-state open stamp. Members with zero signals still appear —
 * the queue is driven by list membership, not occurrence existence.
 */

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { db as adminDb } from '../firebase-admin-init';
import {
  AUTO_PAPER_CONFIG_DOC,
  SIGNAL_REVIEW_CONFIG_DOC,
  ST_SIGNALS_ROOT,
  ST_SYMBOLS_ROOT,
  ST_SYMBOL_LISTS_ROOT,
  StPaperTradingKind,
  stConfigDocPath,
  stPaperTradingDocPath,
  stPaperTradingItemsPath,
  type AutoPaperConfig,
  type StSymbol,
} from '../common/st-collections';
import {
  PaperTradeSource,
  type GetSignalReviewBundleRequest,
  type GetSignalReviewBundleResponse,
  type GetSignalReviewQueueRequest,
  type GetSignalReviewQueueResponse,
  type OpenSignalReviewRequest,
  type OpenSignalReviewResponse,
  type SetSignalRejectionRequest,
  type SetSignalRejectionResponse,
  type SignalRejectionDoc,
  type SignalReviewOccurrence,
  type SignalReviewQueueRow,
  type SignalReviewStateDoc,
  type PaperTrade,
} from '@paper-trading/contracts';
import { signalDedupeKey } from '@paper-trading/ids';
import { stSignalOccurrenceId } from '@st/ids';
import { normalizeStSignalDirection, type StSignal } from '@st/signals';
import { OPTIONS_STRATEGY_ALLOWED_ORIGINS } from './engine/options-strategy-cors';
import { listTrades } from './repository';

const REVIEW_LIST_KEYS = ['PRIMARY', 'SECONDARY'] as const;
type ReviewListKey = (typeof REVIEW_LIST_KEYS)[number];

/** Shared request preamble — auth + symbol normalize + ticker shape.
 *  Every per-symbol handler starts with the same checks. */
function requireSymbol(request: { data: { symbol: string }; auth?: { uid: string } | null }): string {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Must be signed in to read the signal-review surface');
  }
  const raw = request.data?.symbol;
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new HttpsError('invalid-argument', 'symbol must be a non-empty string');
  }
  const symbol = raw.trim().toUpperCase();
  if (!/^[A-Z0-9.\-]{1,12}$/.test(symbol)) {
    throw new HttpsError('invalid-argument', `symbol '${symbol}' is not a ticker shape`);
  }
  return symbol;
}

// ── Deps ──────────────────────────────────────────────────────────────────

export interface SignalReviewDeps {
  /** st-signals docs for the symbol (prod wiring filters timeframe 'D'). */
  listOccurrences(symbol: string): Promise<StSignal[]>;
  /** Ledger trades for the symbol (prod wiring filters source=SIGNAL) —
   *  narrowed to the fields the join reads. */
  listSignalTrades(
    symbol: string,
  ): Promise<Array<Pick<PaperTrade, 'id' | 'signalId' | 'status'>>>;
  /** st-symbol-lists/{ownerUid}_{listKey}.symbols — [] when the doc is absent. */
  listMembers(listKey: ReviewListKey, ownerUid: string): Promise<string[]>;
  /** st-symbols.lastDailySignalDate per member — absent entries omitted. */
  getSymbolSignalDates(symbols: string[]): Promise<Map<string, string>>;
  /** st-config/signalReview — absent doc → empty map. */
  getReviewState(): Promise<SignalReviewStateDoc>;
  /** st-config/autoPaper.ownerUid — null when the config/field is absent. */
  getOwnerUid(): Promise<string | null>;
  /** Merge-write lastOpenedAt[symbol] = at on the review-state doc. */
  stampOpened(symbol: string, at: string): Promise<void>;
  /** #1805 — signalIds (`signalDedupeKey`) with a persisted
   *  signal-rejections record for the symbol. */
  listRejections(symbol: string): Promise<string[]>;
  now(): Date;
}

// ── Bundle handler ────────────────────────────────────────────────────────

interface BundleRequestLike {
  data: GetSignalReviewBundleRequest;
  auth?: { uid: string } | null;
}

export async function handleGetSignalReviewBundle(
  request: BundleRequestLike,
  deps: SignalReviewDeps,
): Promise<GetSignalReviewBundleResponse> {
  const symbol = requireSymbol(request);

  const [occurrences, trades, state] = await Promise.all([
    deps.listOccurrences(symbol),
    deps.listSignalTrades(symbol),
    deps.getReviewState(),
  ]);
  const previousOpenedAt = state.lastOpenedAt?.[symbol] ?? null;

  // Ledger join: signalDedupeKey → claiming trade. checked:true implies
  // tradeId present; tradeStatus follows the trade doc's status.
  const claimed = new Map<string, Pick<PaperTrade, 'id' | 'signalId' | 'status'>>();
  for (const t of trades) {
    if (t.signalId) claimed.set(t.signalId, t);
  }

  const rows: SignalReviewOccurrence[] = occurrences
    .filter((o) => o.timeframe === 'D')
    .sort((a, b) => b.barDate.localeCompare(a.barDate))
    .flatMap((o) => {
      // Legacy corpus docs persist 'LONG'/'SHORT' — normalize; a doc whose
      // direction can't be normalized can't be represented in the contract.
      const direction = normalizeStSignalDirection(o.direction);
      if (!direction) return [];
      const trade = claimed.get(signalDedupeKey(o.symbol, o.signalType, o.barDate));
      return [{
        occurrenceId: stSignalOccurrenceId(o.symbol, o.barDate, o.signalType),
        symbol: o.symbol,
        signalType: o.signalType,
        signalBarDate: o.barDate,
        signalTimeframe: o.timeframe,
        direction,
        signalStatus: o.status,
        signalIndicators: o.indicators,
        sourceRunId: o.sourceRunId,
        checked: trade !== undefined,
        ...(trade ? { tradeId: trade.id, tradeStatus: trade.status } : {}),
      }];
    });

  // Stamp last — a failed read must not consume the divider (a throw
  // above would otherwise advance lastOpenedAt past signals never
  // rendered). previousOpenedAt is still the genuinely pre-stamp value:
  // state was read before any write on this doc.
  const openedAt = deps.now().toISOString();
  try {
    await deps.stampOpened(symbol, openedAt);
  } catch (err) {
    throw new HttpsError(
      'internal',
      `review-state stamp failed for ${symbol}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  return { symbol, previousOpenedAt, openedAt, occurrences: rows };
}

// ── Open handler (#1765) ──────────────────────────────────────────────────

/** Slim deps for the open seam — no `st-signals` read: the pane's list
 *  source is the computed indicator payload (#1759), so select only needs
 *  the divider stamps + the curation ledger's claims. */
export type OpenSignalReviewDeps = Pick<
  SignalReviewDeps,
  'listSignalTrades' | 'getReviewState' | 'stampOpened' | 'listRejections' | 'now'
>;

interface OpenRequestLike {
  data: OpenSignalReviewRequest;
  auth?: { uid: string } | null;
}

export async function handleOpenSignalReview(
  request: OpenRequestLike,
  deps: OpenSignalReviewDeps,
): Promise<OpenSignalReviewResponse> {
  const symbol = requireSymbol(request);

  const [trades, state, rejections] = await Promise.all([
    deps.listSignalTrades(symbol),
    deps.getReviewState(),
    deps.listRejections(symbol),
  ]);
  const previousOpenedAt = state.lastOpenedAt?.[symbol] ?? null;

  // Curation claims — only trades carrying a signalId can claim an
  // occurrence (accept-flow trades have none and never join).
  const claims = trades.flatMap((t) =>
    t.signalId ? [{ signalId: t.signalId, tradeId: t.id, status: t.status }] : []);

  // Stamp last — a failed read must not consume the divider (same
  // ordering contract as the bundle handler).
  const openedAt = deps.now().toISOString();
  try {
    await deps.stampOpened(symbol, openedAt);
  } catch (err) {
    throw new HttpsError(
      'internal',
      `review-state stamp failed for ${symbol}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  return { symbol, previousOpenedAt, openedAt, claims, rejections };
}

// ── Rejection handler (#1805) ───────────────────────────────────────────────

/** Slim deps for the rejection write — the doc write itself + the clock.
 *  signalId is derived handler-side from the three pick fields (same
 *  `signalDedupeKey` layout the open handler's claims/rejections join
 *  on) so a caller can't write a rejection its UI couldn't have
 *  resolved. */
export interface SetSignalRejectionDeps {
  /** Upsert the rejection doc — id keyed by its doc id (the dedupe key). */
  writeRejection(doc: SignalRejectionDoc): Promise<void>;
  /** Remove the rejection doc (un-reject); absent is a no-op. */
  deleteRejection(signalId: string): Promise<void>;
  /** Ledger trades for the symbol — the reject write refuses when a
   *  trade already claims the dedupe key (a minted occurrence can't be
   *  rejected; the unmint must land first — review MAJOR-1). */
  listSignalTrades(
    symbol: string,
  ): Promise<Array<Pick<PaperTrade, 'id' | 'signalId' | 'status'>>>;
  now(): Date;
}

interface RejectRequestLike {
  data: SetSignalRejectionRequest;
  auth?: { uid: string } | null;
}

const BAR_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function handleSetSignalRejection(
  request: RejectRequestLike,
  deps: SetSignalRejectionDeps,
): Promise<SetSignalRejectionResponse> {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Must be signed in to reject a review occurrence');
  }
  const symbol = requireSymbol(request);

  const signalType = request.data?.signalType;
  if (typeof signalType !== 'string' || signalType.trim() === '') {
    throw new HttpsError('invalid-argument', 'signalType must be a non-empty string');
  }
  const barDate = request.data?.signalBarDate;
  if (typeof barDate !== 'string' || !BAR_DATE_RE.test(barDate)) {
    throw new HttpsError('invalid-argument', 'signalBarDate must be a YYYY-MM-DD string');
  }
  const rejected = request.data?.rejected;
  if (typeof rejected !== 'boolean') {
    throw new HttpsError('invalid-argument', 'rejected must be a boolean');
  }

  // Trim before keying — a stray-space signalType would land on a doc id
  // the open response's join could never resolve (same normalization the
  // mint sibling applies).
  const trimmedType = signalType.trim();
  const signalId = signalDedupeKey(symbol, trimmedType, barDate);
  if (rejected) {
    // Minted occurrences can't be rejected — a PaperTrade claiming the
    // dedupe key holds the 'accepted' disposition and rejection would
    // leave claim + ruling coexisting on one occurrence. The FE gates
    // the same invariant; this is the server-side floor (review MAJOR-1).
    const trades = await deps.listSignalTrades(symbol);
    if (trades.some((t) => t.signalId === signalId)) {
      throw new HttpsError(
        'failed-precondition',
        `occurrence ${signalId} is claimed by a paper trade — delete the trade before rejecting`,
      );
    }
    const at = deps.now().toISOString();
    await deps.writeRejection({
      kind: 'signal-rejection',
      id: signalId,
      symbol,
      signalType: trimmedType,
      barDate,
      rejectedAt: at,
      rejectedBy: request.auth.uid,
      createdAt: at,
      updatedAt: at,
    });
  } else {
    await deps.deleteRejection(signalId);
  }
  return { signalId, rejected };
}

// ── Queue handler ─────────────────────────────────────────────────────────

interface QueueRequestLike {
  data: GetSignalReviewQueueRequest;
  auth?: { uid: string } | null;
}

export async function handleGetSignalReviewQueue(
  request: QueueRequestLike,
  deps: SignalReviewDeps,
): Promise<GetSignalReviewQueueResponse> {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Must be signed in to read the signal-review queue');
  }
  const ownerUid = await deps.getOwnerUid();
  if (!ownerUid) {
    throw new HttpsError(
      'failed-precondition',
      'st-config/autoPaper.ownerUid is unset — the review list-owner cannot be resolved; set ownerUid on the autoPaper config',
    );
  }

  const memberLists = await Promise.all(
    REVIEW_LIST_KEYS.map((key) => deps.listMembers(key, ownerUid)),
  );
  const members = [...new Set(memberLists.flat().map((s) => s.trim().toUpperCase()))];

  const [dates, state] = await Promise.all([
    deps.getSymbolSignalDates(members),
    deps.getReviewState(),
  ]);

  const rows: SignalReviewQueueRow[] = members
    .sort()
    .map((symbol) => ({
      symbol,
      ...(dates.get(symbol) ? { lastDailySignalDate: dates.get(symbol) } : {}),
      ...(state.lastOpenedAt?.[symbol] ? { lastOpenedAt: state.lastOpenedAt[symbol] } : {}),
    }));
  return { rows };
}

// ── Production wiring ─────────────────────────────────────────────────────

/** Firestore `in` query ceiling — 30 values per chunk. */
const IN_QUERY_CHUNK = 30;

export function signalReviewProdDeps(): SignalReviewDeps {
  const db = adminDb;
  return {
    listOccurrences: async (symbol) => {
      // symbol== + orderBy barDate desc rides the existing
      // (symbol ASC, barDate DESC) composite index; the handler drops
      // non-daily rows — a timeframe== predicate would force a new index.
      const snap = await db
        .collection(ST_SIGNALS_ROOT)
        .where('symbol', '==', symbol)
        .orderBy('barDate', 'desc')
        .get();
      return snap.docs.map((d) => d.data() as StSignal);
    },
    listSignalTrades: (symbol) =>
      listTrades(db, { symbol, source: PaperTradeSource.SIGNAL }),
    listMembers: async (listKey, ownerUid) => {
      const doc = await db
        .collection(ST_SYMBOL_LISTS_ROOT)
        .doc(`${ownerUid}_${listKey}`)
        .get();
      return (doc.data()?.symbols ?? []) as string[];
    },
    getSymbolSignalDates: async (symbols) => {
      const dates = new Map<string, string>();
      for (let i = 0; i < symbols.length; i += IN_QUERY_CHUNK) {
        const chunk = symbols.slice(i, i + IN_QUERY_CHUNK);
        const snap = await db
          .collection(ST_SYMBOLS_ROOT)
          .where('symbol', 'in', chunk)
          .get();
        for (const d of snap.docs) {
          const v = (d.data() as StSymbol).lastDailySignalDate;
          if (v) dates.set(d.id, v);
        }
      }
      return dates;
    },
    getReviewState: async () => {
      const doc = await db
        .doc(stConfigDocPath(SIGNAL_REVIEW_CONFIG_DOC))
        .get();
      return doc.exists
        ? (doc.data() as SignalReviewStateDoc)
        : { lastOpenedAt: {} };
    },
    getOwnerUid: async () => {
      const doc = await db.doc(stConfigDocPath(AUTO_PAPER_CONFIG_DOC)).get();
      return (doc.data() as AutoPaperConfig | undefined)?.ownerUid ?? null;
    },
    stampOpened: async (symbol, at) => {
      await db
        .doc(stConfigDocPath(SIGNAL_REVIEW_CONFIG_DOC))
        .set({ lastOpenedAt: { [symbol]: at } }, { merge: true });
    },
    listRejections: async (symbol) => {
      const snap = await db
        .collection(stPaperTradingItemsPath(StPaperTradingKind.SIGNAL_REJECTION))
        .where('symbol', '==', symbol)
        .get();
      return snap.docs.map((d) => d.id);
    },
    now: () => new Date(),
  };
}

export function signalRejectionProdDeps(): SetSignalRejectionDeps {
  const db = adminDb;
  return {
    writeRejection: async (doc) => {
      await db
        .doc(stPaperTradingDocPath(StPaperTradingKind.SIGNAL_REJECTION, doc.id))
        .set(doc);
    },
    deleteRejection: async (signalId) => {
      await db
        .doc(stPaperTradingDocPath(StPaperTradingKind.SIGNAL_REJECTION, signalId))
        .delete();
    },
    listSignalTrades: (symbol) =>
      listTrades(db, { symbol, source: PaperTradeSource.SIGNAL }),
    now: () => new Date(),
  };
}

// ── onCall wrappers ───────────────────────────────────────────────────────

export const getSignalReviewBundle = onCall<
  GetSignalReviewBundleRequest,
  Promise<GetSignalReviewBundleResponse>
>(
  { cors: OPTIONS_STRATEGY_ALLOWED_ORIGINS, memory: '256MiB', timeoutSeconds: 60 },
  (request) =>
    handleGetSignalReviewBundle(request, signalReviewProdDeps()).catch((err) => {
      // Sibling convention: non-HttpsError escapes re-mapped to internal.
      if (err instanceof HttpsError) throw err;
      throw new HttpsError('internal', err instanceof Error ? err.message : String(err));
    }),
);

export const openSignalReview = onCall<
  OpenSignalReviewRequest,
  Promise<OpenSignalReviewResponse>
>(
  { cors: OPTIONS_STRATEGY_ALLOWED_ORIGINS, memory: '256MiB', timeoutSeconds: 60 },
  (request) =>
    handleOpenSignalReview(request, signalReviewProdDeps()).catch((err) => {
      if (err instanceof HttpsError) throw err;
      throw new HttpsError('internal', err instanceof Error ? err.message : String(err));
    }),
);

export const setSignalRejection = onCall<
  SetSignalRejectionRequest,
  Promise<SetSignalRejectionResponse>
>(
  { cors: OPTIONS_STRATEGY_ALLOWED_ORIGINS, memory: '256MiB', timeoutSeconds: 60 },
  (request) =>
    handleSetSignalRejection(request, signalRejectionProdDeps()).catch((err) => {
      if (err instanceof HttpsError) throw err;
      throw new HttpsError('internal', err instanceof Error ? err.message : String(err));
    }),
);

export const getSignalReviewQueue = onCall<
  GetSignalReviewQueueRequest,
  Promise<GetSignalReviewQueueResponse>
>(
  { cors: OPTIONS_STRATEGY_ALLOWED_ORIGINS, memory: '256MiB', timeoutSeconds: 60 },
  (request) =>
    handleGetSignalReviewQueue(request, signalReviewProdDeps()).catch((err) => {
      if (err instanceof HttpsError) throw err;
      throw new HttpsError('internal', err instanceof Error ? err.message : String(err));
    }),
);
