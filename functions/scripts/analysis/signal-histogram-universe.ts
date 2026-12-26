/**
 * @topic #1900 — Signal Analytics · Thread #1901 Historical Signal Date
 *         Histogram (task #1920)
 *
 * Universe resolution + attribute join + signal dedupe for the histogram
 * generator (#1921). `resolveUniverse` merges PRIMARY + SECONDARY from
 * `st-symbol-lists` (`{uid}_{KEY}` docs) with the
 * `st-config/optionsEnabledSymbols` singleton's `symbols` array — options
 * membership is the st-config doc, NOT an st-symbols flag (verified live,
 * ~130 entries). `joinSymbolAttrs` reads `st-symbols/{sym}` for
 * sector/industry/marketCapTier with UNCLASSIFIED fallbacks.
 * `dedupeSignals` collapses V1+V2 hits on the same (symbol,date,dir).
 */
import {
  ETF_SECTOR_OVERRIDES,
  UNCLASSIFIED,
  SIGNAL_HISTOGRAM_ARTIFACT_VERSION,
  SIGNAL_HISTOGRAM_TYPES,
} from '@st/histogram-artifact';
import type {
  SignalHistogramArtifact,
  SignalHistogramRow,
  SignalHistogramSymbolAttrs,
} from '@st/histogram-artifact';

/** Narrow Firestore seam — satisfied by the real admin `Firestore` and by
 *  the spec's stub. Only the read surface these helpers need. */
export interface HistogramDocSnapshot {
  id: string;
  exists: boolean;
  data(): Record<string, unknown> | undefined;
}

export interface HistogramDb {
  collection(name: string): {
    get(): Promise<{ docs: HistogramDocSnapshot[] }>;
    doc(id: string): { get(): Promise<HistogramDocSnapshot> };
  };
}

export const LIST_TAGS = ['PRIMARY', 'SECONDARY', 'OPTIONS_ENABLED'] as const;
export type HistogramListTag = (typeof LIST_TAGS)[number];

export interface ResolvedUniverse {
  /** symbol → list tags, fixed LIST_TAGS order. */
  symbolLists: Map<string, HistogramListTag[]>;
  counts: { primary: number; secondary: number; optionsEnabled: number; union: number };
}

function symbolsOf(doc: HistogramDocSnapshot | undefined): string[] {
  const symbols = doc?.data()?.symbols;
  return Array.isArray(symbols) ? (symbols as string[]) : [];
}

/** `st-symbol-lists` ids are `{uid}_{KEY}`. One user today; if a second
 *  uid's doc appears we take the first deterministically and warn. */
async function listSymbols(db: HistogramDb, key: 'PRIMARY' | 'SECONDARY'): Promise<string[]> {
  const snap = await db.collection('st-symbol-lists').get();
  const docs = snap.docs
    .filter((d) => d.id.endsWith(`_${key}`))
    .sort((a, b) => a.id.localeCompare(b.id));
  if (docs.length > 1) {
    console.warn(`signal-histogram-universe: ${docs.length} ${key} list docs (${docs.map((d) => d.id).join(', ')}); using ${docs[0].id}`);
  }
  return docs.length ? symbolsOf(docs[0]) : [];
}

export async function resolveUniverse(db: HistogramDb): Promise<ResolvedUniverse> {
  const [primary, secondary, optDoc] = await Promise.all([
    listSymbols(db, 'PRIMARY'),
    listSymbols(db, 'SECONDARY'),
    db.collection('st-config').doc('optionsEnabledSymbols').get(),
  ]);
  const optionsEnabled = symbolsOf(optDoc);

  const symbolLists = new Map<string, HistogramListTag[]>();
  const tag = (symbols: string[], t: HistogramListTag) => {
    for (const s of symbols) {
      const lists = symbolLists.get(s) ?? [];
      if (!lists.length) symbolLists.set(s, lists);
      lists.push(t);
    }
  };
  tag(primary, 'PRIMARY');
  tag(secondary, 'SECONDARY');
  tag(optionsEnabled, 'OPTIONS_ENABLED');

  return {
    symbolLists,
    counts: {
      primary: primary.length,
      secondary: secondary.length,
      optionsEnabled: optionsEnabled.length,
      union: symbolLists.size,
    },
  };
}

export async function joinSymbolAttrs(
  db: HistogramDb,
  symbolLists: Map<string, HistogramListTag[]>,
): Promise<Record<string, SignalHistogramSymbolAttrs>> {
  const attrs: Record<string, SignalHistogramSymbolAttrs> = {};
  for (const [symbol, lists] of symbolLists) {
    const snap = await db.collection('st-symbols').doc(symbol).get();
    const d = snap.exists ? snap.data() ?? {} : {};
    const str = (v: unknown) => (typeof v === 'string' && v ? v : UNCLASSIFIED);
    // st-symbols writes sector 'ETF' for funds — remap sector-tracking
    // funds to the sector they track; the rest land in UNCLASSIFIED
    // (#2073 QA — 'ETF' is a universe, not a sector).
    const sector = str(d.sector);
    attrs[symbol] = {
      sector: sector === 'ETF' ? (ETF_SECTOR_OVERRIDES[symbol] ?? UNCLASSIFIED) : sector,
      industry: str(d.industry),
      marketCapTier: str(d.marketCapTier),
      lists: [...lists],
    };
  }
  return attrs;
}

/** A symbol firing V1-uptick and V2-zero-cross on the same day in the same
 *  direction counts once — the survivors' `t` carries the union of every
 *  collapsed row's type ids (sorted for determinism, #1980). First
 *  occurrence's position wins; input order preserved. */
export function dedupeSignals(rows: SignalHistogramRow[]): SignalHistogramRow[] {
  const byKey = new Map<string, SignalHistogramRow>();
  for (const r of rows) {
    const key = `${r.s}|${r.d}|${r.dir}`;
    const prev = byKey.get(key);
    byKey.set(key, prev
      ? { ...prev, t: [...new Set([...prev.t, ...r.t])].sort() }
      : { ...r, t: [...r.t].sort() });
  }
  return [...byKey.values()];
}

/** Final artifact assembly — contract envelope + rows sorted by (d, s).
 *  `symbols` is the full attr table the caller joined (universe-wide or
 *  slice); every signaled symbol must already be a key in it. */
export function assembleArtifact(
  rows: SignalHistogramRow[],
  symbols: Record<string, SignalHistogramSymbolAttrs>,
  universe: { primary: number; secondary: number; optionsEnabled: number; union: number; resolved: number },
  generatedAt = new Date().toISOString(),
): SignalHistogramArtifact {
  return {
    version: SIGNAL_HISTOGRAM_ARTIFACT_VERSION,
    generatedAt,
    signalTypes: SIGNAL_HISTOGRAM_TYPES,
    universe,
    symbols,
    signals: [...rows].sort((a, b) => a.d.localeCompare(b.d) || a.s.localeCompare(b.s)),
  };
}
