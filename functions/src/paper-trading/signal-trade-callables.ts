/**
 * @topic #553 — Paper Trading Infra (task #1575)
 *
 * `generatePaperSignalTrades` — the curated mint boundary. FE signal-mode
 * review submits picked occurrences; each mints a real (possibly
 * backdated) PaperTrade through `backfillSignalTrade`. Validation is
 * up-front (malformed input is a caller bug → invalid-argument); per-item
 * data failures land in that item's MintResult — the call doesn't fail.
 * Bars are cached per symbol for the call's duration — a curated batch
 * clusters on a handful of symbols.
 *
 * `deletePaperTrades` (#1576) — the same boundary's removal path: bulk
 * tradeIds → `deleteTradeCascade` per id, reporting `deleted` /
 * `notFound` / `failed` so re-grooming re-runs stay idempotent.
 */

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { db as adminDb } from '../firebase-admin-init';
import {
  ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC,
  ST_SIGNALS_ROOT,
  stConfigDocPath,
  type StOptionsEnabledSymbolsDoc,
} from '@st/collections';
import {
  DELETE_PAPER_TRADES_MAX_ITEMS,
  GENERATE_PAPER_SIGNAL_TRADES_MAX_ITEMS,
  type DeletePaperTradesRequest,
  type DeletePaperTradesResponse,
  type GeneratePaperSignalTradesRequest,
  type GeneratePaperSignalTradesResponse,
  type MintResult,
  type SignalPick,
} from '@paper-trading/contracts';
import { signalDedupeKey } from '@paper-trading/ids';
import type { StSignal } from '@st/signals';
import type { OhlcBar } from '../common/market-data-types';
import { getMarketDatePT, isValidMarketDate } from '../common/pt-date-utils';
import { OPTIONS_STRATEGY_ALLOWED_ORIGINS } from './engine/options-strategy-cors';
import { applyEntryFill, applyExitFill } from './ledger';
import {
  commitBackfilledTrade,
  deleteTradeCascade,
  getTrade,
  ledgerDeps,
  type DeleteTradeCascadeOutcome,
} from './repository';
import { getCachedBarsFromSymbolData } from '../st-cloud-function/data-loader';
import { StOrderTicketWriter } from '../order-tickets/st-order-ticket-writer';
import { StPositionGroupWriter } from '../position-groups/st-position-group-writer';
import { backfillSignalTrade } from './passes/backfill-signal-trade';
import { fillSignalExpressionTicketsByIds } from './passes/signal-expression-fill';
import { signalExpressionFillProdDeps } from './passes/signal-expression-fill-deps';

// ── Deps ──────────────────────────────────────────────────────────────────

export interface GeneratePaperSignalTradesDeps {
  /** One mint — prod wiring delegates to `backfillSignalTrade`. The
   *  second arg is the call-scoped per-symbol bars cache. */
  mint(
    item: SignalPick,
    shared: { getBars(symbol: string): Promise<OhlcBar[]> },
  ): Promise<MintResult>;
  /** Stored daily bars — wrapped in a per-call memo before reaching mints. */
  getBars(symbol: string): Promise<OhlcBar[]>;
}

// ── Handler ───────────────────────────────────────────────────────────────

interface CallableRequestLike {
  data: GeneratePaperSignalTradesRequest;
  auth?: { uid: string } | null;
}

export async function handleGeneratePaperSignalTrades(
  request: CallableRequestLike,
  deps: GeneratePaperSignalTradesDeps,
): Promise<GeneratePaperSignalTradesResponse> {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Must be signed in to mint paper signal trades');
  }
  const items = request.data?.items;
  if (
    !Array.isArray(items) ||
    items.length === 0 ||
    items.length > GENERATE_PAPER_SIGNAL_TRADES_MAX_ITEMS
  ) {
    throw new HttpsError(
      'invalid-argument',
      `items must be a non-empty array of at most ${GENERATE_PAPER_SIGNAL_TRADES_MAX_ITEMS} picks`,
    );
  }
  for (const it of items) {
    if (
      typeof it?.symbol !== 'string' ||
      it.symbol.trim() === '' ||
      typeof it?.signalType !== 'string' ||
      it.signalType.trim() === '' ||
      typeof it?.signalBarDate !== 'string' ||
      !isValidMarketDate(it.signalBarDate)
    ) {
      throw new HttpsError(
        'invalid-argument',
        'each pick needs a non-empty symbol + signalType and a YYYY-MM-DD signalBarDate',
      );
    }
    if (
      it.entryAsOf !== undefined &&
      it.entryAsOf !== 'signal-bar' &&
      it.entryAsOf !== 'action-day'
    ) {
      throw new HttpsError(
        'invalid-argument',
        `entryAsOf must be 'signal-bar' or 'action-day' — got '${String(it.entryAsOf)}'`,
      );
    }
  }
  // Normalize once — id builders uppercase internally but getBars and the
  // stamped trade/ticket fields carry the literal pick. `entryAsOf`
  // (#2005) must pass through untouched — a dropped basis silently
  // reverts an action-day pick to a backdated mint.
  const picks: SignalPick[] = items.map((it) => ({
    symbol: it.symbol.trim().toUpperCase(),
    signalType: it.signalType.trim(),
    signalBarDate: it.signalBarDate.trim(),
    ...(it.entryAsOf ? { entryAsOf: it.entryAsOf } : {}),
  }));

  // Per-symbol bars cache — a curated batch clusters on few symbols and
  // each load reads every year-shard for the symbol.
  const barsCache = new Map<string, Promise<OhlcBar[]>>();
  const getBars = (symbol: string): Promise<OhlcBar[]> => {
    let p = barsCache.get(symbol);
    if (!p) {
      p = deps.getBars(symbol);
      barsCache.set(symbol, p);
    }
    return p;
  };

  const results: MintResult[] = [];
  for (const item of picks) {
    try {
      results.push(await deps.mint(item, { getBars }));
    } catch (err) {
      results.push({
        signalId: signalDedupeKey(item.symbol, item.signalType, item.signalBarDate),
        status: 'error',
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return { results };
}

// ── Production wiring ─────────────────────────────────────────────────────

export function generatePaperSignalTradesProdDeps(): GeneratePaperSignalTradesDeps {
  const db = adminDb;
  const ledger = ledgerDeps(db);
  const tickets = new StOrderTicketWriter({ db });
  const groups = new StPositionGroupWriter({ db });
  // Lazily-populated enabled set — one st-config read per invocation at
  // most (see the isOptionsEnabledSymbol dep below).
  let enabledSet: Promise<ReadonlySet<string>> | null = null;
  return {
    getBars: async (symbol) =>
      (await getCachedBarsFromSymbolData(symbol, getMarketDatePT())).dailyBars,
    mint: (item, shared) =>
      backfillSignalTrade(item, {
        getSignal: async (occurrenceId) => {
          const snap = await db.collection(ST_SIGNALS_ROOT).doc(occurrenceId).get();
          return snap.exists ? (snap.data() as StSignal) : null;
        },
        getBars: shared.getBars,
        getTrade: (tradeId) => getTrade(db, tradeId),
        applyEntryFill: (input) => applyEntryFill(input, ledger),
        applyExitFill: (input) => applyExitFill(input, ledger),
        commitBackfill: (tradeId, update) =>
          commitBackfilledTrade(db, tradeId, update, new Date().toISOString()),
        tickets,
        groups,
        // Accept-time drain (#1846): backdated signals fill their just-
        // staged expressionLegs tickets inline. No callTool → historical
        // branch only (pick-doc + AV); same-day tickets stay staged for
        // the noon-PT pass's live branch (#1845). Best-effort inside
        // backfillSignalTrade — a fill failure never fails the accept.
        fillSignalExpressionTickets: (ticketIds, marketDate) =>
          fillSignalExpressionTicketsByIds(
            ticketIds,
            marketDate,
            signalExpressionFillProdDeps(),
          ),
        // Options-enabled gate (#1950): one memoized read of the
        // st-config/optionsEnabledSymbols singleton per invocation — a
        // curated batch clusters on few symbols. Missing doc → empty set
        // → stock-only mints for every pick (fail-closed: no dead
        // `unfillable` tickets over an absent/misconfigured allow-list).
        isOptionsEnabledSymbol: async (symbol) => {
          enabledSet ??= db
            .doc(stConfigDocPath(ST_CONFIG_OPTIONS_ENABLED_SYMBOLS_DOC))
            .get()
            .then(
              (snap) =>
                new Set(
                  (snap.data() as StOptionsEnabledSymbolsDoc | undefined)?.symbols ?? [],
                ),
            );
          try {
            // `symbols[]` is uppercase; normalize defensively — the dep's
            // case contract is the pick's (normalized) symbol, but a
            // direct caller passing 'amd' must not silently mint
            // stock-only.
            return (await enabledSet).has(symbol.toUpperCase());
          } catch (err) {
            // Don't cache a rejection — a transient read failure errors
            // this pick but lets the next pick re-fetch rather than
            // erroring the whole batch.
            enabledSet = null;
            throw err;
          }
        },
        now: () => new Date(),
      }),
  };
}

export const generatePaperSignalTrades = onCall<
  GeneratePaperSignalTradesRequest,
  Promise<GeneratePaperSignalTradesResponse>
>(
  {
    cors: OPTIONS_STRATEGY_ALLOWED_ORIGINS,
    memory: '512MiB',
    timeoutSeconds: 300,
  },
  (request) =>
    handleGeneratePaperSignalTrades(request, generatePaperSignalTradesProdDeps()).catch(
      (err) => {
        // Sibling convention: non-HttpsError escapes re-mapped to internal.
        if (err instanceof HttpsError) throw err;
        throw new HttpsError(
          'internal',
          err instanceof Error ? err.message : String(err),
        );
      },
    ),
);

// ── deletePaperTrades (task #1576) ─────────────────────────────────────────

export interface DeletePaperTradesDeps {
  /** One cascade — prod wiring delegates to `deleteTradeCascade`. */
  deleteTrade(tradeId: string): Promise<DeleteTradeCascadeOutcome>;
}

interface DeleteRequestLike {
  data: DeletePaperTradesRequest;
  auth?: { uid: string } | null;
}

/**
 * `deletePaperTrades` — the curation boundary's removal path. Validation
 * is up-front (malformed input → invalid-argument); per-item outcomes
 * bucket into `deleted` / `notFound` / `failed` — re-grooming the same
 * ids is safe and never an error.
 */
export async function handleDeletePaperTrades(
  request: DeleteRequestLike,
  deps: DeletePaperTradesDeps,
): Promise<DeletePaperTradesResponse> {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Must be signed in to delete paper trades');
  }
  const ids = request.data?.tradeIds;
  if (
    !Array.isArray(ids) ||
    ids.length === 0 ||
    ids.length > DELETE_PAPER_TRADES_MAX_ITEMS
  ) {
    throw new HttpsError(
      'invalid-argument',
      `tradeIds must be a non-empty array of at most ${DELETE_PAPER_TRADES_MAX_ITEMS} ids`,
    );
  }
  for (const id of ids) {
    if (typeof id !== 'string' || id.trim() === '') {
      throw new HttpsError('invalid-argument', 'every tradeId must be a non-empty string');
    }
  }
  const unique = [...new Set(ids.map((id) => id.trim()))];

  const deleted: string[] = [];
  const notFound: string[] = [];
  const failed: { tradeId: string; error: string }[] = [];
  for (const tradeId of unique) {
    try {
      const outcome = await deps.deleteTrade(tradeId);
      if (outcome === 'deleted') deleted.push(tradeId);
      else if (outcome === 'notFound') notFound.push(tradeId);
      else if (outcome === 'non-signal') {
        failed.push({ tradeId, error: 'not a signal-source trade' });
      } else {
        failed.push({
          tradeId,
          error: 'accept-flow trade — cohort/group/member-ticket lineage is not deletable via the groom tool',
        });
      }
    } catch (err) {
      failed.push({
        tradeId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  return { deleted, notFound, failed };
}

/** Production deps — the repository cascade seam. */
export function deletePaperTradesProdDeps(): DeletePaperTradesDeps {
  return {
    deleteTrade: (tradeId) => deleteTradeCascade(adminDb, tradeId),
  };
}

export const deletePaperTrades = onCall<
  DeletePaperTradesRequest,
  Promise<DeletePaperTradesResponse>
>(
  {
    cors: OPTIONS_STRATEGY_ALLOWED_ORIGINS,
    memory: '512MiB',
    timeoutSeconds: 300,
  },
  (request) =>
    handleDeletePaperTrades(request, deletePaperTradesProdDeps()).catch(
      (err) => {
        // Sibling convention: non-HttpsError escapes re-mapped to internal.
        if (err instanceof HttpsError) throw err;
        throw new HttpsError(
          'internal',
          err instanceof Error ? err.message : String(err),
        );
      },
    ),
);
