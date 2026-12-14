/**
 * Prod FE entry point to the shared 2-day fold (@st/two-day-bars, #1826).
 *
 * `aggregateDailyToTwoDay` speaks the BE `OhlcLike` shape ({d,o,h,l,c,v});
 * prod surfaces carry `PriceBar` ({date,x,open,…}) — this adapter renames
 * fields around the ONE fold so the pair contract (start-anchored
 * sequential pairs, end-dated, pinned 11× upstream) can't drift. The
 * sandbox keeps its own local fold (it was the prototype); prod surfaces
 * go through here.
 */
import { aggregateDailyToTwoDay, type OhlcLike } from '@st/two-day-bars';

/** The bar fields the fold consumes — `PriceBar` and the chart-store's
 *  dataset bars both satisfy it; extra fields ride through unchanged. */
export interface DailyPriceBarLike {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

/**
 * Fold daily PriceBar-shaped bars into 2-trading-day bars. Each output
 * bar is the pair's END bar with OHLCV replaced by the folded values —
 * `date`, `x`, and any extra fields stay the end bar's own.
 * Returns a NEW array; input bars are never mutated or aliased.
 */
export function aggregateDailyPriceBarsToTwoDay<T extends DailyPriceBarLike>(dailyBars: T[]): T[] {
  if (!dailyBars || dailyBars.length === 0) return [];
  const folded = aggregateDailyToTwoDay<OhlcLike & { src: T }>(
    dailyBars.map((b) => ({
      d: b.date, o: b.open, h: b.high, l: b.low, c: b.close, v: b.volume, src: b,
    })),
  );
  return folded.map((f) => ({ ...f.src, open: f.o, high: f.h, low: f.l, close: f.c, volume: f.v }));
}
