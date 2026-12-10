/**
 * @topic #1900 — Signal Analytics · Thread #1901 Historical Signal Date
 *         Histogram (task #1919)
 *
 * Pure re-aggregation for the histogram surface: artifact signal rows +
 * the per-symbol attribute table → per-date distinct-symbol buckets,
 * constrained by sector/industry/capTier/list filters. AND across
 * dimensions, OR within a dimension, absent/empty set = unconstrained.
 * Framework-free so it is jestable without Angular and shared by the FE
 * store (and any future BE consumer).
 */
import { UNCLASSIFIED } from './signal-histogram-artifact';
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
}

export interface SignalHistogramBucket {
  date: string;
  longs: number;
  shorts: number;
  /** sorted — the drill-down source */
  longSymbols: string[];
  shortSymbols: string[];
}

const MISSING_ATTRS: SignalHistogramSymbolAttrs = {
  sector: UNCLASSIFIED,
  industry: UNCLASSIFIED,
  marketCapTier: UNCLASSIFIED,
  lists: [],
};

function withinOrAbsent(set: ReadonlySet<string> | undefined, value: string): boolean {
  return set === undefined || set.size === 0 || set.has(value);
}

function attrsFor(
  symbols: Readonly<Record<string, SignalHistogramSymbolAttrs>>,
  symbol: string,
): SignalHistogramSymbolAttrs {
  return symbols[symbol] ?? MISSING_ATTRS;
}

function passes(attrs: SignalHistogramSymbolAttrs, filter: SignalHistogramFilter): boolean {
  const lists = filter.lists;
  return (
    withinOrAbsent(filter.sectors, attrs.sector) &&
    withinOrAbsent(filter.industries, attrs.industry) &&
    withinOrAbsent(filter.marketCapTiers, attrs.marketCapTier) &&
    (lists === undefined || lists.size === 0 || attrs.lists.some((l) => lists.has(l)))
  );
}

export function aggregateSignalRows(
  signals: readonly SignalHistogramRow[],
  symbols: Readonly<Record<string, SignalHistogramSymbolAttrs>>,
  filter: SignalHistogramFilter,
): SignalHistogramBucket[] {
  const byDate = new Map<string, Map<SignalHistogramDirection, Set<string>>>();
  for (const row of signals) {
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
