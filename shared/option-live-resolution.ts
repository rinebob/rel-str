/**
 * @topic #942 — Options Trading Support
 * @thread #2020 — Option spread orders (task #2030)
 *
 * Live leg resolution — the fetch→select orchestration shared between the
 * FE order dialog and the BE paper-trading fill paths. Extracted from
 * `signal-expression-fill.ts`'s private `resolveLegLive` (#1844): each
 * caller injects its transport (`LiveOptionFetchers` — FE wraps the
 * RobinhoodMcpClientService, BE wraps `liveOptionFetchers(callTool)` in
 * rh-mcp-shapes), and the selection is `selectContractAtCoordinate` —
 * the SA-parity two-stage select in options-common.
 *
 * Row types are minimal wire subsets — `RhInstrument`/`RhResolvedQuote`
 * (BE) are structurally assignable supersets, so BE adapters are one
 * delegation line each. Quotes carry numbers (not wire strings): both
 * consumers want arithmetic — the BE fill needs `mark` for pricing, the
 * FE estimate needs bid/ask.
 */

import { calendarDaysBetween, parseNum } from './common';
import type { HistoricalOptionContract } from './options-contract-contracts';
import {
  buildOccContractId,
  selectContractAtCoordinate,
  OptionType,
  type SelectedContractAtCoordinate,
} from './options-common';
import type { OptionLeg } from './options-replay-contracts';

/** Bound on per-leg instrument lookups — nearest-DTE expirations only. */
const MAX_EXPIRATIONS = 4;

/** Minimal instrument row the orchestrator needs (superset-compatible
 *  with BE `RhInstrument`). */
export interface LiveInstrumentRow {
  /** RH option_id — the leg's ordering identity on the place path. */
  id?: string;
  expiration_date?: string;
  strike_price?: string;
}

/** Minimal quote row — numbers parsed upstream (superset-compatible
 *  with BE `RhResolvedQuote`). */
export interface LiveQuoteRow {
  mark?: number;
  delta?: number;
  bid?: number;
  ask?: number;
}

/** Transport the caller supplies — the only surface the orchestrator
 *  can't own. */
export interface LiveOptionFetchers {
  /** Expiration list for the underlying (BE: `get_option_chains`). */
  fetchExpirations(symbol: string): Promise<string[]>;
  /** Instruments for one expiration + type (BE: `get_option_instruments`,
   *  paginated to exhaustion by the adapter). */
  fetchInstruments(
    symbol: string,
    expiration: string,
    type: OptionType,
  ): Promise<LiveInstrumentRow[]>;
  /** Quotes keyed by instrument id (BE: `get_option_quotes`, batched). */
  fetchQuotes(instrumentIds: string[]): Promise<Map<string, LiveQuoteRow>>;
}

export type LiveLegResolution =
  | {
      kind: 'resolved';
      leg: OptionLeg;
      /** OCC contract id — canonical identity (marks, replay joins). */
      contractId: string;
      /** RH option_id — the order path's placement identity. Always
       *  present by construction: an instrument without `id` can't carry
       *  a quote, so it never becomes a candidate. */
      optionId: string;
      strike: number;
      expiration: string;
      mark?: number;
      delta?: number;
    }
  | { kind: 'no_contract'; reason: string };

/** One leg's fetched chain slice — candidates for the coordinate select
 *  plus each contract's placement identity. */
interface LiveLegChain {
  candidates: HistoricalOptionContract[];
  optionIdByContractId: Map<string, string>;
}

type LegChainResult = LiveLegChain | { kind: 'no_contract'; reason: string };

/** Build the coordinate-select candidates for one leg's {type, dte}
 *  coordinate: nearest-DTE expirations → instruments → quotes. Rows
 *  missing an instrument id, expiration, parseable strike, or a quote
 *  are dropped — mirrors the #1844 fill-pass exclusions. `no_contract`
 *  only when no usable expiration exists (the caller-level fetch miss). */
async function fetchLegChain(
  fetchers: LiveOptionFetchers,
  marketDate: string,
  symbol: string,
  leg: OptionLeg,
): Promise<LegChainResult> {
  const nearest = (await fetchers.fetchExpirations(symbol))
    .map((expiration) => ({
      expiration,
      dte: calendarDaysBetween(marketDate, expiration),
    }))
    .filter((e) => e.dte > 0)
    .sort(
      (a, b) =>
        Math.abs(a.dte - leg.dte) - Math.abs(b.dte - leg.dte) || b.dte - a.dte,
    )
    .slice(0, MAX_EXPIRATIONS);

  if (nearest.length === 0) {
    return {
      kind: 'no_contract',
      reason: `no usable expiration for ${symbol} on ${marketDate}`,
    };
  }

  const instruments = (
    await Promise.all(
      nearest.map(({ expiration }) =>
        fetchers.fetchInstruments(symbol, expiration, leg.type),
      ),
    )
  ).flat();
  const quotes = await fetchers.fetchQuotes(
    instruments.map((i) => i.id).filter((id): id is string => !!id),
  );

  const candidates: HistoricalOptionContract[] = [];
  const optionIdByContractId = new Map<string, string>();
  for (const inst of instruments) {
    const strike = parseNum(inst.strike_price);
    // An id-less instrument can't carry a quote — the exclusions fold
    // into one candidacy precondition.
    if (!inst.id || !inst.expiration_date || strike === undefined) continue;
    const q = quotes.get(inst.id);
    if (!q) continue;
    const contractId = buildOccContractId(
      symbol,
      inst.expiration_date,
      leg.type,
      strike,
    );
    optionIdByContractId.set(contractId, inst.id);
    candidates.push({
      contractID: contractId,
      symbol,
      expiration: inst.expiration_date,
      strike: String(strike),
      type: leg.type,
      mark: q.mark === undefined ? undefined : String(q.mark),
      delta: q.delta === undefined ? undefined : String(q.delta),
    });
  }
  return { candidates, optionIdByContractId };
}

/** Coordinate select over a fetched chain. `excludeContractIds` removes
 *  already-taken contracts (multi-leg dedup). `no_contract` = zero
 *  selectable candidates; mark availability is NOT a miss criterion —
 *  pricing is a downstream policy. */
function selectLiveLeg(
  chain: LiveLegChain,
  marketDate: string,
  leg: OptionLeg,
  excludeContractIds?: ReadonlySet<string>,
): LiveLegResolution {
  const pool = excludeContractIds
    ? chain.candidates.filter(
        (c) => !excludeContractIds.has(c.contractID ?? ''),
      )
    : chain.candidates;
  const selected: SelectedContractAtCoordinate | null =
    selectContractAtCoordinate(marketDate, pool, {
      type: leg.type,
      targetDelta: leg.targetDelta,
      dte: leg.dte,
    });
  if (!selected) {
    return {
      kind: 'no_contract',
      reason: `no selectable contract (${pool.length} candidates)`,
    };
  }
  return {
    kind: 'resolved',
    leg,
    contractId: selected.contractId,
    // Total by construction — see the candidacy precondition above.
    optionId: chain.optionIdByContractId.get(selected.contractId)!,
    strike: selected.strike,
    expiration: selected.expiration,
    mark: selected.mark,
    delta: selected.delta,
  };
}

/** Resolve one leg against the live chain: nearest-DTE expirations →
 *  instruments → quotes → `selectContractAtCoordinate`.
 *  `excludeContractIds` removes already-taken contracts (multi-leg
 *  dedup). `no_contract` covers every selection miss — no usable expiry,
 *  zero candidates, or the select returning null. */
export async function resolveOptionLegLive(
  fetchers: LiveOptionFetchers,
  marketDate: string,
  symbol: string,
  leg: OptionLeg,
  excludeContractIds?: ReadonlySet<string>,
): Promise<LiveLegResolution> {
  const chain = await fetchLegChain(fetchers, marketDate, symbol, leg);
  if ('kind' in chain) return chain;
  return selectLiveLeg(chain, marketDate, leg, excludeContractIds);
}

/** Resolve a leg list — sequential so a contract taken by an earlier leg
 *  is excluded from later legs' pools (`selectOptionSpread` semantics).
 *  The chain slice is fetched once per distinct `{type, dte}` coordinate —
 *  a vertical spread's legs share it and cost one fetch round.
 *  Per-leg outcomes — a `no_contract` never masks a resolved sibling. */
export async function resolveOptionLegsLive(
  fetchers: LiveOptionFetchers,
  marketDate: string,
  symbol: string,
  legs: OptionLeg[],
): Promise<LiveLegResolution[]> {
  const taken = new Set<string>();
  const chainByCoord = new Map<string, LegChainResult>();
  const results: LiveLegResolution[] = [];
  for (const leg of legs) {
    const coord = `${leg.type}|${leg.dte}`;
    let chain = chainByCoord.get(coord);
    if (chain === undefined) {
      chain = await fetchLegChain(fetchers, marketDate, symbol, leg);
      chainByCoord.set(coord, chain);
    }
    const res =
      'kind' in chain
        ? chain
        : selectLiveLeg(chain, marketDate, leg, taken);
    if (res.kind === 'resolved') taken.add(res.contractId);
    results.push(res);
  }
  return results;
}
