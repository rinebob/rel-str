/**
 * SDS task worker — Cloud Task handler for per-symbol, per-interval sync.
 *
 * Thin entry point: delegates to processSymbolInterval with real GCP deps.
 * Completion tracking (processedSymbols arrayUnion) is handled here in a finally
 * block with a single transactional write. arrayUnion is idempotent so retries
 * don't inflate the set (ADR-005).
 */

import { onTaskDispatched } from 'firebase-functions/v2/tasks';
import { logger } from 'firebase-functions';
import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../firebase-admin-init';
import { callPartnerTimeSeries } from '../partner-proxy';
import { normalizeBar, isFlagEntry } from './symbol-data-bar-helpers';
import type { OhlcBar } from '../common/market-data-types';
import { processSymbolInterval, type SdsWorkerPayload, type SdsWorkerDeps, type SdsWorkerResult } from './sds-worker-core';
import { checkSyncRunCompletion, checkIntradayRunCompletion, type RunContext } from './sds-completion';
import { createCompletionDeps } from './sds-completion-deps';

const SDS_RUNS_COLLECTION = 'symbol-data-sync-runs';
const INTRADAY_INTERVAL = 'intraday' as const;

/**
 * Determine which completion check to run based on the worker payload.
 * Intraday runs (no sequenceRunId) use checkIntradayRunCompletion.
 * POST runs (with sequenceRunId) use checkSyncRunCompletion (sequence fan-in).
 */
export function shouldUseIntradayCompletion(payload: { sequenceRunId?: string; interval: string }): boolean {
  return !payload.sequenceRunId && payload.interval === INTRADAY_INTERVAL;
}

/** Extract sequence letter (A/B/C) from a sequenceRunId like '2026-08-22-POST-A'. */
function extractSequence(sequenceRunId: string): string | undefined {
  const match = sequenceRunId.match(/-POST-([ABC])$/);
  return match ? match[1] : undefined;
}

/** Raw SA time-series response shape. */
interface SaTimeSeriesResponse {
  bars?: Array<{ d?: string; t?: number; o?: number; h?: number; l?: number; c?: number; ac?: number; v?: number; barStatus?: string }>;
}

/** fetchBars factory — extracted so tests can inject the SA fetcher and the
 *  log sink. The repaired warn-log carries runId/sequenceRunId/sequence so a
 *  corruption burst is attributable to the SA run that served it (#2057). */
export function makeFetchBars(
  payload: SdsWorkerPayload,
  opts: {
    fetcher?: typeof callPartnerTimeSeries;
    log?: Pick<typeof logger, 'warn'>;
  } = {},
): SdsWorkerDeps['fetchBars'] {
  const fetcher = opts.fetcher ?? callPartnerTimeSeries;
  const log = opts.log ?? logger;
  return async function fetchBars(symbol: string, interval: string): Promise<OhlcBar[]> {
    const raw = await fetcher({
      symbol,
      interval: interval as 'DAILY' | 'WEEKLY' | 'MONTHLY',
      adjusted: true,
      limit: interval === 'DAILY' ? 14 : interval === 'WEEKLY' ? 10 : 6,
    }).catch(() => null);
    const rawBars = (raw as SaTimeSeriesResponse | null)?.bars ?? [];
    const repairs: string[] = [];
    const normalized = rawBars.map((b) => normalizeBar(b, repairs));
    const kept = normalized.filter((b): b is OhlcBar => b !== null);
    const dropped = normalized.length - kept.length;
    if (dropped > 0) {
      log.warn('sds_worker_bars_dropped', {
        symbol, interval, dropped, total: rawBars.length,
      });
    }
    if (repairs.length > 0) {
      const flagged = repairs.filter(isFlagEntry).length;
      log.warn('sds_worker_bars_repaired', {
        symbol, interval, structural: repairs.length - flagged, flagged,
        entries: repairs.slice(0, 10),
        runId: payload.runId,
        sequenceRunId: payload.sequenceRunId,
        sequence: payload.sequence,
      });
    }
    return kept;
  };
}

export const symbolDataSyncWorker = onTaskDispatched<SdsWorkerPayload>(
  {
    retryConfig: { maxAttempts: 3, minBackoffSeconds: 5, maxBackoffSeconds: 60 },
    rateLimits: { maxConcurrentDispatches: 50, maxDispatchesPerSecond: 20 },
    memory: '512MiB',
    timeoutSeconds: 120,
    region: 'us-central1',
  },
  async (req) => {
    const payload = req.data;
    const deps: SdsWorkerDeps = {
      db,
      fetchBars: makeFetchBars(payload),
    };

    let result: SdsWorkerResult | undefined;
    try {
      result = await processSymbolInterval(payload, deps);
      logger.info('sds_worker_complete', { ...result, runId: payload.runId });
    } finally {
      // Always mark the symbol as processed — even on error — so the run can
      // reach completion. arrayUnion is idempotent, so retries don't inflate
      // the set (ADR-005).
      const runRef = db.collection(SDS_RUNS_COLLECTION).doc(payload.runId);
      await db.runTransaction(async (t) => {
        const updates: Record<string, unknown> = {
          processedSymbols: FieldValue.arrayUnion(payload.symbol),
          lastActivityAt: FieldValue.serverTimestamp(),
        };
        t.set(runRef, updates, { merge: true });
      });

      // Check if this interval run is complete → fire sequence fan-in or intraday dispatch
      const completionDeps = createCompletionDeps();
      const runCtx: RunContext = {
        runId: payload.runId,
        sequenceRunId: payload.sequenceRunId,
        interval: payload.interval,
        sequence: payload.sequenceRunId ? extractSequence(payload.sequenceRunId) : undefined,
        marketDate: payload.marketDate,
        phase: 'post',
      };

      // Intraday runs have no sequence — dispatch st-intraday consumer directly.
      // POST runs have a sequenceRunId — use sequence fan-in completion.
      if (shouldUseIntradayCompletion(payload)) {
        await checkIntradayRunCompletion(runCtx, completionDeps);
      } else {
        await checkSyncRunCompletion(runCtx, completionDeps);
      }
    }
  },
);
