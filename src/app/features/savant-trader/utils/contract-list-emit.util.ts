/**
 * Contract-list emit util (#1361, #1890).
 *
 * The single seam between a contract-list session's selection and the
 * chart's send pipeline. Rows are v2 `ContractListRow`s — position rows
 * carry resolved legs, no-selection rows are never emittable:
 *
 * - `toPairLines` produces textarea lines — contract rows only (a 1-leg
 *   position's option leg); multi-leg positions have no `date,id`
 *   serialization, so they drop out of the text channel (v1 gap).
 * - `rowsToMixedEntries` maps rows by leg count into `PlottedEntry[]`:
 *   1 option leg → contract entry (identical to the legacy pick path);
 *   ≥2 legs → `positionLegsToSpread` — classifiable sets emit one spread
 *   entry per distinct leg-set signature (markerDates unioned across pick
 *   days, `spreadLabel` name), stock-leg and non-classifiable sets land on
 *   named `rejected` entries for the load path's rejection channel.
 */
import type {
  ContractListPositionRow,
  ContractListRow,
  MintedOptionLeg,
  PositionLeg,
  PositionOptionLeg,
  PositionStockLeg,
} from '@options-replay/contracts';
import { isMintedOptionLeg } from '@options-replay/contracts';
import type {
  PlottedContractEntry,
  PlottedEntry,
  PlottedSpreadEntry,
} from '@options-contract/contracts';
import {
  positionLegsToSpread,
  spreadLabel,
  spreadRecordKey,
} from '@spread/definition-utils';
import type { RejectedEntry } from './plotted-pairs.util';

/** Rows the emit path can carry — position rows only, no-selections
 *  dropped. Shared with the session store (its docs may carry `rows`
 *  unset). */
export const positionRowsOf = (rows: ContractListRow[] | undefined): ContractListPositionRow[] =>
  (rows ?? []).filter((r): r is ContractListPositionRow => r.kind === 'position');

/** The single option leg when the row is a 1-option-leg position — the
 *  contract-emittable shape (shared by the replay slice, #1890). */
export const singleOptionLeg = (row: ContractListPositionRow) =>
  row.legs.length === 1 && row.legs[0].kind === 'option' ? row.legs[0] : null;

/** Pick-doc option leg — the only union member carrying entry-day
 *  snapshot fields (Δ/IV/mark/…). Template display arms bind via `as` —
 *  minted and stock legs render `—` cells instead. */
export const pickDocLeg = (leg: PositionLeg): PositionOptionLeg | null =>
  leg.kind === 'option' && !isMintedOptionLeg(leg) ? leg : null;

/** Ledger-minted option leg (strategy-instance rows) — real contract
 *  fields, no snapshot cells. */
export const mintedLeg = (leg: PositionLeg): MintedOptionLeg | null =>
  isMintedOptionLeg(leg) ? leg : null;

export const stockLeg = (leg: PositionLeg): PositionStockLeg | null =>
  leg.kind === 'stock' ? leg : null;

/** Order-independent leg-set signature — groups repeats of the same
 *  position across pick days (and collapses repeated rejections). For
 *  classifiable all-option sets the emit path keys on `spreadRecordKey`
 *  instead; this signature exists so ANY leg set — stock or
 *  non-classifiable — still groups deterministically. */
const legsSignature = (legs: readonly PositionLeg[]): string =>
  legs
    .map((l) => (l.kind === 'option' ? `opt:${l.contractId}:${l.side}` : `stock:${l.side}`))
    .sort()
    .join('|');

/** The plotted-entity key a row maps to — contractId for 1-leg rows, the
 *  leg-set signature otherwise. Used for the picker's "unique" counts so
 *  they match what `rowsToMixedEntries` would group. */
export function rowEmitKey(row: ContractListPositionRow): string {
  const leg = singleOptionLeg(row);
  return leg ? leg.contractId : legsSignature(row.legs);
}

/** `entryDate,contractId` lines in deterministic order — entryDate asc,
 *  then contractId. 1-leg rows only: spread positions can't serialize to
 *  `date,id` lines, so they drop out (accepted v1 gap — the entries
 *  channel carries them instead). */
export function toPairLines(rows: ContractListRow[]): string[] {
  return positionRowsOf(rows)
    .map((r) => ({ date: r.entryDate, leg: singleOptionLeg(r) }))
    .filter((p): p is { date: string; leg: NonNullable<ReturnType<typeof singleOptionLeg>> } => p.leg != null)
    .sort((a, b) => a.date.localeCompare(b.date) || a.leg.contractId.localeCompare(b.leg.contractId))
    .map((p) => `${p.date},${p.leg.contractId}`);
}

export interface RowsToEntriesResult {
  entries: PlottedEntry[];
  rejected: RejectedEntry[];
}

/** One `PlottedEntry` per unique contract/leg-set — `openDate` = earliest
 *  pick, `markerDates` = sorted union of its pick days. Multi-leg rows go
 *  through `positionLegsToSpread` (shared): a named spread shape emits a
 *  `PlottedSpreadEntry` keyed by leg-set signature with a
 *  `{openDate} {templateId}` label; stock-leg and non-classifiable sets
 *  collapse into one `rejected` entry per distinct set, mirroring
 *  `parsePlottedEntries`'s `{entries, rejected}` contract so
 *  `emitEntriesToChart`'s rejection channel carries them unchanged.
 *  Ordered by earliest date, then emit key. */
export function rowsToMixedEntries(
  rows: ContractListRow[],
  opts: { symbol: string; templateId?: string | null },
): RowsToEntriesResult {
  interface Bucket {
    key: string;
    dates: Set<string>;
    contractId?: string;
    spread?: PlottedSpreadEntry['spread'];
    rejectReason?: RejectedEntry['reason'];
    legCount?: number;
  }
  const buckets = new Map<string, Bucket>();
  const bucketFor = (key: string): Bucket => {
    let b = buckets.get(key);
    if (!b) {
      b = { key, dates: new Set() };
      buckets.set(key, b);
    }
    return b;
  };

  for (const row of positionRowsOf(rows)) {
    const leg = singleOptionLeg(row);
    if (leg) {
      const b = bucketFor(`c:${leg.contractId}`);
      b.contractId = leg.contractId;
      b.dates.add(row.entryDate);
      continue;
    }
    const res = positionLegsToSpread([...row.legs], opts.symbol);
    if ('definition' in res) {
      const b = bucketFor(`s:${spreadRecordKey(res.definition.legs)}`);
      b.spread = {
        symbol: res.definition.symbol,
        legs: res.definition.legs,
        spreadType: res.definition.spreadType,
      };
      b.dates.add(row.entryDate);
      continue;
    }
    const b = bucketFor(`r:${legsSignature(row.legs)}`);
    b.rejectReason =
      res.reject === 'non-classifiable' ? 'unsupported-spread' : 'stock-legs';
    b.legCount = row.legs.length;
    b.dates.add(row.entryDate);
  }

  const entries: PlottedEntry[] = [];
  const rejected: RejectedEntry[] = [];
  for (const b of buckets.values()) {
    const markerDates = [...b.dates].sort();
    const openDate = markerDates[0] ?? null;
    if (b.rejectReason) {
      rejected.push({
        raw: `${openDate} (${markerDates.length} day${markerDates.length === 1 ? '' : 's'}, ${b.legCount} legs)`,
        reason: b.rejectReason,
      });
    } else if (b.spread) {
      entries.push({
        spread: b.spread,
        openDate,
        markerDates,
        label: spreadLabel(openDate, opts.templateId),
      });
    } else if (b.contractId) {
      const e: PlottedContractEntry = { contractId: b.contractId, openDate, markerDates };
      entries.push(e);
    }
  }
  const keyOf = (e: PlottedEntry): string =>
    'spread' in e ? spreadRecordKey(e.spread.legs) : e.contractId;
  entries.sort(
    (a, b) => (a.openDate ?? '').localeCompare(b.openDate ?? '') || keyOf(a).localeCompare(keyOf(b)),
  );
  return { entries, rejected };
}
