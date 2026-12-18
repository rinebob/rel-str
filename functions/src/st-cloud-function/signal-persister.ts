/**
 * Signal Persister
 *
 * Converts strategy outputs into signal entries and persists them to the
 * canonical st-signals occurrence docs (+ st-symbols gate fields) via
 * SignalDateWriter. This is a pure persistence concern extracted from the
 * worker so it can be tested independently.
 */
import { logger } from 'firebase-functions/v2';
import { SignalDateWriter } from './signal-date-writer';
import {
  StSignalEntry,
  StSignalDirection,
} from './signals';
import {
  ST_SIGNAL_TIMEFRAMES,
  stSignalPeriodClosed,
  stSignalStatusFromBarStatus,
} from '@st/signals';
import { weekKey } from '@st/ibs';
import type { StSignalTimeframe } from '@st/signals';
import type { StrategyOutput } from './strategies/strategy-registry';
import { db as defaultDb, FieldValue } from '../firebase-admin-init';
import { ST_SIGNALS_ROOT } from '../common/st-collections';
import { assertProdWritesAllowed } from '../common/prod-write-guard';

export interface SignalPersistenceResult {
  opportunityCount: number;
}

/**
 * Persist all fired signals for a symbol/run.
 *
 * @param symbol Symbol ticker.
 * @param runId Run ID.
 * @param marketDate YYYY-MM-DD run date.
 * @param results Strategy outputs.
 */
export async function persistSymbolSignals(
  symbol: string,
  runId: string,
  marketDate: string,
  results: StrategyOutput[],
  barStatusByTimeframe?: Partial<Record<StSignalTimeframe, -1 | 0 | 1>>,
): Promise<SignalPersistenceResult> {
  const fired = results.filter(r => r.action);
  const entries = fired.map(r => createSignalEntry(marketDate, r, barStatusByTimeframe));

  const byBarDate = new Map<string, StSignalEntry[]>();
  for (const entry of entries) {
    const list = byBarDate.get(entry.barDate) ?? [];
    list.push(entry);
    byBarDate.set(entry.barDate, list);
  }

  const writer = new SignalDateWriter(symbol);
  const barDatePromises: Promise<number>[] = [];
  for (const [, dateEntries] of byBarDate) {
    barDatePromises.push(writer.persistBarDate(runId, marketDate, dateEntries));
  }

  const counts = await Promise.all(barDatePromises);
  const opportunityCount = counts.reduce((sum, c) => sum + c, 0);

  logger.info('st_signal_persister_persisted', {
    symbol,
    runId,
    marketDate,
    barDates: Array.from(byBarDate.keys()),
    opportunityCount,
  });

  return { opportunityCount };
}

/** Structural db surface for finalizeClosedPeriodSignals — real Firestore
 *  satisfies this; tests/verify scripts inject a narrow fake. */
export interface SignalFinalizeDb {
  collection(name: string): {
    where(field: string, op: string, value: unknown): {
      get(): Promise<{ docs: { ref: FirebaseFirestore.DocumentReference; data(): Record<string, unknown> }[] }>;
    };
  };
  batch(): {
    update(ref: FirebaseFirestore.DocumentReference, fields: Record<string, unknown>): void;
    commit(): Promise<unknown>;
  };
}

/** Commits per chunk — below Firestore's 500-op batch cap. */
const FINALIZE_BATCH_CHUNK = 400;

export interface FinalizeResult {
  finalized: number;
  /** INTERIM docs the predicate can't decide (missing/malformed
   *  timeframe or barDate) — a permanent floor unless repaired; surfaced
   *  in the run log + verify census. */
  undecidable: number;
}

/**
 * Finalize INTERIM signal docs whose referenced period has closed (#1754).
 *
 * Emission is last-bar only: a signal written mid-period is never
 * re-touched once the calendar moves on, so `status` — a write-time
 * barStatus snapshot — would freeze at INTERIM forever (10,975 stale docs
 * at diagnosis: 4,282 D, 6,445 W). This is the lifecycle finalize seam:
 * EVERY INTERIM doc whose period has fully ended relative to `marketDate`
 * flips → CONFIRMED, regardless of symbol enabled-state (the review
 * surfaces serve any symbol's history).
 *
 * Semantics recorded on #1754: CONFIRMED means "the period this record
 * references is closed", not "the detector re-verified on final OHLC".
 *
 * Provenance goes to `finalizedByRunId`/`finalizedAt` — never `runIds`,
 * which is detection-only (array-contains queried by auto-paper ingest +
 * dashboard run views; stamping it would mint spurious trades).
 *
 * Returns the flipped count + the undecidable floor.
 */
export async function finalizeClosedPeriodSignals(
  marketDate: string,
  runId: string,
  db?: SignalFinalizeDb,
): Promise<FinalizeResult> {
  if (!db) assertProdWritesAllowed('finalizeClosedPeriodSignals');
  const firestore = db ?? defaultDb;
  const snap = await firestore
    .collection(ST_SIGNALS_ROOT)
    .where('status', '==', 'INTERIM')
    .get();

  const closed: FirebaseFirestore.DocumentReference[] = [];
  let undecidable = 0;
  for (const d of snap.docs) {
    const s = d.data();
    if (
      typeof s.barDate !== 'string'
      || weekKey(s.barDate) === null
      || !ST_SIGNAL_TIMEFRAMES.includes(s.timeframe as StSignalTimeframe)
    ) {
      undecidable++;
      continue;
    }
    if (stSignalPeriodClosed(s.barDate, s.timeframe as StSignalTimeframe, marketDate)) {
      closed.push(d.ref);
    }
  }

  for (let i = 0; i < closed.length; i += FINALIZE_BATCH_CHUNK) {
    const batch = firestore.batch();
    for (const ref of closed.slice(i, i + FINALIZE_BATCH_CHUNK)) {
      batch.update(ref, {
        status: 'CONFIRMED',
        finalizedByRunId: runId,
        finalizedAt: FieldValue.serverTimestamp(),
      });
    }
    await batch.commit();
  }

  if (closed.length > 0 || undecidable > 0) {
    logger.info('st_signal_finalize', {
      runId,
      marketDate,
      finalized: closed.length,
      undecidable,
    });
  }
  return { finalized: closed.length, undecidable };
}

/**
 * Build a signal entry for the canonical st-signals occurrence upsert.
 *
 * barStatus → status delegates to stSignalStatusFromBarStatus (@st/signals).
 *
 * barDate is always the date of the bar that fired the signal (from the strategy
 * output), never the run date. The run date is captured separately in marketDate.
 */
function createSignalEntry(
  marketDate: string,
  result: StrategyOutput,
  barStatusByTimeframe?: Partial<Record<StSignalTimeframe, -1 | 0 | 1>>,
): StSignalEntry {
  const timeframe = deriveTimeframe(result.signalType);
  const barStatus = barStatusByTimeframe?.[timeframe];
  const barDate = result.barDate || marketDate;
  const status = stSignalStatusFromBarStatus(barStatus);
  return {
    signalType: result.signalType,
    timeframe,
    direction: result.action ?? StSignalDirection.LONG,
    status,
    barDate,
    marketDate,
    indicators: (result.indicators || {}) as Record<string, number | string | null>,
  };
}

/**
 * Derive timeframe ('D' | '2D' | 'W' | 'M') from signalType prefix.
 */
export function deriveTimeframe(signalType: string): StSignalTimeframe {
  if (signalType.startsWith('2D_')) return '2D';
  if (signalType.startsWith('W_')) return 'W';
  if (signalType.startsWith('M_')) return 'M';
  return 'D';
}
