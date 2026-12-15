/**
 * ST Trend Rider Strategy
 *
 * Detects ST Trend Rider long/short signals on daily, 2-day, and weekly
 * timeframes (2D folds the loaded daily series — #1823).
 * Long signals fire when the same-timeframe zone is above zero and Zone V1 or V2 upticks from above zero.
 * Short signals are the reverse: same-timeframe zone below zero and Zone V1 or V2 downticks from below zero.
 *
 * Daily signals: daily zone V1/V2 vs daily zone V1/V2 window context
 * 2D signals: folded-pair zone V1/V2 vs folded-pair window context
 * Weekly signals: weekly zone V1/V2 vs weekly zone V1/V2 window context
 *
 * Returns an array of signals — multiple can fire per symbol per run.
 */

import { computeStZone } from '@st/zone';
import { computeStZoneV2 } from '@st/zone-v2';
import { computeStTrendBands } from '@st/trend-bands';
import type { OHLCV } from '@st/trend-bands';
import { aggregateDailyToTwoDay } from '@st/two-day-bars';
import type { StDetectTimeframe } from '@st/signal-detect';
import type {
  StrategyMetadata,
  StrategyInput,
  StrategyOutput,
  StrategyConfig,
  StrategyAdapter,
} from '../base-strategy';
import { detectLastBarSignals, type IbsFilterContext } from '../signal-detection';
import { isValidPrice } from '../../../common/market-data-types';

// =============================================================================
// 1. METADATA
// =============================================================================

export const metadata: StrategyMetadata = {
  id: 'st-trend-rider',
  name: 'ST Trend Rider',
  description:
    'ST Trend Rider: long signals fire when Zone V2 is above zero and Zone V1 or V2 upticks from above zero; short signals are the reverse. Uses V1 and V2 zone classifications on daily, 2-day, and weekly timeframes.',
  category: 'trend',
  defaultConfig: {},
  minBarsRequired: 45,
  supportedTimeframes: ['1d', '2d', '1w'],
  version: '1.0.0',
  author: 'system',
  configSchema: {
    ibsThreshold: {
      type: 'number',
      min: 0,
      max: 1,
      step: 0.05,
      description: 'IBS filter: longs need signal-bar IBS >= T, shorts <= 1 - T (default 0.5).',
    },
    ibsActivateAtEtMin: {
      type: 'integer',
      min: 0,
      max: 1439,
      step: 15,
      description: 'ET minutes-since-midnight when daily IBS becomes meaningful (default 720 = 12:00 ET).',
    },
    ibsActivateAtWeekday: {
      type: 'integer',
      min: 0,
      max: 6,
      step: 1,
      description: 'Weekday (0=Sun..6=Sat) when weekly IBS becomes meaningful (default 3 = Wed).',
    },
  },
};

// =============================================================================
// 2. NORMALIZE BARS
// =============================================================================

/**
 * Normalize cached bar format to OHLCV.
 * Cached bars may use various field names.
 * Bars with no usable close are dropped — SA's 0.0001 placeholder rows
 * carry no data; a real `ac` rescues the close, and sub-penny/missing
 * o/h/l fields fall back to the close (same semantics as the
 * symbol-data normalizeBar guard, #1955/#1965).
 */
/** normalizeBars output carries a stamped `.date` that `OHLCV` doesn't declare. */
export type DatedOHLCV = OHLCV & { date?: string };

export function normalizeBars(bars: any[]): DatedOHLCV[] {
  const out: DatedOHLCV[] = [];
  for (const b of bars) {
    const rawClose = Number(b?.close ?? b?.c);
    const close = isValidPrice(rawClose) ? rawClose : Number(b?.ac);
    if (!isValidPrice(close)) continue;
    const pickOhl = (long: unknown, short: unknown): number => {
      const v = Number(long ?? short);
      return isValidPrice(v) ? v : close;
    };
    out.push({
      open: pickOhl(b.open, b.o),
      high: pickOhl(b.high, b.h),
      low: pickOhl(b.low, b.l),
      close,
      volume: b.volume ?? b.v ?? 0,
      date: b.d ?? b.date ?? b.t ?? '',
    } as OHLCV);
  }
  return out;
}

/** Extract the date string from the last bar, supporting multiple cached bar formats. */
function lastBarDate(bars: any[]): string {
  const last = bars[bars.length - 1];
  return last?.d ?? last?.date ?? last?.t ?? '';
}

// =============================================================================
// 3. MAIN EXECUTION
// =============================================================================

/**
 * Read the IBS filter keys out of the heterogeneous StrategyConfig bag.
 * Recognized keys: `ibsThreshold`, `ibsActivateAtEtMin`, `ibsActivateAtWeekday`
 * (numeric; non-numeric values are ignored, defaults live downstream).
 * `now` is never set — the wall clock is the run's truth.
 */
export function ibsFilterFromConfig(config: StrategyConfig): IbsFilterContext {
  const num = (v: unknown): number | undefined =>
    typeof v === 'number' && Number.isFinite(v) ? v : undefined;
  return {
    threshold: num(config['ibsThreshold']),
    activateAtEtMin: num(config['ibsActivateAtEtMin']),
    activateAtWeekday: num(config['ibsActivateAtWeekday']),
  };
}

/**
 * Execute the ST Trend Rider strategy for the given input.
 * Produces daily, 2-day, and weekly signals gated by the same-timeframe
 * zone context. The 2D arm folds the loaded daily series via shared
 * `aggregateDailyToTwoDay` (start-anchored on the first bar, end-dated
 * pairs — the #1820 conformance contract) and runs identical detection
 * with timeframe '2D' (#1823).
 */
export function execute(input: StrategyInput, config: StrategyConfig): StrategyOutput[] {
  const { bars, weeklyBars = [] } = input;
  const ibs = ibsFilterFromConfig(config);
  const signals: StrategyOutput[] = [];

  emitTimeframeSignals(signals, normalizeBars(bars), 'D', ibs);
  emitTimeframeSignals(signals, normalizeBars(weeklyBars), 'W', ibs);
  // 2D: fold the FULL input series field-mapped — count-preserving, so
  // pairing is identical to the raw full-series fold the FE and the #1824
  // response path share (#1820 conformance). Degenerate pairs drop in
  // normalizeBars AFTER the merge, so a bad bar can kill its own pair but
  // can never shift subsequent pairing the way a pre-fold drop would.
  emitTimeframeSignals(signals, normalizeBars(foldToTwoDay(bars)), '2D', ibs);

  return signals;
}

/** One input-bar union member ({open…} long-form or raw OhlcBar {d,o,h,l,c}). */
type InputBar = StrategyInput['bars'][number];

/**
 * Field-map heterogeneous input bars ({open…} or raw OhlcBar {d,o,h,l,c})
 * to OhlcLike for the fold. Count-preserving by design — every input bar
 * produces a fold slot; NaN fields surface as degenerate pairs downstream.
 */
function foldToTwoDay(bars: InputBar[]) {
  return aggregateDailyToTwoDay(
    bars.map(b => ({
      // d/date/t are all date fields, but a numeric 't' on a malformed row
      // would throw downstream in stSignalOccurrenceId — string-guard it.
      d: [b.d, b.date, b.t].find(v => typeof v === 'string' && v) ?? '',
      o: b.o ?? b.open ?? NaN,
      h: b.h ?? b.high ?? NaN,
      l: b.l ?? b.low ?? NaN,
      c: b.c ?? b.close ?? NaN,
      v: b.v ?? b.volume,
    }))
  );
}

/**
 * Run V1 and V2 last-bar detection on one timeframe's series and append any
 * fired signals. Gate: ≥45 NORMALIZED bars of that timeframe's grain
 * (45 daily ≈ 45 folded-2D ≈ honest zones, the #1088 precondition) — bars
 * normalizeBars can't rescue don't count toward the precondition;
 * same-timeframe zone window context, no HTF cross-zone check.
 */
function emitTimeframeSignals(
  signals: StrategyOutput[],
  ohlcv: DatedOHLCV[],
  timeframe: StDetectTimeframe,
  ibs: IbsFilterContext,
): void {
  if (ohlcv.length < 45) return;
  const bands = computeStTrendBands(ohlcv);
  const barDate = lastBarDate(ohlcv);
  const zones: Array<['V1' | 'V2', number[]]> = [
    ['V1', computeStZone(ohlcv, bands).zone],
    ['V2', computeStZoneV2(ohlcv, bands).zone],
  ];
  for (const [version, zone] of zones) {
    const sig = detectLastBarSignals(zone, zone, ohlcv, version, timeframe, ibs);
    if (sig) {
      signals.push({
        action: sig.action,
        confidence: 0,
        reason: sig.reason,
        signalType: sig.signalType,
        barDate,
        indicators: sig.indicators,
      });
    }
  }
}

// =============================================================================
// 5. ADAPTER EXPORT
// =============================================================================

/** Strategy adapter exported to the registry. */
export const adapter: StrategyAdapter = { metadata, execute };
export default adapter;
