/**
 * promoteToTracked — the FE-facing HTTPS callable for ST-initiated "add to
 * tracked" (#465 Thread #1345, task #1778). Flow: auth → validate → dedupe
 * against st-symbols/{SYM} (already-tracked / fresh-pending short-circuit
 * with no SA call) → write the durable pending record → call the SA
 * partnerAddTrackedSymbolV2 endpoint → return a synchronous status. A
 * synchronous SA reject flips the doc to `rejected`; a transport failure
 * propagates as a mapped callable code and leaves the doc `pending` — the
 * pending lease (PENDING_TTL_MS) lets a subsequent promote re-fire SA once
 * the marker goes stale, so no failure path strands the symbol. Deps-
 * injected handler follows the iv-metrics.callables.ts convention so the
 * seam is testable without fetch or Firestore.
 */
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import * as logger from 'firebase-functions/logger';
import { FieldValue } from 'firebase-admin/firestore';

import { db } from './firebase-admin-init';
import {
  callPartnerAddTrackedSymbol,
  type PartnerAddTrackedSymbolResult,
} from './tracked-symbols-proxy';
import { ST_ALLOWED_ORIGINS } from './st-cloud-function/cors';
import {
  ST_SYMBOLS_ROOT,
  StSymbolSource,
  type StSymbol,
  type StSymbolPatch,
} from './common/st-collections';
import { invalid, mapPartnerError, TICKER_RE } from './partner-callable-shared';

// Re-exported — spec + verify scripts import the patch type from this module.
export type { StSymbolPatch };

// ── Deps ──────────────────────────────────────────────────────────────────

export interface PromoteToTrackedDeps {
  readSymbol(symbol: string): Promise<StSymbol | undefined>;
  /** Merge-write onto st-symbols/{symbol} — existing fields not in the patch are preserved. */
  writeSymbol(symbol: string, patch: StSymbolPatch): Promise<void>;
  callAddTrackedSymbol(symbol: string): Promise<PartnerAddTrackedSymbolResult>;
}

/** Build deps against real Firestore with an injectable SA caller —
 *  verification scripts use this to run the true doc read/merge path while
 *  stubbing only the upstream transport. */
export function buildPromoteDeps(
  callAddTrackedSymbol: PromoteToTrackedDeps['callAddTrackedSymbol'],
): PromoteToTrackedDeps {
  const symbols = db.collection(ST_SYMBOLS_ROOT);
  return {
    readSymbol: async (symbol) => {
      const snap = await symbols.doc(symbol).get();
      return snap.exists ? (snap.data() as StSymbol) : undefined;
    },
    writeSymbol: async (symbol, patch) => {
      await symbols.doc(symbol).set(patch, { merge: true });
    },
    callAddTrackedSymbol,
  };
}

function promoteToTrackedProdDeps(): PromoteToTrackedDeps {
  return buildPromoteDeps(callPartnerAddTrackedSymbol);
}

// ── Contract ──────────────────────────────────────────────────────────────

export type PromoteToTrackedStatus =
  'accepted' | 'already-pending' | 'already-tracked' | 'rejected';

export interface PromoteToTrackedResponse {
  status: PromoteToTrackedStatus;
  reason?: string;
}

/** Pending-dedupe lease: SA's expected add→publish turnaround is ~1–2 min.
 *  A pending marker younger than this dedupes to `already-pending`; a stale
 *  one falls through to a fresh pending write + SA re-fire (the SA re-add is
 *  idempotent per the contract request, so re-firing while a publish is in
 *  flight is a harmless no-op). Without the lease, every failure path —
 *  transport error, cold-start kill, SA 4xx, accept-then-no-publish —
 *  strands the symbol at `pending` with no recovery short of manual
 *  Firestore surgery. */
const PENDING_TTL_MS = 15 * 60 * 1000;

// ── Handler ───────────────────────────────────────────────────────────────

export async function handlePromoteToTracked(
  request: { data: unknown; auth?: { uid?: string } | null },
  deps: PromoteToTrackedDeps,
): Promise<PromoteToTrackedResponse> {
  // Auth guard (#1437) — a public-invoker callable must reject anonymous
  // calls before any validation or deps; every effect of the call is
  // billed work (a prod st-symbols write + an upstream SA call).
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'unauthenticated');

  const data = (request.data ?? {}) as Record<string, unknown>;
  if (typeof data !== 'object' || Array.isArray(data)) {
    throw invalid('request data must be an object');
  }
  if (typeof data.symbol !== 'string') throw invalid('symbol must be a string');
  const symbol = data.symbol.trim().toUpperCase();
  if (!symbol) throw invalid('symbol is required');
  if (!TICKER_RE.test(symbol)) throw invalid(`symbol '${symbol}' is not a ticker shape`);

  const existing = await deps.readSymbol(symbol);
  if (existing?.enabled === true) return { status: 'already-tracked' };
  // Non-transactional read-then-write — a simultaneous double-call can both
  // pass the pending check; SA-side idempotency absorbs the residual race
  // (IMPL accepted risk).
  if (existing?.promotion?.status === 'pending'
    && Date.now() - Date.parse(existing.promotion.requestedAt) < PENDING_TTL_MS) {
    return { status: 'already-pending' };
  }

  const requestedAt = new Date().toISOString();
  // Pending record written BEFORE the SA call — durable dedupe/audit seam;
  // the symbol-added consumer merges enabled:true + promotion.status:
  // 'enrolled' over it on publish. rejectReason is deleted so a
  // rejected→retry doc doesn't carry a stale reason into its new pending.
  // `enabled` is written only on CREATE (#1787): for an existing doc the
  // merge omits it, so a consumer enable landing between the dedupe read
  // and this write survives instead of regressing to enabled:false (a
  // clobber the 15-min lease can't repair). A pending marker over an
  // enabled doc is harmless — the enrolled stamp applies on the next
  // publish and the marker still dedupes.
  await deps.writeSymbol(symbol, {
    symbol,
    ...(existing == null ? { enabled: false } : {}),
    createdAt: existing?.createdAt ?? requestedAt,
    source: StSymbolSource.MANUAL_ADD,
    promotion: {
      requestedAt,
      status: 'pending',
      rejectReason: FieldValue.delete(),
    },
  });

  logger.info('promoteToTracked', { symbol });
  let result: PartnerAddTrackedSymbolResult;
  try {
    result = await deps.callAddTrackedSymbol(symbol);
  } catch (e) {
    mapPartnerError(e, 'promoteToTracked');
  }

  if (result.status === 'rejected') {
    await deps.writeSymbol(symbol, {
      promotion: { requestedAt, status: 'rejected', rejectReason: result.reason },
    });
    logger.info('promoteToTracked_rejected', { symbol, reason: result.reason ?? null });
    return { status: 'rejected', reason: result.reason };
  }
  logger.info('promoteToTracked_accepted', { symbol });
  return { status: 'accepted' };
}

// ── Callable ──────────────────────────────────────────────────────────────

export const promoteToTracked = onCall(
  { region: 'us-central1', cors: ST_ALLOWED_ORIGINS, invoker: 'public' },
  (request) =>
    handlePromoteToTracked(request, promoteToTrackedProdDeps()).catch((e) =>
      mapPartnerError(e, 'promoteToTracked')),
);
