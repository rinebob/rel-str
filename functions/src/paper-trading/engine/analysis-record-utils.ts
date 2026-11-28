/**
 * @topic #137 — Strategy Manager (task #1715)
 *
 * Shared record-level contracts for the two `st-options-analysis-results`
 * writers — the per-tick shadow-eval (primary) and the 2 PM EOD
 * finalizer. Both must honor these identically; a private copy in each
 * file is exactly the drift vector the parity contract exists to kill.
 */

import type { AnalysisTradeRecord } from '@options-analysis/contracts';

/** Terminal outcomes are frozen — a fired/stamped record is the rule's
 *  settled opinion; neither writer re-derives or resurrects it. */
export const isTerminalRecord = (rec: AnalysisTradeRecord | undefined): boolean =>
  rec?.outcome === 'exit' || rec?.outcome === 'expired';

/** Sticky first-fire fields — carried onto rebuilt/finalized records so
 *  neither an EOD rewrite nor a later tick erases intraday evidence. A
 *  malformed prior carrying firstFiredAt without firstFiredMark omits the
 *  mark rather than writing undefined (Firestore rejects undefined fields
 *  on set). */
export function carryFirstFire(
  prior: AnalysisTradeRecord | undefined,
): Pick<AnalysisTradeRecord, 'firstFiredAt' | 'firstFiredMark'> {
  if (prior?.firstFiredAt === undefined) return {};
  return {
    firstFiredAt: prior.firstFiredAt,
    ...(prior.firstFiredMark !== undefined
      ? { firstFiredMark: prior.firstFiredMark }
      : {}),
  };
}

/** Latest close on-or-before a date from a day-grain close map — same
 *  walk-back convention settlement uses (`getUnderlyingCloseOnOrBefore`)
 *  so a non-trading-day expiration (Saturday date, holiday shift) still
 *  resolves instead of erroring forever. */
export function closeOnOrBefore(
  underlyingClose: ReadonlyMap<string, number>,
  date: string,
): number | undefined {
  const exact = underlyingClose.get(date);
  if (exact !== undefined) return exact;
  let best: number | undefined;
  let bestDate = '';
  for (const [d, c] of underlyingClose) {
    if (d < date && d > bestDate) {
      bestDate = d;
      best = c;
    }
  }
  return best;
}
