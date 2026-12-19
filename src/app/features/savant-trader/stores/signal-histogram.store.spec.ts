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
import { of } from 'rxjs';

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
      expect(store.categories()).toEqual([
        '2026-08-14',
        '2026-08-15',
        '2026-08-16',
        '2026-08-17',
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

    it('empty result keeps the store usable — zero buckets, controls live', () => {
      store.setFilters({ industries: new Set(['NO_SUCH_INDUSTRY']) });

      expect(store.buckets()).toEqual([]);
      expect(store.categories()).toEqual([]);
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
