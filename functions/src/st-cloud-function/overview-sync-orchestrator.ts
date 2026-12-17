/**
 * ST Company Overview Sync Orchestrator
 *
 * Scheduler and admin callable that load enabled symbols and enqueue one
 * Cloud Task per symbol for overview fetching.
 */
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import type { CallableRequest } from 'firebase-functions/v2/https';
import { getFunctions } from 'firebase-admin/functions';
import { logger } from 'firebase-functions/v2';

import { db } from '../firebase-admin-init';
import { ST_SYMBOLS_ROOT } from '../common/st-collections';

// ============================================================================
// Constants
// ============================================================================

const OVERVIEW_TASK_QUEUE = 'stOverviewSyncSymbol';

/**
 * Weekly overview sync cadence — must land AFTER SA's Alpha Vantage
 * fundamentals refresh (Sunday 5:00 AM ET = 09:00–10:00 UTC). Sunday noon
 * UTC (7–8 AM ET) leaves a 2–3 h buffer. Regressed from '0 6 * * 0' which
 * fired at 1–2 AM ET and always read pre-refresh data (#1998).
 */
export const OVERVIEW_SYNC_WEEKLY_SCHEDULE = '0 12 * * 0';

// ============================================================================
// Helpers
// ============================================================================

/** Load all enabled symbol IDs from symbol-meta. */
async function loadEnabledSymbolIds(): Promise<string[]> {
  const snap = await db
    .collection(ST_SYMBOLS_ROOT)
    .where('enabled', '==', true)
    .get();
  return snap.docs.map((d) => (d.data().symbol as string) || d.id);
}

/** Enqueue one overview sync task per symbol. */
async function enqueueOverviewTasks(symbols: string[], forceRefresh = false): Promise<{ enqueued: number; skipped: number }> {
  const queue = getFunctions().taskQueue(OVERVIEW_TASK_QUEUE);
  let enqueued = 0;
  let skipped = 0;

  for (const symbol of symbols) {
    try {
      await queue.enqueue({ symbol, forceRefresh }, {
        scheduleDelaySeconds: Math.floor(enqueued * 0.5), // 500ms spread to avoid thundering herd
      });
      enqueued++;
    } catch (err: any) {
      logger.error('st_overview_enqueue_error', { symbol, error: err?.message });
      skipped++;
    }
  }

  return { enqueued, skipped };
}

// ============================================================================
// Scheduler — weekly on Sundays; OVERVIEW_SYNC_WEEKLY_SCHEDULE is pinned
// after SA's Sunday 5 AM ET AV fundamentals refresh (#1998).
// ============================================================================

export const stOverviewSyncWeekly = onSchedule(
  {
    schedule: OVERVIEW_SYNC_WEEKLY_SCHEDULE,
    timeZone: 'UTC',
    memory: '256MiB',
    timeoutSeconds: 60,
  },
  async () => {
    logger.info('st_overview_sync_weekly_start');
    const symbols = await loadEnabledSymbolIds();
    const result = await enqueueOverviewTasks(symbols, false);
    logger.info('st_overview_sync_weekly_complete', { total: symbols.length, ...result });
  }
);

// ============================================================================
// Admin callable — manual full backfill trigger
// ============================================================================

export interface OverviewSyncDeps {
  loadEnabledSymbolIds: () => Promise<string[]>;
  enqueueOverviewTasks: (
    symbols: string[],
    forceRefresh: boolean,
  ) => Promise<{ enqueued: number; skipped: number }>;
}

const prodOverviewDeps: OverviewSyncDeps = {
  loadEnabledSymbolIds,
  enqueueOverviewTasks,
};

/** Testable core (#1444) — auth guard inside, before any symbol load or
 *  enqueue; an anonymous call used to kick off a full backfill. */
export async function handleStOverviewSyncAdmin(
  request: CallableRequest<{ symbols?: string[]; forceRefresh?: boolean }>,
  deps: OverviewSyncDeps = prodOverviewDeps,
): Promise<{ enqueued: number; skipped: number; total: number }> {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'unauthenticated');
  const forceRefresh = request.data?.forceRefresh ?? true;
  const inputSymbols = request.data?.symbols;
  if (inputSymbols !== undefined && !Array.isArray(inputSymbols)) {
    throw new HttpsError('invalid-argument', 'symbols must be an array');
  }
  const symbols = inputSymbols?.length
    ? inputSymbols
    : await deps.loadEnabledSymbolIds();

  logger.info('st_overview_sync_admin_start', { total: symbols.length, forceRefresh });
  const result = await deps.enqueueOverviewTasks(symbols, forceRefresh);
  logger.info('st_overview_sync_admin_complete', { total: symbols.length, ...result });

  return { total: symbols.length, ...result };
}

export const stOverviewSyncAdmin = onCall<
  { symbols?: string[]; forceRefresh?: boolean },
  Promise<{ enqueued: number; skipped: number; total: number }>
>(
  { cors: true, memory: '256MiB', invoker: 'public' },
  (request) => handleStOverviewSyncAdmin(request),
);
