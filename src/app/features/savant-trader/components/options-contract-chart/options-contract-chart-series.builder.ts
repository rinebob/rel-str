/**
 * Pure builders for OptionsContractChartComponent's Syncfusion series
 * collection — one mark line per plotted contract, per-contract strike-span
 * markers, the underlying overlay, and the single-contract lower panes.
 * Extracted so series construction stays pure/testable and the component
 * remains signal wiring + event handlers.
 */
import type { ParsedObservation } from '../../utils/contract-observation.utils';
import { unionLabels, MULTI_SERIES_PALETTE } from '../../utils/chart-series.utils';

/** Series name prefix for strike-span markers — hidden from the legend. */
export const MARKER_NAME_PREFIX = '__span__';

/** One contract's data as chart input — metadata drives the span marker,
 *  points are the (already display-window clipped) mark series. */
export interface PlottedChartContract {
  contractId: string;
  label: string;
  strike: number;
  expiration: string;
  openDate: string | null;
  /** Every day this contract was selected — each gets a dot on the span
   *  marker. Falls back to [openDate] when the producer only knows the
   *  single entry date; empty/absent = no marker. */
  markerDates?: string[];
  points: ParsedObservation[];
}

export interface ChartPoint {
  date: string;
  value: number | null;
}

/** One aligned candle slot — `close` is the observed mark; the O/H/L are the
 *  interpolated model values. All-null entries are empty points (Gap mode). */
export interface ChartCandle {
  date: string;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
}

export interface SpanMarker {
  contractId: string;
  index: number;
  /** Earliest pick day — the span's left edge. */
  start: string;
  end: string;
  /** Every in-span pick day — each becomes a marker vertex/dot. */
  pickDates: string[];
  strike: number;
}

/** What a series is for — lets specs/tooling identify series without
 *  parsing display names. */
export type ChartSeriesRole = 'mark' | 'marker' | 'underlying' | 'pane';

/** The series config objects handed to ejs-chart's [series] input — the
 *  fields this chart actually sets (Syncfusion accepts the superset). */
export interface ChartSeriesSpec {
  role: ChartSeriesRole;
  /** Owning contract for mark/marker roles — the hover map resolves the
   *  hovered series straight off this field, so spec order is free to
   *  reorder for z-ordering. Absent on underlying/pane roles. */
  contractId?: string;
  type: 'Line' | 'Column' | 'Candle';
  name: string;
  dataSource: unknown[];
  xName: string;
  yName: string;
  yAxisName?: string;
  /** Candle field names — used instead of yName when type='Candle' (the
   *  spec carries both; Syncfusion ignores the inapplicable one). */
  open?: string;
  high?: string;
  low?: string;
  close?: string;
  bearFillColor?: string;
  bullFillColor?: string;
  enableSolidCandles?: boolean;
  columnWidth?: number;
  width?: number;
  dashArray?: string;
  fill?: string;
  opacity?: number;
  marker?: { visible: boolean; shape?: string; width?: number; height?: number; fill?: string; opacity?: number };
  animation?: { enable: boolean };
  enableTooltip?: boolean;
  emptyPointSettings?: { mode: string };
}

// Colors — index 0 keeps the original single-contract mark blue; the rest
// follow the shared multi-series palette so each contract's mark line and
// span marker stay color-matched.
// literal-sweep exception #1214: every literal in this file feeds
// chart-library config objects — canvas-rendered, var() can't resolve.
// Theme-aware chart colors are a #1164 concern.
export const MARK_COLOR = '#1976d2';
export const UNDERLYING_COLOR = '#ff9800';
export const IV_COLOR = '#9c27b0';
export const DELTA_COLOR = '#00bcd4';
export const GAMMA_COLOR = '#ff5722';
export const VOLUME_COLOR = '#42a5f5';
export const OI_COLOR = '#66bb6a';

// Plotted-contract colors: shared multi-series palette with index 0
// overridden by the original single-contract mark blue so each contract's
// mark line and span marker stay color-matched.
const PLOTTED_COLORS = [MARK_COLOR, ...MULTI_SERIES_PALETTE.slice(1)];

export const plottedSeriesColor = (index: number): string =>
  PLOTTED_COLORS[index % PLOTTED_COLORS.length];

/** Darken a #rrggbb color toward black for a contract's down candles —
 *  each contract keeps one hue family, up solid / down shaded, so multi-
 *  contract candles stay color-matched to their chips. */
export function shadeColor(hex: string, factor: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift: number) => Math.round(((n >> shift) & 0xff) * factor);
  return `#${((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, '0')}`;
}

const NO_MARKER = { visible: false };
const NO_ANIMATION = { enable: false };
const GAPS = { mode: 'Gap' };
/** Fade applied to every mark line / span / dot that isn't highlighted. */
const DIM_OPACITY = 0.25;

/** Strike-span markers: earliest pick day → expiration at the contract's
 *  strike, with a vertex (dot) at every pick day. The left edge marks the
 *  day the contract was first selected — never the start of its trading
 *  history — so a contract with no entry dates gets no marker, pick days
 *  past expiration are dropped, and a contract whose pick days all fall
 *  after expiration gets no marker at all (fully reversed span). */
export function computeMarkerSpans(contracts: readonly PlottedChartContract[]): SpanMarker[] {
  return contracts
    .map((c, index): SpanMarker | null => {
      if (!c.expiration) return null;
      const pickDates = (c.markerDates?.length ? c.markerDates : c.openDate ? [c.openDate] : [])
        .filter((d) => d <= c.expiration)
        .sort();
      if (!pickDates.length) return null;
      return {
        contractId: c.contractId,
        index,
        start: pickDates[0],
        end: c.expiration,
        pickDates,
        strike: c.strike,
      };
    })
    .filter((s): s is SpanMarker => s != null);
}

/** The labels the category axis must carry — rendered dates plus every
 *  marker endpoint, so span markers always land on a category even when
 *  their dates aren't observation dates. The chart owns this invariant;
 *  callers only supply the rendered-date labels. */
export function unionAxisLabels(labels: readonly string[], spans: readonly SpanMarker[]): string[] {
  const endpoints = spans.flatMap((s) => [...s.pickDates, s.end]);
  return unionLabels(labels, endpoints);
}

export interface SeriesBuildInput {
  contracts: readonly PlottedChartContract[];
  alignedMarks: ChartPoint[][];
  /** Same alignment as alignedMarks — a contract renders as candles when its
   *  slice carries any real candle, otherwise the Line mark spec stands. */
  alignedCandles: ChartCandle[][];
  underlying: ChartPoint[];
  markers: SpanMarker[];
  showUnderlying: boolean;
  showGreeks: boolean;
  showVolumeOI: boolean;
  /** Chip-hover highlight — the highlighted contract keeps full weight
   *  while every other mark/marker dims. Null = no emphasis. */
  highlightedContractId?: string | null;
}

/** Full series collection — mark lines first so the category axis is
 *  established from the sorted union before markers/overlay/lower panes. */
export function buildSeriesCollection(input: SeriesBuildInput): ChartSeriesSpec[] {
  const series: ChartSeriesSpec[] = [];

  const hi = input.highlightedContractId ?? null;

  const marks: ChartSeriesSpec[] = input.contracts.map((c, i) => {
    const dimmed = hi != null && c.contractId !== hi;
    const color = plottedSeriesColor(i);
    const candles = input.alignedCandles[i] ?? [];
    // Candle when the response carries interpolated OHLC — the Line mark
    // stays the fallback for mark-only series (degraded responses, and
    // item types like spreads that have no OHLC at all).
    if (candles.some((p) => p.open != null)) {
      return {
        role: 'mark',
        contractId: c.contractId,
        type: 'Candle' as const,
        name: c.label,
        dataSource: candles,
        xName: 'date',
        yName: '',
        open: 'open',
        high: 'high',
        low: 'low',
        close: 'close',
        // Syncfusion's names are inverted: bearFillColor paints the UP
        // candle (open <= close), bullFillColor the DOWN one.
        bearFillColor: color,
        bullFillColor: shadeColor(color, 0.55),
        enableSolidCandles: true,
        columnWidth: 0.9,
        fill: color,
        opacity: dimmed ? DIM_OPACITY : 1,
        animation: NO_ANIMATION,
        emptyPointSettings: GAPS,
      };
    }
    return {
      role: 'mark',
      contractId: c.contractId,
      type: 'Line' as const,
      name: c.label,
      dataSource: input.alignedMarks[i],
      xName: 'date',
      yName: 'value',
      width: c.contractId === hi ? 3 : 2,
      fill: color,
      opacity: dimmed ? DIM_OPACITY : 1,
      marker: NO_MARKER,
      animation: NO_ANIMATION,
      emptyPointSettings: GAPS,
    };
  });

  const markerSpecs: ChartSeriesSpec[] = [];
  for (const span of input.markers) {
    const color = plottedSeriesColor(span.index);
    const dimmed = hi != null && span.contractId !== hi;
    const hot = span.contractId === hi;
    markerSpecs.push({
      role: 'marker',
      contractId: span.contractId,
      type: 'Line',
      name: `${MARKER_NAME_PREFIX}${span.contractId}`,
      // One vertex per pick day plus expiration — all at strike, so the
      // dashed line reads as a single span and every selection day dots.
      dataSource: [...new Set([...span.pickDates, span.end])]
        .sort()
        .map((date) => ({ date, value: span.strike })),
      xName: 'date',
      yName: 'value',
      yAxisName: 'underlyingAxis',
      // Highlight mirrors the mark line's treatment: the hovered span goes
      // bold, every other span fades. The dots get an explicit opacity too —
      // a dimmed span's markers have to fade, not just its line.
      width: hot ? 3 : 1.5,
      dashArray: '3,3',
      fill: color,
      opacity: dimmed ? DIM_OPACITY : 1,
      marker: {
        visible: true,
        shape: 'Circle',
        width: hot ? 11 : 8,
        height: hot ? 11 : 8,
        fill: color,
        opacity: dimmed ? DIM_OPACITY : 1,
      },
      animation: NO_ANIMATION,
      enableTooltip: false,
    });
  }

  // Syncfusion paints series in array order — the highlighted contract's
  // mark+span land at the END of the visual layer, above every dimmed
  // series and the underlying context line.
  const rest: ChartSeriesSpec[] = [];
  const hot: ChartSeriesSpec[] = [];
  for (const s of [...marks, ...markerSpecs]) {
    (s.contractId === hi ? hot : rest).push(s);
  }
  series.push(...rest);

  if (input.showUnderlying && input.underlying.length > 0) {
    series.push({
      role: 'underlying',
      type: 'Line',
      name: 'Underlying',
      // Drop, not Gap: points stay aligned to their true categories but the
      // line connects across dates the underlying has no bar for — the
      // overlay reads as a continuous series, not the mark lines' gap policy.
      dataSource: input.underlying,
      xName: 'date',
      yName: 'value',
      yAxisName: 'underlyingAxis',
      width: 1.5,
      dashArray: '5,3',
      fill: UNDERLYING_COLOR,
      marker: NO_MARKER,
      animation: NO_ANIMATION,
      emptyPointSettings: { mode: 'Drop' },
    });
  }
  series.push(...hot);

  // Lower panes only exist for the single-contract view.
  const single = input.contracts.length === 1 ? input.contracts[0].points : [];
  if (single.length > 0) {
    const pane = (partial: Partial<ChartSeriesSpec> & Pick<ChartSeriesSpec, 'name' | 'yName' | 'yAxisName' | 'type'>): ChartSeriesSpec => ({
      role: 'pane',
      dataSource: single,
      xName: 'date',
      animation: NO_ANIMATION,
      ...partial,
    });
    series.push(
      pane({ type: 'Line', name: 'IV', yName: 'iv', yAxisName: 'ivAxis', width: 1.5, fill: IV_COLOR, marker: NO_MARKER }),
    );
    if (input.showGreeks) {
      series.push(
        pane({ type: 'Line', name: 'Delta', yName: 'delta', yAxisName: 'greeksAxis', width: 1.5, fill: DELTA_COLOR, marker: NO_MARKER }),
        pane({ type: 'Line', name: 'Gamma', yName: 'gamma', yAxisName: 'gammaAxis', width: 1.5, fill: GAMMA_COLOR, marker: NO_MARKER }),
      );
    }
    if (input.showVolumeOI) {
      series.push(
        pane({ type: 'Column', name: 'Volume', yName: 'volume', yAxisName: 'volumeAxis', fill: VOLUME_COLOR }),
        pane({ type: 'Line', name: 'OI', yName: 'openInterest', yAxisName: 'oiAxis', fill: OI_COLOR, marker: NO_MARKER }),
      );
    }
  }

  return series;
}

/** Static axis configs for the single-contract lower panes — the chart
 *  appends them to the underlying axis only when the panes are shown. */
export const LOWER_PANE_AXES: Record<string, unknown>[] = [
  {
    name: 'ivAxis',
    labelFormat: '{value}',
    lineStyle: { color: '#e0e0e0' },
    majorTickLines: { width: 0 },
    labelStyle: { size: '10px' },
    rangePadding: 'None',
    rowIndex: 2, // second pane: IV
  },
  {
    name: 'greeksAxis',
    labelFormat: '{value}',
    lineStyle: { color: '#e0e0e0' },
    majorTickLines: { width: 0 },
    labelStyle: { size: '10px' },
    rangePadding: 'None',
    rowIndex: 1, // third pane: Greeks (Delta)
  },
  {
    name: 'gammaAxis',
    opposedPosition: true,
    labelFormat: '{value}',
    lineStyle: { color: '#ff5722', width: 1 },
    majorTickLines: { width: 0 },
    labelStyle: { size: '10px', color: '#ff5722' },
    rangePadding: 'None',
    rowIndex: 1, // third pane: Greeks (Gamma)
  },
  {
    name: 'volumeAxis',
    labelFormat: '{value}',
    lineStyle: { color: '#e0e0e0' },
    majorTickLines: { width: 0 },
    labelStyle: { size: '10px' },
    rangePadding: 'None',
    rowIndex: 0, // bottom pane: Volume/OI
  },
  {
    name: 'oiAxis',
    opposedPosition: true,
    labelFormat: '{value}',
    lineStyle: { color: '#66bb6a', width: 1 },
    majorTickLines: { width: 0 },
    labelStyle: { size: '10px', color: '#66bb6a' },
    rangePadding: 'None',
    rowIndex: 0, // bottom pane: Volume/OI (opposed)
  },
];
