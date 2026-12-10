/**
 * getSpreadTimeSeriesBatch — the FE-facing HTTPS callable for SA's
 * partnerSpreadTimeSeriesBatch endpoint (#1852 Thread #1853, task #1887).
 * Thin passthrough over the #1887 proxy caller: validate → invalid-argument
 * before any partner call (non-empty array, ≤200 ceiling, per-member shape
 * incl. named spreadType and ≥2 shaped legs — shape-level only, SA's
 * per-item results carry real rejections), forward the request verbatim,
 * return SA's response verbatim. Deps-injected handler follows the
 * iv-metrics.callables convention so the seam is testable without fetch
 * mocks; chunking stays frontend (one invocation per ≤200 batch).
 */
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';

import { callPartnerSpreadTimeSeriesBatch } from './spread-proxy';
import { PartnerHttpError, partnerHttpErrorToCallableCode } from './partner-infrastructure';
import { invalid, mapPartnerError, TICKER_RE } from './partner-callable-shared';
import { ST_ALLOWED_ORIGINS } from './st-cloud-function/cors';
import { SpreadType } from '@spread/contracts';
import { OptionType } from '@options/common';
import type { SpreadBatchRequest, SpreadBatchResponse } from '@spread/contracts';

// ── Deps ──────────────────────────────────────────────────────────────────

export interface SpreadCallablesDeps {
  callSpreadBatch(params: SpreadBatchRequest): Promise<SpreadBatchResponse>;
}

function spreadProdDeps(): SpreadCallablesDeps {
  return { callSpreadBatch: callPartnerSpreadTimeSeriesBatch };
}

// ── Validation ────────────────────────────────────────────────────────────

/** SA rejects batches over 200 — refuse here so a bad chunk can't reach SA. */
const MAX_SPREADS_PER_BATCH = 200;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const OPTION_TYPES: readonly string[] = [OptionType.CALL, OptionType.PUT];
const DIRECTIONS = new Set(['long', 'short']);

function assertLegShape(leg: unknown, i: number, j: number): void {
  if (typeof leg !== 'object' || leg === null || Array.isArray(leg)) {
    throw invalid(`spreads[${i}].legs[${j}] must be an object`);
  }
  const l = leg as Record<string, unknown>;
  if (typeof l.optionType !== 'string' || !OPTION_TYPES.includes(l.optionType)) {
    throw invalid(`spreads[${i}].legs[${j}].optionType must be call|put`);
  }
  if (typeof l.strike !== 'number' || !Number.isFinite(l.strike)) {
    throw invalid(`spreads[${i}].legs[${j}].strike must be a number`);
  }
  if (typeof l.expiration !== 'string' || !DATE_RE.test(l.expiration)) {
    throw invalid(`spreads[${i}].legs[${j}].expiration must be YYYY-MM-DD`);
  }
  if (typeof l.direction !== 'string' || !DIRECTIONS.has(l.direction)) {
    throw invalid(`spreads[${i}].legs[${j}].direction must be long|short`);
  }
}

function assertSpreadShape(s: unknown, i: number): void {
  if (typeof s !== 'object' || s === null || Array.isArray(s)) {
    throw invalid(`spreads[${i}] must be an object`);
  }
  const d = s as Record<string, unknown>;
  if (typeof d.spreadType !== 'string'
    || !Object.values(SpreadType).includes(d.spreadType as SpreadType)
    || d.spreadType === SpreadType.CUSTOM) {
    throw invalid(`spreads[${i}].spreadType must be one of the four named shapes`);
  }
  if (typeof d.symbol !== 'string') throw invalid(`spreads[${i}].symbol must be a string`);
  const symbol = d.symbol.trim().toUpperCase();
  if (!TICKER_RE.test(symbol)) throw invalid(`spreads[${i}].symbol '${d.symbol}' is not a ticker shape`);
  if (!Array.isArray(d.legs) || d.legs.length < 2) {
    throw invalid(`spreads[${i}].legs must be an array of at least 2 legs`);
  }
  d.legs.forEach((leg, j) => assertLegShape(leg, i, j));
}

// ── Handler ───────────────────────────────────────────────────────────────

export async function handleGetSpreadTimeSeriesBatch(
  request: { data: unknown },
  deps: SpreadCallablesDeps,
): Promise<SpreadBatchResponse> {
  const data = (request.data ?? {}) as Record<string, unknown>;
  if (typeof data !== 'object' || Array.isArray(data)) {
    throw invalid('request data must be an object');
  }
  if (!Array.isArray(data.spreads) || data.spreads.length === 0) {
    throw invalid('spreads must be a non-empty array');
  }
  if (data.spreads.length > MAX_SPREADS_PER_BATCH) {
    throw invalid(`spreads exceeds the ${MAX_SPREADS_PER_BATCH}-per-batch ceiling`);
  }
  data.spreads.forEach(assertSpreadShape);
  if (data.startDate !== undefined
    && (typeof data.startDate !== 'string' || !DATE_RE.test(data.startDate))) {
    throw invalid('startDate must be YYYY-MM-DD');
  }
  if (data.endDate !== undefined
    && (typeof data.endDate !== 'string' || !DATE_RE.test(data.endDate))) {
    throw invalid('endDate must be YYYY-MM-DD');
  }

  const req = data as unknown as SpreadBatchRequest;
  logger.info('getSpreadTimeSeriesBatch', { spreads: req.spreads.length });
  try {
    const out = await deps.callSpreadBatch(req);
    logger.info('getSpreadTimeSeriesBatch_response', {
      total: out.total, succeeded: out.succeeded, failed: out.failed,
    });
    return out;
  } catch (e) {
    // Surface the upstream status as a real callable code with the
    // status + partnerCode suffix (options-contract.callables catalog
    // pattern) so the FE can distinguish BAD_REQUEST / upstream 4xx-5xx
    // from a generic failure.
    if (e instanceof PartnerHttpError) {
      const code = partnerHttpErrorToCallableCode(e);
      const suffix = e.partnerCode ? ` code=${e.partnerCode}` : '';
      throw new HttpsError(code, `partner ${e.status}${suffix}: ${e.message}`);
    }
    mapPartnerError(e, 'getSpreadTimeSeriesBatch');
  }
}

// ── Callable ──────────────────────────────────────────────────────────────

export const getSpreadTimeSeriesBatch = onCall(
  { region: 'us-central1', cors: ST_ALLOWED_ORIGINS },
  (request) =>
    handleGetSpreadTimeSeriesBatch(request, spreadProdDeps()).catch((e) =>
      mapPartnerError(e, 'getSpreadTimeSeriesBatch')),
);
