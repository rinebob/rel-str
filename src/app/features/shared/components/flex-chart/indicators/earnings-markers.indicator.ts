import type { EarningsTiming } from '../../../../../core/robinhood-mcp/types/robinhood-mcp.types';

/**
 * Earnings markers (#1800, Thread #1785) — bottom-edge markers on the
 * price pane, anchored by a dedicated hidden axis so they pin to the
 * pane bottom regardless of data ranges (the IV axis's windowed fit
 * would clip a y=0 point whenever its minimum is >0).
 *
 * `am` reports mark the report bar itself; `pm` reports mark the NEXT
 * trading bar — where the post-close crush lands. A marker with no
 * qualifying bar (pm on the last bar, dates beyond the dataset) is
 * skipped, never clamped — spec-pinned.
 */
export const EARNINGS_AXIS_NAME = 'earningsYAxis';

/** Axis identity for the adapter's chartAxes entry — `opposedPosition: true`
 *  stacks it on the price axis's side (right); the axis is never visible so
 *  the side only matters for layout bookkeeping, and the left slot already
 *  belongs to iv30YAxis. */
export const EARNINGS_AXIS_DESCRIPTOR = {
  name: EARNINGS_AXIS_NAME,
  opposedPosition: true,
} as const;

/** Marker height on the dedicated hidden axis (min 0 / max 1) — 5%
 *  above the pane bottom. */
export const EARNINGS_MARKER_Y = 0.05;

/** What the savant-trader converter hands the config — date + timing +
 *  the finished tooltip label. */
export interface EarningsMarkerInput {
  x: Date;
  timing: EarningsTiming;
  label: string;
}

/** Resolved chart point — bar-index anchored, tooltip via `label`
 *  (`tooltipMappingName`). */
export interface EarningsMarkerPoint {
  index: number;
  y: number;
  label: string;
}

/**
 * Resolve marker inputs to bar indices:
 * - `am` → first bar with `x >= report.x` (the report bar itself; a
 *   non-bar report date lands on the next available bar)
 * - `pm` → first bar with `x > report.x` (the crush bar)
 * - no qualifying bar → skip (pm on the last bar can't land honestly)
 */
export function resolveEarningsMarkers(
  bars: readonly { x: Date }[],
  inputs: readonly EarningsMarkerInput[],
): EarningsMarkerPoint[] {
  const out: EarningsMarkerPoint[] = [];
  for (const input of inputs) {
    const t = input.x.getTime();
    const idx = bars.findIndex((b) =>
      input.timing === 'am' ? b.x.getTime() >= t : b.x.getTime() > t,
    );
    if (idx === -1) continue;
    out.push({ index: idx, y: EARNINGS_MARKER_Y, label: input.label });
  }
  return out;
}
