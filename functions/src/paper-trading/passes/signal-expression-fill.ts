/**
 * @topic #553 — Paper Trading Infra
 * @thread #1829 — Signal Option Expressions (task #1844)
 *
 * signal-expression-fill — per-ticket fill for staged `pap_*` tickets
 * carrying `terms.expressionLegs` (the frozen signal fan-out recipe,
 * #1843). Two resolution branches keyed on `terms.signalDate` vs the
 * caller's `marketDate`:
 *
 *  - Historical (`signalDate < marketDate`): each leg resolves via the
 *    SA pick-doc cell — `partnerOptionsDeltaPicksV1(symbol, type,
 *    |Δ|×100, dte, year)` sharded on signalDate's year — then
 *    `days[signalDate]` → contract + mark + underlyingClose. An explicit
 *    `no_chain`/`no_match` miss is TERMINAL (`unfillable`); an absent
 *    day-entry leaves the ticket staged (SA publishes overnight — the
 *    next pass retries).
 *  - Live (`signalDate == marketDate`): `selectContractAtCoordinate` per
 *    leg over RH `callTool` chains/instruments/quotes. A selection miss
 *    keeps retry semantics (staged, `no_contract` stamped).
 *
 * Mint is all-or-nothing: every leg resolves or nothing is written.
 * Sizing is `floor(terms.dollarAmount / (netDebit × 100))` contracts —
 * qty 0 (or a non-positive debit) → `unfillable` `oversize`. The trade
 * mints under `{SYM}-{YYMMDD}-sig-{VARIANT}-{NN}` on signalDate (no
 * contract segment — a multi-leg position has no single contract).
 * Historical mints then backfill `marks[d]` per trading day via the AV
 * EOD provider until the mark pass takes over.
 *
 * Consumed by the accept-time inline drain (#1846 wiring) and the
 * noon-PT expression-fill pass dispatch (#1845). Read-only on external
 * services — pick-doc/AV/MCP fetches only; no broker mutation calls.
 */

import {
  buildOccContractId,
  OptionQuoteSource,
  selectContractAtCoordinate,
} from '@options/common';
import type { OptionLeg } from '@options-replay/contracts';
import { isPickDocPick } from '@options-replay/contracts';
import { TradeSide } from '@common';
import type { PaperMark, PaperTrade } from '@paper-trading/contracts';
import { PaperTradeSource, SIGNAL_GOVERNING_VARIANT } from '@paper-trading/contracts';
import type {
  StOrderTicket,
  StTicketError,
  StTicketFillSummary,
  StTicketOriginType,
} from '@st/order-tickets';
import { stTradeId } from '@st/ids';
import type { HistoricalOptionContract } from '../../types/partner';
import {
  fetchAllOptionInstruments,
  fetchOptionExpirations,
  fetchOptionQuotes,
  parseNum,
  type RhInstrument,
} from '../engine/rh-mcp-shapes';
import type { EntryFillInput } from '../ledger';
import type { PickDocTransport } from '../../options-replay/pick-doc-client';
import { pickDocDeltaPct } from '../../options-replay/pick-doc-client';
import { calendarDaysBetween } from '../../common/pt-date-utils';
import type { AvEodOptionQuoteProvider } from '../engine/quote-providers/av-eod-option-quote-provider';
import type { StPositionGroupEmitter } from '../../position-groups/st-position-group-writer';
import { createLogger } from '../engine/logging';

const logger = createLogger('SignalExpressionFill');

/** Bound on per-leg instrument lookups — nearest-DTE expirations only. */
const MAX_EXPIRATIONS = 4;
/** Lost seq race retry — a second fill re-scans; beyond that it's a real error. */
const MINT_ATTEMPTS = 2;

// ── Deps ───────────────────────────────────────────────────────────────────

export interface SignalExpressionFillDeps {
  /** SA pick-doc shard fetch (`partnerOptionsDeltaPicksV1` transport) —
   *  historical branch only; absent → historical fills throw on contact. */
  pickDoc?: PickDocTransport;
  /** AV EOD option chains — mark backfill for historical mints. */
  avProvider?: Pick<AvEodOptionQuoteProvider, 'getEodChain'>;
  /** RH MCP read-only tool caller — live branch only. */
  callTool?: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  /** Minted fill — creates the trade doc (same seam the pass uses). */
  applyEntryFill(input: EntryFillInput): Promise<unknown>;
  /** Trades stamped with this ticket id — mint dedupe/heal. */
  listTradesByTicketId(ticketId: string): Promise<PaperTrade[]>;
  /** Trade doc ids under a canonical-id prefix — stTradeId seq scan. */
  listTradeDocIdsByPrefix(prefix: string): Promise<string[]>;
  /** Ticket re-read — the caller's snapshot may be stale; the state is
   *  re-checked before the ledger fill so a racing cancel wins. */
  getTicket(ticketId: string): Promise<StOrderTicket | null>;
  /** Non-terminal `lastError` stamp — stays staged for the next retry. */
  recordTicketError(
    ticketId: string,
    error: StTicketError,
    now: string,
  ): Promise<void>;
  /** staged → filled on the consumed ticket. */
  markTicketFilled(ticketId: string, fill: StTicketFillSummary, now: string): Promise<unknown>;
  /** staged → unfillable — terminal miss verdict (#1829). */
  markTicketUnfillable(ticketId: string, error: StTicketError, now: string): Promise<unknown>;
  /** Group membership join for minted trades. */
  groups?: Pick<StPositionGroupEmitter, 'addMembers'>;
  /** Trading days strictly after `fromExclusive` through `toInclusive` —
   *  the mark-backfill window for historical mints. Absent → no backfill. */
  listTradingDays?(fromExclusive: string, throughInclusive: string): Promise<string[]>;
  /** One doc update: `marks.{date}` on the minted trade. Absent → no backfill. */
  appendMark?(tradeId: string, date: string, mark: PaperMark, now: string): Promise<void>;
  now(): Date;
}

export interface SignalExpressionFillSummary {
  filled: number;
  skipped: number;
  unfillable: number;
  errors: { id: string; error: string }[];
}

// ── Driver ─────────────────────────────────────────────────────────────────

/** Fill each staged signal-expression ticket — sequential (volumes are
 *  small: ≤2 per accept, plus whatever the pass backstop drains). Per-ticket
 *  failures land in `errors` without aborting the rest of the batch. */
export async function fillSignalExpressionTickets(
  tickets: StOrderTicket[],
  marketDate: string,
  deps: SignalExpressionFillDeps,
): Promise<SignalExpressionFillSummary> {
  const summary: SignalExpressionFillSummary = {
    filled: 0,
    skipped: 0,
    unfillable: 0,
    errors: [],
  };
  for (const ticket of tickets) {
    try {
      summary[await fillTicket(marketDate, ticket, deps)]++;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      summary.errors.push({ id: ticket.id, error: message });
      logger.warn(`${ticket.id}: fill failed — ${message}`);
    }
  }
  return summary;
}

/** Id-shaped variant for the accept-time drain (#1846): the backfill seam
 *  hands over ticket ids, not docs — re-read each via `getTicket` (fail-
 *  soft: a missing ticket is skipped silently, never an error) and drain
 *  the live set through the same driver the pass uses. */
export async function fillSignalExpressionTicketsByIds(
  ticketIds: string[],
  marketDate: string,
  deps: SignalExpressionFillDeps,
): Promise<SignalExpressionFillSummary> {
  const tickets = (
    await Promise.all(ticketIds.map((id) => deps.getTicket(id)))
  ).filter((t): t is StOrderTicket => t != null);
  return fillSignalExpressionTickets(tickets, marketDate, deps);
}

type FillOutcome = 'filled' | 'skipped' | 'unfillable';

// ── Leg resolution ─────────────────────────────────────────────────────────

/** A leg resolved to a concrete contract + entry mark. */
interface ResolvedLeg {
  leg: OptionLeg;
  contractID: string;
  strike: number;
  expiration: string;
  /** Per-share entry mark. */
  mark: number;
}

type LegResolution =
  | { kind: 'resolved'; resolved: ResolvedLeg; underlyingClose?: number }
  | { kind: 'no_day_entry' } // pick doc lacks the signalDate row — retryable
  | { kind: 'miss'; status: 'no_chain' | 'no_match' } // terminal
  | { kind: 'no_contract' }; // live selection miss — retryable

/** Historical: the pick doc IS the chain — a `days[signalDate]` pick or
 *  explicit miss, no selection computation. */
async function resolveLegViaPickDoc(
  symbol: string,
  signalDate: string,
  leg: OptionLeg,
  pickDoc: PickDocTransport,
): Promise<LegResolution> {
  const shard = await pickDoc({
    symbol,
    type: leg.type,
    deltaPct: pickDocDeltaPct(leg.targetDelta),
    dte: leg.dte,
    // Legs share one signalDate ⇒ one year shard; a Dec-31 signal fetched
    // after Jan-1 must key the shard on the SIGNAL year, not today's.
    year: Number(signalDate.slice(0, 4)),
  });
  const day = shard.days[signalDate];
  if (day === undefined) return { kind: 'no_day_entry' };
  if (!isPickDocPick(day)) return { kind: 'miss', status: day.status };
  return {
    kind: 'resolved',
    resolved: {
      leg,
      contractID: day.contractId,
      strike: day.strike,
      expiration: day.expiration,
      mark: day.mark,
    },
    underlyingClose: day.underlyingClose,
  };
}

/** Live: nearest-DTE expirations → instruments → quotes → coordinate
 *  select — mirrors the pass's single-leg `selectContract`, keyed on the
 *  frozen `OptionLeg` instead of a `SignalExpressionTemplate`. The leg's
 *  `targetDelta` is already sign-conventioned (puts negative). */
async function resolveLegLive(
  marketDate: string,
  label: string,
  symbol: string,
  leg: OptionLeg,
  callTool: NonNullable<SignalExpressionFillDeps['callTool']>,
): Promise<LegResolution> {
  const rhType = leg.type === 'call' ? 'call' : 'put';
  const nearest = (await fetchOptionExpirations(callTool, symbol))
    .map((expiration) => ({ expiration, dte: calendarDaysBetween(marketDate, expiration) }))
    .filter((e) => e.dte > 0)
    .sort((a, b) => Math.abs(a.dte - leg.dte) - Math.abs(b.dte - leg.dte) || b.dte - a.dte)
    .slice(0, MAX_EXPIRATIONS);

  if (nearest.length === 0) {
    logger.info(`${label}: no usable expiration for ${symbol} on ${marketDate}`);
    return { kind: 'no_contract' };
  }

  const instrumentPages = await Promise.all(
    nearest.map(({ expiration }) =>
      fetchAllOptionInstruments(callTool, {
        chain_symbol: symbol,
        expiration_dates: expiration,
        type: rhType,
      }),
    ),
  );
  const instruments: RhInstrument[] = instrumentPages.flat();
  const quotes = await fetchOptionQuotes(
    callTool,
    instruments.map((i) => i.id).filter((id): id is string => !!id),
  );

  const candidates: HistoricalOptionContract[] = [];
  for (const inst of instruments) {
    const strike = parseNum(inst.strike_price);
    const q = inst.id ? quotes.get(inst.id) : undefined;
    if (!inst.expiration_date || strike === undefined || !q) continue;
    candidates.push({
      contractID: buildOccContractId(symbol, inst.expiration_date, leg.type, strike),
      symbol,
      expiration: inst.expiration_date,
      strike: String(strike),
      type: leg.type,
      mark: q.mark === undefined ? undefined : String(q.mark),
      delta: q.delta === undefined ? undefined : String(q.delta),
    });
  }

  const selected = selectContractAtCoordinate(marketDate, candidates, {
    type: leg.type,
    targetDelta: leg.targetDelta,
    dte: leg.dte,
  });
  if (!selected) {
    logger.info(`${label}: no selectable contract (${candidates.length} candidates)`);
    return { kind: 'no_contract' };
  }
  if (selected.mark === undefined) {
    logger.info(`${label}: selected ${selected.contractId} has no mark — cannot price the fill`);
    return { kind: 'no_contract' };
  }
  return {
    kind: 'resolved',
    resolved: {
      leg,
      contractID: selected.contractId,
      strike: selected.strike,
      expiration: selected.expiration,
      mark: selected.mark,
    },
  };
}

// ── Per-ticket fill ────────────────────────────────────────────────────────

async function fillTicket(
  marketDate: string,
  ticket: StOrderTicket,
  deps: SignalExpressionFillDeps,
): Promise<FillOutcome> {
  const nowIso = deps.now().toISOString();

  // Dedupe — the ticket is consumable exactly once. A minted trade already
  // carrying our ticketId means the mint committed but markFilled/group-join
  // failed last run: heal the ticket, never mint a sibling.
  const heal = async (trade?: PaperTrade): Promise<FillOutcome> => {
    const entry = trade?.fills.find((f) => f.role === 'entry');
    if (trade && !entry) {
      logger.warn(`${ticket.id}: heal deferred — ${trade.id} has no entry fill`);
      await deps.recordTicketError(
        ticket.id,
        { category: 'no_entry_fill', message: `covering trade ${trade.id} has no entry fill` },
        nowIso,
      );
      return 'skipped';
    }
    // Group membership is an idempotent union — replay it so a minted
    // trade whose addMembers failed still lands in the group.
    const groupId = trade?.positionGroupId ?? ticket.origin.positionGroupId;
    if (trade && groupId && deps.groups) {
      const joined = await deps.groups.addMembers(groupId, { tradeIds: [trade.id] }, nowIso);
      if (!joined) {
        logger.warn(`${ticket.id}: heal deferred — group join failed for ${groupId}`);
        await deps.recordTicketError(
          ticket.id,
          { category: 'group_join', message: `addMembers to ${groupId} failed for minted trade ${trade.id}` },
          nowIso,
        );
        return 'skipped';
      }
    }
    await deps.markTicketFilled(
      ticket.id,
      {
        averagePrice: entry?.price ?? 0,
        filledQty: entry?.quantity ?? 0,
        filledAt: nowIso,
      },
      nowIso,
    );
    return 'filled';
  };
  const stamped = await deps.listTradesByTicketId(ticket.id);
  if (stamped.length > 0) return heal(stamped[0]);

  if (!ticket.userId) {
    throw new Error(`staged ticket ${ticket.id} is missing userId`);
  }
  const terms = ticket.terms;
  const legs = terms?.expressionLegs ?? [];
  const signalDate = terms?.signalDate;
  const dollarAmount = terms?.dollarAmount;
  if (
    legs.length === 0 ||
    !signalDate ||
    dollarAmount === undefined ||
    !Number.isFinite(dollarAmount) ||
    dollarAmount <= 0 ||
    signalDate > marketDate
  ) {
    logger.warn(`${ticket.id}: staged ticket lacks a resolvable expression recipe`);
    await deps.recordTicketError(
      ticket.id,
      { category: 'invalid_terms', message: 'staged ticket lacks expressionLegs/signalDate/positive dollarAmount (or signalDate is in the future)' },
      nowIso,
    );
    return 'skipped';
  }

  // Cancel race — the caller's ticket list is a snapshot; a cancel
  // committing after the read must be honored before any provider work
  // or ledger write. A non-staged state owns the outcome — skip.
  const current = await deps.getTicket(ticket.id);
  if (!current || current.state !== 'staged') {
    logger.info(
      `${ticket.id}: ticket state is ${current?.state ?? 'missing'} — fill skipped (cancel/state wins)`,
    );
    return 'skipped';
  }

  const symbol = terms.symbol.toUpperCase();
  const historical = signalDate < marketDate;
  // signalDate == marketDate → live. (A same-day ticket past close still
  // takes the live path — a selection miss leaves it staged, and next
  // day's pass re-routes it to the pick-doc branch automatically.)

  // Resolve every leg first — all-or-nothing: a terminal miss on any leg
  // kills the ticket; a retryable miss leaves it staged for the next pass.
  const resolved: ResolvedLeg[] = [];
  let underlyingClose: number | undefined;
  for (const leg of legs) {
    const res = historical
      ? await resolveLegViaPickDoc(
        symbol,
        signalDate,
        leg,
        requireDep(deps.pickDoc, 'pickDoc', ticket.id),
      )
      : await resolveLegLive(
        marketDate,
        ticket.id,
        symbol,
        leg,
        requireDep(deps.callTool, 'callTool', ticket.id),
      );
    if (res.kind !== 'resolved') {
      if (res.kind === 'miss') {
        await deps.markTicketUnfillable(
          ticket.id,
          { category: res.status, message: `pick doc: leg ${leg.type} ${leg.targetDelta}Δ/${leg.dte}dte → ${res.status} on ${signalDate}` },
          nowIso,
        );
        return 'unfillable';
      }
      await deps.recordTicketError(
        ticket.id,
        res.kind === 'no_day_entry'
          ? { category: 'no_day_entry', message: `pick doc has no ${signalDate} row — retry next pass` }
          : { category: 'no_contract', message: `no contract selectable at ${leg.type} ${leg.targetDelta}Δ/${leg.dte}dte` },
        nowIso,
      );
      return 'skipped';
    }
    resolved.push(res.resolved);
    // Legs share the signal day — every leg's pick carries the same close.
    underlyingClose ??= res.underlyingClose;
  }

  // Sizing — debit structures only: Σ signed per-share marks × 100/contract.
  const netDebit = resolved.reduce(
    (sum, r) => sum + (r.leg.side === TradeSide.SHORT ? -r.mark : r.mark),
    0,
  );
  // Float-sum guard: a debit landing exactly on a qty boundary ($2.50 →
  // 1000/250 = 4) can round 1e-15 low and floor a contract short —
  // nudge inside the floor, never across a real fraction.
  const quantity = Math.floor(dollarAmount / (netDebit * 100) + 1e-9);
  if (!(netDebit > 0) || quantity < 1) {
    await deps.markTicketUnfillable(
      ticket.id,
      { category: 'oversize', message: `netDebit ${netDebit.toFixed(2)} × 100 exceeds dollarAmount ${dollarAmount}` },
      nowIso,
    );
    return 'unfillable';
  }

  const fillSummary: StTicketFillSummary = {
    averagePrice: netDebit,
    filledQty: quantity,
    filledAt: nowIso,
  };
  const mintLegs = resolved.map((r) => ({
    kind: 'option' as const,
    contractID: r.contractID,
    type: r.leg.type,
    strike: r.strike,
    expiration: r.expiration,
    side: r.leg.side,
    quantity,
    multiplier: 100,
    entryMark: r.mark,
    lastMark: r.mark,
  }));
  const expr = terms.expression ?? terms.expressionVariantId;
  if (!expr) {
    throw new Error(`staged ticket ${ticket.id} has neither terms.expression nor expressionVariantId`);
  }
  const mintSignalId = ticket.signalContext?.signalId ?? ticket.origin.signalId;
  // Signal-date mint — the trade id groups under the signal's YYMMDD like
  // the equity trade + group doc; no contract segment (multi-leg).
  const idDate = new Date(`${signalDate}T12:00:00Z`);
  const idPrefix = stTradeId(symbol, idDate, ticket.origin.type, expr, undefined, undefined, 1)
    .replace(/-\d+$/, '-');

  for (let attempt = 0; attempt < MINT_ATTEMPTS; attempt++) {
    // Dedupe re-check inside the loop — provider calls take seconds, so a
    // concurrent fill may have minted THIS ticket since our snapshot.
    const stampedNow = await deps.listTradesByTicketId(ticket.id);
    if (stampedNow.length > 0) return heal(stampedNow[0]);
    const existingIds = await deps.listTradeDocIdsByPrefix(idPrefix);
    let seq = 1;
    for (const id of existingIds) {
      const m = /-(\d+)$/.exec(id);
      if (m) seq = Math.max(seq, parseInt(m[1], 10) + 1);
    }
    const tradeId = stTradeId(symbol, idDate, ticket.origin.type, expr, undefined, undefined, seq);
    try {
      await deps.applyEntryFill({
        userId: ticket.userId,
        tradeId,
        order: { side: TradeSide.LONG, type: 'MARKET', quantity },
        legs: mintLegs,
        fill: {
          fillId: `entry-${tradeId}`,
          role: 'entry',
          // The historical branch prices at the signal date — that IS the
          // entry date for a backfilled position.
          date: historical ? signalDate : marketDate,
          price: netDebit,
          quantity,
          quoteSource: historical ? OptionQuoteSource.AV_EOD : OptionQuoteSource.RH_MCP,
        },
        // Pick-doc day entries carry the signalDate underlying close —
        // the ledger seeds marks[signalDate] from it.
        underlyingClose,
        dims: {
          source: SOURCE_BY_ORIGIN[ticket.origin.type],
          symbol,
          expression: expr,
          governingVariant: SIGNAL_GOVERNING_VARIANT,
          ...(ticket.origin.positionGroupId
            ? { positionGroupId: ticket.origin.positionGroupId }
            : {}),
          ...(mintSignalId ? { signalId: mintSignalId } : {}),
          ticket: {
            ...(mintSignalId ? { signalId: mintSignalId } : {}),
            refId: ticket.refId,
            acceptedAt: ticket.createdAt,
            ticketId: ticket.id,
          },
        },
        tradeOverrides: { lastMarkedAt: nowIso },
        now: nowIso,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (/already exists/i.test(message)) {
        const raced = await deps.listTradesByTicketId(ticket.id);
        if (raced.length > 0) return heal(raced[0]);
        if (attempt + 1 < MINT_ATTEMPTS) continue;
      }
      throw err;
    }

    // Post-mint dedupe — a winner committing between our in-loop check and
    // our write leaves a stamped sibling; surface it loudly.
    const stampedPost = await deps.listTradesByTicketId(ticket.id);
    const sibling = stampedPost.find((t) => t.id !== tradeId);
    if (sibling) {
      logger.error(
        `${ticket.id}: duplicate mint — ${tradeId} is a sibling of ${sibling.id}; manual cleanup required`,
      );
    }

    // Committed — join the group, then close out the ticket. A failed
    // join leaves the ticket staged so the next pass's heal replays it.
    if (ticket.origin.positionGroupId && deps.groups) {
      const joined = await deps.groups.addMembers(
        ticket.origin.positionGroupId,
        { tradeIds: [tradeId] },
        nowIso,
      );
      if (!joined) {
        logger.warn(
          `${ticket.id}: minted ${tradeId} but group join failed — leaving staged for next pass`,
        );
        await deps.recordTicketError(
          ticket.id,
          { category: 'group_join', message: `addMembers to ${ticket.origin.positionGroupId} failed after minting ${tradeId}` },
          nowIso,
        );
        return 'skipped';
      }
    }

    // Mark backfill (historical mints only) — the ledger seeded
    // marks[signalDate]; fill forward one mark per trading day until the
    // mark pass takes over at marketDate. Best-effort per day.
    const { listTradingDays, appendMark, avProvider } = deps;
    if (historical && listTradingDays && appendMark && avProvider) {
      await backfillMarks(
        tradeId, symbol, signalDate, marketDate, resolved,
        { listTradingDays, appendMark, avProvider },
        nowIso,
      );
    }

    await deps.markTicketFilled(ticket.id, fillSummary, nowIso);
    return 'filled';
  }
  throw new Error(`${ticket.id}: mint attempts exhausted`);
}

function requireDep<T>(dep: T | undefined, name: string, ticketId: string): NonNullable<T> {
  if (dep === undefined) {
    throw new Error(`signal-expression-fill: dep '${name}' required by ticket ${ticketId}`);
  }
  return dep as NonNullable<T>;
}

// ── Mark backfill ──────────────────────────────────────────────────────────

/** Per trading day after signalDate: fetch each contract's EOD chain row,
 *  sum signed leg marks into the position mark, append. A missing contract
 *  row skips that day — a data hole, not a failure. */
async function backfillMarks(
  tradeId: string,
  symbol: string,
  signalDate: string,
  marketDate: string,
  resolved: ResolvedLeg[],
  deps: Required<
    Pick<SignalExpressionFillDeps, 'listTradingDays' | 'appendMark' | 'avProvider'>
  >,
  nowIso: string,
): Promise<void> {
  const days = await deps.listTradingDays(signalDate, marketDate);
  for (const day of days) {
    try {
      const chain = await deps.avProvider.getEodChain(symbol, day);
      const byId = new Map(
        chain
          .filter((c): c is HistoricalOptionContract & { contractID: string } => !!c.contractID)
          .map((c) => [c.contractID.trim().toUpperCase(), c]),
      );
      let mark = 0;
      let complete = true;
      for (const r of resolved) {
        const row = byId.get(r.contractID.toUpperCase());
        const legMark = row?.mark === undefined ? undefined : parseNum(row.mark);
        if (legMark === undefined) {
          complete = false;
          break;
        }
        mark += r.leg.side === TradeSide.SHORT ? -legMark : legMark;
      }
      if (!complete) {
        logger.info(`${tradeId}: mark backfill skipped ${day} — a leg row is absent`);
        continue;
      }
      await deps.appendMark(tradeId, day, { mark }, nowIso);
    } catch (err) {
      logger.warn(
        `${tradeId}: mark backfill ${day} failed — ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}

/** Canonical origin type → paper-trade source (same map as the pass). */
const SOURCE_BY_ORIGIN: Record<StTicketOriginType, PaperTradeSource> = {
  signal: PaperTradeSource.SIGNAL,
  program: PaperTradeSource.STRATEGY,
  manual: PaperTradeSource.MANUAL,
  management: PaperTradeSource.MANUAL,
};
