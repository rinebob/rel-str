/**
 * POST caller for SA's `partnerAddTrackedSymbolV2` endpoint — enrolls
 * one symbol in SA's tracked universe (the same list partnerListTrackedSymbolsV2
 * enumerates) and routes it through SA's normal onboarding →
 * `partner-symbol-added` publish (#465 Thread #1345, task #1778; as-built
 * contract in av-proxy-api/docs/partner/add-tracked-symbol-endpoint.md —
 * shipped as V2, reconciled in #1839).
 * Follows iv-metrics-proxy.ts conventions: OIDC token via
 * generateIdTokenWithEmail, fetchWithRetry transport, PartnerHttpError on
 * non-2xx. The response is normalized into a thin result union — contract
 * drift on SA's side is a one-file edit here.
 */

import * as logger from 'firebase-functions/logger';
import {
  PartnerEndpointPath,
  type PartnerAddTrackedSymbolRequest,
  type PartnerAddTrackedSymbolResponse,
} from './types/partner';
import {
  PARTNER_AUDIENCE,
  CALLER_SA,
  PartnerHttpError,
  extractPartnerCode,
  generateIdTokenWithEmail,
  fetchWithRetry,
} from './partner-infrastructure';
import { StSymbolSource } from './common/st-collections';

// NB: aud defaults to the function URL, but SA's audience checks are
// non-uniform (iv-metrics-proxy.ts NB). If --live returns 403 'audience
// mismatch', point PARTNER_ADD_TRACKED_SYMBOL_AUDIENCE at the base host —
// no deploy needed. Set both env vars together: overriding only *_URL also
// silently changes the aud.
const PARTNER_ADD_TRACKED_SYMBOL_URL =
  process.env.PARTNER_ADD_TRACKED_SYMBOL_URL ||
  `${PARTNER_AUDIENCE.replace(/\/$/, '')}/${PartnerEndpointPath.ADD_TRACKED_SYMBOL}`;

const PARTNER_ADD_TRACKED_SYMBOL_AUDIENCE =
  process.env.PARTNER_ADD_TRACKED_SYMBOL_AUDIENCE || PARTNER_ADD_TRACKED_SYMBOL_URL;

/** Normalized outcome of the SA add call — synchronous accept/reject per the
 *  feature-request contract. */
export type PartnerAddTrackedSymbolResult =
  | { status: 'accepted' }
  | { status: 'rejected'; reason?: string };

/**
 * Call Savant Partner Add Tracked Symbol — POST {symbol, source}. Fail-
 * closed normalization: only an explicit accept (`status:'accepted'` or
 * `ok:true`) maps to accepted — every other 2xx shape (including an
 * unparseable-by-contract body) maps to rejected, because a misreported
 * accept silently strands the symbol while a misreported reject still
 * self-heals if a real enrollment publishes. Non-2xx throws
 * PartnerHttpError (mapped by the callable layer). Retried by
 * fetchWithRetry on 429/5xx — relies on the add being idempotent
 * upstream (requested in the SA contract; a duplicate add must no-op).
 */
export async function callPartnerAddTrackedSymbol(
  symbol: string,
): Promise<PartnerAddTrackedSymbolResult> {
  const endpoint = PartnerEndpointPath.ADD_TRACKED_SYMBOL;
  const sym = String(symbol || '').trim().toUpperCase();
  if (!sym) {
    throw new PartnerHttpError(`${endpoint} BAD_REQUEST: symbol is required`, 400, 'BAD_REQUEST');
  }

  const audience = PARTNER_ADD_TRACKED_SYMBOL_AUDIENCE;
  const idToken = await generateIdTokenWithEmail(audience, CALLER_SA);
  const url = PARTNER_ADD_TRACKED_SYMBOL_URL;
  const payload: PartnerAddTrackedSymbolRequest = { symbol: sym, source: StSymbolSource.MANUAL_ADD };
  const body = JSON.stringify(payload);

  logger.info('partnerAddTrackedSymbol_request', { symbol: sym, url, audience });

  const resp = await fetchWithRetry(
    url,
    { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
    { method: 'POST', body },
  );
  const text = await resp.text();

  if (!resp.ok) {
    logger.error('partnerAddTrackedSymbol_upstream_error', {
      symbol: sym,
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

  let parsed: PartnerAddTrackedSymbolResponse;
  try {
    parsed = JSON.parse(text) as PartnerAddTrackedSymbolResponse;
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    logger.error('partnerAddTrackedSymbol_parse_error', {
      symbol: sym,
      message,
      snippet: text.slice(0, 500),
    });
    throw e;
  }

  if (parsed.status === 'accepted' || parsed.ok === true) {
    // SA's 2xx statuses (ACCEPTED / ALREADY_TRACKED / REACTIVATED) all fold
    // to 'accepted' — the upstream status is logged for fidelity (#1839).
    logger.info('partnerAddTrackedSymbol_accepted', {
      symbol: sym,
      upstreamStatus: parsed.status ?? null,
      body: parsed,
    });
    return { status: 'accepted' };
  }
  logger.warn('partnerAddTrackedSymbol_unrecognized_2xx', { symbol: sym, body: parsed });
  return {
    status: 'rejected',
    reason: parsed.reason ?? `unrecognized response: ${text.slice(0, 200)}`,
  };
}
