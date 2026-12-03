/**
 * ST IV30 Overlay — externally-fed line overlay on the price pane (#1799).
 *
 * Draws SA's constant-maturity ~30-day ATM IV (`iv30`, decimal) as a line on
 * the main pane bound to a dedicated LEFT-side y-axis — the same named-axis
 * mechanism the lower panes use, applied to the main row so price and IV
 * scales stay independent. (Left, not right: the price axis already claims
 * the right via its own `opposedPosition: true`, so the IV axis takes
 * Syncfusion's default side.)
 *
 * DATA FLOW
 * ---------
 * There is deliberately no calculator — the values arrive from the
 * `getIvMetrics` callable via `IvSeriesStore`, carried on the config's
 * `iv30Data` field (the `triggerBandData` precedent). The adapter's
 * `ivOverlaySeries` computed joins those date-keyed points onto the bar
 * index with `buildIvOverlayPoints` and renders a bespoke Line series with
 * `emptyPointSettings: Gap` — absent days are real gaps, never zeros.
 *
 * Because the series binds a named axis, it is also exempt from the
 * price/log transform the generic main-pane path applies: `isPrimaryPane`
 * transforms are for values ON the price axis; iv30 values live on their own.
 */

import type { IndicatorOption, PriceBar } from '../flex-chart.types';
import { StIndicator } from '../flex-chart.types';

// =============================================================================
// 1. CHART CONFIGURATION
// =============================================================================

/** Syncfusion axis name — must match the `yAxisName` on the rendered series. */
export const IV30_AXIS_NAME = 'iv30YAxis';

export const ST_IV30_OVERLAY_INDICATOR: IndicatorOption = {
  id: 'st-iv30-overlay',
  label: 'IV30',
  type: StIndicator.IV30_OVERLAY,
  defaultPane: 'overlay',
  params: [],
};

// =============================================================================
// 2. SERIES + AXIS COMPUTATION (called externally, not via calculator pipeline)
// =============================================================================

/** One rendered point on the IV overlay — `y: null` is an explicit gap
 *  (Syncfusion `emptyPointSettings: Gap`); the line never draws a zero. */
export interface IvOverlayPoint {
  index: number;
  y: number | null;
  date: Date;
}

/**
 * Join date-keyed iv30 points onto the bar index, emitting one point per bar
 * inside the covered span: value where a row exists, `null` (gap) where the
 * day has no iv30. Bars before the first / after the last covered day get no
 * point at all — absence outside the coverage window is not a gap.
 *
 * Points whose date is not a bar (holiday artifacts in the wire) are dropped
 * without widening the window.
 */
export function buildIvOverlayPoints(
  bars: Pick<PriceBar, 'x'>[],
  points: { x: Date; y: number }[],
  dateToIndex: ReadonlyMap<number, number>,
): IvOverlayPoint[] {
  if (points.length === 0 || bars.length === 0) return [];

  const byIndex = new Map<number, number>();
  for (const p of points) {
    const idx = dateToIndex.get(p.x.getTime());
    if (idx !== undefined) byIndex.set(idx, p.y);
  }
  if (byIndex.size === 0) return [];

  const indices = [...byIndex.keys()];
  const first = Math.min(...indices);
  const last = Math.max(...indices);

  const out: IvOverlayPoint[] = [];
  for (let i = first; i <= last; i++) {
    out.push({ index: i, y: byIndex.get(i) ?? null, date: bars[i].x });
  }
  return out;
}

/** Shape of the extra `chartAxes` entry — the axis-agnostic half the
 *  adapter merges with row binding, palette, and active/inactive chrome.
 *  `opposedPosition: false` = Syncfusion's default (left) side: the price
 *  axis already claims the right via its own `opposedPosition: true`. */
export const IV30_AXIS_DESCRIPTOR = {
  name: IV30_AXIS_NAME,
  opposedPosition: false,
} as const;

/**
 * Visible-window viewport for the IV axis (#1799 QA) — the mirror of the
 * price axis's `computeViewport`: min/max over the overlay points whose bar
 * index falls inside `[minIndex, maxIndex]`, padded like the linear price
 * strategy (3%) so the line never hugs the edge. `null` values are gaps and
 * never count; no covered points in the window → `null` (the caller clears
 * the axis bounds and Syncfusion auto-ranges over the full series).
 */
export function computeIvAxisViewport(
  points: readonly IvOverlayPoint[],
  minIndex: number,
  maxIndex: number,
): { min: number; max: number } | null {
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (const p of points) {
    if (p.y === null || p.index < minIndex || p.index > maxIndex) continue;
    if (p.y < lo) lo = p.y;
    if (p.y > hi) hi = p.y;
  }
  if (lo > hi) return null;
  const pad = (hi - lo) * 0.03 || Math.max(lo * 0.03, 1e-3);
  return { min: Math.max(0, lo - pad), max: hi + pad };
}
