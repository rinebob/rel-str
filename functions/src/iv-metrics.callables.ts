/**
 * getIvMetrics / getIvRank — the FE-facing HTTPS callables for SA's IV
 * endpoint family (#1737 Thread #1738, task #1749). Thin wrappers over
 * the #1748 proxy callers: validate → invalid-argument before any partner
 * call, forward normalized params, return SA's response verbatim (absent
 * keys stay absent), and map PartnerHttpError to callable codes via
 * partnerHttpErrorToCallableCode (OPTIONS_NOT_ENABLED → failed-precondition).
 * Deps-injected handlers follow the paper-trading callables convention so
 * the handler seam is testable without fetch mocks.
 */
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';

import { callPartnerIvMetrics, callPartnerIvRank, RANK_SORT_FIELDS, RANK_DIRECTIONS } from './iv-metrics-proxy';
import { PartnerHttpError, partnerHttpErrorToCallableCode } from './partner-infrastructure';
import { ST_ALLOWED_ORIGINS } from './st-cloud-function/cors';
import { IV_RANK_WINDOWS } from '@iv-metrics/contracts';
import type {
  IvMetricField,
  IvMetricsRequest,
  IvMetricsResponse,
  IvRankDirection,
  IvRankRequest,
  IvRankResponse,
} from '@iv-metrics/contracts';

// ── Deps ──────────────────────────────────────────────────────────────────

export interface IvMetricsCallablesDeps {
  callIvMetrics(params: IvMetricsRequest): Promise<IvMetricsResponse>;
  callIvRank(params: IvRankRequest): Promise<IvRankResponse>;
}

function ivMetricsProdDeps(): IvMetricsCallablesDeps {
  return { callIvMetrics: callPartnerIvMetrics, callIvRank: callPartnerIvRank };
}

// ── Validation ────────────────────────────────────────────────────────────

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_SPAN_MS = 10 * 366 * 24 * 60 * 60 * 1000;
/** Ticker shape — rejects coercion accidents (`['AAPL']` → 'AAPL',
 *  `{}` → '[OBJECT OBJECT]', `false` → 'FALSE') before they burn an
 *  upstream call (signal-review-callables.ts precedent). */
const TICKER_RE = /^[A-Z0-9.\-]{1,12}$/;

/** Wire-shape check for the `metrics` whitelist — unknown members reject
 *  here rather than round-tripping to SA's 400. Derived from the contract
 *  windows so a window edit can't drift. */
const IV_METRIC_FIELDS: readonly string[] = [
  'iv30', 'iv30Method', 'iv30Contracts',
  ...IV_RANK_WINDOWS.flatMap((w) => [`ivRank${w}`, `ivPct${w}`, `ivN${w}`]),
];

function invalid(message: string): HttpsError {
  return new HttpsError('invalid-argument', message);
}

/** Shape-valid but impossible dates: NaN poisons every comparison, and V8
 *  rolls '2026-02-30' over to ~Mar 2 — round-trip to catch both (proxy parity). */
function isRealDate(iso: string): boolean {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === iso;
}

function mapPartnerError(e: unknown, fn: string): never {
  if (e instanceof HttpsError) throw e;
  logger.error(`${fn}_error`, {
    message: e instanceof Error ? e.message : String(e),
    stack: e instanceof Error ? e.stack : undefined,
    ...(e instanceof PartnerHttpError
      ? { status: e.status, partnerCode: e.partnerCode ?? null }
      : {}),
  });
  if (e instanceof PartnerHttpError) {
    throw new HttpsError(partnerHttpErrorToCallableCode(e), e.message);
  }
  throw new HttpsError('internal', e instanceof Error ? e.message : String(e));
}

// ── Handlers ──────────────────────────────────────────────────────────────

export async function handleGetIvMetrics(
  request: { data: unknown },
  deps: IvMetricsCallablesDeps,
): Promise<IvMetricsResponse> {
  const data = (request.data ?? {}) as Record<string, unknown>;
  if (typeof data !== 'object' || Array.isArray(data)) {
    throw invalid('request data must be an object');
  }
  if (typeof data.symbol !== 'string') throw invalid('symbol must be a string');
  const symbol = data.symbol.trim().toUpperCase();
  if (!symbol) throw invalid('symbol is required');
  if (!TICKER_RE.test(symbol)) throw invalid(`symbol '${symbol}' is not a ticker shape`);

  const from = typeof data.from === 'string' ? data.from : '';
  const to = typeof data.to === 'string' ? data.to : '';
  if (!DATE_RE.test(from) || !DATE_RE.test(to)) {
    throw invalid('from/to must be YYYY-MM-DD');
  }
  if (!isRealDate(from) || !isRealDate(to)) {
    throw invalid('from/to must be real calendar dates');
  }
  const fromMs = Date.parse(from);
  const toMs = Date.parse(to);
  if (fromMs > toMs) throw invalid('from exceeds to');
  if (toMs - fromMs > MAX_SPAN_MS) throw invalid('from/to span exceeds 10 years');

  let metrics: IvMetricField[] | undefined;
  if (data.metrics !== undefined) {
    if (!Array.isArray(data.metrics)
      || !data.metrics.every((m): m is IvMetricField =>
        typeof m === 'string' && IV_METRIC_FIELDS.includes(m))) {
      throw invalid(`metrics must be members of ${IV_METRIC_FIELDS.join('|')}`);
    }
    metrics = data.metrics;
  }

  logger.info('getIvMetrics', { symbol, from, to, metrics: metrics ?? null });
  try {
    return await deps.callIvMetrics({ symbol, from, to, metrics });
  } catch (e) {
    mapPartnerError(e, 'getIvMetrics');
  }
}

export async function handleGetIvRank(
  request: { data: unknown },
  deps: IvMetricsCallablesDeps,
): Promise<IvRankResponse> {
  const data = (request.data ?? {}) as Record<string, unknown>;
  if (typeof data !== 'object' || Array.isArray(data)) {
    throw invalid('request data must be an object');
  }

  if (data.sort !== undefined
    && (typeof data.sort !== 'string' || !RANK_SORT_FIELDS.includes(data.sort))) {
    throw invalid(`sort must be one of ${RANK_SORT_FIELDS.join('|')}`);
  }
  if (data.dir !== undefined
    && (typeof data.dir !== 'string' || !RANK_DIRECTIONS.includes(data.dir))) {
    throw invalid("dir must be 'asc' or 'desc'");
  }
  if (data.minN !== undefined
    && (typeof data.minN !== 'number' || !Number.isInteger(data.minN) || data.minN < 0)) {
    throw invalid('minN must be a non-negative integer');
  }

  const params: IvRankRequest = {};
  if (data.sort !== undefined) params.sort = data.sort as IvRankRequest['sort'];
  if (data.dir !== undefined) params.dir = data.dir as IvRankDirection;
  if (data.minN !== undefined) params.minN = data.minN;

  logger.info('getIvRank', {
    sort: params.sort ?? null,
    dir: params.dir ?? null,
    minN: params.minN ?? null,
  });
  try {
    return await deps.callIvRank(params);
  } catch (e) {
    mapPartnerError(e, 'getIvRank');
  }
}

// ── Callables ─────────────────────────────────────────────────────────────

export const getIvMetrics = onCall(
  { region: 'us-central1', cors: ST_ALLOWED_ORIGINS },
  (request) =>
    handleGetIvMetrics(request, ivMetricsProdDeps()).catch((e) =>
      mapPartnerError(e, 'getIvMetrics')),
);

export const getIvRank = onCall(
  { region: 'us-central1', cors: ST_ALLOWED_ORIGINS },
  (request) =>
    handleGetIvRank(request, ivMetricsProdDeps()).catch((e) =>
      mapPartnerError(e, 'getIvRank')),
);
