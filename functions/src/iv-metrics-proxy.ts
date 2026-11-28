/**
 * GET callers for SA's IV endpoint family — partnerIvMetricsV2 (per-symbol
 * daily iv30 series) and partnerIvRankV2 (cross-symbol latest-rank screener).
 * Follows the options-contract-proxy.ts / spread-proxy.ts convention: OIDC
 * token via generateIdTokenWithEmail, fetchWithRetry transport, verbatim
 * response passthrough — absent keys stay absent (a synthesized 0 would read
 * as a real zero rank).
 */

import * as logger from "firebase-functions/logger";
import { PartnerEndpointPath } from './types/partner';
import type {
  IvMetricsRequest,
  IvMetricsResponse,
  IvRankRequest,
  IvRankResponse,
} from '@iv-metrics/contracts';
import { IV_RANK_WINDOWS } from '@iv-metrics/contracts';
import {
  PARTNER_AUDIENCE,
  CALLER_SA,
  PartnerHttpError,
  extractPartnerCode,
  generateIdTokenWithEmail,
  fetchWithRetry,
} from './partner-infrastructure';

// NB: aud defaults to the function URL (SA's per-function audience entries),
// but SA's audience checks are non-uniform — partnerContractAvailabilityV1
// required the BASE host (options-contract-proxy.ts NB, verified 403
// 2026-10-31). If --live returns 403 'audience mismatch', point the
// {ENDPOINT}_AUDIENCE env var at the base host — no deploy needed. Set both
// env vars together: overriding only *_URL also silently changes the aud.
const PARTNER_IV_METRICS_URL =
  process.env.PARTNER_IV_METRICS_URL ||
  `${PARTNER_AUDIENCE.replace(/\/$/, '')}/${PartnerEndpointPath.IV_METRICS_V2}`;

const PARTNER_IV_METRICS_AUDIENCE =
  process.env.PARTNER_IV_METRICS_AUDIENCE || PARTNER_IV_METRICS_URL;

const PARTNER_IV_RANK_URL =
  process.env.PARTNER_IV_RANK_URL ||
  `${PARTNER_AUDIENCE.replace(/\/$/, '')}/${PartnerEndpointPath.IV_RANK_V2}`;

const PARTNER_IV_RANK_AUDIENCE =
  process.env.PARTNER_IV_RANK_AUDIENCE || PARTNER_IV_RANK_URL;

/** Throw the SA 400 shape locally for request validation failures. */
function badRequest(endpoint: string, message: string): PartnerHttpError {
  return new PartnerHttpError(`${endpoint} BAD_REQUEST: ${message}`, 400, 'BAD_REQUEST');
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** SA serves at most a ~10-year window per request — larger spans are rejected upstream. */
const MAX_SPAN_MS = 10 * 366 * 24 * 60 * 60 * 1000;

// Derived from the contract windows so a future window edit can't drift —
// SA accepts ivRank/ivPct/ivN sorts (iv-rank-discovery; anything else → 400).
export const RANK_SORT_FIELDS: readonly string[] = IV_RANK_WINDOWS.flatMap((w) => [
  `ivRank${w}`, `ivPct${w}`, `ivN${w}`,
]);
export const RANK_DIRECTIONS: readonly string[] = ['asc', 'desc'];

/**
 * Call Savant Partner IV Metrics V2 — daily iv30 series for one symbol over
 * [from, to], with an optional metric whitelist. Thin pass-through: SA's
 * response body is returned verbatim; all refine logic is consumer-side.
 */
export async function callPartnerIvMetrics(
  params: IvMetricsRequest,
): Promise<IvMetricsResponse> {
  const endpoint = PartnerEndpointPath.IV_METRICS_V2;
  const symbol = String(params.symbol || '').trim().toUpperCase();
  if (!symbol) throw badRequest(endpoint, 'symbol is required');
  if (!DATE_RE.test(params.from) || !DATE_RE.test(params.to)) {
    throw badRequest(endpoint, 'from/to must be YYYY-MM-DD');
  }
  const fromMs = Date.parse(params.from);
  const toMs = Date.parse(params.to);
  // Shape-valid but impossible dates: NaN poisons every comparison below,
  // and V8 rolls '2026-02-30' over to ~Mar 2 — round-trip to catch both.
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)
    || new Date(fromMs).toISOString().slice(0, 10) !== params.from
    || new Date(toMs).toISOString().slice(0, 10) !== params.to) {
    throw badRequest(endpoint, 'from/to must be real calendar dates');
  }
  if (fromMs > toMs) throw badRequest(endpoint, 'from exceeds to');
  if (toMs - fromMs > MAX_SPAN_MS) {
    throw badRequest(endpoint, 'from/to span exceeds 10 years');
  }

  const audience = PARTNER_IV_METRICS_AUDIENCE;
  const idToken = await generateIdTokenWithEmail(audience, CALLER_SA);

  const search = new URLSearchParams();
  search.set('symbol', symbol);
  search.set('from', params.from);
  search.set('to', params.to);
  // An empty whitelist forwards nothing — same as omitting `metrics`
  // (SA returns all fields); unknown names pass through to SA's 400.
  if (Array.isArray(params.metrics) && params.metrics.length > 0) {
    search.set('metrics', params.metrics.join(','));
  }
  const url = `${PARTNER_IV_METRICS_URL}?${search.toString()}`;

  logger.info('partnerIvMetricsV2_request', {
    symbol,
    from: params.from,
    to: params.to,
    metrics: params.metrics ?? null,
    url,
    audience,
  });

  const resp = await fetchWithRetry(url, { Authorization: `Bearer ${idToken}` });
  const text = await resp.text();

  if (!resp.ok) {
    logger.error('partnerIvMetricsV2_upstream_error', {
      symbol,
      status: resp.status,
      url,
      audience,
      callerSa: CALLER_SA,
      snippet: text.slice(0, 500),
    });
    throw new PartnerHttpError(
      `${endpoint} upstream ${resp.status}: ${text}`,
      resp.status,
      extractPartnerCode(text),
    );
  }

  try {
    return JSON.parse(text) as IvMetricsResponse;
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    logger.error('partnerIvMetricsV2_parse_error', {
      symbol,
      message,
      snippet: text.slice(0, 500),
    });
    throw e;
  }
}

/**
 * Call Savant Partner IV Rank V2 — the whole-table latest-IV-rank screener.
 * No required params: omitted sort/dir/minN are left to SA's defaults.
 */
export async function callPartnerIvRank(
  params: IvRankRequest = {},
): Promise<IvRankResponse> {
  const endpoint = PartnerEndpointPath.IV_RANK_V2;
  if (params.sort !== undefined && !RANK_SORT_FIELDS.includes(params.sort)) {
    throw badRequest(endpoint, `sort must be one of ${RANK_SORT_FIELDS.join('|')}`);
  }
  if (params.dir !== undefined && !RANK_DIRECTIONS.includes(params.dir)) {
    throw badRequest(endpoint, "dir must be 'asc' or 'desc'");
  }
  if (params.minN !== undefined
    && (!Number.isInteger(params.minN) || params.minN < 0)) {
    throw badRequest(endpoint, 'minN must be a non-negative integer');
  }

  const audience = PARTNER_IV_RANK_AUDIENCE;
  const idToken = await generateIdTokenWithEmail(audience, CALLER_SA);

  const search = new URLSearchParams();
  if (params.sort !== undefined) search.set('sort', params.sort);
  if (params.dir !== undefined) search.set('dir', params.dir);
  if (params.minN !== undefined) search.set('minN', String(params.minN));
  const qs = search.toString();
  const url = qs ? `${PARTNER_IV_RANK_URL}?${qs}` : PARTNER_IV_RANK_URL;

  logger.info('partnerIvRankV2_request', {
    sort: params.sort ?? null,
    dir: params.dir ?? null,
    minN: params.minN ?? null,
    url,
    audience,
  });

  const resp = await fetchWithRetry(url, { Authorization: `Bearer ${idToken}` });
  const text = await resp.text();

  if (!resp.ok) {
    logger.error('partnerIvRankV2_upstream_error', {
      status: resp.status,
      url,
      audience,
      callerSa: CALLER_SA,
      snippet: text.slice(0, 500),
    });
    throw new PartnerHttpError(
      `${endpoint} upstream ${resp.status}: ${text}`,
      resp.status,
      extractPartnerCode(text),
    );
  }

  try {
    return JSON.parse(text) as IvRankResponse;
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    logger.error('partnerIvRankV2_parse_error', {
      message,
      snippet: text.slice(0, 500),
    });
    throw e;
  }
}
