/**
 * @topic #137 — Strategy Manager
 * @task #1544 — BE: Exit-scan pass over position marks
 *
 * Record-building half of `manage-exit-scan-pass` — net series
 * construction + position→`AnalysisTradeRecord` mapping. Pure
 * functions, no I/O; kept out of the pass file (reconcile +
 * orchestration) for size.
 */

import { TradeSide } from '@common';
import { OptionType } from '@options/common';
import { EXIT_STRATEGIES } from '@options-analysis/registry';
import type {
  AnalysisTradeRecord,
  ExcursionPoint,
} from '@options-analysis/contracts';
import { evaluateExit, type ExitScanBar } from '../../../options-analysis/exit-evaluators';
import { calendarDaysBetween } from '../../../common/pt-date-utils';
import { closeOnOrBefore } from '../analysis-record-utils';
import type { RunnableManageInstance } from '../manage-instance-reader';
import type { PositionLeg } from '../types';
import type { ManagePosition } from './manage-exit-scan-pass';

const signFor = (side: TradeSide): 1 | -1 => (side === TradeSide.SHORT ? 1 : -1);

export const parseMark = (v: string | undefined): number | undefined => {
  if (v === undefined || v.trim() === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

/** Signed cost-to-close at a given bar set — sum across legs. */
export function netMark(
  legs: readonly { side: TradeSide }[],
  marks: readonly number[],
): number {
  return legs.reduce((acc, leg, i) => acc + signFor(leg.side) * marks[i], 0);
}

/** Inner-join the legs' daily series into one net cost-to-close series —
 *  a date missing from any leg can't price the package and drops out.
 *  `entryMark` = signed net premium from the persisted leg premiums. */
export function buildNetSeries(
  legs: readonly PositionLeg[],
  perLegBars: ExitScanBar[][],
): ExitScanBar[] {
  if (legs.length === 0 || perLegBars.length !== legs.length) return [];
  const markByDate = perLegBars.map((bars) => new Map(bars.map((b) => [b.date, b.mark])));
  const dates = [...markByDate[0].keys()]
    .filter((d) => markByDate.every((m) => m.has(d)))
    .sort();
  return dates.map((date) => ({
    date,
    mark: legs.reduce(
      (acc, leg, i) => acc + signFor(leg.side) * (markByDate[i].get(date) as number),
      0,
    ),
  }));
}

export function baseRecord(
  position: ManagePosition,
  instance: RunnableManageInstance,
  exitId: string,
): Omit<
  Extract<AnalysisTradeRecord, { outcome: 'exit' }>,
  'outcome' | 'exitDate' | 'exitPrice' | 'daysHeld' | 'mae' | 'mfe' | 'terminalMark'
> {
  return {
    runId: instance.id,
    symbol: instance.symbol,
    templateId: instance.variant.templateId ?? '',
    contractListDocId: instance.id,
    exitId,
    pickDate: position.openDate,
    // Multi-leg positions have no single contract — the deterministic
    // position id is the traceable identity (instance + openDate).
    contractId: position.id,
    entryMark: netMark(position.legs, position.legs.map((l) => l.premium)),
  };
}

export function placeholderExcursion(entryMark: number, date: string): {
  mae: ExcursionPoint;
  mfe: ExcursionPoint;
} {
  const p = { value: entryMark, date };
  return { mae: p, mfe: { ...p } };
}

export const legIntrinsic = (leg: PositionLeg, close: number): number =>
  leg.type === OptionType.PUT
    ? Math.max(leg.strike - close, 0)
    : Math.max(close - leg.strike, 0);

export const legDistancePct = (leg: PositionLeg, close: number): number =>
  (Math.abs(leg.strike - close) / close) * 100;

/** Evaluate one position under one rule → one AnalysisTradeRecord. */
export function positionExitRecord(
  position: ManagePosition,
  instance: RunnableManageInstance,
  exitId: string,
  rule: (typeof EXIT_STRATEGIES)[number],
  netSeries: ExitScanBar[],
  expiration: string,
  underlyingClose: ReadonlyMap<string, number>,
  today: string,
): AnalysisTradeRecord {
  const base = baseRecord(position, instance, exitId);

  // Same guard the tick keeps — a malformed leg premium yields NaN; an
  // evaluator can still fire on NaN (absolute-price/dte rules), which
  // would freeze a garbage terminal record forever.
  if (!Number.isFinite(base.entryMark)) {
    return {
      ...base,
      outcome: 'error',
      error: 'non-finite entryMark — cannot evaluate',
      daysHeld: 0,
      ...placeholderExcursion(base.entryMark, base.pickDate),
    };
  }

  if (netSeries.length === 0) {
    return {
      ...base,
      outcome: 'error',
      error: 'no net series — legs share no common mark dates',
      daysHeld: 0,
      ...placeholderExcursion(base.entryMark, base.pickDate),
    };
  }
  if (netSeries[0].date !== position.openDate) {
    return {
      ...base,
      outcome: 'error',
      error: `net series starts ${netSeries[0].date} — entry-day bar ${position.openDate} missing`,
      daysHeld: 0,
      ...placeholderExcursion(base.entryMark, base.pickDate),
    };
  }

  const scan = evaluateExit(netSeries, base.entryMark, rule, expiration);
  const lastBar = netSeries[netSeries.length - 1];

  if (scan.fired) {
    return {
      ...base,
      outcome: 'exit',
      exitDate: scan.exitDate,
      exitPrice: scan.exitPrice,
      terminalMark: scan.exitPrice,
      daysHeld: calendarDaysBetween(position.openDate, scan.exitDate),
      mae: scan.mae,
      mfe: scan.mfe,
    };
  }

  const reachedExpiry = lastBar.date === expiration;
  if (reachedExpiry) {
    const close = closeOnOrBefore(underlyingClose, expiration);
    if (close === undefined) {
      return {
        ...base,
        outcome: 'error',
        error: `underlying close missing for expiry bar ${expiration}`,
        daysHeld: 0,
        ...placeholderExcursion(base.entryMark, base.pickDate),
      };
    }
    // Net intrinsic: shorts cost their intrinsic to close, longs return
    // theirs — the package's terminal value. Per-leg ITM flags don't
    // generalize; `expiredItm` = the package expired worth something
    // (for a short-heavy structure that's the losing case).
    const intrinsic = netMark(
      position.legs,
      position.legs.map((l) => legIntrinsic(l, close)),
    );
    const distancePct = Math.max(...position.legs.map((l) => legDistancePct(l, close)));
    if (!Number.isFinite(intrinsic) || !Number.isFinite(distancePct)) {
      return {
        ...base,
        outcome: 'error',
        error: `non-finite expiry economics at close ${close}`,
        daysHeld: 0,
        ...placeholderExcursion(base.entryMark, base.pickDate),
      };
    }
    return {
      ...base,
      outcome: 'expired',
      expiredItm: intrinsic > 0,
      intrinsicAtExpiry: intrinsic,
      assignmentDistancePct: distancePct,
      // Worker convention: expired records resolve at intrinsic, not
      // the (possibly stale) expiry-bar mark.
      terminalMark: intrinsic,
      daysHeld: calendarDaysBetween(position.openDate, expiration),
      mae: scan.mae,
      mfe: scan.mfe,
    };
  }

  if (expiration > today) {
    return {
      ...base,
      outcome: 'open',
      lastBarDate: lastBar.date,
      terminalMark: lastBar.mark,
      daysHeld: calendarDaysBetween(position.openDate, lastBar.date),
      mae: scan.mae,
      mfe: scan.mfe,
    };
  }

  return {
    ...base,
    outcome: 'error',
    error: `net series truncated at ${lastBar.date} — expiry ${expiration} already passed`,
    daysHeld: 0,
    ...placeholderExcursion(base.entryMark, base.pickDate),
  };
}
