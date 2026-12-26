/**
 * @topic #1900 — Signal Analytics · Thread #1901 Historical Signal Date
 *         Histogram (task #1919)
 *
 * Specs for `aggregateSignalRows` (`shared/signal-histogram-aggregate.ts`):
 * per-date distinct-symbol longs/shorts buckets from artifact rows, driven
 * by sector/industry/capTier/list filters — AND across dimensions, OR
 * within `lists`, absent/empty sets unconstrained. Attr-table misses and
 * missing fields bucket as UNCLASSIFIED and are never dropped. Output is
 * deterministic (stable date sort, sorted symbol lists).
 */
import { ETF_INDUSTRY, UNCLASSIFIED } from './signal-histogram-artifact';
import type {
  SignalHistogramRow,
  SignalHistogramSymbolAttrs,
} from './signal-histogram-artifact';
import {
  aggregateSignalRows,
  aggregateSignalRowsByMember,
  ETF_UNIVERSE_TAG,
} from './signal-histogram-aggregate';

const ATTRS: Record<string, SignalHistogramSymbolAttrs> = {
  AAA: { sector: 'Technology', industry: 'Semiconductors', marketCapTier: 'large', lists: ['PRIMARY'] },
  BBB: { sector: 'Technology', industry: 'Software', marketCapTier: 'mid', lists: ['PRIMARY', 'SECONDARY'] },
  CCC: { sector: 'Financials', industry: 'Banks', marketCapTier: 'large', lists: ['OPTIONS_ENABLED'] },
  // EEE: an ETF-ish symbol — st-symbols' pseudo-industry marks it as a
  // fund (drives the virtual ETF universe tag, #2073); capTier absent.
  // Sector stays 'ETF' — pre-override artifacts carry it and the tag
  // must fire on industry regardless of the sector value.
  EEE: { sector: 'ETF', industry: ETF_INDUSTRY, marketCapTier: UNCLASSIFIED, lists: [] },
  // DDD deliberately absent — attr-table miss exercises the UNCLASSIFIED fallback
};

const V1 = 'D_ST_TREND_RIDER_V1';
const V2 = 'D_ST_TREND_RIDER_V2';

const SIGNALS: SignalHistogramRow[] = [
  { s: 'AAA', d: '2026-08-17', dir: 'long', t: [V1] },
  { s: 'BBB', d: '2026-08-17', dir: 'long', t: [V2] },
  { s: 'CCC', d: '2026-08-17', dir: 'short', t: [V1, V2] },   // co-fired
  { s: 'AAA', d: '2026-08-18', dir: 'long', t: [V1] },
  { s: 'DDD', d: '2026-08-18', dir: 'long', t: [V1] },   // attr miss
  { s: 'EEE', d: '2026-08-18', dir: 'long', t: [V2] },
  { s: 'BBB', d: '2026-08-18', dir: 'short', t: [V2] },
  { s: 'AAA', d: '2026-08-19', dir: 'long', t: [V1] },
  { s: 'AAA', d: '2026-08-19', dir: 'long', t: [V1] },   // dup row — defensive dedupe
];

describe('aggregateSignalRows', () => {
  it('buckets per-date distinct-symbol counts with sorted symbol lists', () => {
    const buckets = aggregateSignalRows(SIGNALS, ATTRS, {});
    expect(buckets).toEqual([
      { date: '2026-08-17', longs: 2, shorts: 1, longSymbols: ['AAA', 'BBB'], shortSymbols: ['CCC'] },
      { date: '2026-08-18', longs: 3, shorts: 1, longSymbols: ['AAA', 'DDD', 'EEE'], shortSymbols: ['BBB'] },
      { date: '2026-08-19', longs: 1, shorts: 0, longSymbols: ['AAA'], shortSymbols: [] },
    ]);
  });

  it('emits buckets only for dates with at least one qualifying signal', () => {
    const buckets = aggregateSignalRows(SIGNALS, ATTRS, { sectors: new Set(['Financials']) });
    expect(buckets).toEqual([
      { date: '2026-08-17', longs: 0, shorts: 1, longSymbols: [], shortSymbols: ['CCC'] },
    ]);
  });

  it('constrains by sector membership', () => {
    const buckets = aggregateSignalRows(SIGNALS, ATTRS, { sectors: new Set(['Technology']) });
    expect(buckets).toEqual([
      { date: '2026-08-17', longs: 2, shorts: 0, longSymbols: ['AAA', 'BBB'], shortSymbols: [] },
      { date: '2026-08-18', longs: 1, shorts: 1, longSymbols: ['AAA'], shortSymbols: ['BBB'] },
      { date: '2026-08-19', longs: 1, shorts: 0, longSymbols: ['AAA'], shortSymbols: [] },
    ]);
  });

  it('constrains by industry and marketCapTier', () => {
    const byIndustry = aggregateSignalRows(SIGNALS, ATTRS, { industries: new Set(['Banks', ETF_INDUSTRY]) });
    expect(byIndustry.map((b) => [b.date, b.longs, b.shorts])).toEqual([
      ['2026-08-17', 0, 1],
      ['2026-08-18', 1, 0],
    ]);
    const byCap = aggregateSignalRows(SIGNALS, ATTRS, { marketCapTiers: new Set(['large']) });
    expect(byCap.map((b) => [b.date, b.longs, b.shorts])).toEqual([
      ['2026-08-17', 1, 1],
      ['2026-08-18', 1, 0],
      ['2026-08-19', 1, 0],
    ]);
  });

  it('ANDs across dimensions, ORs within a dimension', () => {
    const cross = aggregateSignalRows(SIGNALS, ATTRS, {
      sectors: new Set(['Technology']),
      marketCapTiers: new Set(['large']),
    });
    expect(cross.map((b) => [b.date, b.longs, b.shorts])).toEqual([
      ['2026-08-17', 1, 0],
      ['2026-08-18', 1, 0],
      ['2026-08-19', 1, 0],
    ]);
    const orSectors = aggregateSignalRows(SIGNALS, ATTRS, {
      sectors: new Set(['Financials', 'ETF']),
    });
    expect(orSectors.map((b) => [b.date, b.longs, b.shorts])).toEqual([
      ['2026-08-17', 0, 1],
      ['2026-08-18', 1, 0],
    ]);
  });

  it('matches list tags — a symbol in multiple lists still counts once', () => {
    const buckets = aggregateSignalRows(SIGNALS, ATTRS, { lists: new Set(['SECONDARY']) });
    expect(buckets.map((b) => [b.date, b.longs, b.shorts])).toEqual([
      ['2026-08-17', 1, 0],
      ['2026-08-18', 0, 1],
    ]);
  });

  it('ETF-sector symbols carry a virtual ETF universe tag — lists:{ETF} selects them (#2073)', () => {
    // EEE: sector 'ETF', lists [] — reachable through the tag.
    const buckets = aggregateSignalRows(SIGNALS, ATTRS, { lists: new Set([ETF_UNIVERSE_TAG]) });
    expect(buckets).toEqual([
      { date: '2026-08-18', longs: 1, shorts: 0, longSymbols: ['EEE'], shortSymbols: [] },
    ]);
  });

  it('selects UNCLASSIFIED as a real bucket — attr miss and missing field', () => {
    const buckets = aggregateSignalRows(SIGNALS, ATTRS, { marketCapTiers: new Set([UNCLASSIFIED]) });
    // DDD (attr miss) + EEE (field absent) — both UNCLASSIFIED capTier
    expect(buckets).toEqual([
      { date: '2026-08-18', longs: 2, shorts: 0, longSymbols: ['DDD', 'EEE'], shortSymbols: [] },
    ]);
  });

  it('returns [] when the filter excludes everything', () => {
    expect(aggregateSignalRows(SIGNALS, ATTRS, { sectors: new Set(['Health Care']) })).toEqual([]);
  });

  it('returns [] for empty inputs', () => {
    expect(aggregateSignalRows([], {}, {})).toEqual([]);
  });

  it('is deterministic — identical output across runs', () => {
    const a = aggregateSignalRows(SIGNALS, ATTRS, {});
    const b = aggregateSignalRows(SIGNALS, ATTRS, {});
    expect(a).toEqual(b);
  });

  describe('signalTypes filter (#1980)', () => {
    it('selecting V1 keeps V1-only and co-fired rows, drops V2-only', () => {
      const buckets = aggregateSignalRows(SIGNALS, ATTRS, { signalTypes: new Set([V1]) });
      expect(buckets).toEqual([
        { date: '2026-08-17', longs: 1, shorts: 1, longSymbols: ['AAA'], shortSymbols: ['CCC'] },
        { date: '2026-08-18', longs: 2, shorts: 0, longSymbols: ['AAA', 'DDD'], shortSymbols: [] },
        { date: '2026-08-19', longs: 1, shorts: 0, longSymbols: ['AAA'], shortSymbols: [] },
      ]);
    });

    it('selecting V2 keeps V2-only and co-fired rows, drops V1-only', () => {
      const buckets = aggregateSignalRows(SIGNALS, ATTRS, { signalTypes: new Set([V2]) });
      expect(buckets.map((b) => [b.date, b.longs, b.shorts])).toEqual([
        ['2026-08-17', 1, 1],
        ['2026-08-18', 1, 1],
      ]);
    });

    it('both types selected reproduces the unfiltered totals — co-fired symbols count once', () => {
      expect(aggregateSignalRows(SIGNALS, ATTRS, { signalTypes: new Set([V1, V2]) }))
        .toEqual(aggregateSignalRows(SIGNALS, ATTRS, {}));
    });

    it('empty set is a no-op, not exclude-all', () => {
      expect(aggregateSignalRows(SIGNALS, ATTRS, { signalTypes: new Set() }))
        .toEqual(aggregateSignalRows(SIGNALS, ATTRS, {}));
    });

    it('ANDs with the member dimensions', () => {
      const buckets = aggregateSignalRows(SIGNALS, ATTRS, {
        signalTypes: new Set([V1]),
        sectors: new Set(['Technology']),
      });
      expect(buckets.map((b) => [b.date, b.longs, b.shorts])).toEqual([
        ['2026-08-17', 1, 0],
        ['2026-08-18', 1, 0],
        ['2026-08-19', 1, 0],
      ]);
    });

    it('excludes everything when no row type intersects', () => {
      expect(
        aggregateSignalRows(SIGNALS, ATTRS, { signalTypes: new Set(['D_TRIGGER_BANDS']) }),
      ).toEqual([]);
    });

    it('a row carrying an unregistered type id still filters by that id — the registry is display metadata, not a gate', () => {
      const rows: SignalHistogramRow[] = [
        { s: 'AAA', d: '2026-08-17', dir: 'long', t: ['D_TRIGGER_BANDS'] },
      ];
      expect(
        aggregateSignalRows(rows, ATTRS, { signalTypes: new Set(['D_TRIGGER_BANDS']) }),
      ).toEqual([
        { date: '2026-08-17', longs: 1, shorts: 0, longSymbols: ['AAA'], shortSymbols: [] },
      ]);
    });
  });
});

describe('aggregateSignalRowsByMember', () => {
  const slim = (rows: { date: string; member: string; longs: number; shorts: number }[]) =>
    rows.map((r) => [r.date, r.member, r.longs, r.shorts]);

  it('stacks per member of the filtered dimension', () => {
    const out = aggregateSignalRowsByMember(SIGNALS, ATTRS, {
      sectors: new Set(['Technology', 'Financials']),
    }, 'sectors');
    expect(slim(out)).toEqual([
      ['2026-08-17', 'Financials', 0, 1],
      ['2026-08-17', 'Technology', 2, 0],
      ['2026-08-18', 'Technology', 1, 1],
      ['2026-08-19', 'Technology', 1, 0],
    ]);
  });

  it('keeps the other dimensions constraining while stacking', () => {
    const out = aggregateSignalRowsByMember(SIGNALS, ATTRS, {
      sectors: new Set(['Technology']),
      industries: new Set(['Software']),
    }, 'sectors');
    // BBB only (AAA is Semiconductors) — 08-19's AAA also drops.
    expect(slim(out)).toEqual([
      ['2026-08-17', 'Technology', 1, 0],
      ['2026-08-18', 'Technology', 0, 1],
    ]);
  });

  it('intersects list membership with the selected group — unselected tags do not stack', () => {
    const out = aggregateSignalRowsByMember(SIGNALS, ATTRS, {
      lists: new Set(['PRIMARY']),
    }, 'lists');
    // BBB ∈ PRIMARY+SECONDARY but SECONDARY isn't selected.
    expect(slim(out)).toEqual([
      ['2026-08-17', 'PRIMARY', 2, 0],
      ['2026-08-18', 'PRIMARY', 1, 1],
      ['2026-08-19', 'PRIMARY', 1, 0],
    ]);
  });

  it('stacks an ETF-sector symbol under the virtual ETF member (#2073)', () => {
    const out = aggregateSignalRowsByMember(SIGNALS, ATTRS, {
      lists: new Set([ETF_UNIVERSE_TAG]),
    }, 'lists');
    expect(slim(out)).toEqual([['2026-08-18', ETF_UNIVERSE_TAG, 1, 0]]);
  });

  it('counts a multi-list symbol in every selected member', () => {
    const out = aggregateSignalRowsByMember(SIGNALS, ATTRS, {
      lists: new Set(['PRIMARY', 'SECONDARY']),
    }, 'lists');
    expect(slim(out)).toEqual([
      ['2026-08-17', 'PRIMARY', 2, 0],
      ['2026-08-17', 'SECONDARY', 1, 0],
      ['2026-08-18', 'PRIMARY', 1, 1],
      ['2026-08-18', 'SECONDARY', 0, 1],
      ['2026-08-19', 'PRIMARY', 1, 0],
    ]);
  });

  it('dedupes repeated rows for the same symbol/date/direction', () => {
    const out = aggregateSignalRowsByMember(SIGNALS, ATTRS, {
      sectors: new Set(['Technology']),
    }, 'sectors');
    // 08-19 has a duplicate AAA row — still 1.
    expect(out.find((r) => r.date === '2026-08-19')).toMatchObject({ member: 'Technology', longs: 1 });
  });

  it('returns [] when the filter excludes everything', () => {
    expect(
      aggregateSignalRowsByMember(SIGNALS, ATTRS, { sectors: new Set(['Health Care']) }, 'sectors'),
    ).toEqual([]);
  });

  it('applies the signalTypes filter before member mapping (#1980)', () => {
    const out = aggregateSignalRowsByMember(SIGNALS, ATTRS, {
      signalTypes: new Set([V1]),
    }, 'sectors');
    // V1 rows: AAA×4 (Technology), CCC (Financials, co-fired), DDD (unclassified)
    expect(slim(out)).toEqual([
      ['2026-08-17', 'Financials', 0, 1],
      ['2026-08-17', 'Technology', 1, 0],
      ['2026-08-18', 'Technology', 1, 0],
      ['2026-08-18', 'unclassified', 1, 0],
      ['2026-08-19', 'Technology', 1, 0],
    ]);
  });
});
