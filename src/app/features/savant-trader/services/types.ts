/**
 * Savant Trader shared types and constants.
 *
 * These were extracted from st.service.ts so the new focused services
 * can share them without circular dependencies.
 */

import { SignalDirection, SignalStatus, SignalTimeframe } from '../common/constants';

/**
 * Cron expression for the Savant Trader daily scheduler (UTC).
 * Must stay in sync with functions/src/st-cloud-function/trigger.ts
 */
export const ST_SCHEDULE_CRON = '0 1 * * 2-6'; // 1 AM UTC = 6 PM PT, Mon-Fri

/**
 * Maximum dollar amount per trade to prevent oversized positions.
 */
export const ST_MAX_TRADE_AMOUNT = 100;

export interface StStatus {
  lastRunAt?: string;
  lastRunStatus?: string;
  totalRuns: number;
  totalSignalsGenerated: number;
  symbolsMonitored: string[]; // Always defined, empty array if none
  schedule?: string;
}

export interface StRun {
  id: string;
  status: string;
  startedAt: string;
  completedAt?: string;
  strategy?: string;
  marketDate?: string;
  symbolsProcessed?: number;
  totalSymbols?: number;
  processedCount?: number;
  signalsGenerated?: number;
  summary?: string;
  triggeredBy?: 'manual' | 'pdr' | 'nightly' | 'symbol-added';
}

/** True when a run finished with usable output (SUCCESS or PARTIAL + completedAt). */
export function isCompletedRun(run: Pick<StRun, 'status' | 'completedAt'> | null | undefined): boolean {
  if (!run?.completedAt) return false;
  const s = run.status?.toUpperCase();
  return s === 'SUCCESS' || s === 'PARTIAL';
}

/** Market cap tiers derived from SA overview data. */
export type MarketCapTier = 'mega' | 'large' | 'mid' | 'small' | 'micro';

/** HTF zone-window status — sign of the latest HTF zone V2 (the value the
 *  "Zone Window (W/M)" chart indicators render as ±6 dots). Written nightly
 *  to st-symbols/{symbol} by the ST worker. */
export type ZoneWindowStatus = 'long' | 'short' | 'neutral';

export { SignalDirection } from '../common/constants';

/** Known source values for how a symbol entered the Savant Trader tracked universe. */
export enum StSymbolSource {
  MANUAL_ADD = 'manual-add',
  PARTNER_UNIVERSE = 'partner-universe',
}

/**
 * Symbol profile returned by stGetSymbolsWithSignals.
 * Includes config fields and company overview (after Phase 1 sync).
 */
export interface StSymbolProfile {
  symbol: string;
  enabled: boolean;
  createdAt: string;
  /** How this symbol entered the tracked universe (one of StSymbolSource). */
  source?: StSymbolSource;
  lastAnalyzedAt?: string;
  lastDailySignalDate?: string;
  lastWeeklySignalDate?: string;
  lastDailySignalDirection?: string;
  lastWeeklySignalDirection?: string;
  // Zone-window statuses — worker-stamped each run; the "Zone window" list
  // options in the list-picker derive their membership from these fields.
  weeklyZoneWindow?: ZoneWindowStatus;
  monthlyZoneWindow?: ZoneWindowStatus;
  weeklyZoneWindowBarDate?: string;
  monthlyZoneWindowBarDate?: string;
  // Company overview (populated by Phase 1 SA sync)
  name?: string;
  sector?: string;
  industry?: string;
  exchange?: string;
  marketCap?: number;
  marketCapTier?: MarketCapTier;
  beta?: number;
  peRatio?: number;
  week52High?: number;
  week52Low?: number;
  ma200?: number;
  ma50?: number;
  dividendYield?: number;
}

/**
 * A single signal occurrence — mapped from canonical st-signals docs (#1019;
 * the legacy run-ids/signal-history sources are retired).
 */
export interface StSignalItem {
  id: string; // barDate
  symbol: string;
  barDate: string; // YYYY-MM-DD â€” the bar that fired
  marketDate: string; // YYYY-MM-DD â€” the run date
  runId: string;
  timeframe: SignalTimeframe;
  direction: SignalDirection;
  signalType: string;
  status: SignalStatus;
  indicators: Record<string, number | string | null>;
  /** Closing price for the bar that fired the signal, if available. */
  closePrice?: number;
}

/** #1017 — the durable occurrence-decision layer (StOccurrenceDecision,
 *  DurableDecisionType) is removed; ticket existence is the decision. */

export interface ManualRunRequest {
  symbols?: string[]; // Optional: specific symbols to run, or all enabled
  strategy?: string; // Optional: specific strategy to run
  date?: string; // Optional: override market date (YYYY-MM-DD)
}

export interface ManualRunResponse {
  runId: string;
  status: string;
  totalSymbols: number;
  enqueued: number;
  failed: number;
  message: string;
}
