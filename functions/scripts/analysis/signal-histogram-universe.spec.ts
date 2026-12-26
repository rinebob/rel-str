/**
 * @topic #1900 — Signal Analytics · Thread #1901 Historical Signal Date
 *         Histogram (task #1920)
 *
 * Specs for the histogram generator's pure helpers
 * (`functions/scripts/analysis/signal-histogram-universe.ts`) run against a
 * stub `db` — no Firestore. Covers PRIMARY ∪ SECONDARY ∪
 * optionsEnabledSymbols resolution with `lists[]` tags, per-symbol attr
 * join with UNCLASSIFIED fallbacks (missing field AND missing doc), and
 * (symbol, date, direction) signal dedupe across the merged V1+V2 family.
 */
import { UNCLASSIFIED, SIGNAL_HISTOGRAM_ARTIFACT_VERSION } from '@st/histogram-artifact';
import type { SignalHistogramRow } from '@st/histogram-artifact';
import {
  assembleArtifact,
  dedupeSignals,
  joinSymbolAttrs,
  resolveUniverse,
  type HistogramDb,
} from './signal-histogram-universe';

// ---------------------------------------------------------------------------
// Stub db — collection().get() enumerates docs; doc(id).get() fetches one.
// ---------------------------------------------------------------------------

interface StubDoc {
  data: Record<string, unknown>;
}

function stubDb(collections: Record<string, Record<string, StubDoc>>): HistogramDb {
  return {
    collection(name: string) {
      const docs = collections[name] ?? {};
      return {
        get: async () => ({
          docs: Object.entries(docs).map(([id, d]) => ({
            id,
            exists: true,
            data: () => d.data,
          })),
        }),
        doc: (id: string) => ({
          get: async () => {
            const found = docs[id];
            return { id, exists: found !== undefined, data: () => found?.data };
          },
        }),
      };
    },
  };
}

const DB = stubDb({
  'st-symbol-lists': {
    uid1_PRIMARY: { data: { symbols: ['AAA', 'BBB'] } },
    uid1_SECONDARY: { data: { symbols: ['BBB', 'CCC'] } },
  },
  'st-config': {
    optionsEnabledSymbols: { data: { symbols: ['CCC', 'DDD'] } },
  },
  'st-symbols': {
    AAA: { data: { sector: 'Technology', industry: 'Semiconductors', marketCapTier: 'large' } },
    BBB: { data: { sector: 'Technology', industry: 'Software' } }, // no marketCapTier
    CCC: { data: { sector: 'Financials', industry: 'Banks', marketCapTier: 'large' } },
    // DDD absent — no st-symbols doc at all
  },
});

describe('resolveUniverse', () => {
  it('unions PRIMARY ∪ SECONDARY ∪ optionsEnabled with deduped lists[] tags', async () => {
    const u = await resolveUniverse(DB);
    expect(Object.fromEntries(u.symbolLists)).toEqual({
      AAA: ['PRIMARY'],
      BBB: ['PRIMARY', 'SECONDARY'],
      CCC: ['SECONDARY', 'OPTIONS_ENABLED'],
      DDD: ['OPTIONS_ENABLED'],
    });
  });

  it('reports per-source and union counts', async () => {
    const u = await resolveUniverse(DB);
    expect(u.counts).toEqual({ primary: 2, secondary: 2, optionsEnabled: 2, union: 4 });
  });

  it('treats absent sources as empty', async () => {
    const db = stubDb({
      'st-config': { optionsEnabledSymbols: { data: { symbols: ['DDD'] } } },
    });
    const u = await resolveUniverse(db);
    expect([...u.symbolLists.keys()]).toEqual(['DDD']);
    expect(u.counts).toEqual({ primary: 0, secondary: 0, optionsEnabled: 1, union: 1 });
  });
});

describe('joinSymbolAttrs', () => {
  it('remaps st-symbols sector "ETF" via ETF_SECTOR_OVERRIDES; unmapped funds → UNCLASSIFIED (#2073)', async () => {
    const db = stubDb({
      'st-symbol-lists': { uid1_PRIMARY: { data: { symbols: ['XLK', 'SPY', 'ZZZ'] } } },
      'st-symbols': {
        XLK: { data: { sector: 'ETF', industry: 'Exchange Traded Fund' } },
        SPY: { data: { sector: 'ETF', industry: 'Exchange Traded Fund' } },
        ZZZ: { data: { sector: 'Technology', industry: 'Software' } },
      },
    });
    const u = await resolveUniverse(db);
    const attrs = await joinSymbolAttrs(db, u.symbolLists);
    // Sector-tracking fund → the sector it tracks; broad index fund →
    // UNCLASSIFIED; non-fund untouched.
    expect(attrs.XLK!.sector).toBe('TECHNOLOGY');
    expect(attrs.SPY!.sector).toBe(UNCLASSIFIED);
    expect(attrs.ZZZ!.sector).toBe('Technology');
    // Industry is left as-is — 'Exchange Traded Fund' is the ETF marker
    // the FE Universe dropdown keys on.
    expect(attrs.XLK!.industry).toBe('Exchange Traded Fund');
  });

  it('joins st-symbols attrs with UNCLASSIFIED per missing field and missing doc', async () => {
    const u = await resolveUniverse(DB);
    const attrs = await joinSymbolAttrs(DB, u.symbolLists);
    expect(attrs.AAA).toEqual({
      sector: 'Technology', industry: 'Semiconductors', marketCapTier: 'large', lists: ['PRIMARY'],
    });
    expect(attrs.BBB).toEqual({
      sector: 'Technology', industry: 'Software', marketCapTier: UNCLASSIFIED, lists: ['PRIMARY', 'SECONDARY'],
    });
    expect(attrs.DDD).toEqual({
      sector: UNCLASSIFIED, industry: UNCLASSIFIED, marketCapTier: UNCLASSIFIED, lists: ['OPTIONS_ENABLED'],
    });
  });
});

describe('dedupeSignals', () => {
  it('collapses V1+V2 hits on the same (symbol, date, direction) to one row carrying the type union', () => {
    const rows: SignalHistogramRow[] = [
      { s: 'AAA', d: '2026-08-17', dir: 'long', t: ['D_ST_TREND_RIDER_V1'] },
      { s: 'AAA', d: '2026-08-17', dir: 'long', t: ['D_ST_TREND_RIDER_V2'] },   // V1 + V2 same day/dir → once, co-fire union
      { s: 'AAA', d: '2026-08-18', dir: 'long', t: ['D_ST_TREND_RIDER_V1'] },   // same dir, different date → kept
      { s: 'AAA', d: '2026-08-17', dir: 'short', t: ['D_ST_TREND_RIDER_V1'] },  // same date, different dir → kept
      { s: 'BBB', d: '2026-08-17', dir: 'long', t: ['D_ST_TREND_RIDER_V2'] },   // different symbol → kept
    ];
    expect(dedupeSignals(rows)).toEqual([
      { s: 'AAA', d: '2026-08-17', dir: 'long', t: ['D_ST_TREND_RIDER_V1', 'D_ST_TREND_RIDER_V2'] },
      { s: 'AAA', d: '2026-08-18', dir: 'long', t: ['D_ST_TREND_RIDER_V1'] },
      { s: 'AAA', d: '2026-08-17', dir: 'short', t: ['D_ST_TREND_RIDER_V1'] },
      { s: 'BBB', d: '2026-08-17', dir: 'long', t: ['D_ST_TREND_RIDER_V2'] },
    ]);
  });

  it('merges unsorted and duplicate type ids into a sorted union', () => {
    const rows: SignalHistogramRow[] = [
      { s: 'AAA', d: '2026-08-17', dir: 'long', t: ['D_ST_TREND_RIDER_V2', 'D_ST_TREND_RIDER_V1'] },
      { s: 'AAA', d: '2026-08-17', dir: 'long', t: ['D_ST_TREND_RIDER_V1'] },
    ];
    expect(dedupeSignals(rows)).toEqual([
      { s: 'AAA', d: '2026-08-17', dir: 'long', t: ['D_ST_TREND_RIDER_V1', 'D_ST_TREND_RIDER_V2'] },
    ]);
  });

  it('returns [] for empty input', () => {
    expect(dedupeSignals([])).toEqual([]);
  });
});

describe('assembleArtifact', () => {
  const COUNTS = { primary: 2, secondary: 2, optionsEnabled: 2, union: 5, resolved: 3 };

  it('sorts rows by (d, s) and fills the contract envelope', async () => {
    const u = await resolveUniverse(DB);
    const attrs = await joinSymbolAttrs(DB, u.symbolLists);
    const rows: SignalHistogramRow[] = [
      { s: 'BBB', d: '2026-08-18', dir: 'long', t: ['D_ST_TREND_RIDER_V2'] },
      { s: 'AAA', d: '2026-08-18', dir: 'long', t: ['D_ST_TREND_RIDER_V1'] },
      { s: 'AAA', d: '2026-08-17', dir: 'short', t: ['D_ST_TREND_RIDER_V1'] },
    ];
    const a = assembleArtifact(rows, attrs, COUNTS, '2026-12-10T00:00:00Z');
    expect(a.version).toBe(SIGNAL_HISTOGRAM_ARTIFACT_VERSION);
    expect(a.generatedAt).toBe('2026-12-10T00:00:00Z');
    expect(a.universe).toEqual(COUNTS);
    expect(a.signals.map((r) => [r.s, r.d])).toEqual([
      ['AAA', '2026-08-17'],
      ['AAA', '2026-08-18'],
      ['BBB', '2026-08-18'],
    ]);
    for (const r of a.signals) expect(a.symbols[r.s]).toBeDefined();
  });

  it('does not mutate the input rows', () => {
    const rows: SignalHistogramRow[] = [
      { s: 'B', d: '2026-01-02', dir: 'long', t: ['D_ST_TREND_RIDER_V1'] },
      { s: 'A', d: '2026-01-01', dir: 'long', t: ['D_ST_TREND_RIDER_V1'] },
    ];
    const copy = rows.map((r) => ({ ...r }));
    assembleArtifact(rows, {}, COUNTS);
    expect(rows).toEqual(copy);
  });

  it('defaults generatedAt to now', () => {
    const a = assembleArtifact([], {}, COUNTS);
    expect(() => Date.parse(a.generatedAt)).not.toThrow();
    expect(Number.isNaN(Date.parse(a.generatedAt))).toBe(false);
  });
});
