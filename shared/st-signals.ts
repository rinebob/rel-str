/**
 * @topic #984 — ST Firestore Reorg (tasks #998/#999)
 *
 * Canonical `st-signals` occurrence shape — one doc per
 * {symbol, barDate, signalType} (`{SYM}_{barDate}_{signalType}` doc id),
 * upserted across intraday, post, and nightly rediscovery. Single source for
 * BE (functions) and FE (Angular) via the `@st/signals` path alias.
 */
import { TradeSide } from './common';
import { weekKey } from './st-ibs';

/** barStatus-derived lifecycle — INTERIM intraday, CONFIRMED at bar close. */
export type StSignalStatus = 'INTERIM' | 'CONFIRMED';
export const ST_SIGNAL_STATUSES: readonly StSignalStatus[] = ['INTERIM', 'CONFIRMED'];

export type StSignalTimeframe = 'D' | '2D' | 'W' | 'M';
export const ST_SIGNAL_TIMEFRAMES: readonly StSignalTimeframe[] = ['D', '2D', 'W', 'M'];

/**
 * Normalize a legacy signal direction to TradeSide. Legacy signal entries
 * persist 'LONG'/'SHORT' (uppercase, StSignalDirection); st- docs use the
 * canonical lowercase TradeSide values. Anything else → null.
 */
export function normalizeStSignalDirection(v: string | TradeSide | null | undefined): TradeSide | null {
  const raw = String(v ?? '').trim().toLowerCase();
  if (raw === 'long') return TradeSide.LONG;
  if (raw === 'short') return TradeSide.SHORT;
  return null;
}

/**
 * barStatus → StSignalStatus. barStatus is authoritative for interim vs
 * historical: 1 → CONFIRMED (period closed); -1, 0, or undefined → INTERIM.
 * Canonical single source — signal-persister delegates here.
 */
export function stSignalStatusFromBarStatus(barStatus: -1 | 0 | 1 | undefined): StSignalStatus {
  return barStatus === 1 ? 'CONFIRMED' : 'INTERIM';
}

/**
 * True when the period containing `barDate` has fully ended relative to a
 * run date (`asOfDate`). The lifecycle finalize sweep (#1754) uses this to
 * flip INTERIM docs whose bar closed without a confirming re-emit —
 * emission is last-bar only, so a doc is never re-touched once the
 * calendar moves on.
 *
 * Strict comparisons throughout: correct at any point in the run day; a
 * still-open period (today's bar, this week, this month) reports not
 * closed. Malformed dates are undecidable → not closed (the sweep skips
 * them; the verify census counts them).
 *
 *   D/2D — the barDate's trading day is over: barDate < asOfDate
 *   W    — the Mon–Sun week containing barDate is over (weekKey)
 *   M    — the calendar month containing barDate is over
 */
export function stSignalPeriodClosed(
  barDate: string,
  timeframe: StSignalTimeframe,
  asOfDate: string,
): boolean {
  const barKey = weekKey(barDate);
  const asOfKey = weekKey(asOfDate);
  if (barKey === null || asOfKey === null) return false;
  if (timeframe === 'W') return barKey < asOfKey;
  if (timeframe === 'M') return barDate.slice(0, 7) < asOfDate.slice(0, 7);
  return barDate < asOfDate;
}

/**
 * Canonical signal occurrence doc (`st-signals/{SYM}_{barDate}_{signalType}`).
 *
 * Timestamps are ISO strings at the shared layer (BE writers stamp
 * FieldValue server-side; the read shape here is what FE/BE consumers see).
 */
export interface StSignal {
  // ── identity (doc id components) ──
  symbol: string;
  signalType: string;
  barDate: string;                // YYYY-MM-DD bar the signal fired on
  /** Market date of the run that first detected this occurrence. */
  marketDate: string;
  /** 'long' | 'short' — NOTE: legacy StSignalEntry.direction persists
   *  'LONG'/'SHORT'; writers must map through normalizeStSignalDirection. */
  direction: TradeSide;
  timeframe: StSignalTimeframe;
  /** Signal payload — scalar indicator values captured at fire time
   *  (matches signalIndicators on PaperTrade). */
  indicators: Record<string, number | string | null>;
  status: StSignalStatus;
  // ── provenance ──
  /** Run that first wrote this occurrence. */
  sourceRunId: string;
  /** Every run that (re)discovered this occurrence. Detection provenance
   *  ONLY — queried via array-contains (auto-paper ingest, dashboard run
   *  views); lifecycle writes must not stamp here (#1754). */
  runIds: string[];
  // ── downstream lineage ──
  /** st-order-tickets doc ids minted from this signal. */
  ticketIds: string[];
  /** st-position-groups doc ids built from this signal's tickets. */
  positionGroupIds: string[];
  /** Lifecycle finalize provenance (#1754) — set only by the nightly
   *  sweep on INTERIM→CONFIRMED flips; deliberately NOT `runIds`
   *  (detection provenance, array-contains queried). */
  finalizedByRunId?: string;
  finalizedAt?: string;
  createdAt: string;
  updatedAt: string;
}
