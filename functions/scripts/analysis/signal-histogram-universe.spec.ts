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
import { UNCLASSIFIED } from '@st/histogram-artifact';
import type { SignalHistogramRow } from '@st/histogram-artifact';
import {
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
  it('collapses V1+V2 hits on the same (symbol, date, direction) to one row', () => {
    const rows: SignalHistogramRow[] = [
      { s: 'AAA', d: '2026-08-17', dir: 'long' },
      { s: 'AAA', d: '2026-08-17', dir: 'long' },   // V1 + V2 same day/dir → once
      { s: 'AAA', d: '2026-08-18', dir: 'long' },   // same dir, different date → kept
      { s: 'AAA', d: '2026-08-17', dir: 'short' },  // same date, different dir → kept
      { s: 'BBB', d: '2026-08-17', dir: 'long' },   // different symbol → kept
    ];
    expect(dedupeSignals(rows)).toEqual([
      { s: 'AAA', d: '2026-08-17', dir: 'long' },
      { s: 'AAA', d: '2026-08-18', dir: 'long' },
      { s: 'AAA', d: '2026-08-17', dir: 'short' },
      { s: 'BBB', d: '2026-08-17', dir: 'long' },
    ]);
  });

  it('returns [] for empty input', () => {
    expect(dedupeSignals([])).toEqual([]);
  });
});
