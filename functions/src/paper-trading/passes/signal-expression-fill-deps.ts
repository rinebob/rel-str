/**
 * @topic #553 — Paper Trading Infra
 * @thread #1829 — Signal Option Expressions (task #1846)
 *
 * signal-expression-fill-deps — the single prod assembly of
 * `SignalExpressionFillDeps`, shared by every drain call site:
 *
 *  - `expressionFillPassTimer` (noon-PT pass, #1845) — passes `callTool`
 *    so same-day tickets resolve live over RH chains.
 *  - `generatePaperSignalTrades` accept drain (#1846) — calls with NO
 *    `callTool`: accept stays pick-doc + AV only (IMPL decision —
 *    historical-only inline fill; same-day live fills own the noon
 *    pass's MCP session). A live ticket landing here hits `requireDep`
 *    and stays staged — exactly the intended fallback.
 *
 * The providers + writers are constructed inside: callers pass nothing
 * but the optional MCP caller. Both sites keep their own ledger capture
 * via `ledgerDepsWithCapture(db)` — same seam family the pass uses.
 */

import { db } from '../../firebase-admin-init';
import { StOrderTicketWriter } from '../../order-tickets/st-order-ticket-writer';
import { StPositionGroupWriter } from '../../position-groups/st-position-group-writer';
import { partnerPickDocTransport } from '../../options-replay/pick-doc-client';
import { getCachedBarsFromSymbolData } from '../../st-cloud-function/data-loader';
import { applyEntryFill } from '../ledger';
import { appendMark, listTrades, listTradeDocIdsByPrefix } from '../repository';
import { ledgerDepsWithCapture } from '../screenshot-lifecycle';
import { AvEodOptionQuoteProvider } from '../engine/quote-providers/av-eod-option-quote-provider';
import type { SignalExpressionFillDeps } from './signal-expression-fill';

/** Prod `SignalExpressionFillDeps` — pass `callTool` only where a live
 *  RH MCP session exists (noon pass); omit for pick-doc-only sites
 *  (accept drain). */
export function signalExpressionFillProdDeps(
  callTool?: SignalExpressionFillDeps['callTool'],
): SignalExpressionFillDeps {
  const tickets = new StOrderTicketWriter();
  return {
    pickDoc: partnerPickDocTransport,
    avProvider: new AvEodOptionQuoteProvider(),
    ...(callTool ? { callTool } : {}),
    applyEntryFill: (input) => applyEntryFill(input, ledgerDepsWithCapture(db)),
    listTradesByTicketId: (ticketId) => listTrades(db, { ticketId }),
    listTradeDocIdsByPrefix: (prefix) => listTradeDocIdsByPrefix(db, prefix),
    getTicket: (ticketId) => tickets.get(ticketId),
    recordTicketError: (ticketId, error, now) => tickets.noteError(ticketId, error, now),
    markTicketFilled: (ticketId, fill, now) => tickets.markFilled(ticketId, fill, now),
    markTicketUnfillable: (ticketId, error, now) => tickets.markUnfillable(ticketId, error, now),
    groups: new StPositionGroupWriter(),
    // Trading-day calendar for the mark backfill — SPY bars, the same
    // SDS-corpus enumeration the equity forward-walk uses.
    listTradingDays: async (fromExclusive, throughInclusive) =>
      (await getCachedBarsFromSymbolData('SPY', throughInclusive)).dailyBars
        .map((b) => b.d)
        .filter((d) => d > fromExclusive && d <= throughInclusive),
    appendMark: (tradeId, date, mark, now) => appendMark(db, tradeId, date, mark, now),
    now: () => new Date(),
  };
}
