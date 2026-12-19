/**
 * Position-leg → spread helpers — the single place leg sets become
 * SpreadDefinitions, get classified, keyed, labeled, and where SA batch
 * items normalize into the common plotted-series shape.
 *
 * Pure functions, importable by both the Firebase functions backend and
 * the Angular frontend. `classifySpreadType` mirrors SA's
 * spread-time-series validation table (av-proxy-api
 * spread-time-series-discovery.md) — anything outside the four named
 * shapes is `null`, never guessed.
 */
import { TradeSide } from '@common';
import { OptionType, parseOccContractId } from './options-common';
import type {
  MintedOptionLeg,
  PositionLeg,
  PositionOptionLeg,
} from './options-replay-contracts';
import {
  SpreadType,
  type SpreadBatchItemSuccess,
  type SpreadDefinition,
  type SpreadLeg,
} from './spread-contracts';
import type {
  HistoricalOptionsContractV2Observation,
  PlottedSeriesResponse,
} from './options-contract-contracts';

/** Why a position leg set can't become a SpreadDefinition. */
export type SpreadLegsRejectReason =
  | 'no-option-legs'
  | 'contains-stock-leg'
  | 'non-classifiable';

export type PositionLegsToSpreadResult =
  | { definition: SpreadDefinition }
  | { reject: SpreadLegsRejectReason };

/** Optional date fields propagated verbatim into the definition —
 *  `entryDate` is FE-side only (strip before POSTing to SA). */
export interface SpreadDefinitionDates {
  entryDate?: string;
  startDate?: string;
  endDate?: string;
}

/**
 * Classify a leg set into one of SA's four named spread shapes.
 * Mirrors SA's server-side validation table:
 * - `vertical` — 2 legs, same optionType + expiration, different strikes,
 *   one long + one short
 * - `straddle` — 2 legs, call + put, same strike + expiration, same direction
 * - `strangle` — 2 legs, call + put, different strikes, same expiration,
 *   same direction
 * - `iron_condor` — 4 legs, same expiration, 2 calls + 2 puts,
 *   2 long + 2 short, all four strikes distinct
 * Anything else → null (caller surfaces a named rejection).
 */
export function classifySpreadType(legs: SpreadLeg[]): SpreadType | null {
  if (legs.length === 2) {
    const [a, b] = legs;
    if (a.expiration !== b.expiration) return null;
    const sameType = a.optionType === b.optionType;
    const sameDirection = a.direction === b.direction;
    if (sameType) {
      // Same type + same strike is a duplicate leg; same direction is not a
      // SA vertical (it requires one long + one short).
      return a.strike !== b.strike && !sameDirection ? SpreadType.VERTICAL : null;
    }
    if (!sameDirection) return null;
    return a.strike === b.strike ? SpreadType.STRADDLE : SpreadType.STRANGLE;
  }
  if (legs.length === 4) {
    const calls = legs.filter((l) => l.optionType === OptionType.CALL);
    const longs = legs.filter((l) => l.direction === 'long');
    const expirations = new Set(legs.map((l) => l.expiration));
    const strikes = new Set(legs.map((l) => l.strike));
    if (
      calls.length === 2 &&
      longs.length === 2 &&
      expirations.size === 1 &&
      strikes.size === 4
    ) {
      return SpreadType.IRON_CONDOR;
    }
  }
  return null;
}

/**
 * Map a resolved position row's legs to a `SpreadDefinition`. Option legs
 * take `optionType` from their OCC contractId (authoritative), `strike`/
 * `expiration` verbatim, and `side`→`direction`. Rejects — never guesses:
 * 0-option-leg sets, any set containing a stock leg (callers strip stock
 * legs upstream, so presence here is a defect), unparseable contractIds,
 * and option-leg sets no named shape classifies.
 */
export function positionLegsToSpread(
  legs: PositionLeg[],
  symbol: string,
  dates?: SpreadDefinitionDates,
): PositionLegsToSpreadResult {
  // Admits both option-leg union members — minted legs carry the same
  // contractId/side/strike/expiration fields this reads; PickDocDay fields
  // must never be read here (they don't exist on MintedOptionLeg).
  const optionLegs = legs.filter(
    (l): l is PositionOptionLeg | MintedOptionLeg => l.kind === 'option',
  );
  if (optionLegs.length === 0) return { reject: 'no-option-legs' };
  if (optionLegs.length !== legs.length) return { reject: 'contains-stock-leg' };

  const spreadLegs: SpreadLeg[] = [];
  for (const l of optionLegs) {
    const parsed = parseOccContractId(l.contractId);
    if (!parsed) return { reject: 'non-classifiable' };
    spreadLegs.push({
      optionType: parsed.optionType,
      strike: l.strike,
      expiration: l.expiration,
      direction: l.side === TradeSide.LONG ? 'long' : 'short',
    });
  }

  const spreadType = classifySpreadType(spreadLegs);
  if (!spreadType) return { reject: 'non-classifiable' };
  return {
    definition: {
      spreadType,
      symbol,
      legs: spreadLegs,
      ...(dates?.entryDate !== undefined && { entryDate: dates.entryDate }),
      ...(dates?.startDate !== undefined && { startDate: dates.startDate }),
      ...(dates?.endDate !== undefined && { endDate: dates.endDate }),
    },
  };
}

/**
 * Deterministic leg-set signature — the `plottedContracts` record key for
 * spread entries. Canonical sort makes it order-independent; any leg
 * field change produces a different key. Internal only — never rendered.
 */
export function spreadRecordKey(legs: SpreadLeg[]): string {
  return legs
    .map((l) => `${l.optionType}:${l.strike}:${l.expiration}:${l.direction}`)
    .sort()
    .join('|');
}

/** Interim chip/series label — `{openDate} {templateId}`, degrading to
 *  whichever part exists. */
export function spreadLabel(
  openDate: string | null | undefined,
  templateId?: string | null,
): string {
  return [openDate, templateId].filter((p): p is string => !!p).join(' ');
}

/**
 * Normalize a successful SA batch item into the common plotted-series
 * shape — pass through only the fields `PlottedSeriesResponse` carries:
 * string values verbatim (absent stays absent, never zeroed); `legs`,
 * `gaps`, `spreadType`, `debitOrCredit`, `index`, legacy `price` never
 * leak. Envelope fields pass through so `chartOhlcDisclaimer` dedupe
 * works unchanged.
 */
export function spreadResultToPlottedData(
  item: SpreadBatchItemSuccess,
): PlottedSeriesResponse {
  const series: HistoricalOptionsContractV2Observation[] = item.series.map((o) => ({
    date: o.date,
    mark: o.mark,
    ...(o.bid !== undefined && { bid: o.bid }),
    ...(o.ask !== undefined && { ask: o.ask }),
    ...(o.open !== undefined && { open: o.open }),
    ...(o.high !== undefined && { high: o.high }),
    ...(o.low !== undefined && { low: o.low }),
    delta: o.delta,
    gamma: o.gamma,
    theta: o.theta,
    vega: o.vega,
    rho: o.rho,
  }));
  return {
    ok: item.ok,
    symbol: item.symbol,
    series,
    startDate: item.startDate,
    endDate: item.endDate,
    ohlcMethod: item.ohlcMethod,
    ohlcDisclaimer: item.ohlcDisclaimer,
    contractLength: item.contractLength,
  };
}
