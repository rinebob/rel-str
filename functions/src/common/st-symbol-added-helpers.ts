/**
 * Shared helpers for the partner-symbol-added Pub/Sub consumer.
 *
 * Kept pure and Firebase-agnostic so they can be unit tested without
 * initializing cloud function handlers.
 */

import { StSymbolSource } from './st-collections';

export interface SymbolAddedPayloadV1 {
  version: 'v1';
  symbols: string[];
  addedAtUTC: string;
  /** 'ready' = onboarding complete; 'failed' = async semantic reject
   *  (#1839 — SA widened the union in the as-built contract: a well-formed
   *  but nonexistent/unsupported/ambiguous ticker gets endpoint 202 then
   *  fails here). */
  status: 'ready' | 'failed';
  availableIntervals: string[];
  /** SA's failure enum verbatim (SYMBOL_NOT_FOUND | UNSUPPORTED_TYPE |
   *  AMBIGUOUS_MATCH | BACKFILL_FAILED) — present on 'failed' only. */
  failureReason?: string;
  /** Optional source hint from the partner; normalized to a canonical enum value. */
  source?: string;
}

/**
 * Coerce an incoming source string into one of the canonical enum values.
 * Unknown/legacy/empty values fall back to MANUAL_ADD.
 */
export function normalizeSource(payloadSource: string | undefined): StSymbolSource {
  if (payloadSource === StSymbolSource.PARTNER_UNIVERSE) {
    return StSymbolSource.PARTNER_UNIVERSE;
  }
  if (payloadSource === StSymbolSource.MANUAL_ADD) {
    return StSymbolSource.MANUAL_ADD;
  }
  return StSymbolSource.MANUAL_ADD;
}

/**
 * Decode the base64 JSON payload carried by a Pub/Sub message and validate it.
 */
export function decodeSymbolAddedMessage(message: {
  data?: string;
  attributes?: Record<string, string>;
}): { body: SymbolAddedPayloadV1 | null; attributes: Record<string, string>; reason?: string } {
  if (!message.data) {
    throw new Error('Missing message data');
  }
  const jsonString = Buffer.from(message.data, 'base64').toString('utf8');
  const raw = JSON.parse(jsonString);
  const { body, reason } = validateSymbolAddedPayload(raw);
  return { body, reason, attributes: message.attributes || {} };
}

/**
 * Validate that the parsed payload matches the expected V1 shape.
 * Returns null for unsupported-but-ackable payloads (wrong version/status,
 * malformed symbols, etc.) so Pub/Sub does not retry them.
 */
export function validateSymbolAddedPayload(
  raw: unknown,
): { body: SymbolAddedPayloadV1 | null; reason?: string } {
  const body = raw as Partial<SymbolAddedPayloadV1>;
  if (body?.version !== 'v1') {
    return { body: null, reason: `unsupported version: ${body?.version}` };
  }
  if (body.status !== 'ready' && body.status !== 'failed') {
    return { body: null, reason: `unsupported status: ${body.status}` };
  }
  if (!Array.isArray(body.symbols) || body.symbols.some((s) => typeof s !== 'string' || s.length === 0)) {
    return { body: null, reason: 'malformed symbols' };
  }
  if (typeof body.addedAtUTC !== 'string' || body.addedAtUTC.length === 0) {
    return { body: null, reason: 'missing or malformed addedAtUTC' };
  }
  // availableIntervals is contractually non-empty on 'ready' and empty on
  // 'failed' — tolerate an absent field on failure (the consumer never
  // reads it there) but require the array on ready.
  if (body.status === 'ready' && !Array.isArray(body.availableIntervals)) {
    return { body: null, reason: 'malformed availableIntervals' };
  }
  return {
    body: {
      version: 'v1',
      symbols: body.symbols,
      addedAtUTC: body.addedAtUTC,
      status: body.status,
      availableIntervals: Array.isArray(body.availableIntervals) ? body.availableIntervals : [],
      failureReason: typeof body.failureReason === 'string' ? body.failureReason : undefined,
      source: typeof body.source === 'string' ? body.source : undefined,
    },
  };
}
