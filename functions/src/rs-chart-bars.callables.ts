import { onCall } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';

import { fetchDailyBarsRange, PartnerBar } from './webhooks/symbol-fetch';
import { isValidPrice } from './common/market-data-types';

/**
 * Supported bar intervals for Savant / RS chart OHLC requests.
 * Keep in sync with frontend BarsInterval in src/app/core/models/partner.types.ts
 */
export enum BarsInterval {
  DAILY = 'DAILY',
  WEEKLY = 'WEEKLY',
  MONTHLY = 'MONTHLY',
}

/** Public DTO for OHLCV bars exposed to the FE.
 * The caller must provide an explicit [from,to] calendar window; any
 * yearsBack-style sugar is resolved on the caller side.
 */
export interface GetPairDailyBarsRequest {
  symbol: string;
  interval?: BarsInterval;
  from: string; // YYYY-MM-DD
  to: string;   // YYYY-MM-DD
  adjusted?: boolean;
}

export interface PartnerDailyBarDTO {
  /** Canonical trading day (YYYY-MM-DD, UTC). */
  date: string;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
  volume?: number;
  /** Issues detected while normalizing this bar (e.g., missing/invalid OHLC). */
  issues?: string[];
}

export interface GetPairDailyBarsResponse {
  bars: PartnerDailyBarDTO[];
}

export function normalizePartnerDailyBar(b: PartnerBar): PartnerDailyBarDTO {
  const date = String((b as any)?.d || '').trim();
  const open = Number((b as any)?.o);
  const high = Number((b as any)?.h);
  const low = Number((b as any)?.l);
  // A placeholder `c` carrying a real `ac` rescues the close; a sub-penny
  // value is never emitted — the FE would draw a candle at ~0 (#1965).
  const rawClose = Number((b as any)?.c);
  const close = isValidPrice(rawClose) ? rawClose : Number((b as any)?.ac);
  const volume = Number((b as any)?.v);

  const issues: string[] = [];
  if (!date) issues.push('missing_date');
  if (!isValidPrice(open)) issues.push('open_invalid');
  if (!isValidPrice(high)) issues.push('high_invalid');
  if (!isValidPrice(low)) issues.push('low_invalid');
  if (!isValidPrice(close)) issues.push('close_invalid');
  if (!isValidPrice(rawClose) && isValidPrice(close)) issues.push('close_rescued_ac');

  const base: PartnerDailyBarDTO = { date };
  if (isValidPrice(open)) base.open = open;
  if (isValidPrice(high)) base.high = high;
  if (isValidPrice(low)) base.low = low;
  if (isValidPrice(close)) base.close = close;
  if (Number.isFinite(volume) && volume > 0) base.volume = volume;
  if (issues.length) base.issues = issues;
  return base;
}

/**
 * getPairDailyBars — Fetch normalized daily OHLCV bars for a symbol via SavantAPI.
 *
 * This wraps partnerTimeSeriesV2 behind a callable and returns a stable DTO for FE
 * consumption. Bars with incomplete or invalid OHLC are included with `issues[]`
 * so the FE can treat them as gaps rather than fabricating candles.
 *
 * Note: Weekends and market holidays simply have no bars in the upstream
 * time series; they are not considered "missing" and are not flagged.
 */
export const getPairDailyBars = onCall(
  { region: 'us-central1', cors: true },
  async (req): Promise<GetPairDailyBarsResponse> => {
    const { symbol, interval, from, to, adjusted } = (req.data || {}) as GetPairDailyBarsRequest;
    const sym = String(symbol || '').trim().toUpperCase();

    if (!sym) {
      return { bars: [] };
    }

    try {
      const bars = await fetchDailyBarsRange(sym, {
        interval: interval ?? 'DAILY',
        from,
        to,
        adjusted,
      });

      const dto: PartnerDailyBarDTO[] = (Array.isArray(bars) ? bars : []).map((b: PartnerBar) => normalizePartnerDailyBar(b));

      logger.info('getPairDailyBars', { symbol: sym, count: dto.length });
      return { bars: dto };
    } catch (e: any) {
      logger.error('getPairDailyBars_error', { 
        symbol: sym, 
        message: e?.message,
        stack: e?.stack,
        error: e 
      });
      return { bars: [] };
    }
  },
);
