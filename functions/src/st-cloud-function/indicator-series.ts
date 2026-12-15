/**
 * ST Indicator Series
 *
 * Backend source of truth for ST indicator time series and signal markers.
 *
 * The frontend should not recompute ST indicators. It calls the exported callable,
 * receives pre-computed D/W/M series aligned to the bar dates, and plots them.
 */

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import { ST_ALLOWED_ORIGINS } from './cors';
import { getCachedBarsFromSymbolData } from './data-loader';
import {
  computeSymbolIndicatorSeries,
  ChartInterval,
  IndicatorFamily,
  StrategyFamily,
  type SymbolIndicatorSeriesResponse,
} from './indicator-computation';
import { DEFAULT_INTERVALS, DEFAULT_INDICATORS, DEFAULT_STRATEGIES, filterResponse } from './indicator-series-filter';

export {
  computeIndicatorSeries,
  computeSymbolIndicatorSeries,
  type ChartInterval,
  type IndicatorFamily,
  type StrategyFamily,
  type IndicatorDataPoint,
  type IndicatorIntervalData,
  type IndicatorSignalMarker,
  type BandPoint,
  type SignalIntervalData,
  type SymbolIndicatorSeriesResponse,
} from './indicator-computation';

interface GetIndicatorSeriesRequest {
  symbol: string;
  marketDate?: string;
  intervals?: ChartInterval[];
  indicators?: IndicatorFamily[];
  strategies?: StrategyFamily[];
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Callable: fetch pre-computed indicator time series for a symbol.
 * Reads from symbol-data/{symbol} subcollections.
 */
export const stGetSymbolIndicatorSeriesV2 = onCall<GetIndicatorSeriesRequest, Promise<SymbolIndicatorSeriesResponse>>(
  {
    cors: ST_ALLOWED_ORIGINS,
    memory: '256MiB',
    timeoutSeconds: 60,
  },
  async (request) => {
    try {
      const { symbol, marketDate, intervals, indicators, strategies } = request.data;
      if (!symbol || typeof symbol !== 'string') {
        throw new HttpsError('invalid-argument', 'symbol is required');
      }

      const requestedIntervals = intervals?.length ? intervals : DEFAULT_INTERVALS;
      const requestedIndicators = indicators?.length ? indicators : DEFAULT_INDICATORS;
      const requestedStrategies = strategies?.length ? strategies : DEFAULT_STRATEGIES;
      const resolvedMarketDate = marketDate || todayIso();

      logger.info('st_indicator_series_v2_request', { symbol, marketDate: resolvedMarketDate, intervals: requestedIntervals, indicators: requestedIndicators, strategies: requestedStrategies });

      const { dailyBars: daily, weeklyBars: weekly, monthlyBars: monthly } =
        await getCachedBarsFromSymbolData(symbol, resolvedMarketDate);

      if (daily.length < 30) {
        throw new HttpsError('failed-precondition', `Insufficient daily bars for ${symbol}: ${daily.length}`);
      }

      // 2D compute is opt-in at the source (#1824): the fold + indicator
      // pass only run when the request lists ChartInterval.TWO_DAY —
      // unrequested calls pay nothing, filterResponse discloses the block.
      const result = computeSymbolIndicatorSeries(symbol, daily, weekly, monthly, undefined, requestedIntervals.includes(ChartInterval.TWO_DAY));
      result.marketDate = resolvedMarketDate;

      const dotCounts = {
        dailyV1: result.intervals.daily?.dotMarkers?.zoneV1?.emitted?.length ?? 0,
        dailyV2: result.intervals.daily?.dotMarkers?.zoneV2?.emitted?.length ?? 0,
        dailyTs: result.intervals.daily?.dotMarkers?.trendStrength?.length ?? 0,
        weeklyV1: result.intervals.weekly?.dotMarkers?.zoneV1?.emitted?.length ?? 0,
        weeklyV2: result.intervals.weekly?.dotMarkers?.zoneV2?.emitted?.length ?? 0,
        weeklyTs: result.intervals.weekly?.dotMarkers?.trendStrength?.length ?? 0,
        twoDayV1: result.intervals.twoDay?.dotMarkers?.zoneV1?.emitted?.length ?? 0,
        twoDayV2: result.intervals.twoDay?.dotMarkers?.zoneV2?.emitted?.length ?? 0,
        twoDayTs: result.intervals.twoDay?.dotMarkers?.trendStrength?.length ?? 0,
      };
      const htfCounts = {
        dailyWeekly: result.intervals.daily?.htfWindows?.weekly?.length ?? 0,
        weeklyMonthly: result.intervals.weekly?.htfWindows?.monthly?.length ?? 0,
        twoDayWeekly: result.intervals.twoDay?.htfWindows?.weekly?.length ?? 0,
      };
      logger.info('st_indicator_series_v2_computed', { symbol, dotCounts, htfCounts });

      const filtered = filterResponse(result, requestedIntervals, requestedIndicators, requestedStrategies);

      logger.info('st_indicator_series_v2_complete', { symbol, dailyBars: daily.length, weeklyBars: weekly.length, monthlyBars: monthly.length });
      return filtered;
    } catch (err) {
      logger.error('st_indicator_series_v2_error', { symbol: request.data?.symbol, error: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined });
      if (err instanceof HttpsError) {
        throw err;
      }
      throw new HttpsError('internal', err instanceof Error ? err.message : 'Unknown error');
    }
  }
);
