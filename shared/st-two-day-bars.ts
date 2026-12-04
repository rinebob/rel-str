/**
 * @topic #261 — Trading Indicator Library, Thread #1086
 * @task #1088 — BE: D-vs-2D signal-count analysis
 *
 * Two-trading-day bar aggregation — the BE mirror of the shipped FE
 * `aggregateDailyToTwoDay` (flex-chart-sandbox/two-day-bars.ts).
 *
 * Contract (Thread #1086): sequential 2-trading-day pairs anchored on the
 * series START — bars [0,1], [2,3], … — so Mon-Tue / Wed-Thu / Fri-Mon
 * pair naturally and a holiday-week Friday ends on the next trading day.
 * Index-anchored, calendar-agnostic: a mid-series halt bridges into one
 * pair. A trailing odd bar stays a 1-day in-progress pair.
 *
 * Any production 2D implementation MUST chunk identically (#1089 binding
 * note) or FE/BE charts disagree — this is the shared fold both sides
 * converge on.
 *
 * Conformance contract (#1820): consumers MUST fold the FULL series from
 * its first bar — never a zoomed/truncated slice. Start-anchored pairing
 * means two series sharing the same first bar always pair identically;
 * a slice with different parity folds one day out of phase.
 */

/** Minimal bar shape — BE `OhlcBar` ({d,o,h,l,c,v?}) satisfies it. */
export interface OhlcLike {
  d: string;
  o: number;
  h: number;
  l: number;
  c: number;
  v?: number;
}

/**
 * Aggregate daily bars into 2-trading-day bars.
 * Returns a NEW array; trailing odd input bars are copied ({...a}), never
 * aliased — callers own the input array.
 */
export function aggregateDailyToTwoDay<T extends OhlcLike>(dailyBars: T[]): T[] {
  if (!dailyBars || dailyBars.length === 0) return [];
  const out: T[] = [];
  for (let i = 0; i < dailyBars.length; i += 2) {
    out.push(foldBars(dailyBars[i], dailyBars[i + 1]));
  }
  return out;
}

/**
 * Fold one pair into a single 2D bar, end-dated: date = last bar's,
 * open = first open, high = max, low = min, close = last close,
 * volume = sum. Non-OHLCV fields (e.g. OhlcBar.barStatus) pass through
 * from the SECOND bar — the merged bar is dated to it, so its interim/
 * final flag is the second day's.
 */
function foldBars<T extends OhlcLike>(a: T, b?: T): T {
  // Copy, don't alias — the input belongs to the caller's bars array.
  if (!b) return { ...a };
  return {
    ...b,
    d: b.d,
    o: a.o,
    h: Math.max(a.h, b.h),
    l: Math.min(a.l, b.l),
    c: b.c,
    // Absent only when NEITHER bar carries volume — a partial sum still
    // reports what it has, and two real zeros stay 0 (not undefined).
    v:
      a.v === undefined && b.v === undefined
        ? undefined
        : (a.v ?? 0) + (b.v ?? 0),
  };
}
