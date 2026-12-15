/**
 * @topic #553 — Paper Trading Infra (tasks #917 gates + #918 fill / Thread #904)
 *
 * Auto-paper ingest pass: turns each qualifying persisted ST signal into an
 * isolated 1-share paper trade at a live RH quote. Runs on the dedicated
 * `stAutoPaperIngest` Cloud Task enqueued by RunProgressTracker at run
 * completion — outside the 256MiB/60s symbol-worker budget.
 *
 * This file owns the GATES (`runAutoPaperIngestPass`) and the fill
 * pipeline (`runAutoPaperIngestFill`, #918):
 *
 *   1. Config gate — `st-config/autoPaper` missing
 *      or `enabled: false` → skip (no candidate reads, no quotes).
 *      (`savant-trader/data/trading-config/autoPaper` pre-#1008.)
 *   2. Live-date gate — `payload.marketDate !== today PT` →
 *      `st_autopaper_skip` (historical/replay runs never paper-trade).
 *      PARTIAL runs proceed — succeeded signals are still valid.
 *
 * Scope resolution: `lists` names symbol-list keys (user-scoped
 * `{uid}_{KEY}` docs); a `'*'` entry flips to global capture — config-only
 * change, no redeploy. `signalTypes` defaults to the eight trend-rider
 * types (4 daily + 4 two-day — the 2D family joined in #1825).
 */

import {
  AUTO_PAPER_CONFIG_DOC,
  ST_CONFIG_ROOT,
  ST_JOBS_SUBCOLLECTION,
  ST_RUNS_ROOT,
  ST_SIGNALS_ROOT,
  ST_SYMBOLS_ROOT,
  ST_SYMBOL_LISTS_ROOT,
  type AutoPaperConfig,
} from '../../common/st-collections';
import { getMarketDatePT, isValidMarketDate } from '../../common/pt-date-utils';
import { db } from '../../firebase-admin-init';
import type { AutoPaperIngestPayload } from '../../common/st-shared-types';
import {
  StSignalDirection,
  StSignalType,
  type StSignalEntry,
} from '../../st-cloud-function/signals';
import { normalizeStSignalDirection, type StSignal } from '@st/signals';
import { createLogger } from '../engine/logging';
import {
  buildAccountId,
  buildRawQuoteId,
  buildTradeId,
  EQUITY_TRADE_DESC,
  signalDedupeKey,
  signalTradeDesc,
} from '@paper-trading/ids';
import { stSignalOccurrenceId } from '@st/ids';
import { StOrderTicketWriter } from '../../order-tickets/st-order-ticket-writer';
import type { StOrderTicketEmitter } from '../../order-tickets/st-order-ticket-writer';
import { TradeSide } from '@common';
import { OptionQuoteSource } from '@options/common';
import {
  AUTO_PAPER_USER_ID,
  CURATED_GOVERNING_POLICY,
  CURATED_VARIANT_KEYS,
  DEFAULT_TRAILING_STOP_KEY,
  PaperTradeSource,
  type PaperTrade,
  type RawQuoteDoc,
} from '@paper-trading/contracts';
import { extractEquityPrice, findEquityQuoteItem, MCP_PREFIX } from '../engine/rh-mcp-shapes';
import { rawQuoteToDoc } from '../engine/trade-adapter';
import {
  applyEntryFill as ledgerApplyEntryFill,
  type ApplyFillResult,
  type EntryFillInput,
} from '../ledger';
import {
  getTrade as repoGetTrade,
  ledgerDeps,
  setRawQuote,
} from '../repository';

const logger = createLogger('AutoPaperIngestPass');

/** Event-name-first line — keeps `st_autopaper_*` greppable with fields. */
const logEvent = (event: string, fields: Record<string, unknown>) =>
  logger.info(`${event} ${JSON.stringify(fields)}`);

/** Default signal-type allowlist — daily + two-day trend-rider V1 + V2,
 *  both sides (2D family joined in #1825; the folded pair end-dates on a
 *  daily bar so a same-day D/2D twin pair mints two distinct trades via
 *  the `2D` desc suffix). */
export const AUTO_PAPER_DEFAULT_SIGNAL_TYPES: readonly string[] = [
  StSignalType.D_ST_TREND_RIDER_V1_LONG,
  StSignalType.D_ST_TREND_RIDER_V1_SHORT,
  StSignalType.D_ST_TREND_RIDER_V2_LONG,
  StSignalType.D_ST_TREND_RIDER_V2_SHORT,
  StSignalType.TWO_D_ST_TREND_RIDER_V1_LONG,
  StSignalType.TWO_D_ST_TREND_RIDER_V1_SHORT,
  StSignalType.TWO_D_ST_TREND_RIDER_V2_LONG,
  StSignalType.TWO_D_ST_TREND_RIDER_V2_SHORT,
];

/** Resolved ingest scope — what #918's selection step consumes. */
export interface AutoPaperScope {
  /** `'*'` configured — capture every signaled symbol. */
  global: boolean;
  /** Named list keys to capture from (empty when `global`). */
  lists: string[];
  /** Signal types to paper (default: AUTO_PAPER_DEFAULT_SIGNAL_TYPES). */
  signalTypes: string[];
  /** Pins which user's `{uid}_{KEY}` list doc to read (lists are user-scoped). */
  ownerUid?: string;
}

export function resolveAutoPaperScope(config: AutoPaperConfig): AutoPaperScope {
  // Hand-edited docs can drop `lists` — treat anything non-array as empty.
  const lists = Array.isArray(config.lists) ? config.lists : [];
  return {
    global: lists.includes('*'),
    lists: lists.filter((l) => l !== '*'),
    ownerUid: config.ownerUid,
    signalTypes:
      config.signalTypes && config.signalTypes.length > 0
        ? config.signalTypes
        : [...AUTO_PAPER_DEFAULT_SIGNAL_TYPES],
  };
}

// ── Dependencies ──────────────────────────────────────────────────────────

export interface AutoPaperIngestDeps {
  /** Read the autoPaper config doc; null when absent. */
  loadConfig: () => Promise<AutoPaperConfig | null>;
  /** Today's PT calendar date — injected for determinism in tests. */
  todayPT: () => string;
}

// ── #918 — selection → quote → fill ──────────────────────────────────────

export interface AutoPaperFillSummary {
  candidates: number;
  created: number;
  deduped: number;
  quoteFailed: number;
  /** Dropped by the list gate, the signal-type allowlist, an unsupported
   *  (non-trend-rider) configured type, or an unparseable barDate. */
  filtered: number;
  errors: { symbol: string; signalType?: string; error: string }[];
}

export interface AutoPaperIngestFillDeps {
  /** Job symbols under the run where createdOpportunity == true. */
  listCandidates(runId: string): Promise<string[]>;
  /** Member symbols of a user-scoped symbol-list key. */
  listMembers(listKey: string, ownerUid?: string): Promise<string[]>;
  /** Signal occurrences the run (re)detected for the symbol, keyed by
   *  signalType — the st-signals read (#1019) that supersedes
   *  `symbols/{sym}/run-ids/{runId}`. */
  getSignals(symbol: string, runId: string): Promise<Record<string, StSignalEntry>>;
  /** Overview stamps — live on the `symbols/{sym}` doc. */
  getSymbolMeta(
    symbol: string,
  ): Promise<{ sector?: string; industry?: string; marketCapTier?: string }>;
  /** One batched `get_equity_quotes` call for all admitted symbols. */
  getEquityQuotes(symbols: string[]): Promise<unknown>;
  getTrade(tradeId: string): Promise<PaperTrade | null>;
  applyEntryFill(input: EntryFillInput): Promise<ApplyFillResult>;
  writeRawQuote(doc: RawQuoteDoc): Promise<void>;
  now(): Date;
  /**
   * Canonical `st-order-tickets` emitter (#984/#1002). When present, each
   * fill stages a `signal`/`auto`/`paper` ticket BEFORE the ledger write
   * and flips it `filled` after success (or `failed` on a non-dedupe
   * error). Emit and transitions are fail-soft inside the writer; the
   * dep is optional so existing callers/tests without the canonical path
   * keep working unchanged.
   */
  tickets?: Pick<StOrderTicketEmitter, 'emit' | 'markFilled' | 'markFailed'>;
}

/**
 * Selection → quote → fill, run once per gated-ready run completion.
 * Per-signal: deterministic dedupe (tradeId + signalId), batched live
 * quote, symbol-meta stamps, `applyEntryFill` — then a `rq-` audit doc.
 * Retries are safe: `getTrade` skips created trades and the ledger's own
 * `already exists` throw counts as dedupe.
 */
export async function runAutoPaperIngestFill(
  payload: AutoPaperIngestPayload,
  scope: AutoPaperScope,
  deps: AutoPaperIngestFillDeps,
): Promise<AutoPaperFillSummary> {
  const { runId, marketDate } = payload;
  const base = { runId, marketDate };
  const summary: AutoPaperFillSummary = {
    candidates: 0,
    created: 0,
    deduped: 0,
    quoteFailed: 0,
    filtered: 0,
    errors: [],
  };

  const complete = () => {
    logEvent('st_autopaper_ingest_complete', {
      ...base,
      candidates: summary.candidates,
      created: summary.created,
      deduped: summary.deduped,
      quoteFailed: summary.quoteFailed,
      filtered: summary.filtered,
      errors: summary.errors.length,
    });
    return summary;
  };

  // 1. Candidates: job symbols that produced an opportunity this run.
  const candidates = await deps.listCandidates(runId);
  summary.candidates = candidates.length;
  if (!candidates.length) return complete();

  // 2. List gate → symbol → captureList stamp.
  const admitted = new Map<string, string>();
  if (scope.global) {
    for (const sym of candidates) admitted.set(sym, '*');
  } else {
    const candSet = new Set(candidates);
    for (const listKey of scope.lists) {
      for (const sym of await deps.listMembers(listKey, scope.ownerUid)) {
        if (candSet.has(sym) && !admitted.has(sym)) admitted.set(sym, listKey);
      }
    }
  }
  summary.filtered += candidates.length - admitted.size;

  // 3. Per-symbol signal read (parallel; one bad doc errors, others proceed),
  //    filtered to the allowlist.
  interface Work {
    symbol: string;
    signalType: string;
    entry: StSignalEntry;
    captureList: string;
  }
  const work: Work[] = [];
  await Promise.all(
    [...admitted].map(async ([symbol, captureList]) => {
      let signals: Record<string, StSignalEntry>;
      try {
        signals = await deps.getSignals(symbol, runId);
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        summary.errors.push({ symbol, error });
        logEvent('st_autopaper_signals_failed', { ...base, symbol, error });
        return;
      }
      for (const [signalType, entry] of Object.entries(signals)) {
        if (scope.signalTypes.includes(signalType)) {
          work.push({ symbol, signalType, entry, captureList });
        } else {
          summary.filtered++;
        }
      }
    }),
  );
  if (!work.length) return complete();

  // 4. Trade-desc validation up front — a configured type that isn't a
  //    daily trend-rider warns once and filters its items, instead of
  //    throwing per signal inside the fill loop.
  const descByType = new Map<string, string>();
  for (const t of scope.signalTypes) {
    try {
      descByType.set(t, signalTradeDesc(t));
    } catch {
      logEvent('st_autopaper_signal_type_unsupported', { ...base, signalType: t });
    }
  }
  const supported = work.filter((w) => {
    if (descByType.has(w.signalType)) return true;
    summary.filtered++;
    return false;
  });

  // 5. Dedupe BEFORE quoting — a fully-deduped rerun burns no MCP session
  //    or quote call. TradeId keys on the signal's bar date (not dispatch
  //    date) so a next-day re-dispatch mints the same doc id, matching the
  //    {sym}_{type}_{barDate} signalId contract.
  interface Pending extends Work {
    signalId: string;
    tradeId: string;
  }
  const pending: Pending[] = [];
  await Promise.all(
    supported.map(async (w) => {
      if (!isValidMarketDate(w.entry.barDate)) {
        summary.filtered++;
        logEvent('st_autopaper_bar_date_invalid', {
          ...base, symbol: w.symbol, signalType: w.signalType, barDate: w.entry.barDate,
        });
        return;
      }
      const signalId = signalDedupeKey(w.symbol, w.signalType, w.entry.barDate);
      const tradeId = buildTradeId(
        new Date(`${w.entry.barDate}T12:00:00Z`),
        'sig',
        w.symbol,
        descByType.get(w.signalType)!,
      );
      if (await deps.getTrade(tradeId)) {
        summary.deduped++;
        return;
      }
      pending.push({ ...w, signalId, tradeId });
    }),
  );
  // Deterministic order — parallel pushes land in completion order.
  pending.sort((a, b) =>
    a.symbol === b.symbol
      ? a.signalType.localeCompare(b.signalType)
      : a.symbol.localeCompare(b.symbol),
  );
  if (!pending.length) return complete();

  // 6. One batched quote call for the surviving symbols only.
  const symbols = [...new Set(pending.map((w) => w.symbol))];
  let rawQuotes: unknown;
  try {
    rawQuotes = await deps.getEquityQuotes(symbols);
  } catch (err) {
    // Batch miss: every pending item quote-fails; detail lands in the
    // summary, not a partial state.
    summary.quoteFailed = pending.length;
    logEvent('st_autopaper_quote_failed', {
      ...base,
      symbols,
      error: err instanceof Error ? err.message : String(err),
    });
    return complete();
  }

  // 7. Symbol meta once per symbol (parallel) — missing meta still fills;
  //    the stamps are optional slices.
  const metas = new Map<string, { sector?: string; industry?: string; marketCapTier?: string }>();
  await Promise.all(
    symbols.map(async (symbol) => {
      try {
        metas.set(symbol, await deps.getSymbolMeta(symbol));
      } catch (err) {
        metas.set(symbol, {});
        logger.warn(
          `st_autopaper_meta_failed ${JSON.stringify({ ...base, symbol, error: err instanceof Error ? err.message : String(err) })}`,
        );
      }
    }),
  );

  const now = deps.now();
  const fillDate = marketDate ?? getMarketDatePT(now);
  const tickets = deps.tickets;

  // Canonical ticket helpers (#984/#1002): the staged `signal`/`auto`/`paper`
  // ticket is the action record; the ledger fill is its outcome. idSeed =
  // tradeId so a retry re-emits the same pap_ doc instead of a sibling.
  // Both are fail-soft — a ticket failure must never skip the ledger write
  // (dual-write window).
  const emitSignalTicket = async (
    w: (typeof pending)[number],
    side: TradeSide,
  ): Promise<string | null> => {
    if (!tickets) return null;
    try {
      return await tickets.emit({
        mode: 'paper',
        idSeed: w.tradeId,
        origin: {
          type: 'signal',
          signalId: stSignalOccurrenceId(w.symbol, w.entry.barDate, w.signalType),
          runId,
        },
        auto: true,
        terms: {
          symbol: w.symbol,
          side: side === TradeSide.SHORT ? 'sell' : 'buy',
          instrument: 'equity',
          quantity: 1,
          orderType: 'market',
          timeInForce: 'gfd',
          marketHours: 'regular_hours',
        },
        accountTarget: buildAccountId(AUTO_PAPER_USER_ID),
        userId: AUTO_PAPER_USER_ID,
        signalContext: {
          signalType: w.signalType,
          barDate: w.entry.barDate,
          timeframe: w.entry.timeframe,
          direction: w.entry.direction,
        },
        now: now.toISOString(),
      });
    } catch (err) {
      logger.warn(
        `st_autopaper_ticket_emit ${JSON.stringify({ ...base, symbol: w.symbol, signalType: w.signalType, error: err instanceof Error ? err.message : String(err) })}`,
      );
      return null;
    }
  };

  const fillTicket = async (ticketId: string | null, px: number): Promise<void> => {
    if (!ticketId || !tickets) return;
    await tickets.markFilled(
      ticketId,
      { averagePrice: px, filledQty: 1, filledAt: now.toISOString() },
      now.toISOString(),
    );
  };

  // 8. Fill loop — one ledger txn per surviving signal.
  for (const w of pending) {
    // Hoisted past the try so the catch can resolve the staged ticket.
    let ticketId: string | null = null;
    let price: number | undefined;
    try {
      price = extractEquityPrice(rawQuotes, w.symbol);
      if (price === undefined || !Number.isFinite(price)) {
        summary.quoteFailed++;
        logEvent('st_autopaper_quote_failed', { ...base, symbol: w.symbol, signalType: w.signalType });
        continue;
      }

      const meta = metas.get(w.symbol) ?? {};
      const side =
        w.entry.direction === StSignalDirection.SHORT ? TradeSide.SHORT : TradeSide.LONG;
      // rqId date segment = the quote's market date (repository.ts:260
      // convention), not the dispatch instant.
      const rqId = buildRawQuoteId(w.tradeId, new Date(`${fillDate}T12:00:00Z`));

      // Audit doc BEFORE the fill: a failed rq write blocks nothing durable
      // (retry overwrites the same id), while a post-fill write failure
      // would leave a dangling fill.rawQuoteRef that retries never heal.
      await deps.writeRawQuote(
        rawQuoteToDoc(
          w.tradeId,
          {
            date: fillDate,
            rawResponse: {
              symbol: w.symbol,
              signalType: w.signalType,
              tool: `${MCP_PREFIX}get_equity_quotes`,
              pass: 'auto-paper-ingest',
              quote: findEquityQuoteItem(rawQuotes, w.symbol),
            },
          },
          rqId,
          now.toISOString(),
        ),
      );

      // Canonical ticket BEFORE the ledger write (see emitSignalTicket).
      ticketId = await emitSignalTicket(w, side);

      await deps.applyEntryFill({
        userId: AUTO_PAPER_USER_ID,
        tradeId: w.tradeId,
        order: { side, type: 'MARKET', quantity: 1 },
        legs: [
          {
            kind: 'share',
            side,
            quantity: 1,
            multiplier: 1,
            entryMark: price,
            lastMark: price,
          },
        ],
        fill: {
          fillId: `entry-${w.tradeId}`,
          role: 'entry',
          date: fillDate,
          price,
          quantity: 1,
          quoteSource: OptionQuoteSource.RH_MCP,
          rawQuoteRef: rqId,
        },
        underlyingClose: price,
        dims: {
          source: PaperTradeSource.SIGNAL,
          symbol: w.symbol,
          expression: EQUITY_TRADE_DESC,
          // #1576 — live captures carry the same tracked set as minted
          // picks: the curated variant array + the dynamic governing
          // policy (governingVariant seeds its 'trailing-8' fallback).
          governingVariant: DEFAULT_TRAILING_STOP_KEY,
          governingPolicy: CURATED_GOVERNING_POLICY,
          variantKeys: [...CURATED_VARIANT_KEYS],
          signalId: w.signalId,
        },
        tradeOverrides: {
          signalType: w.signalType,
          signalTimeframe: w.entry.timeframe,
          signalBarDate: w.entry.barDate,
          signalStatus: w.entry.status as 'INTERIM' | 'CONFIRMED',
          signalRunId: runId,
          signalIndicators: w.entry.indicators,
          sector: meta.sector,
          industry: meta.industry,
          marketCapTier: meta.marketCapTier as PaperTrade['marketCapTier'],
          captureList: w.captureList,
        },
        now: now.toISOString(),
      });
      await fillTicket(ticketId, price);
      summary.created++;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (/already exists/i.test(message)) {
        // Concurrent creator won the tradeId race inside the txn — the
        // counterpart trade already filled, so its ticket is terminal too.
        summary.deduped++;
        if (price !== undefined) {
          await fillTicket(ticketId, price);
        }
      } else {
        summary.errors.push({ symbol: w.symbol, signalType: w.signalType, error: message });
        logEvent('st_autopaper_fill_failed', { ...base, symbol: w.symbol, signalType: w.signalType, error: message });
        if (ticketId && tickets) {
          await tickets.markFailed(
            ticketId,
            { category: 'paper-fill', message },
            now.toISOString(),
          );
        }
      }
    }
  }

  return complete();
}

export function defaultAutoPaperIngestDeps(): AutoPaperIngestDeps {
  return {
    loadConfig: async () => {
      const doc = await db
        .collection(ST_CONFIG_ROOT)
        .doc(AUTO_PAPER_CONFIG_DOC)
        .get();
      return (doc.exists ? doc.data() : null) as AutoPaperConfig | null;
    },
    todayPT: getMarketDatePT,
  };
}

// ── Pass ──────────────────────────────────────────────────────────────────

export type AutoPaperSkipReason =
  | 'non-post-trigger'
  | 'missing-config'
  | 'disabled'
  | 'historical-run'
  | 'empty-scope';

/**
 * Auto-paper is a POST-run lifecycle (#980): only the end-of-day
 * 'nightly' run and explicit 'manual' dispatches ingest. Intraday
 * 'pdr' and 'symbol-added' completions mint trades off intraday bars —
 * never the contract.
 */
const AUTO_PAPER_ALLOWED_TRIGGERS: ReadonlySet<string> = new Set([
  'nightly',
  'manual',
]);

export type AutoPaperIngestResult =
  | { status: 'skipped'; reason: AutoPaperSkipReason; scope?: never }
  | { status: 'ready'; scope: AutoPaperScope; reason?: never };

/**
 * Gate the ingest: config enabled + live market date. Returns `ready` with
 * the resolved scope once both pass — the task then continues into
 * `runAutoPaperIngestFill` for selection → quote → ledger fills.
 */
export async function runAutoPaperIngestPass(
  payload: AutoPaperIngestPayload,
  deps: AutoPaperIngestDeps,
): Promise<AutoPaperIngestResult> {
  const { runId, marketDate, triggeredBy } = payload;
  const base = { runId, marketDate, triggeredBy };

  // Trigger gate first — cheapest skip and the most informative reason
  // for the common intraday case. Fails closed on a missing trigger.
  if (!triggeredBy || !AUTO_PAPER_ALLOWED_TRIGGERS.has(triggeredBy)) {
    logEvent('st_autopaper_skip', { ...base, reason: 'non-post-trigger' });
    return { status: 'skipped', reason: 'non-post-trigger' };
  }

  const config = await deps.loadConfig();
  if (!config) {
    logEvent('st_autopaper_skip', { ...base, reason: 'missing-config' });
    return { status: 'skipped', reason: 'missing-config' };
  }
  if (!config.enabled) {
    logEvent('st_autopaper_skip', { ...base, reason: 'disabled' });
    return { status: 'skipped', reason: 'disabled' };
  }

  // marketDate is the run's PT trading date; dispatching after PT midnight
  // (retry backoff or a ~23:59 finisher) flips this to a skip by design —
  // a next-day ingest would price yesterday's signals off today's quotes.
  const todayPT = deps.todayPT();
  if (marketDate !== todayPT) {
    logEvent('st_autopaper_skip', { ...base, reason: 'historical-run', todayPT });
    return { status: 'skipped', reason: 'historical-run' };
  }

  const scope = resolveAutoPaperScope(config);
  if (!scope.global && scope.lists.length === 0) {
    logEvent('st_autopaper_skip', { ...base, reason: 'empty-scope' });
    return { status: 'skipped', reason: 'empty-scope' };
  }

  logEvent('st_autopaper_ingest_start', {
    ...base,
    global: scope.global,
    lists: scope.lists,
    signalTypes: scope.signalTypes,
  });

  return { status: 'ready', scope };
}

/** Prod fill deps — Firestore reads + the RH MCP quote caller the task wires. */
export function defaultAutoPaperIngestFillDeps(
  callTool: (name: string, args: Record<string, unknown>) => Promise<unknown>,
): AutoPaperIngestFillDeps {
  return {
    tickets: new StOrderTicketWriter(),
    listCandidates: async (runId) => {
      const snap = await db
        .collection(ST_RUNS_ROOT)
        .doc(runId)
        .collection(ST_JOBS_SUBCOLLECTION)
        .where('createdOpportunity', '==', true)
        .get();
      return snap.docs.map((d) => d.id);
    },
    listMembers: async (listKey, ownerUid) => {
      if (ownerUid) {
        const doc = await db
          .collection(ST_SYMBOL_LISTS_ROOT)
          .doc(`${ownerUid}_${listKey}`)
          .get();
        return ((doc.data()?.symbols ?? []) as string[]);
      }
      const snap = await db
        .collection(ST_SYMBOL_LISTS_ROOT)
        .where('key', '==', listKey)
        .get();
      if (snap.size > 1) {
        logger.warn(
          `auto-paper list '${listKey}' matched ${snap.size} user docs — ` +
            `using the first; set ownerUid on the autoPaper config`,
        );
      }
      return ((snap.docs[0]?.data()?.symbols ?? []) as string[]);
    },
    getSignals: async (symbol, runId) => {
      // Canonical occurrences the run (re)detected for this symbol (#1019 —
      // supersedes the run-ids/{runId} doc read).
      const snap = await db
        .collection(ST_SIGNALS_ROOT)
        .where('symbol', '==', symbol)
        .where('runIds', 'array-contains', runId)
        .get();
      const out: Record<string, StSignalEntry> = {};
      // Sort by barDate asc so the per-signalType collapse below resolves
      // deterministically to the most recent bar — legacy's last-commit
      // ordering was racy; ascending gives last-wins = newest occurrence.
      const docs = [...snap.docs].sort((a, b) =>
        String(a.data().barDate ?? '').localeCompare(String(b.data().barDate ?? '')),
      );
      for (const doc of docs) {
        const d = doc.data() as StSignal;
        // Direction must map back to the legacy uppercase enum — the fill
        // path compares `=== StSignalDirection.SHORT`. An unmapped side is
        // skipped, never guessed.
        const normalized = normalizeStSignalDirection(d.direction);
        const direction =
          normalized === TradeSide.LONG ? StSignalDirection.LONG
          : normalized === TradeSide.SHORT ? StSignalDirection.SHORT
          : null;
        if (!direction) {
          logger.warn(`auto-paper ${doc.id}: unmappable direction '${d.direction}' — skipping`);
          continue;
        }
        out[d.signalType] = {
          signalType: d.signalType,
          timeframe: d.timeframe,
          direction,
          status: d.status,
          barDate: d.barDate,
          marketDate: d.marketDate,
          indicators: d.indicators ?? {},
        };
      }
      return out;
    },
    getSymbolMeta: async (symbol) => {
      const doc = await db.collection(ST_SYMBOLS_ROOT).doc(symbol).get();
      const d = doc.data() ?? {};
      return { sector: d.sector, industry: d.industry, marketCapTier: d.marketCapTier };
    },
    getEquityQuotes: (symbols) =>
      callTool(`${MCP_PREFIX}get_equity_quotes`, { symbols }),
    getTrade: (tradeId) => repoGetTrade(db, tradeId),
    // ledgerDeps (no screenshot capture): auto-paper trades are forensics
    // observations, not user journeys — an ORDER_FILLED screenshot per
    // ~50-200-signal run would swamp the capture pipeline for no consumer.
    applyEntryFill: (input) => ledgerApplyEntryFill(input, ledgerDeps(db)),
    writeRawQuote: (doc) => setRawQuote(db, doc),
    now: () => new Date(),
  };
}
