/**
 * @topic #1900 — Signal Analytics · Thread #1901 Historical Signal Date
 *         Histogram (task #1919)
 *
 * Pure re-aggregation for the histogram surface: artifact signal rows +
 * the per-symbol attribute table → per-date distinct-symbol buckets,
 * constrained by signal-type and sector/industry/capTier/list filters.
 * AND across dimensions, OR within a dimension, absent/empty set =
 * unconstrained. Framework-free so it is jestable without Angular and
 * shared by the FE store (and any future BE consumer).
 */
import { ETF_INDUSTRY, UNCLASSIFIED } from './signal-histogram-artifact';
import type {
  SignalHistogramDirection,
  SignalHistogramRow,
  SignalHistogramSymbolAttrs,
} from './signal-histogram-artifact';

export interface SignalHistogramFilter {
  sectors?: ReadonlySet<string>;
  industries?: ReadonlySet<string>;
  marketCapTiers?: ReadonlySet<string>;
  /** matches when the symbol's lists[] contains ANY member */
  lists?: ReadonlySet<string>;
  /** matches when the row's t[] contains ANY member — row-level, not an
   *  attr; undefined/empty = no type filter (#1980) */
  signalTypes?: ReadonlySet<string>;
}

export interface SignalHistogramBucket {
  date: string;
  longs: number;
  shorts: number;
  /** sorted — the drill-down source */
  longSymbols: string[];
  shortSymbols: string[];
}

/** A filter dimension usable as the bar-stack grouping. */
export type SignalHistogramStackDim =
  | 'sectors'
  | 'industries'
  | 'marketCapTiers'
  | 'lists';

/** Per-(date, member) segment counts for a stacked column — distinct
 *  symbols per member per direction, same filter semantics as
 *  aggregateSignalRows. For `lists` a symbol contributes to EVERY
 *  selected list it belongs to (multi-valued attr — stacked height can
 *  exceed the date's distinct-symbol total). */
export interface SignalHistogramMemberBucket {
  date: string;
  member: string;
  longs: number;
  shorts: number;
}

const MISSING_ATTRS: SignalHistogramSymbolAttrs = {
  sector: UNCLASSIFIED,
  industry: UNCLASSIFIED,
  marketCapTier: UNCLASSIFIED,
  lists: [],
};

/** ETF isn't a sector — it's a universe (#2073 QA). A symbol whose
 *  industry attr is 'Exchange Traded Fund' carries a virtual 'ETF' list
 *  tag so the Universe dropdown selects it without polluting the sector
 *  and industry dimensions. Keyed on industry (not sector) so it still
 *  fires after ETF_SECTOR_OVERRIDES remaps funds to real sectors. */
export const ETF_UNIVERSE_TAG = 'ETF';

function effectiveLists(attrs: SignalHistogramSymbolAttrs): readonly string[] {
  return attrs.industry === ETF_INDUSTRY
    ? [...attrs.lists, ETF_UNIVERSE_TAG]
    : attrs.lists;
}

function withinOrAbsent(set: ReadonlySet<string> | undefined, value: string): boolean {
  return set === undefined || set.size === 0 || set.has(value);
}

function attrsFor(
  symbols: Readonly<Record<string, SignalHistogramSymbolAttrs>>,
  symbol: string,
): SignalHistogramSymbolAttrs {
  return symbols[symbol] ?? MISSING_ATTRS;
}

/** Row-level clause — cheaper than the attr resolve, so it gates first:
 *  any of the row's fired type ids is selected (OR-within-selection). */
function typePasses(row: SignalHistogramRow, filter: SignalHistogramFilter): boolean {
  const sel = filter.signalTypes;
  return sel === undefined || sel.size === 0 || row.t.some((id) => sel.has(id));
}

function passes(attrs: SignalHistogramSymbolAttrs, filter: SignalHistogramFilter): boolean {
  const lists = filter.lists;
  return (
    withinOrAbsent(filter.sectors, attrs.sector) &&
    withinOrAbsent(filter.industries, attrs.industry) &&
    withinOrAbsent(filter.marketCapTiers, attrs.marketCapTier) &&
    (lists === undefined || lists.size === 0 || effectiveLists(attrs).some((l) => lists.has(l)))
  );
}

export function aggregateSignalRows(
  signals: readonly SignalHistogramRow[],
  symbols: Readonly<Record<string, SignalHistogramSymbolAttrs>>,
  filter: SignalHistogramFilter,
): SignalHistogramBucket[] {
  const byDate = new Map<string, Map<SignalHistogramDirection, Set<string>>>();
  for (const row of signals) {
    if (!typePasses(row, filter)) continue;
    if (!passes(attrsFor(symbols, row.s), filter)) continue;
    let dirs = byDate.get(row.d);
    if (!dirs) {
      dirs = new Map();
      byDate.set(row.d, dirs);
    }
    let syms = dirs.get(row.dir);
    if (!syms) {
      syms = new Set();
      dirs.set(row.dir, syms);
    }
    syms.add(row.s);
  }
  return [...byDate.keys()].sort().map((date) => {
    const dirs = byDate.get(date)!;
    const longSymbols = [...(dirs.get('long') ?? [])].sort();
    const shortSymbols = [...(dirs.get('short') ?? [])].sort();
    return {
      date,
      longs: longSymbols.length,
      shorts: shortSymbols.length,
      longSymbols,
      shortSymbols,
    };
  });
}

/** Members a passing row belongs to under `dim` — scalar attrs are
 *  single-valued; `lists` intersects the row's tags with the selected
 *  filter group so stacks show only the chosen members. */
function membersOf(
  attrs: SignalHistogramSymbolAttrs,
  filter: SignalHistogramFilter,
  dim: SignalHistogramStackDim,
): string[] {
  switch (dim) {
    case 'sectors':
      return [attrs.sector];
    case 'industries':
      return [attrs.industry];
    case 'marketCapTiers':
      return [attrs.marketCapTier];
    case 'lists': {
      const sel = filter.lists;
      return effectiveLists(attrs).filter(
        (l) => sel === undefined || sel.size === 0 || sel.has(l),
      );
    }
  }
}

export function aggregateSignalRowsByMember(
  signals: readonly SignalHistogramRow[],
  symbols: Readonly<Record<string, SignalHistogramSymbolAttrs>>,
  filter: SignalHistogramFilter,
  dim: SignalHistogramStackDim,
): SignalHistogramMemberBucket[] {
  const byDate = new Map<
    string,
    Map<string, Map<SignalHistogramDirection, Set<string>>>
  >();
  for (const row of signals) {
    if (!typePasses(row, filter)) continue;
    const attrs = attrsFor(symbols, row.s);
    if (!passes(attrs, filter)) continue;
    for (const member of membersOf(attrs, filter, dim)) {
      let members = byDate.get(row.d);
      if (!members) {
        members = new Map();
        byDate.set(row.d, members);
      }
      let dirs = members.get(member);
      if (!dirs) {
        dirs = new Map();
        members.set(member, dirs);
      }
      let syms = dirs.get(row.dir);
      if (!syms) {
        syms = new Set();
        dirs.set(row.dir, syms);
      }
      syms.add(row.s);
    }
  }
  const out: SignalHistogramMemberBucket[] = [];
  for (const date of [...byDate.keys()].sort()) {
    for (const member of [...byDate.get(date)!.keys()].sort()) {
      const dirs = byDate.get(date)!.get(member)!;
      out.push({
        date,
        member,
        longs: dirs.get('long')?.size ?? 0,
        shorts: dirs.get('short')?.size ?? 0,
      });
    }
  }
  return out;
}
