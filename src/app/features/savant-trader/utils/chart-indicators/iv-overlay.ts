/**
 * IV overlay converter — the chart-side half of the `iv30` overlay (#1799).
 *
 * Turns `IvSeriesStore`'s wire rows into the pieces the flex-chart renders:
 * date-keyed `{x, y}` points carried on `IndicatorConfig.iv30Data`, plus the
 * `IndicatorConfig` itself (built from `ST_IV30_OVERLAY_INDICATOR`).
 *
 * The bar-index join, gap emission, and opposed-axis descriptor live in
 * `flex-chart/indicators/iv30-overlay.indicator.ts` — the chart-data-adapter
 * cannot import from `savant-trader` (dependency direction is one-way), so
 * anything the adapter calls lives there and is re-exported here.
 *
 * Earnings markers are #1800's leg — `earningsMarkerInputs` maps the
 * Robinhood `getEarningsResults` wire rows to {x, timing, label} inputs
 * carried on `IndicatorConfig.earningsData`; bar resolution + the hidden
 * bottom-edge axis live in `flex-chart/indicators/earnings-markers.indicator.ts`.
 */
import type { IvMetricsRow } from '@iv-metrics/contracts';
import type { EarningsResult } from '../../../../core/robinhood-mcp/types/robinhood-mcp.types';
import type { IndicatorConfig } from '../../../shared/components/flex-chart/flex-chart.types';
import type { EarningsMarkerInput } from '../../../shared/components/flex-chart/indicators/earnings-markers.indicator';
import { buildDefaultConfig } from '../../../shared/components/flex-chart/indicators/indicator-registry';
import {
  ST_IV30_OVERLAY_INDICATOR,
} from '../../../shared/components/flex-chart/indicators/iv30-overlay.indicator';
import { toDatePt } from '../../utils/utils';

export {
  ST_IV30_OVERLAY_INDICATOR,
  IV30_AXIS_NAME,
  IV30_AXIS_DESCRIPTOR,
  buildIvOverlayPoints,
  computeIvAxisViewport,
} from '../../../shared/components/flex-chart/indicators/iv30-overlay.indicator';
export type { IvOverlayPoint } from '../../../shared/components/flex-chart/indicators/iv30-overlay.indicator';

export {
  EARNINGS_AXIS_NAME,
  EARNINGS_MARKER_Y,
  resolveEarningsMarkers,
} from '../../../shared/components/flex-chart/indicators/earnings-markers.indicator';
export type {
  EarningsMarkerInput,
  EarningsMarkerPoint,
} from '../../../shared/components/flex-chart/indicators/earnings-markers.indicator';

/**
 * Wire rows → date-space points for `IndicatorConfig.iv30Data`: sorted by
 * date, rows without an `iv30` value dropped (they surface as gaps at the
 * bar-join step, not zeros).
 */
export function iv30Points(rows: IvMetricsRow[]): { x: Date; y: number }[] {
  return rows
    .filter((r): r is IvMetricsRow & { iv30: number } => typeof r.iv30 === 'number')
    .map((r) => ({ x: toDatePt(r.date), y: r.iv30 }))
    .sort((a, b) => a.x.getTime() - b.x.getTime());
}

/**
 * The overlay's `IndicatorConfig` — pane `overlay` (main pane) with the
 * externally-fed series on `iv30Data`; rendered by the adapter's bespoke
 * `ivOverlaySeries` path bound to `IV30_AXIS_NAME`.
 */
export function buildIvOverlayConfig(
  points: { x: Date; y: number }[],
  earnings: EarningsMarkerInput[] = [],
): IndicatorConfig {
  const cfg = buildDefaultConfig(ST_IV30_OVERLAY_INDICATOR);
  cfg.pane = 'overlay';
  cfg.iv30Data = points;
  if (earnings.length > 0) cfg.earningsData = earnings;
  return cfg;
}

/**
 * Wire earnings rows → marker inputs carried on `IndicatorConfig.earningsData`.
 * The label is the whole tooltip — `date · AM|PM` plus `· Q{q} {year}` when
 * both quarter fields exist (absent stays absent, never fabricated).
 */
const fmtEps = (v: number): string => `${v < 0 ? '-' : ''}$${Math.abs(v).toFixed(2)}`;

/** Tooltip label: `date · AM|PM [· Q{q} {year}] [· EPS …]` — EPS segment
 *  carries actual + estimate (beat/miss readable); absent halves are
 *  dropped rather than printed as nulls. */
export function earningsMarkerInputs(results: EarningsResult[]): EarningsMarkerInput[] {
  return results.map((r) => {
    const { estimate, actual } = r.eps;
    const epsSeg =
      actual != null
        ? ` · EPS ${fmtEps(actual)}` + (estimate != null ? ` (est ${fmtEps(estimate)})` : '')
        : estimate != null
          ? ` · est EPS ${fmtEps(estimate)}`
          : '';
    return {
      x: toDatePt(r.report.date),
      timing: r.report.timing,
      label:
        `${r.report.date} · ${r.report.timing.toUpperCase()}` +
        (r.year != null && r.quarter != null ? ` · Q${r.quarter} ${r.year}` : '') +
        epsSeg,
    };
  });
}
