/**
 * Shared bar utilities for the rs-symbol-cache / pairs pipeline.
 *
 * Price semantics mirror the symbol-data guard (#1955): a bar whose
 * effective close fails `isValidPrice` (non-finite or sub-penny — SA's
 * 0.0001 placeholder bars) is treated as "no data" — skipped in prev-close
 * scans and dropped from per-day percent maps (#1965).
 */
import { isValidPrice } from '../common/market-data-types';
import { isWeekend } from './calendar';
import type { PartnerBar } from './webhooks-config';

/** Effective close for this pipeline — `ac` preferred (percent-change
 *  continuity across splits/dividends), `c` as fallback. A placeholder on
 *  one side cannot shadow a real price on the other: a placeholder `c`
 *  carrying a real `ac` yields the adjusted close, and a placeholder `ac`
 *  carrying a real `c` yields the raw close. NaN when neither is usable. */
export function effectiveClose(b: PartnerBar | undefined | null): number {
  const ac = Number(b?.ac);
  if (isValidPrice(ac)) return ac;
  const c = Number(b?.c);
  if (isValidPrice(c)) return c;
  return NaN;
}

/** Weekend (or unverifiable) day check. A missing or malformed day string
 *  counts as non-trading so placeholder/junk rows are skipped by
 *  prev-close scans rather than accepted as usable bars (#1965). */
export function isWeekendDay(dayStr?: string): boolean {
  if (!dayStr) return true;
  const dt = new Date(dayStr + 'T00:00:00.000Z');
  if (Number.isNaN(dt.getTime())) return true;
  return isWeekend(dayStr);
}

/** Previous bar carrying usable price data — skips weekends and
 *  sub-penny placeholder bars (placeholder = no data, #1965). */
export function findPrevTradingBar(
  bars: PartnerBar[],
  idx: number | undefined,
): PartnerBar | undefined {
  if (idx === undefined || idx <= 0) return undefined;
  let j = idx - 1;
  while (j >= 0) {
    const b = bars[j];
    if (b?.d && !isWeekendDay(b.d) && isValidPrice(effectiveClose(b))) return b;
    j--;
  }
  return undefined;
}

/** Previous usable close — undefined when no real prev exists. */
export function findPrevTradingClose(
  bars: PartnerBar[],
  idx: number | undefined,
): number | undefined {
  const c = effectiveClose(findPrevTradingBar(bars, idx));
  return isValidPrice(c) ? c : undefined;
}

/** Day → percent change vs the prior usable close. Bars with no usable
 *  close produce no entry; a placeholder in the middle means pct is
 *  computed vs the last REAL close, not vs 0.0001 (#1965). */
export function pctByDay(bars: PartnerBar[]): Map<string, number> {
  const out = new Map<string, number>();
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const d = b?.d;
    if (!d) continue;
    const today = effectiveClose(b);
    if (!isValidPrice(today)) continue;
    const prevClose = findPrevTradingClose(bars, i);
    const pct = prevClose !== undefined ? ((today - prevClose) / prevClose) * 100 : 0;
    out.set(d, Number(pct.toFixed(6)));
  }
  return out;
}

/** Last `size` trading-day percent changes ending at `startIdx` (inclusive),
 *  in chronological order. Days with no `pctMap` entry — placeholder bars —
 *  are skipped, never counted as fabricated flat days (#1965 review). */
export function lastPctWindow(
  bars: PartnerBar[],
  startIdx: number,
  pctMap: Map<string, number>,
  size = 5,
): number[] {
  const arr: number[] = [];
  let idx = startIdx;
  while (idx >= 0 && arr.length < size) {
    const d = bars[idx]?.d;
    if (d && !isWeekendDay(d)) {
      const pct = pctMap.get(d);
      if (pct !== undefined) arr.push(pct);
    }
    idx--;
  }
  return arr.reverse();
}
