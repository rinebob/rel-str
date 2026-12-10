/**
 * POST handler delegating to SA's partnerSpreadTimeSeriesBatch endpoint.
 * Follows the same pattern as options-contract-proxy.ts.
 */

import { PARTNER_AUDIENCE, CALLER_SA, PartnerHttpError, generateIdTokenWithEmail, fetchWithRetry } from './partner-infrastructure';
import { PartnerEndpointPath } from './types/partner';
import type { SpreadBatchRequest, SpreadBatchResponse } from '@spread/contracts';

const PARTNER_SPREAD_BATCH_URL =
  process.env.PARTNER_SPREAD_TIME_SERIES_BATCH_URL ||
  `${PARTNER_AUDIENCE.replace(/\/$/, '')}/${PartnerEndpointPath.SPREAD_TIME_SERIES_BATCH}`;

const PARTNER_SPREAD_BATCH_AUDIENCE =
  process.env.PARTNER_SPREAD_TIME_SERIES_BATCH_AUDIENCE || PARTNER_SPREAD_BATCH_URL;

export async function callPartnerSpreadTimeSeriesBatch(
  req: SpreadBatchRequest,
): Promise<SpreadBatchResponse> {
  console.log('[spread-proxy] callPartnerSpreadTimeSeriesBatch — spreads:', req.spreads?.length);
  const idToken = await generateIdTokenWithEmail(PARTNER_SPREAD_BATCH_AUDIENCE, CALLER_SA);
  const headers = {
    Authorization: `Bearer ${idToken}`,
    'Content-Type': 'application/json',
  };
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(req)) {
    if (value != null) cleaned[key] = value;
  }
  const body = JSON.stringify(cleaned);
  console.log('[spread-proxy] POST to:', PARTNER_SPREAD_BATCH_URL, 'body length:', body.length);
  const resp = await fetchWithRetry(PARTNER_SPREAD_BATCH_URL, headers, { method: 'POST', body });

  console.log('[spread-proxy] response status:', resp.status, resp.ok);

  if (!resp.ok) {
    const errorText = await resp.text();
    console.error('[spread-proxy] error response:', errorText);
    throw new PartnerHttpError(errorText, resp.status);
  }
  const json = await resp.json() as SpreadBatchResponse;
  console.log('[spread-proxy] success — succeeded:', json.succeeded, 'failed:', json.failed);
  return json;
}
