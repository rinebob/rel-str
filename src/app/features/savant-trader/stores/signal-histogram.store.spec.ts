/**
 * @topic #1900 — Signal Analytics · Thread #1901 Historical Signal Date
 *         Histogram (task #1922)
 *
 * Store spec — the seam for the whole histogram lifecycle (asset load +
 * version validation, filter → re-aggregate, overlay fetch, selection).
 * Seams per TEST-BACKTEST-FE: stubbed global fetch + stubbed
 * LocalBarReadService; no TestBed HTTP machinery. Fixture counts are
 * hand-verified literals (anti-tautology rule).
 */
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import {
  SIGNAL_HISTOGRAM_ARTIFACT_VERSION,
  UNCLASSIFIED,
  type SignalHistogramArtifact,
} from '@st/signal-histogram';
import {
  LocalBarReadService,
  type OhlcBar,
} from '../../../core/services/local-bar-read.service';
import { SignalHistogramStore } from './signal-histogram.store';

const ASSET_URL = 'assets/data/signal-histogram.json';

/** 6 symbols / 2 sectors / 2 capTiers — UNK1 absent from the attr table
 *  → lands under UNCLASSIFIED in every scalar dimension. */
function fixtureArtifact(): SignalHistogramArtifact {
  return {
    version: SIGNAL_HISTOGRAM_ARTIFACT_VERSION,
    generatedAt: '2026-12-10T12:00:00Z',
    signalTypes: [
      { id: 'D_ST_TREND_RIDER_V1', label: 'Trend Rider V1' },
      { id: 'D_ST_TREND_RIDER_V2', label: 'Trend Rider V2' },
    ],
    universe: { primary: 2, secondary: 2, optionsEnabled: 1, union: 7, resolved: 6 },
    symbols: {
      AAPL: { sector: 'TECHNOLOGY', industry: 'SOFTWARE', marketCapTier: 'MEGA', lists: ['PRIMARY', 'OPTIONS_ENABLED'] },
      MSFT: { sector: 'TECHNOLOGY', industry: 'SOFTWARE', marketCapTier: 'MEGA', lists: ['PRIMARY'] },
      AMD: { sector: 'TECHNOLOGY', industry: 'SEMIS', marketCapTier: 'LARGE', lists: ['SECONDARY'] },
      JNJ: { sector: 'HEALTHCARE', industry: 'PHARMA', marketCapTier: 'MEGA', lists: ['PRIMARY'] },
      PFE: { sector: 'HEALTHCARE', industry: 'PHARMA', marketCapTier: 'LARGE', lists: ['SECONDARY'] },
    },
    // 12 rows on 4 dates — per-date {longs, shorts} hand-counted below.
    // t[] mixes V1-only / V2-only / co-fired so type-filter specs have teeth.
    signals: [
      { s: 'AAPL', d: '2026-08-14', dir: 'long', t: ['D_ST_TREND_RIDER_V1'] },
      { s: 'MSFT', d: '2026-08-14', dir: 'long', t: ['D_ST_TREND_RIDER_V2'] },
      { s: 'JNJ', d: '2026-08-14', dir: 'short', t: ['D_ST_TREND_RIDER_V1', 'D_ST_TREND_RIDER_V2'] },
      { s: 'AAPL', d: '2026-08-15', dir: 'long', t: ['D_ST_TREND_RIDER_V1'] },
      { s: 'AMD', d: '2026-08-15', dir: 'long', t: ['D_ST_TREND_RIDER_V1'] },
      { s: 'PFE', d: '2026-08-15', dir: 'short', t: ['D_ST_TREND_RIDER_V2'] },
      { s: 'UNK1', d: '2026-08-15', dir: 'long', t: ['D_ST_TREND_RIDER_V1'] },
      { s: 'MSFT', d: '2026-08-16', dir: 'short', t: ['D_ST_TREND_RIDER_V2'] },
      { s: 'JNJ', d: '2026-08-16', dir: 'short', t: ['D_ST_TREND_RIDER_V1', 'D_ST_TREND_RIDER_V2'] },
      { s: 'AAPL', d: '2026-08-17', dir: 'long', t: ['D_ST_TREND_RIDER_V1'] },
      { s: 'JNJ', d: '2026-08-17', dir: 'long', t: ['D_ST_TREND_RIDER_V1', 'D_ST_TREND_RIDER_V2'] },
      { s: 'UNK1', d: '2026-08-17', dir: 'short', t: ['D_ST_TREND_RIDER_V1'] },
    ],
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  const res = new Response(JSON.stringify(body), { status: 200 });
  if (status !== 200) {
    // The jest env's Response polyfill ignores the status init — pin it.
    Object.defineProperty(res, 'status', { value: status });
    Object.defineProperty(res, 'ok', { value: status >= 200 && status < 300 });
  }
  return res;
}

const OVERLAY_BARS: OhlcBar[] = [
  { d: '2026-08-14', o: 100, h: 101, l: 99, c: 100.5 },
  { d: '2026-08-16', o: 102, h: 103, l: 101, c: 102.5 },
  { d: '2026-08-20', o: 105, h: 106, l: 104, c: 105.5 },
];

describe('SignalHistogramStore', () => {
  let store: InstanceType<typeof SignalHistogramStore>;
  let fetchSpy: jest.SpyInstance;
  const getDailyBarsForRange$ = jest.fn(() => of(OVERLAY_BARS));

  function seed(body: unknown = fixtureArtifact(), status = 200): void {
    fetchSpy.mockResolvedValue(jsonResponse(body, status));
  }

  beforeEach(() => {
    getDailyBarsForRange$.mockClear();
    fetchSpy = jest.spyOn(globalThis, 'fetch');
    TestBed.configureTestingModule({
      providers: [
        SignalHistogramStore,
        { provide: LocalBarReadService, useValue: { getDailyBarsForRange$ } },
      ],
    });
    store = TestBed.inject(SignalHistogramStore);
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  describe('asset load', () => {
    it('loads the artifact, populates buckets/categories, and derives filter options from the attr table', async () => {
      seed();
      await store.ensureLoaded();

      expect(fetchSpy).toHaveBeenCalledWith(ASSET_URL);
      expect(store.artifact()?.generatedAt).toBe('2026-12-10T12:00:00Z');
      expect(store.loadError()).toBeNull();

      // Unfiltered buckets — hand-counted from the fixture rows.
      expect(store.buckets()).toEqual([
        { date: '2026-08-14', longs: 2, shorts: 1, longSymbols: ['AAPL', 'MSFT'], shortSymbols: ['JNJ'] },
        { date: '2026-08-15', longs: 3, shorts: 1, longSymbols: ['AAPL', 'AMD', 'UNK1'], shortSymbols: ['PFE'] },
        { date: '2026-08-16', longs: 0, shorts: 2, longSymbols: [], shortSymbols: ['JNJ', 'MSFT'] },
        { date: '2026-08-17', longs: 2, shorts: 1, longSymbols: ['AAPL', 'JNJ'], shortSymbols: ['UNK1'] },
      ]);
      // Axis = trading-day calendar ∪ bucket dates (#2058): the mock SPY
      // calendar (08-14/16/20) adds zero-signal day 08-20, and every
      // bucket date survives even when the calendar misses it (08-15/17).
      expect(store.categories()).toEqual([
        '2026-08-14',
        '2026-08-15',
        '2026-08-16',
        '2026-08-17',
        '2026-08-20',
      ]);

      const options = store.filterOptions();
      expect(options.sectors).toEqual(['HEALTHCARE', 'TECHNOLOGY', UNCLASSIFIED]);
      expect(options.industries).toEqual(['PHARMA', 'SEMIS', 'SOFTWARE', UNCLASSIFIED]);
      expect(options.marketCapTiers).toEqual(['LARGE', 'MEGA', UNCLASSIFIED]);
      expect(options.lists).toEqual(['OPTIONS_ENABLED', 'PRIMARY', 'SECONDARY']);
      // Artifact-sourced id+label entries — the type select's data source.
      expect(options.signalTypes).toEqual([
        { id: 'D_ST_TREND_RIDER_V1', label: 'Trend Rider V1' },
        { id: 'D_ST_TREND_RIDER_V2', label: 'Trend Rider V2' },
      ]);
    });

    it('ETF-industry symbols join Universe as the ETF tag and hide the pseudo-industry (#2073)', async () => {
      const artifact = fixtureArtifact();
      // Post-F9 world: XLK carries its real sector (TECHNOLOGY) — the
      // generator remaps via ETF_SECTOR_OVERRIDES; 'Exchange Traded
      // Fund' is the ETF marker.
      artifact.symbols = {
        ...artifact.symbols,
        XLK: { sector: 'TECHNOLOGY', industry: 'Exchange Traded Fund', marketCapTier: 'unclassified', lists: ['PRIMARY'] },
      };
      artifact.signals = [
        ...artifact.signals,
        { s: 'XLK', d: '2026-08-18', dir: 'long', t: ['D_ST_TREND_RIDER_V1'] },
      ];
      seed(artifact);
      await store.ensureLoaded();

      const options = store.filterOptions();
      expect(options.industries).not.toContain('Exchange Traded Fund');
      expect(options.lists).toContain('ETF');
      // The cascade never offers the ETF industry either — XLK is a
      // TECHNOLOGY sector member but its pseudo-industry stays hidden.
      store.setFilters({ sectors: new Set(['TECHNOLOGY']) });
      expect(store.filterOptions().industries).not.toContain('Exchange Traded Fund');
      // The Universe tag filters to the ETF-industry symbol; its real
      // sector also matches Sector=TECHNOLOGY now.
      store.setFilters({ sectors: new Set(), lists: new Set(['ETF']) });
      expect(store.buckets()).toEqual([
        { date: '2026-08-18', longs: 1, shorts: 0, longSymbols: ['XLK'], shortSymbols: [] },
      ]);
      store.setFilters({ lists: new Set(), sectors: new Set(['TECHNOLOGY']) });
      expect(store.buckets().find((b) => b.date === '2026-08-18')!.longSymbols).toContain('XLK');
    });

    it('UNCLASSIFIED appears exactly once per dimension when the attr table already carries it (#2073)', async () => {
      const artifact = fixtureArtifact();
      // Real artifacts store 'unclassified' literally for symbols whose
      // st-symbols doc lacks sector/industry/tier — the option list must
      // not append a second copy (a duplicate option row dead-clicks).
      artifact.symbols = {
        ...artifact.symbols,
        ZZZ: { sector: 'unclassified', industry: 'unclassified', marketCapTier: 'unclassified', lists: [] },
      };
      seed(artifact);
      await store.ensureLoaded();

      const once = (list: string[]) =>
        list.filter((v) => v === UNCLASSIFIED).length;
      const options = store.filterOptions();
      expect(once(options.sectors)).toBe(1);
      expect(once(options.industries)).toBe(1);
      expect(once(options.marketCapTiers)).toBe(1);
      // And the cascaded industry list under a concrete sector doesn't
      // resurrect it either.
      store.setFilters({ sectors: new Set(['TECHNOLOGY']) });
      expect(once(store.filterOptions().industries)).toBe(0);
    });

    it('filterOptions().signalTypes appends unregistered row t ids as raw-id entries (label fallback)', async () => {
      const artifact = fixtureArtifact();
      artifact.signals = [
        ...artifact.signals,
        { s: 'AAPL', d: '2026-08-18', dir: 'long', t: ['D_FUTURE_TYPE_X'] },
      ];
      seed(artifact);
      await store.ensureLoaded();

      expect(store.filterOptions().signalTypes).toEqual([
        { id: 'D_ST_TREND_RIDER_V1', label: 'Trend Rider V1' },
        { id: 'D_ST_TREND_RIDER_V2', label: 'Trend Rider V2' },
        { id: 'D_FUTURE_TYPE_X', label: 'D_FUTURE_TYPE_X' },
      ]);

      // The unregistered id still filters — the registry is display
      // metadata, not a gate.
      store.setFilters({ signalTypes: new Set(['D_FUTURE_TYPE_X']) });
      expect(store.buckets()).toEqual([
        { date: '2026-08-18', longs: 1, shorts: 0, longSymbols: ['AAPL'], shortSymbols: [] },
      ]);
    });

    it('fetches the artifact only once across repeated ensureLoaded calls (rapid toggling)', async () => {
      seed();
      await store.ensureLoaded();
      await store.ensureLoaded();
      await store.ensureLoaded();

      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it('surfaces loadError when the fetch rejects (asset missing / network)', async () => {
      fetchSpy.mockRejectedValue(new Error('network down'));
      await store.ensureLoaded();

      expect(store.artifact()).toBeNull();
      expect(store.loadError()).toBeTruthy();
      expect(store.buckets()).toEqual([]);
    });

    it('surfaces loadError on a non-OK response (generator never run)', async () => {
      seed(fixtureArtifact(), 404);
      await store.ensureLoaded();

      expect(store.artifact()).toBeNull();
      expect(store.loadError()).toBeTruthy();
    });

    it('version mismatch → loadError naming the regenerate path', async () => {
      seed({ ...fixtureArtifact(), version: 1 });
      await store.ensureLoaded();

      expect(store.artifact()).toBeNull();
      expect(store.loadError()).toContain('regenerate');
      expect(store.buckets()).toEqual([]);
    });
  });

  describe('filter → re-aggregate', () => {
    beforeEach(async () => {
      seed();
      await store.ensureLoaded();
    });

    it('sector filter narrows buckets to matching symbols only', () => {
      store.setFilters({ sectors: new Set(['TECHNOLOGY']) });

      expect(store.buckets()).toEqual([
        { date: '2026-08-14', longs: 2, shorts: 0, longSymbols: ['AAPL', 'MSFT'], shortSymbols: [] },
        { date: '2026-08-15', longs: 2, shorts: 0, longSymbols: ['AAPL', 'AMD'], shortSymbols: [] },
        { date: '2026-08-16', longs: 0, shorts: 1, longSymbols: [], shortSymbols: ['MSFT'] },
        { date: '2026-08-17', longs: 1, shorts: 0, longSymbols: ['AAPL'], shortSymbols: [] },
      ]);
    });

    it('UNCLASSIFIED sector selection catches attr-miss symbols', () => {
      store.setFilters({ sectors: new Set([UNCLASSIFIED]) });

      expect(store.buckets()).toEqual([
        { date: '2026-08-15', longs: 1, shorts: 0, longSymbols: ['UNK1'], shortSymbols: [] },
        { date: '2026-08-17', longs: 0, shorts: 1, longSymbols: [], shortSymbols: ['UNK1'] },
      ]);
    });

    it('list filter ORs within the dimension and ANDs across dimensions', () => {
      store.setFilters({ lists: new Set(['SECONDARY']) });
      // AMD + PFE only: one date fires both directions.
      expect(store.buckets()).toEqual([
        { date: '2026-08-15', longs: 1, shorts: 1, longSymbols: ['AMD'], shortSymbols: ['PFE'] },
      ]);

      store.setFilters({ lists: new Set(['SECONDARY']), sectors: new Set(['TECHNOLOGY']) });
      // SECONDARY ∩ TECHNOLOGY → AMD only.
      expect(store.buckets()).toEqual([
        { date: '2026-08-15', longs: 1, shorts: 0, longSymbols: ['AMD'], shortSymbols: [] },
      ]);
    });

    it('empty result keeps the store usable — zero buckets, full axis, controls live', () => {
      store.setFilters({ industries: new Set(['NO_SUCH_INDUSTRY']) });

      expect(store.buckets()).toEqual([]);
      // #2058: the axis is the trading-day calendar ∪ artifact signal
      // dates — filter-independent, so an empty result still renders
      // every trading day (and every signal date the calendar misses).
      expect(store.categories()).toEqual([
        '2026-08-14',
        '2026-08-15',
        '2026-08-16',
        '2026-08-17',
        '2026-08-20',
      ]);
      expect(store.loadError()).toBeNull();
    });

    it('signalTypes filter narrows buckets to rows whose t intersects the selection', () => {
      store.setFilters({ signalTypes: new Set(['D_ST_TREND_RIDER_V2']) });

      // Hand-counted: JNJ's co-fired rows count under V2 (t contains it).
      expect(store.buckets()).toEqual([
        { date: '2026-08-14', longs: 1, shorts: 1, longSymbols: ['MSFT'], shortSymbols: ['JNJ'] },
        { date: '2026-08-15', longs: 0, shorts: 1, longSymbols: [], shortSymbols: ['PFE'] },
        { date: '2026-08-16', longs: 0, shorts: 2, longSymbols: [], shortSymbols: ['JNJ', 'MSFT'] },
        { date: '2026-08-17', longs: 1, shorts: 0, longSymbols: ['JNJ'], shortSymbols: [] },
      ]);
    });

    it('signalTypes filter narrows buckets under V1 too (co-fired rows count)', () => {
      store.setFilters({ signalTypes: new Set(['D_ST_TREND_RIDER_V1']) });

      // Hand-counted: V1-only rows + JNJ's co-fired rows; V2-only rows drop.
      expect(store.buckets()).toEqual([
        { date: '2026-08-14', longs: 1, shorts: 1, longSymbols: ['AAPL'], shortSymbols: ['JNJ'] },
        { date: '2026-08-15', longs: 3, shorts: 0, longSymbols: ['AAPL', 'AMD', 'UNK1'], shortSymbols: [] },
        { date: '2026-08-16', longs: 0, shorts: 1, longSymbols: [], shortSymbols: ['JNJ'] },
        { date: '2026-08-17', longs: 2, shorts: 1, longSymbols: ['AAPL', 'JNJ'], shortSymbols: ['UNK1'] },
      ]);
    });

    it('type filter ANDs with a member dimension (US-3: V2 ∩ TECHNOLOGY)', () => {
      store.setFilters({
        signalTypes: new Set(['D_ST_TREND_RIDER_V2']),
        sectors: new Set(['TECHNOLOGY']),
      });

      // Hand-counted: MSFT's V2 rows only — JNJ/PFE are HEALTHCARE.
      expect(store.buckets()).toEqual([
        { date: '2026-08-14', longs: 1, shorts: 0, longSymbols: ['MSFT'], shortSymbols: [] },
        { date: '2026-08-16', longs: 0, shorts: 1, longSymbols: [], shortSymbols: ['MSFT'] },
      ]);
    });

    it('OR-within-selection: both types selected restores merged totals (co-fired rows counted once)', () => {
      store.setFilters({ signalTypes: new Set(['D_ST_TREND_RIDER_V1', 'D_ST_TREND_RIDER_V2']) });

      expect(store.buckets()).toEqual([
        { date: '2026-08-14', longs: 2, shorts: 1, longSymbols: ['AAPL', 'MSFT'], shortSymbols: ['JNJ'] },
        { date: '2026-08-15', longs: 3, shorts: 1, longSymbols: ['AAPL', 'AMD', 'UNK1'], shortSymbols: ['PFE'] },
        { date: '2026-08-16', longs: 0, shorts: 2, longSymbols: [], shortSymbols: ['JNJ', 'MSFT'] },
        { date: '2026-08-17', longs: 2, shorts: 1, longSymbols: ['AAPL', 'JNJ'], shortSymbols: ['UNK1'] },
      ]);
    });

    it('empty signalTypes selection is the merged view (regression-identical totals)', () => {
      store.setFilters({ signalTypes: new Set() });

      expect(store.buckets()).toEqual([
        { date: '2026-08-14', longs: 2, shorts: 1, longSymbols: ['AAPL', 'MSFT'], shortSymbols: ['JNJ'] },
        { date: '2026-08-15', longs: 3, shorts: 1, longSymbols: ['AAPL', 'AMD', 'UNK1'], shortSymbols: ['PFE'] },
        { date: '2026-08-16', longs: 0, shorts: 2, longSymbols: [], shortSymbols: ['JNJ', 'MSFT'] },
        { date: '2026-08-17', longs: 2, shorts: 1, longSymbols: ['AAPL', 'JNJ'], shortSymbols: ['UNK1'] },
      ]);
    });
  });

  describe('sector→industry cascade', () => {
    beforeEach(async () => {
      seed();
      await store.ensureLoaded();
    });

    it('a sector pick narrows industry options to that sector\'s industries — no foreign industries, no dead UNCLASSIFIED', () => {
      store.setFilters({ sectors: new Set(['TECHNOLOGY']) });

      // TECHNOLOGY symbols carry SOFTWARE + SEMIS only; PHARMA is foreign
      // and UNCLASSIFIED can't match (attr-missing symbols are UNCLASSIFIED
      // on every dimension — sector TECHNOLOGY excludes them).
      expect(store.filterOptions().industries).toEqual(['SEMIS', 'SOFTWARE']);
    });

    it('multi-sector unions the industries; sector UNCLASSIFIED offers UNCLASSIFIED industry', () => {
      store.setFilters({ sectors: new Set(['TECHNOLOGY', 'HEALTHCARE']) });
      expect(store.filterOptions().industries).toEqual(['PHARMA', 'SEMIS', 'SOFTWARE']);

      store.setFilters({ sectors: new Set([UNCLASSIFIED]) });
      expect(store.filterOptions().industries).toEqual([UNCLASSIFIED]);
    });

    it('a sector change prunes selected industries that can no longer match — a hidden pick must not keep filtering', () => {
      store.setFilters({ industries: new Set(['PHARMA', 'SOFTWARE']) });
      store.setFilters({ sectors: new Set(['TECHNOLOGY']) });

      // PHARMA is unreachable under TECHNOLOGY — pruned; SOFTWARE survives
      // and still constrains the aggregate (AAPL/MSFT only — AMD is SEMIS).
      expect([...store.filters().industries!]).toEqual(['SOFTWARE']);
      expect(store.buckets()).toEqual([
        { date: '2026-08-14', longs: 2, shorts: 0, longSymbols: ['AAPL', 'MSFT'], shortSymbols: [] },
        { date: '2026-08-15', longs: 1, shorts: 0, longSymbols: ['AAPL'], shortSymbols: [] },
        { date: '2026-08-16', longs: 0, shorts: 1, longSymbols: [], shortSymbols: ['MSFT'] },
        { date: '2026-08-17', longs: 1, shorts: 0, longSymbols: ['AAPL'], shortSymbols: [] },
      ]);
    });

    it('clearing sectors restores the full industry list', () => {
      store.setFilters({ sectors: new Set(['TECHNOLOGY']) });
      expect(store.filterOptions().industries).toEqual(['SEMIS', 'SOFTWARE']);

      store.setFilters({ sectors: new Set() });
      expect(store.filterOptions().industries).toEqual(['PHARMA', 'SEMIS', 'SOFTWARE', UNCLASSIFIED]);
    });

    it('an industry pick under an active sector still applies — pruning only fires on sector change', () => {
      store.setFilters({ sectors: new Set(['TECHNOLOGY']) });
      store.setFilters({ industries: new Set(['SEMIS']) });

      expect(store.buckets()).toEqual([
        { date: '2026-08-15', longs: 1, shorts: 0, longSymbols: ['AMD'], shortSymbols: [] },
      ]);
    });
  });

  describe('stacking', () => {
    beforeEach(async () => {
      seed();
      await store.ensureLoaded();
    });

    it('is null with no active filter — the component renders flat columns', () => {
      expect(store.stacking()).toBeNull();
      expect(store.segments()).toEqual([]);
    });

    it('follows the active filter dimension and emits per-member counts', () => {
      store.setFilters({ sectors: new Set(['TECHNOLOGY', 'HEALTHCARE']) });

      expect(store.stacking()).toEqual({
        dim: 'sectors',
        members: ['HEALTHCARE', 'TECHNOLOGY'],
      });
      // Hand-counted from the fixture (UNK1 fails the sector filter).
      expect(store.segments()).toEqual([
        { date: '2026-08-14', member: 'HEALTHCARE', longs: 0, shorts: 1 },
        { date: '2026-08-14', member: 'TECHNOLOGY', longs: 2, shorts: 0 },
        { date: '2026-08-15', member: 'HEALTHCARE', longs: 0, shorts: 1 },
        { date: '2026-08-15', member: 'TECHNOLOGY', longs: 2, shorts: 0 },
        { date: '2026-08-16', member: 'HEALTHCARE', longs: 0, shorts: 1 },
        { date: '2026-08-16', member: 'TECHNOLOGY', longs: 0, shorts: 1 },
        { date: '2026-08-17', member: 'HEALTHCARE', longs: 1, shorts: 0 },
        { date: '2026-08-17', member: 'TECHNOLOGY', longs: 1, shorts: 0 },
      ]);
    });

    it('picks sectors over a lower-priority dimension when several filters are active', () => {
      store.setFilters({
        sectors: new Set(['TECHNOLOGY']),
        marketCapTiers: new Set(['MEGA']),
      });

      expect(store.stacking()?.dim).toBe('sectors');
    });

    it('a multi-member industry pick under one sector stacks by industry — the singleton sector would be one color (#2073)', () => {
      store.setFilters({
        sectors: new Set(['TECHNOLOGY']),
        industries: new Set(['SOFTWARE', 'SEMIS']),
      });

      expect(store.stacking()).toEqual({
        dim: 'industries',
        members: ['SEMIS', 'SOFTWARE'],
      });
      // Hand-counted: sector=TECH ∧ industry∈{SW,SEMIS} — UNK1 excluded;
      // members only emit rows where they have data.
      expect(store.segments()).toEqual([
        { date: '2026-08-14', member: 'SOFTWARE', longs: 2, shorts: 0 },
        { date: '2026-08-15', member: 'SEMIS', longs: 1, shorts: 0 },
        { date: '2026-08-15', member: 'SOFTWARE', longs: 1, shorts: 0 },
        { date: '2026-08-16', member: 'SOFTWARE', longs: 0, shorts: 1 },
        { date: '2026-08-17', member: 'SOFTWARE', longs: 1, shorts: 0 },
      ]);
    });

    it('equal member counts keep the priority order — sectors over industries', () => {
      store.setFilters({
        sectors: new Set(['TECHNOLOGY', 'HEALTHCARE']),
        industries: new Set(['SOFTWARE', 'PHARMA']),
      });

      expect(store.stacking()?.dim).toBe('sectors');
    });

    it('a multi-member tier pick beats a singleton sector — same richest-breakdown rule', () => {
      store.setFilters({
        sectors: new Set(['TECHNOLOGY']),
        marketCapTiers: new Set(['MEGA', 'LARGE']),
      });

      expect(store.stacking()).toEqual({
        dim: 'marketCapTiers',
        members: ['LARGE', 'MEGA'],
      });
    });

    it('stays null under a type-only filter — signalTypes is filter-only, never a stack dim', () => {
      store.setFilters({ signalTypes: new Set(['D_ST_TREND_RIDER_V1']) });

      expect(store.stacking()).toBeNull();
      expect(store.segments()).toEqual([]);
    });

    it('drops back to null when the last filter clears', () => {
      store.setFilters({ industries: new Set(['PHARMA']) });
      expect(store.stacking()?.dim).toBe('industries');

      store.setFilters({ industries: new Set() });
      expect(store.stacking()).toBeNull();
      expect(store.segments()).toEqual([]);
    });
  });

  describe('overlay', () => {
    it('default SPY pick fetches bars over the artifact signal-date range on load', async () => {
      seed();
      await store.ensureLoaded();

      expect(getDailyBarsForRange$).toHaveBeenCalledWith('SPY', '2026-08-14', '2026-08-17');
      expect(store.overlaySymbol()).toBe('SPY');
      expect(store.overlayBars()).toEqual(OVERLAY_BARS);
      expect(store.overlayByDate()).toEqual({
        '2026-08-14': 100.5,
        '2026-08-16': 102.5,
        '2026-08-20': 105.5,
      });
    });

    it("'none' clears the overlay without a fetch", async () => {
      seed();
      await store.ensureLoaded();
      getDailyBarsForRange$.mockClear();

      store.setOverlaySymbol('none');

      expect(store.overlaySymbol()).toBe('none');
      expect(store.overlayBars()).toEqual([]);
      expect(store.overlayByDate()).toEqual({});
      expect(getDailyBarsForRange$).not.toHaveBeenCalled();
    });

    it('a new symbol refetches; a symbol with no symbol-data lands as empty bars (silently absent)', async () => {
      seed();
      await store.ensureLoaded();
      getDailyBarsForRange$.mockClear().mockReturnValueOnce(of([]));

      store.setOverlaySymbol('QQQ');
      await new Promise<void>((r) => setTimeout(r, 0));

      expect(getDailyBarsForRange$).toHaveBeenCalledWith('QQQ', '2026-08-14', '2026-08-17');
      expect(store.overlaySymbol()).toBe('QQQ');
      expect(store.overlayBars()).toEqual([]);
      expect(store.buckets().length).toBeGreaterThan(0);
    });

    it('a single sector pick swaps the overlay to its SPDR; unmapped + multi-picks fall back to SPY (#2073)', async () => {
      seed();
      await store.ensureLoaded();
      getDailyBarsForRange$.mockClear();

      store.setFilters({ sectors: new Set(['TECHNOLOGY']) });
      await new Promise<void>((r) => setTimeout(r, 0));
      expect(store.overlaySymbol()).toBe('XLK');
      expect(getDailyBarsForRange$).toHaveBeenCalledWith('XLK', '2026-08-14', '2026-08-17');

      // A second sector kills the single-sector mapping → SPY default,
      // restored from the cached calendar bars — no refetch.
      getDailyBarsForRange$.mockClear();
      store.setFilters({ sectors: new Set(['TECHNOLOGY', 'HEALTHCARE']) });
      await new Promise<void>((r) => setTimeout(r, 0));
      expect(store.overlaySymbol()).toBe('SPY');
      expect(store.overlayBars()).toEqual(OVERLAY_BARS);
      expect(getDailyBarsForRange$).not.toHaveBeenCalled();
    });

    it('an unmapped single sector also falls back to SPY (ETF / unclassified / REAL ESTATE carry no SPDR)', async () => {
      const artifact = fixtureArtifact();
      artifact.symbols = {
        ...artifact.symbols,
        REIT: { sector: 'REAL ESTATE', industry: 'REIT', marketCapTier: 'LARGE', lists: [] },
      };
      seed(artifact);
      await store.ensureLoaded();
      getDailyBarsForRange$.mockClear();

      store.setFilters({ sectors: new Set(['unclassified']) });
      await new Promise<void>((r) => setTimeout(r, 0));
      expect(store.overlaySymbol()).toBe('SPY');
      // SPY is the default → same symbol, no fetch needed.
      expect(getDailyBarsForRange$).not.toHaveBeenCalled();

      store.setFilters({ sectors: new Set(['REAL ESTATE']) });
      await new Promise<void>((r) => setTimeout(r, 0));
      expect(store.overlaySymbol()).toBe('SPY');
    });
  });

  // #2058 — the x-axis is the trading-day calendar (SPY daily bars over
  // the signal range) ∪ every bucket date, never the buckets alone:
  // zero-signal days keep their slots so gaps read as silence, not as
  // missing data.
  describe('trading-day axis', () => {
    it('fetches the SPY calendar once over the signal range — the default overlay reuses it', async () => {
      seed();
      await store.ensureLoaded();

      // One range read serves both the axis calendar and the SPY overlay.
      expect(getDailyBarsForRange$).toHaveBeenCalledTimes(1);
      expect(getDailyBarsForRange$).toHaveBeenCalledWith('SPY', '2026-08-14', '2026-08-17');
      expect(store.overlayBars()).toEqual(OVERLAY_BARS);
    });

    it('a signal day missing from the bar calendar still renders — union, not intersection', async () => {
      getDailyBarsForRange$.mockReturnValueOnce(
        of([{ d: '2026-08-14', o: 100, h: 101, l: 99, c: 100.5 }]),
      );
      seed();
      await store.ensureLoaded();

      // Calendar has only 08-14; every bucket date still lands on the axis.
      expect(store.categories()).toEqual([
        '2026-08-14',
        '2026-08-15',
        '2026-08-16',
        '2026-08-17',
      ]);
    });

    it('categories hold steady across filter narrowing — zero-signal days keep their slots', async () => {
      seed();
      await store.ensureLoaded();

      store.setFilters({ sectors: new Set(['TECHNOLOGY']) });
      expect(store.categories()).toEqual([
        '2026-08-14',
        '2026-08-15',
        '2026-08-16',
        '2026-08-17',
        '2026-08-20',
      ]);
    });

    it('a non-SPY overlay pick does not disturb the SPY axis calendar', async () => {
      seed();
      await store.ensureLoaded();
      getDailyBarsForRange$.mockClear().mockReturnValueOnce(of([]));

      store.setOverlaySymbol('QQQ');
      await new Promise<void>((r) => setTimeout(r, 0));

      expect(store.categories()).toEqual([
        '2026-08-14',
        '2026-08-15',
        '2026-08-16',
        '2026-08-17',
        '2026-08-20',
      ]);
    });

    it('a filtered-out signal date stays on the axis — categories union artifact signals, not buckets', async () => {
      seed();
      await store.ensureLoaded();

      // Narrow to one bucket day: every other signal date must remain —
      // the domain is filter-independent by contract (AC 2).
      store.setFilters({ lists: new Set(['SECONDARY']) });
      expect(store.buckets()).toEqual([
        { date: '2026-08-15', longs: 1, shorts: 1, longSymbols: ['AMD'], shortSymbols: ['PFE'] },
      ]);
      expect(store.categories()).toEqual([
        '2026-08-14',
        '2026-08-15',
        '2026-08-16',
        '2026-08-17',
        '2026-08-20',
      ]);
      // And the axis carries no invented dates — only calendar ∪ signals.
      expect(store.categories()).not.toContain('2026-08-18');
      expect(store.categories()).not.toContain('2026-08-19');
    });

    it('a failed calendar read degrades to the signal-date axis — warn, no throw', async () => {
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
      getDailyBarsForRange$.mockReturnValueOnce(throwError(() => new Error('shard read failed')));
      seed();
      await store.ensureLoaded();
      await new Promise<void>((r) => setTimeout(r, 0));

      expect(store.categories()).toEqual([
        '2026-08-14',
        '2026-08-15',
        '2026-08-16',
        '2026-08-17',
      ]);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('SPY calendar empty'),
      );
      warn.mockRestore();
    });

    it('SPY → none → SPY restores the overlay from the calendar — zero extra fetches', async () => {
      seed();
      await store.ensureLoaded();
      getDailyBarsForRange$.mockClear();

      store.setOverlaySymbol('none');
      expect(store.overlayBars()).toEqual([]);
      store.setOverlaySymbol('SPY');
      await new Promise<void>((r) => setTimeout(r, 0));

      expect(getDailyBarsForRange$).not.toHaveBeenCalled();
      expect(store.overlayBars()).toEqual(OVERLAY_BARS);
    });
  });

  describe('selection', () => {
    it('selectDate exposes that date\'s contributing symbol lists', async () => {
      seed();
      await store.ensureLoaded();

      store.selectDate('2026-08-15');
      expect(store.selectedDate()).toBe('2026-08-15');
      expect(store.selectedDateDetail()).toEqual({
        date: '2026-08-15',
        longSymbols: ['AAPL', 'AMD', 'UNK1'],
        shortSymbols: ['PFE'],
      });

      store.selectDate(null);
      expect(store.selectedDateDetail()).toBeNull();
    });

    it('selection follows the active filter (drill-down is filtered, not global)', async () => {
      seed();
      await store.ensureLoaded();

      store.setFilters({ sectors: new Set(['TECHNOLOGY']) });
      store.selectDate('2026-08-15');

      expect(store.selectedDateDetail()).toEqual({
        date: '2026-08-15',
        longSymbols: ['AAPL', 'AMD'],
        shortSymbols: [],
      });
    });

    it('selection follows the type filter (drill-down lists only symbols the selection fired)', async () => {
      seed();
      await store.ensureLoaded();

      store.setFilters({ signalTypes: new Set(['D_ST_TREND_RIDER_V2']) });
      store.selectDate('2026-08-15');

      expect(store.selectedDateDetail()).toEqual({
        date: '2026-08-15',
        longSymbols: [],
        shortSymbols: ['PFE'],
      });
    });
  });
});
