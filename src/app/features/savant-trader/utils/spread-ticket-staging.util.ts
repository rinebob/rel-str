/**
 * Spread ticket staging (Topic #942 / task #2032) — pure builder for
 * two-leg vertical debit spreads. Mirrors the single-leg builders:
 * card-seeded staging carries signalContext/decisionIds verbatim
 * (PRD US-9), manual staging is provenance-free (source MANUAL).
 *
 * The ticket's legs are always ordered [long, short] — leg-in execution
 * fires legs[0] first, then legs[1] once the long fill lands. `legIn`
 * mints at 'pending' so the executor's state machine has a persisted
 * home from the first write.
 */
import {
  InstrumentType,
  OptionOrderTicket,
  OrderSource,
  OrderTicketStatus,
} from '../services/order-ticket.types';
import type { SignalOccurrenceLike } from './computed-occurrences';
import { buildStOccurrenceDecisionId } from '../services/firestore-helpers';
import { buildTicketId } from './signal-order-staging.util';
import { OCC_SYMBOL_PATTERN } from './option-ticket-staging.util';
import { normalizeUnderlyingSymbol } from './manual-ticket-staging.util';
import {
  OptionLegDraft,
  longLeg,
  shortLeg,
  spreadKind,
  spreadStructureErrors,
} from './spread-leg.util';

/** Builder context — the staging lane supplies account/now/ref-id; card
 *  provenance (runId + the card's occurrences) is present only when
 *  staged from a signal card. */
export interface SpreadTicketContext {
  accountNumber: string;
  now: Date;
  buildRefId: () => string;
  /** The viewed run id — present means signal-card staging. */
  runId?: string;
  /** The card's FULL occurrence set — decisionIds land on the ticket
   *  with the same semantics as buildOptionSignalTicket. */
  signals?: SignalOccurrenceLike[];
}

/**
 * Build the STAGED two-leg spread ticket, or null when the drafts
 * aren't a stageable shape (structure errors, unresolved contracts,
 * or a contract id that can't live in the Firestore doc path). The
 * store's `stageable` gate means a null here is a programming error —
 * the pane calls this only on a clean draft list.
 */
export function buildSpreadTicket(
  symbol: string,
  legs: OptionLegDraft[],
  context: SpreadTicketContext,
): OptionOrderTicket | null {
  const sym = normalizeUnderlyingSymbol(symbol);
  if (!sym) return null;
  if (spreadStructureErrors(legs).length) return null;
  const kind = spreadKind(legs);
  const long = longLeg(legs);
  const short = shortLeg(legs);
  if (!kind || !long || !short) return null;

  // Both OCC ids land in the Firestore doc id — enforce the same
  // charset the single-leg builders do (a '/' would corrupt the path).
  const longOcc = String(long.contract?.occSymbol ?? '').toUpperCase();
  const shortOcc = String(short.contract?.occSymbol ?? '').toUpperCase();
  if (
    !OCC_SYMBOL_PATTERN.test(longOcc) ||
    !OCC_SYMBOL_PATTERN.test(shortOcc) ||
    !long.contract?.optionId ||
    !short.contract?.optionId
  ) {
    return null;
  }

  const { accountNumber, now, buildRefId, runId, signals } = context;
  // Card staging with no occurrences mirrors the signal builder's
  // null-on-empty — a rejected card can't mint provenance.
  if (runId && !signals?.length) return null;
  const onCard = Boolean(runId);
  // Card provenance — computed only on the card path (runId ⇒ signals
  // is non-empty, guarded above); manual tickets carry neither field.
  let sourceRef: OptionOrderTicket['sourceRef'];
  let signalContext: OptionOrderTicket['signalContext'];
  if (runId) {
    const decisionIds = (signals ?? []).map((s) =>
      buildStOccurrenceDecisionId(runId, s.symbol, s.timeframe, s.signalType),
    );
    const decisionId = decisionIds[0];
    const first = signals?.[0];
    if (decisionId) sourceRef = { type: 'occurrence_decision', id: decisionId };
    if (first && decisionId) {
      signalContext = {
        signalType: first.signalType,
        barDate: first.barDate,
        timeframe: first.timeframe,
        direction: first.direction,
        decisionId,
        decisionIds,
        ...(first.closePrice != null ? { signalPrice: first.closePrice } : {}),
      };
    }
  }

  return {
    // OPT-SPR-{CDS|PDS}-{longOcc}-{shortOcc} — readable, unique per
    // {kind, contract pair} within the PT-minute id resolution, and
    // can't collide with signal (OPT-LONG/SHORT-…) or manual single-leg
    // (OPT-MAN-…) ids. Same-pair same-minute re-stage maps to the same
    // id — the reopen path, same as the single-leg builders.
    id: buildTicketId(
      sym,
      `OPT-SPR-${kind.toUpperCase()}-${longOcc}-${shortOcc}`,
      now,
    ),
    refId: buildRefId(),
    source: onCard ? OrderSource.SIGNAL_PIPELINE : OrderSource.MANUAL,
    ...(sourceRef ? { sourceRef } : {}),
    status: OrderTicketStatus.STAGED,
    accountNumber,
    // Debit spreads are net debits — the leg sides carry the real
    // direction (RH derives it from the legs; the wire never sends a
    // top-level direction).
    side: 'buy',
    orderType: 'limit',
    timeInForce: 'gfd',
    marketHours: 'regular_hours',
    instrumentType: InstrumentType.OPTION,
    symbol: sym,
    legs: [
      {
        side: 'buy',
        symbol: longOcc,
        optionId: long.contract!.optionId,
        positionEffect: 'open',
      },
      {
        side: 'sell',
        symbol: shortOcc,
        optionId: short.contract!.optionId,
        positionEffect: 'open',
      },
    ],
    quantity: '1', // spreads — the ticket form edits before submit
    legIn: { phase: 'pending', legs: { long: {} }, attempts: 0 },
    ...(signalContext ? { signalContext } : {}),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}
