/**
 * Frontend mirror of the backend indicator series callable types.
 *
 * These types intentionally duplicate the backend types in
 * functions/src/st-cloud-function/indicator-computation.ts
 * to avoid the shared-library build issues we have hit in other projects.
 * Keep them in sync with the backend.
 *
 * ChartInterval is the exception: it was unified into
 * shared/screenshot-capture-contracts.ts (#765) and is re-exported here.
 */

import { ChartInterval } from '@screenshot-capture/contracts';

export { ChartInterval };

export enum IndicatorFamily {
  ZONE_V1 = 'zoneV1',
  ZONE_V2 = 'zoneV2',
  TREND_STRENGTH = 'trendStrength',
  TREND_BANDS = 'trendBands',
  TRIGGER_BANDS = 'triggerBands',
}

export enum StrategyFamily {
  ZONE_V1 = 'zoneV1',
  ZONE_V2 = 'zoneV2',
  TREND_STRENGTH = 'trendStrength',
  TRIGGER_BANDS = 'triggerBands',
}

export interface GetIndicatorSeriesRequest {
  symbol: string;
  marketDate?: string;
  intervals?: ChartInterval[];
  indicators?: IndicatorFamily[];
  strategies?: StrategyFamily[];
}

export interface SymbolIndicatorSeriesResponse {
  symbol: string;
  marketDate: string;
  computedAt: string;
  intervals: {
    daily?: IntervalData;
    weekly?: IntervalData;
    monthly?: IntervalData;
    /** 2D production interval (#1824) — present only when the request
     *  listed `ChartInterval.TWO_DAY`; every `d` is a pair END date.
     *  Consumption wiring lands in #1827. */
    twoDay?: IntervalData;
  };
}

export interface DotMarker {
  d: string;
  index: number;
  direction: 'long' | 'short';
  y: number;                    // chart y-coordinate (fixed distance off the placement anchor, or DI hist with offset — #1760)
  version: 'V1' | 'V2' | 'TS' | 'TB';
  signalType: string;
  ibs?: number | null;          // signal bar's IBS (partition-attached; null when uncomputable)
}

/** Zone dot markers partitioned by the IBS filter — `emitted` is what charts
 *  draw today; `suppressed` is the ghost set rendered under #1680. */
export interface ZoneDotMarkers {
  emitted: DotMarker[];
  suppressed: DotMarker[];
}

export interface HtfWindowPoint {
  d: string;
  y: number;
  color: string;
}

export interface IntervalData {
  indicators: {
    zoneV1?: ZoneV1Point[];
    zoneV2?: ZoneV2Point[];
    trendStrength?: TrendStrengthPoint[];
    trendBands?: TrendBandsPoint[];
    triggerBands?: TriggerBandsPoint[];
  };
  signals: {
    zoneV1?: SignalMarker[];
    zoneV2?: SignalMarker[];
    trendStrength?: SignalMarker[];
  };
  dotMarkers?: {
    zoneV1?: ZoneDotMarkers;
    zoneV2?: ZoneDotMarkers;
    trendStrength?: DotMarker[];
    triggerBands?: DotMarker[];
  };
  htfWindows?: {
    weekly?: HtfWindowPoint[];
    monthly?: HtfWindowPoint[];
  };
}

export interface ZoneV1Point {
  d: string;
  zone: number | null;
}

export interface ZoneV2Point {
  d: string;
  zone: number | null;
}

export interface TrendStrengthPoint {
  d: string;
  diPlus: number | null;
  diMinus: number | null;
  diHist: number | null;
  htfDiHist: number | null;
  adx: number | null;
}

export interface TrendBandsPoint {
  d: string;
  bands: BandPoint[]; // Array of 4 bands, indexed by bandIndex (1..4)
}

export interface BandPoint {
  bandIndex: number;
  bullColor: string;
  bearColor: string;
  open: number | null;
  high: number | null;
  low: number | null;
  close: number | null;
  mid: number | null;
  up: boolean | null;
}

export interface TriggerBandsPoint {
  d: string;
  upper: number | null;
  lower: number | null;
  longPullback: boolean;
  longPullbackState: boolean;
  longBreakout: boolean;
  shortPullback: boolean;
  shortPullbackState: boolean;
  shortBreakout: boolean;
}

/** @deprecated Use the per-family point types instead. */
export interface IndicatorDataPoint {
  d: string;
  zoneV1: number | null;
  zoneV2: number | null;
  diPlus: number | null;
  diMinus: number | null;
  diHist: number | null;
  htfDiHist: number | null;
  adx: number | null;
  bands: BandPoint[];
  htfZoneV2: number | null;
}

export interface SignalMarker {
  d: string;
  index: number;
  direction: 'long' | 'short';
  signalType: string;
  reason: string;
  ibs?: number | null;          // signal bar's IBS (partition-attached; null when uncomputable)
}
