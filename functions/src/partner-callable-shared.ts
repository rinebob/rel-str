/**
 * Shared preamble for partner-backed onCall handlers — ticker validation
 * and PartnerHttpError → HttpsError mapping. Extracted after a third
 * verbatim copy appeared across iv-metrics.callables.ts and
 * tracked-symbols.callables.ts (#1778 review); signal-review-callables.ts
 * and options-replay/start.ts carry their own legacy copies.
 */
import { HttpsError } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';

import { PartnerHttpError, partnerHttpErrorToCallableCode } from './partner-infrastructure';

/** Ticker shape — rejects coercion accidents (`['AAPL']` → 'AAPL',
 *  `{}` → '[OBJECT OBJECT]', `false` → 'FALSE') before they burn an
 *  upstream call (signal-review-callables.ts precedent). */
export const TICKER_RE = /^[A-Z0-9.\-]{1,12}$/;

export function invalid(message: string): HttpsError {
  return new HttpsError('invalid-argument', message);
}

/** Map a thrown partner-layer error to the callable error surface:
 *  HttpsError passes through, PartnerHttpError maps to its callable code,
 *  anything else becomes `internal`. Always throws. */
export function mapPartnerError(e: unknown, fn: string): never {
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
