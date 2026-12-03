/**
 * #1760 — Fixed-distance signal-dot placement off a self-owned centerline.
 *
 * Replaces the ATR-scaled offsets (bar.low − 2.5×ATR etc.) whose distance
 * from price varied bar to bar. The placement centerline is an independent
 * EMA-of-close owned by this module — deliberately NOT the ST StdDev band
 * centerline, so band internals can change without moving dots.
 *
 * Contract: longs anchor `DOT_PLACEMENT_OFFSET_PCT` below the line, shorts
 * the same pct above it — a constant distance on every bar. Pre-warmup
 * (fewer than `DOT_PLACEMENT_LINE_PERIOD` closes, so the line is
 * `undefined`) the signal bar's own extreme anchors instead:
 * `low*(1−pct)` longs / `high*(1+pct)` shorts — dots still land
 * directionally outside the bar rather than disappearing. `null` means
 * no usable anchor; callers skip the dot.
 *
 * Shared module: the BE dotMarkers path (indicator-computation) and the FE
 * emitter (st-trend-rider-dots.indicator) both consume it — the shared-
 * signal-engine rule (one implementation, identical BE/FE visual output).
 */

/** EMA period for the placement centerline. */
export const DOT_PLACEMENT_LINE_PERIOD = 20;

/** Fixed placement distance, as a fraction of the anchor (line or bar extreme). */
export const DOT_PLACEMENT_OFFSET_PCT = 0.03;

/** Tolerant bar shape — FE PriceBar ({low,high,close}) or BE OhlcBar ({l,h,c}). */
export interface DotPlacementBar {
  low?: number;
  high?: number;
  close?: number;
  l?: number;
  h?: number;
  c?: number;
}

/**
 * EMA(`period`) of close, SMA-seeded once a full finite trailing window
 * exists. Index-aligned with `bars`; `undefined` until the first clean
 * window completes (`i ≥ period-1` on clean data). A non-finite close
 * carries the previous value forward rather than poisoning the line —
 * the same semantics as the Pine mirror's `f_ema`.
 */
export function computeDotPlacementLine(
  bars: DotPlacementBar[],
  period = DOT_PLACEMENT_LINE_PERIOD,
): (number | undefined)[] {
  const line: (number | undefined)[] = new Array(bars.length).fill(undefined);
  const k = 2 / (period + 1);
  const closeAt = (i: number): number => bars[i].close ?? bars[i].c ?? NaN;
  let ema: number | undefined;
  for (let i = 0; i < bars.length; i++) {
    if (ema === undefined) {
      if (i >= period - 1) {
        let sum = 0;
        let clean = true;
        for (let j = i - period + 1; j <= i; j++) {
          const c = closeAt(j);
          if (!Number.isFinite(c)) {
            clean = false;
            break;
          }
          sum += c;
        }
        if (clean) ema = sum / period;
      }
      line[i] = ema;
    } else {
      const c = closeAt(i);
      ema = Number.isFinite(c) ? c * k + ema * (1 - k) : ema;
      line[i] = ema;
    }
  }
  return line;
}

/**
 * y for one signal dot. `anchor` is the dot's reference level at its bar —
 * the placement centerline value for zone dots, or a per-family level such
 * as a Trigger Band edge. An `undefined`/non-finite anchor does NOT skip
 * the dot — it falls back to the bar's own extreme (`low` longs / `high`
 * shorts) at the same fixed pct; `null` only when the bar anchor is also
 * unusable. Callers that must never fall back (band-anchor family) guard
 * the anchor themselves before calling.
 */
export function placeSignalDotY(
  anchor: number | undefined,
  bar: DotPlacementBar | undefined,
  direction: 'long' | 'short',
): number | null {
  const level = Number.isFinite(anchor)
    ? (anchor as number)
    : direction === 'long'
      ? bar?.low ?? bar?.l
      : bar?.high ?? bar?.h;
  if (typeof level !== 'number' || !Number.isFinite(level)) return null;
  return direction === 'long'
    ? level * (1 - DOT_PLACEMENT_OFFSET_PCT)
    : level * (1 + DOT_PLACEMENT_OFFSET_PCT);
}
