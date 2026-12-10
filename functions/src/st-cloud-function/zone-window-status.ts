/**
 * Zone Window Status
 *
 * Per-symbol weekly/monthly zone-window status written to `st-symbols/{symbol}`
 * by the ST worker each run. The status is the sign of the latest HTF zone V2
 * — the same value the FE "Zone Window (W/M)" indicators render as ±6 dots —
 * so a symbol's list-membership state mirrors the rightmost chart dot.
 *
 * Anchoring mirrors each indicator's LTF mapping:
 * - weekly status  → most recent weekly zoneV2 at/before the last DAILY bar
 *   (the W window maps weekly zone onto daily bars)
 * - monthly status → most recent monthly zoneV2 at/before the last WEEKLY bar
 *   (the M window maps monthly zone onto weekly bars)
 *
 * FE derives virtual symbol lists ("W Window: Long" etc.) from the session-
 * cached st-symbols profiles — no separate status collection.
 */
import { db as defaultDb, FieldValue } from '../firebase-admin-init';
import { ST_SYMBOLS_ROOT } from '../common/st-collections';
import { assertProdWritesAllowed } from '../common/prod-write-guard';
import type { OhlcBar } from '../common/market-data-types';
import {
  computeIndicatorInterval,
  latestHtfWindowStatus,
  type IndicatorIntervalData,
  type ZoneWindowPoint,
} from './indicator-computation';

export type { ZoneWindowStatus, ZoneWindowPoint } from './indicator-computation';

export interface ZoneWindowStatuses {
  weekly: ZoneWindowPoint | null;
  monthly: ZoneWindowPoint | null;
}

/** Injectable db/FieldValue surface — tests inject fakes (dep seam). */
export interface ZoneWindowStatusDeps {
  db?: FirebaseFirestore.Firestore;
  fieldValue?: { serverTimestamp(): unknown };
}

/**
 * Compute both window statuses from cached bars. Each timeframe's status is
 * independent — a timeframe with insufficient history yields null (the prior
 * persisted field is left untouched on write). `computeInterval` is the dep
 * seam — tests inject canned interval data instead of real zone math.
 */
export function computeZoneWindowStatuses(
  dailyBars: OhlcBar[],
  weeklyBars: OhlcBar[],
  monthlyBars: OhlcBar[],
  computeInterval: (bars: OhlcBar[]) => IndicatorIntervalData = computeIndicatorInterval,
): ZoneWindowStatuses {
  const lastDailyDate = dailyBars[dailyBars.length - 1]?.d;
  const lastWeeklyDate = weeklyBars[weeklyBars.length - 1]?.d;
  return {
    weekly: lastDailyDate
      ? latestHtfWindowStatus(computeInterval(weeklyBars), lastDailyDate)
      : null,
    monthly: lastWeeklyDate
      ? latestHtfWindowStatus(computeInterval(monthlyBars), lastWeeklyDate)
      : null,
  };
}

/**
 * Merge the computed statuses onto `st-symbols/{symbol}`. Only computed
 * statuses are written — a null status leaves the prior field in place (a
 * symbol that drops below the bar threshold keeps its last known window).
 */
export async function writeZoneWindowStatuses(
  symbol: string,
  statuses: ZoneWindowStatuses,
  deps: ZoneWindowStatusDeps = {},
): Promise<void> {
  if (!statuses.weekly && !statuses.monthly) return;
  const db = deps.db ?? defaultDb;
  const fv = deps.fieldValue ?? FieldValue;
  if (!deps.db) assertProdWritesAllowed('writeZoneWindowStatuses');

  const patch: Record<string, unknown> = {
    zoneWindowComputedAt: fv.serverTimestamp(),
  };
  if (statuses.weekly) {
    patch['weeklyZoneWindow'] = statuses.weekly.status;
    patch['weeklyZoneWindowBarDate'] = statuses.weekly.barDate;
  }
  if (statuses.monthly) {
    patch['monthlyZoneWindow'] = statuses.monthly.status;
    patch['monthlyZoneWindowBarDate'] = statuses.monthly.barDate;
  }

  await db
    .collection(ST_SYMBOLS_ROOT)
    .doc(symbol.toUpperCase())
    .set(patch, { merge: true });
}
