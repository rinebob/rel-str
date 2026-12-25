/**
 * Symbol-Data Symbol-Added Consumer
 *
 * Listens to the partner `partner-symbol-added` Pub/Sub topic. When a new symbol
 * is added to the partner's tracked-symbols list and its full D/W/M history has
 * been backfilled by the partner, this consumer fetches the symbol's full
 * history into `symbol-data/{symbol}`, enables it in `symbol-meta`, and
 * triggers a single-symbol ST run so the new symbol is immediately
 * reviewable.
 *
 * This keeps RS self-sufficient: a symbol added during the trading day is ready
 * before the next scheduled intraday or nightly run, so the normal PDR/nightly
 * loops do not need a special missing-symbol path.
 */
import { onMessagePublished } from 'firebase-functions/v2/pubsub';
import { logger } from 'firebase-functions';
import type { Firestore } from 'firebase-admin/firestore';
import { PARTNER_SYMBOL_ADDED_TOPIC } from '../webhooks/webhooks-config';
import { createDailyRun, getDeadlineISO } from '../common/st-run-creation';
import { createJobAndEnqueue } from '../common/st-job-enqueueing';
import {
  getMarketDatePT,
  getRunDatePT,
  getRunIdPT,
} from '../common/pt-date-utils';
import { syncSymbolToSymbolData, type SyncResult } from './symbol-data-backfill';
import { db, FieldValue } from '../firebase-admin-init';
import {
  DEFAULT_SYMBOL_LIST_NAME,
  ST_SYMBOLS_ROOT,
  ST_SYMBOL_LISTS_ROOT,
  StSymbol,
  StSymbolPatch,
} from '../common/st-collections';
import { fetchAndWriteSymbolOverview } from '../common/st-overview-helper';
import {
  decodeSymbolAddedMessage,
  normalizeSource,
  type SymbolAddedPayloadV1,
} from '../common/st-symbol-added-helpers';

/** Deadline for the single-symbol ST run triggered after onboarding. */
const RUN_DEADLINE_MINUTES = 30;

/** Add a symbol to the NEW inbox list (triaged by the user, not auto-filed).
 *  Writes st-symbol-lists only (#1008; legacy twin dropped in #1013).
 *
 *  The NEW-landing invariant lives HERE (#1779): re-reads the symbol doc
 *  and skips the write when it carries a `promotion` marker — any status
 *  means the user already filed the symbol via promoteToTracked. Gating
 *  at the write leg (not just the consumer's read) closes the
 *  promote-publish race where the marker lands between the consumer's
 *  doc read and this call, and covers non-consumer callers
 *  (replay-missing-symbols). One extra doc read per onboarded symbol —
 *  publishes are rare enough that the read is cheap insurance. */
export async function addSymbolToDefaultList(
  symbol: string,
  firestoreDb: Firestore = db,
): Promise<void> {
  const snap = await firestoreDb.collection(ST_SYMBOLS_ROOT).doc(symbol).get();
  const existing = snap.data() as Partial<StSymbol> | undefined;
  if (existing?.promotion != null) {
    logger.info('symbol_data_symbol_added_new_landing_skipped', {
      symbol,
      priorStatus: existing.promotion.status,
      leg: 'list-write',
    });
    return;
  }
  const payload = {
    name: DEFAULT_SYMBOL_LIST_NAME,
    symbols: FieldValue.arrayUnion(symbol),
  };
  await firestoreDb
    .collection(ST_SYMBOL_LISTS_ROOT)
    .doc(DEFAULT_SYMBOL_LIST_NAME)
    .set(payload, { merge: true });
}

/** Trigger a single-symbol ST run for a newly onboarded symbol. */
async function triggerSymbolAddedRun(symbol: string): Promise<void> {
  const marketDate = getMarketDatePT();
  const runStartedAt = new Date().toISOString();
  const runDate = getRunDatePT();
  const uniqueRunId = `${getRunIdPT(runDate, 'symbol-added')}_${symbol}`;
  const runId = await createDailyRun(
    marketDate,
    1,
    getDeadlineISO(RUN_DEADLINE_MINUTES),
    'symbol-added',
    uniqueRunId,
    runDate,
    'symbol-added',
  );
  await createJobAndEnqueue(runId, symbol, marketDate, runStartedAt, 'symbol-added');
  logger.info('symbol_data_symbol_added_agent_run_enqueued', { symbol, runId, marketDate });
}

/** Outcome of processing one symbol from a partner-symbol-added publish. */
export interface AddedSymbolResult {
  symbol: string;
  ok: boolean;
  error?: string;
}

/** Dep seams for the per-symbol path — Firestore read/write, the history
 *  backfill, and the three best-effort follow-ups (#1779 test seam). */
export interface AddedSymbolDeps {
  readSymbol: (symbol: string) => Promise<Partial<StSymbol> | undefined>;
  writeSymbol: (symbol: string, doc: StSymbolPatch) => Promise<void>;
  syncSymbol: (symbol: string, force: boolean) => Promise<Omit<SyncResult, 'symbol'>>;
  addToNewList: (symbol: string) => Promise<void>;
  writeOverview: (symbol: string) => Promise<void>;
  triggerRun: (symbol: string) => Promise<void>;
}

/** Production wiring — real Firestore + real follow-ups. Exported so the
 *  verify script can exercise the seam against prod. */
export function prodAddedSymbolDeps(firestoreDb: Firestore = db): AddedSymbolDeps {
  return {
    readSymbol: async (symbol) => {
      const snap = await firestoreDb.collection(ST_SYMBOLS_ROOT).doc(symbol).get();
      return snap.data() as Partial<StSymbol> | undefined;
    },
    writeSymbol: (symbol, doc) =>
      firestoreDb.collection(ST_SYMBOLS_ROOT).doc(symbol)
        .set(doc, { merge: true }).then(() => undefined),
    syncSymbol: (symbol, force) => syncSymbolToSymbolData(symbol, force, { triggeredBy: 'symbol_added' }),
    addToNewList: (symbol) => addSymbolToDefaultList(symbol, firestoreDb),
    writeOverview: (symbol) => fetchAndWriteSymbolOverview(symbol).then(() => undefined),
    triggerRun: (symbol) => triggerSymbolAddedRun(symbol),
  };
}

/**
 * Process one symbol from a partner-symbol-added publish.
 *
 *   1. Runs a full backfill into symbol-data.
 *   2. Enables the symbol for ST scanning.
 *   3. Adds the symbol to the NEW inbox list — UNLESS its st-symbols doc
 *      carries a `promotion` marker (#1779): any promotion.status means
 *      the user already filed the symbol via promoteToTracked, so NEW
 *      landing would create a dual exclusive-list membership. The gate
 *      keys on our own doc marker, not the publish's `source` —
 *      `normalizeSource` maps missing/unknown sources to MANUAL_ADD, so
 *      source alone can't distinguish an SA-initiated add.
 *   4. Stamps `promotion.status:'enrolled'` on the upgrade when a marker
 *      is present (requestedAt carried for audit; stale rejectReason
 *      dropped — SA published, the rejection is moot).
 *   5. Fetches company overview + triggers a single-symbol ST run.
 */
export async function handleAddedSymbol(
  symbol: string,
  body: SymbolAddedPayloadV1,
  deps: AddedSymbolDeps,
): Promise<AddedSymbolResult> {
  try {
    const result = await deps.syncSymbol(symbol, true);
    logger.info('symbol_data_symbol_added_processed', {
      symbol,
      status: result.status,
      dailyCount: result.dailyCount,
      weeklyCount: result.weeklyCount,
      monthlyCount: result.monthlyCount,
      error: result.error,
    });

    if (result.status !== 'ok') {
      return { symbol, ok: false, error: result.error ?? 'backfill not ok' };
    }

    // Create/enable the symbol with the same doc shape as the seed path.
    // Preserve an existing createdAt so a redelivery cannot reset it.
    // Non-transactional read-then-write (accepted, same as the promote
    // callable's dedupe): a promoteToTracked write landing between this
    // read and the NEW-list leg is absorbed by the marker-aware gate
    // inside addSymbolToDefaultList — the worst outcome is an un-stamped
    // 'pending' marker, self-healed by the 15-min lease on re-promote.
    const existingData = await deps.readSymbol(symbol);
    const normalized = normalizeSource(body.source);
    if (body.source && normalized !== body.source) {
      logger.warn('symbol_data_symbol_added_source_normalized', {
        symbol,
        original: body.source,
        source: normalized,
      });
    }

    const symbolDoc: StSymbolPatch = {
      symbol,
      enabled: true,
      // Preserve the doc's provenance — a promotion doc's 'manual-add'
      // must not be rewritten by the publish's (possibly absent) source.
      source: existingData?.source ?? normalized,
    };
    if (!existingData?.createdAt) {
      symbolDoc.createdAt = body.addedAtUTC || new Date().toISOString();
    }

    // NEW-landing gate (#1779): a promotion marker means the user already
    // filed the symbol into PRIMARY/SECONDARY — skip the NEW list write
    // and stamp enrolled so the marker stops gating future publishes.
    const promotion = existingData?.promotion;
    const gate = promotion != null;
    if (gate) {
      symbolDoc.promotion = {
        // Fallback: a malformed marker without requestedAt keeps a real
        // audit timestamp (ignoreUndefinedProperties would silently drop
        // the key, leaving an enrolled stamp with no provenance).
        requestedAt: promotion.requestedAt ?? body.addedAtUTC,
        status: 'enrolled',
        // merge:true deep-merges the promotion map — the delete sentinel
        // is the only way to drop a stale rejectReason.
        rejectReason: FieldValue.delete(),
      };
      logger.info('symbol_data_symbol_added_new_landing_skipped', {
        symbol,
        priorStatus: promotion.status,
      });
    }
    await deps.writeSymbol(symbol, symbolDoc);

    // Best-effort follow-up steps: list add, overview fetch, and run trigger
    // can run in parallel once the symbol doc exists.
    const followUps: Array<Promise<void>> = [];
    if (!gate) {
      followUps.push(
        deps.addToNewList(symbol)
          .then(() => {
            logger.info('symbol_data_symbol_added_new_landed', { symbol });
          })
          .catch((err) => {
            logger.warn('symbol_data_symbol_added_list_failed', { symbol, error: err?.message });
          }),
      );
    }
    followUps.push(
      deps.writeOverview(symbol).catch((err) => {
        logger.warn('symbol_data_symbol_added_overview_failed', { symbol, error: err?.message });
      }),
      deps.triggerRun(symbol).catch((err) => {
        logger.warn('symbol_data_symbol_added_run_failed', { symbol, error: err?.message });
      }),
    );
    await Promise.all(followUps);

    return { symbol, ok: true };
  } catch (err: any) {
    logger.error('symbol_data_symbol_added_error', {
      symbol,
      error: err?.message,
    });
    return { symbol, ok: false, error: err?.message };
  }
}

/**
 * Async onboarding reject (#1839): a `status:'failed'` publish means SA's
 * pipeline rejected the symbol after the endpoint's 202 — tombstoned
 * upstream, never enrolled. The only ST-side state to repair is the
 * promotion marker: stamp `rejected` + SA's failureReason so the failure
 * is durable and a re-file becomes the documented recovery (SA re-POST →
 * delete+recreate → fresh 202). Anything but a `pending` marker — absent
 * doc, enrolled, already-rejected — is a no-op (at-least-once delivery +
 * out-of-order tolerance). No backfill/list/overview/run legs: the symbol
 * was never enrolled.
 */
export async function handleFailedSymbol(
  symbol: string,
  body: SymbolAddedPayloadV1,
  deps: AddedSymbolDeps,
): Promise<AddedSymbolResult> {
  try {
    const existing = await deps.readSymbol(symbol);
    const promotion = existing?.promotion;
    if (promotion?.status !== 'pending') {
      logger.info('symbol_data_symbol_added_failed_noop', {
        symbol,
        priorStatus: promotion?.status ?? null,
      });
      return { symbol, ok: true };
    }
    // The type requires requestedAt even though merge:true would preserve
    // the marker's own — carry it (addedAtUTC fallback mirrors the
    // enrolled stamp's malformed-marker fallback).
    await deps.writeSymbol(symbol, {
      promotion: {
        requestedAt: promotion.requestedAt ?? body.addedAtUTC,
        status: 'rejected',
        rejectReason: body.failureReason ?? 'onboarding_failed',
      },
    });
    logger.warn('symbol_data_symbol_added_failed_rejected', {
      symbol,
      failureReason: body.failureReason ?? null,
    });
    return { symbol, ok: true };
  } catch (err: any) {
    logger.error('symbol_data_symbol_added_failed_error', {
      symbol,
      error: err?.message,
    });
    return { symbol, ok: false, error: err?.message };
  }
}

/**
 * Pub/Sub consumer for partner-symbol-added messages.
 *
 * For each symbol in the payload:
 *   1. Runs a full backfill into symbol-data.
 *   2. Enables the symbol for ST scanning.
 *   3. Adds the symbol to the NEW inbox list (skipped when the doc carries
 *      a promotion marker — the user already filed it).
 *   4. Fetches company overview so the symbol is reviewable right away.
 *   5. Creates a one-symbol ST run and enqueues the worker task so the
 *      symbol is immediately reviewable.
 *
 * A `status:'failed'` publish (#1839) skips all of the above — the symbol
 * was rejected mid-pipeline; `handleFailedSymbol` flips any pending
 * promotion marker to `rejected` and nothing else runs.
 *
 * Failures for one symbol do not block processing of the others, and the
 * message is acknowledged even if some symbols fail. Failed symbols are logged
 * and must be handled manually or by a separate retry mechanism.
 */
export const processSymbolAdded = onMessagePublished(
  {
    topic: PARTNER_SYMBOL_ADDED_TOPIC,
    region: 'us-central1',
    memory: '512MiB',
    timeoutSeconds: 300,
  },
  async (event) => {
    const { body, attributes, reason } = decodeSymbolAddedMessage(event.data.message);

    if (!body) {
      logger.warn('symbol_data_symbol_added_unsupported', { reason, attributes });
      return;
    }

    const symbols = body.symbols.map((s) => s.trim()).filter((s) => s.length > 0);
    if (symbols.length === 0) {
      logger.warn('symbol_data_symbol_added_no_symbols', { attributes });
      return;
    }

    logger.info('symbol_data_symbol_added_received', {
      symbolCount: symbols.length,
      status: body.status,
      failureReason: body.failureReason ?? null,
      addedAtUTC: body.addedAtUTC,
      availableIntervals: body.availableIntervals,
      attributes,
    });

    const deps = prodAddedSymbolDeps();
    const results = await Promise.all(
      symbols.map((symbol) =>
        body.status === 'failed'
          ? handleFailedSymbol(symbol, body, deps)
          : handleAddedSymbol(symbol, body, deps)),
    );

    const okCount = results.filter((r) => r.ok).length;
    const failed = results.filter((r) => !r.ok);

    logger.info('symbol_data_symbol_added_complete', {
      total: symbols.length,
      ok: okCount,
      failed: failed.length,
      failedSymbols: failed.map((f) => f.symbol),
    });
  },
);
