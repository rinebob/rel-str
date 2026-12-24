import { DERIVED_ANY, SignalTimeframe, SignalDirection, SignalStatus, SIGNAL_FILTER_ALL, GroupDimension, NO_MEMBERSHIP, OPTIONS_ENABLED } from '../common/constants';
import type { StSignalItem, StSymbolProfile } from '../services/types';
import type { SymbolGroup } from '../stores/group.store';
import {
  matchesSignalFilter,
  filterSignals,
  profileMatchesSignalFilter,
  rowMatchesSignalFilter,
  rowHasDirection,
  buildSymbolGroups,
  BuildSymbolGroupsInput,
  mapSymbolProfile,
  formatTradingViewWatchlist,
  isUntriaged,
  shouldShowInListFilter,
  resolveDerivedSymbols,
  fillSignalClosePrices,
  tradingDaysWindow,
  getNextPdrWindowPt,
} from './utils';
import type { OhlcBar } from '../../../core/models/market-data.types';
import { StSymbolSource } from '../services/types';

const mockSignal = (
  overrides: Partial<StSignalItem> = {}
): StSignalItem => ({
  id: '2026-07-10',
  symbol: 'AAPL',
  barDate: '2026-07-10',
  marketDate: '2026-07-10',
  runId: 'run-1',
  timeframe: SignalTimeframe.DAILY,
  direction: SignalDirection.LONG,
  signalType: 'D_ZONE_V1_UPTICK',
  status: SignalStatus.CONFIRMED,
  indicators: {},
  ...overrides,
});

const TEST_CREATED_AT = '2026-01-01T00:00:00.000Z';

const mockProfile = (
  createdAt: string,
  overrides: Partial<Omit<StSymbolProfile, 'createdAt'>> = {}
): StSymbolProfile => ({
  symbol: 'AAPL',
  name: 'Apple Inc.',
  sector: 'Technology',
  industry: 'Consumer Electronics',
  marketCapTier: 'large',
  exchange: 'NASDAQ',
  enabled: true,
  createdAt,
  ...overrides,
});

describe('formatTradingViewWatchlist', () => {
  it('formats selected symbols with exchange prefixes', () => {
    const profiles = [
      mockProfile(TEST_CREATED_AT, { symbol: 'AAPL', exchange: 'NASDAQ' }),
      mockProfile(TEST_CREATED_AT, { symbol: 'T', exchange: 'NYSE' }),
    ];

    expect(formatTradingViewWatchlist(['aapl', 'T'], profiles)).toEqual({
      content: 'NASDAQ:AAPL,NYSE:T',
      unresolved: [],
    });
  });

  it('reports symbols without exchange metadata instead of exporting raw symbols', () => {
    const result = formatTradingViewWatchlist(['AAPL', 'MSFT'], [
      mockProfile(TEST_CREATED_AT, { symbol: 'AAPL', exchange: 'NASDAQ' }),
    ]);

    expect(result).toEqual({
      content: 'NASDAQ:AAPL',
      unresolved: ['MSFT'],
    });
  });
});

describe('matchesSignalFilter', () => {
  it('returns true when filter is ALL', () => {
    const signal = mockSignal();
    expect(matchesSignalFilter(signal, SIGNAL_FILTER_ALL)).toBe(true);
  });

  it('matches timeframe only', () => {
    const signal = mockSignal({ timeframe: SignalTimeframe.WEEKLY });
    expect(matchesSignalFilter(signal, { timeframe: SignalTimeframe.WEEKLY, direction: SignalDirection.ALL })).toBe(true);
    expect(matchesSignalFilter(signal, { timeframe: SignalTimeframe.DAILY, direction: SignalDirection.ALL })).toBe(false);
  });

  it('matches direction only', () => {
    const signal = mockSignal({ direction: SignalDirection.SHORT });
    expect(matchesSignalFilter(signal, { timeframe: SignalTimeframe.ALL, direction: SignalDirection.SHORT })).toBe(true);
    expect(matchesSignalFilter(signal, { timeframe: SignalTimeframe.ALL, direction: SignalDirection.LONG })).toBe(false);
  });

  it('matches both timeframe and direction', () => {
    const signal = mockSignal({ timeframe: SignalTimeframe.DAILY, direction: SignalDirection.LONG });
    expect(matchesSignalFilter(signal, { timeframe: SignalTimeframe.DAILY, direction: SignalDirection.LONG })).toBe(true);
    expect(matchesSignalFilter(signal, { timeframe: SignalTimeframe.WEEKLY, direction: SignalDirection.LONG })).toBe(false);
    expect(matchesSignalFilter(signal, { timeframe: SignalTimeframe.DAILY, direction: SignalDirection.SHORT })).toBe(false);
  });
});

describe('filterSignals', () => {
  it('returns all signals for ALL filter', () => {
    const signals = [mockSignal(), mockSignal({ direction: SignalDirection.SHORT })];
    expect(filterSignals(signals, SIGNAL_FILTER_ALL)).toEqual(signals);
  });

  it('filters by direction', () => {
    const long = mockSignal({ direction: SignalDirection.LONG });
    const short = mockSignal({ direction: SignalDirection.SHORT });
    const result = filterSignals([long, short], { timeframe: SignalTimeframe.ALL, direction: SignalDirection.LONG });
    expect(result).toEqual([long]);
  });
});

describe('profileMatchesSignalFilter', () => {
  it('matches daily direction from profile', () => {
    const profile = mockProfile(TEST_CREATED_AT, { lastDailySignalDirection: SignalDirection.LONG });
    expect(profileMatchesSignalFilter(profile, { timeframe: SignalTimeframe.DAILY, direction: SignalDirection.LONG })).toBe(true);
    expect(profileMatchesSignalFilter(profile, { timeframe: SignalTimeframe.WEEKLY, direction: SignalDirection.LONG })).toBe(false);
  });

  it('matches any direction with ALL timeframe when profile has either signal', () => {
    const profile = mockProfile(TEST_CREATED_AT, { lastWeeklySignalDirection: SignalDirection.SHORT });
    expect(profileMatchesSignalFilter(profile, { timeframe: SignalTimeframe.ALL, direction: SignalDirection.SHORT })).toBe(true);
  });
});

describe('rowHasDirection', () => {
  it('uses loaded signals when available', () => {
    const row = {
      profile: mockProfile(TEST_CREATED_AT),
      hasSignal: true,
      signals: [mockSignal({ direction: SignalDirection.SHORT })],
      isReviewed: false,
    };
    expect(rowHasDirection(row, SignalDirection.SHORT)).toBe(true);
    expect(rowHasDirection(row, SignalDirection.LONG)).toBe(false);
  });

  it('falls back to profile directions when signals are not loaded', () => {
    const row = {
      profile: mockProfile(TEST_CREATED_AT, { lastDailySignalDirection: SignalDirection.LONG }),
      hasSignal: true,
      signals: undefined,
      isReviewed: false,
    };
    expect(rowHasDirection(row, SignalDirection.LONG)).toBe(true);
    expect(rowHasDirection(row, SignalDirection.SHORT)).toBe(false);
  });
});

describe('buildSymbolGroups', () => {
  const baseInput = (overrides: Partial<BuildSymbolGroupsInput> = {}): BuildSymbolGroupsInput => ({
    signalSymbols: [],
    allSymbols: [],
    showAll: false,
    dimension: GroupDimension.SECTOR,
    symbolLists: {},
    exclusiveListKeys: [],
    optionsEnabledSymbols: new Set<string>(),
    activeListFilter: 'ALL',
    reviewFlagSymbols: new Set<string>(),
    historyCache: {},
    historyLoading: {},
    activeRunId: 'run-1',
    signalFilter: SIGNAL_FILTER_ALL,
    ...overrides,
  });

  it('groups symbols by dimension', () => {
    const input = baseInput({
      signalSymbols: [
        mockProfile(TEST_CREATED_AT, { symbol: 'AAPL', sector: 'Technology', marketCap: 1000 }),
        mockProfile(TEST_CREATED_AT, { symbol: 'MSFT', sector: 'Technology', marketCap: 900 }),
        mockProfile(TEST_CREATED_AT, { symbol: 'XOM', sector: 'Energy', marketCap: 500 }),
      ],
    });

    const groups = buildSymbolGroups(input);
    expect(groups.length).toBe(2);

    const technology = groups.find((g: SymbolGroup) => g.key === 'Technology');
    expect(technology?.rows.length).toBe(2);
    expect(technology?.rows[0].profile.symbol).toBe('AAPL');

    const energy = groups.find((g: SymbolGroup) => g.key === 'Energy');
    expect(energy?.rows.length).toBe(1);
  });

  it('applies signal filter at the row level', () => {
    const input = baseInput({
      signalSymbols: [
        mockProfile(TEST_CREATED_AT, { symbol: 'AAPL', sector: 'Technology', lastDailySignalDirection: SignalDirection.LONG }),
        mockProfile(TEST_CREATED_AT, { symbol: 'TSLA', sector: 'Technology', lastDailySignalDirection: SignalDirection.SHORT }),
      ],
      signalFilter: { timeframe: SignalTimeframe.ALL, direction: SignalDirection.LONG },
    });

    const groups = buildSymbolGroups(input);
    expect(groups[0].rows.length).toBe(1);
    expect(groups[0].rows[0].profile.symbol).toBe('AAPL');
  });

  it('filters signals per row when history is loaded', () => {
    const profile = mockProfile(TEST_CREATED_AT, { symbol: 'AAPL' });
    const longSignal = mockSignal({ direction: SignalDirection.LONG });
    const shortSignal = mockSignal({ direction: SignalDirection.SHORT });

    const input = baseInput({
      signalSymbols: [profile],
      historyCache: { 'AAPL::run-1': [longSignal, shortSignal] },
      signalFilter: { timeframe: SignalTimeframe.ALL, direction: SignalDirection.LONG },
    });

    const groups = buildSymbolGroups(input);
    const row = groups[0].rows[0];
    expect(row.signals?.length).toBe(1);
    expect(row.signals?.[0].direction).toBe(SignalDirection.LONG);
  });

  it('excludes non-signal symbols unless showAll is true', () => {
    const input = baseInput({
      signalSymbols: [mockProfile(TEST_CREATED_AT, { symbol: 'AAPL' })],
      allSymbols: [mockProfile(TEST_CREATED_AT, { symbol: 'SPY' })],
      showAll: false,
    });

    expect(buildSymbolGroups(input).length).toBe(1);
    expect(buildSymbolGroups(input)[0].rows[0].profile.symbol).toBe('AAPL');
  });

  it('includes non-signal symbols when showAll is true', () => {
    const input = baseInput({
      signalSymbols: [mockProfile(TEST_CREATED_AT, { symbol: 'AAPL' })],
      allSymbols: [mockProfile(TEST_CREATED_AT, { symbol: 'SPY' })],
      showAll: true,
    });

    const groups = buildSymbolGroups(input);
    // Both symbols lack a sector so they land in the same "Unknown" group —
    // the assertion that matters is that the non-signal symbol is included.
    const symbols = groups.flatMap((g) => g.rows.map((r) => r.profile.symbol));
    expect(symbols).toEqual(expect.arrayContaining(['AAPL', 'SPY']));
  });
  describe('derivedSymbols (#1988)', () => {
  it('threads derivedSymbols to the candidate filter — intersect narrows the groups', () => {
    const input = baseInput({
      signalSymbols: [
        mockProfile(TEST_CREATED_AT, { symbol: 'AAPL', sector: 'Technology', marketCap: 1000 }),
        mockProfile(TEST_CREATED_AT, { symbol: 'XOM', sector: 'Energy', marketCap: 500 }),
      ],
      symbolLists: { PRIMARY: ['AAPL', 'XOM'] },
      exclusiveListKeys: ['PRIMARY'],
      activeListFilter: 'PRIMARY',
      derivedSymbols: new Set(['AAPL']),
    });
    const groups = buildSymbolGroups(input);
    expect(groups.length).toBe(1);
    expect(groups[0].label).toBe('Technology');
    expect(groups[0].rows.map((r) => r.profile.symbol)).toEqual(['AAPL']);
  });

  it('empty derived set produces zero groups — no fallback', () => {
    const input = baseInput({
      signalSymbols: [mockProfile(TEST_CREATED_AT, { symbol: 'AAPL' })],
      symbolLists: { PRIMARY: ['AAPL'] },
      exclusiveListKeys: ['PRIMARY'],
      activeListFilter: 'PRIMARY',
      derivedSymbols: new Set<string>(),
    });
    expect(buildSymbolGroups(input)).toEqual([]);
  });
  });

});

describe('mapSymbolProfile', () => {
  it('maps string fields and defaults enabled to true', () => {
    const raw: Record<string, unknown> = {
      symbol: 'AAPL',
      createdAt: '2026-07-13T20:00:00Z',
      source: StSymbolSource.PARTNER_UNIVERSE,
      name: 'Apple Inc.',
      sector: 'Technology',
      marketCap: 3000e9,
      marketCapTier: 'mega',
    };
    const profile = mapSymbolProfile(raw);
    expect(profile.symbol).toBe('AAPL');
    expect(profile.enabled).toBe(true);
    expect(profile.createdAt).toBe('2026-07-13T20:00:00Z');
    expect(profile.source).toBe(StSymbolSource.PARTNER_UNIVERSE);
    expect(profile.name).toBe('Apple Inc.');
    expect(profile.marketCap).toBe(3000e9);
    expect(profile.marketCapTier).toBe('mega');
  });

  it('converts a Firestore Timestamp duck-type to an ISO string', () => {
    const raw: Record<string, unknown> = {
      symbol: 'TSLA',
      createdAt: { toDate: () => new Date('2026-07-13T20:00:00Z') },
    };
    const profile = mapSymbolProfile(raw);
    expect(profile.createdAt).toBe(new Date('2026-07-13T20:00:00Z').toISOString());
  });

  it('ignores non-canonical source values', () => {
    const raw: Record<string, unknown> = {
      symbol: 'SPY',
      source: 'partner-universe-260713',
    };
    const profile = mapSymbolProfile(raw);
    expect(profile.source).toBeUndefined();
  });

  it('leaves missing fields undefined', () => {
    const raw: Record<string, unknown> = { symbol: 'META' };
    const profile = mapSymbolProfile(raw);
    expect(profile.name).toBeUndefined();
    expect(profile.marketCap).toBeUndefined();
    expect(profile.createdAt).toBe('');
  });

  it('maps zone-window statuses + bar dates; invalid status values drop out', () => {
    const profile = mapSymbolProfile({
      symbol: 'AAPL',
      weeklyZoneWindow: 'long',
      weeklyZoneWindowBarDate: '2026-12-05',
      monthlyZoneWindow: 'short',
      monthlyZoneWindowBarDate: '2026-11-28',
    });
    expect(profile.weeklyZoneWindow).toBe('long');
    expect(profile.weeklyZoneWindowBarDate).toBe('2026-12-05');
    expect(profile.monthlyZoneWindow).toBe('short');
    expect(profile.monthlyZoneWindowBarDate).toBe('2026-11-28');

    const bad = mapSymbolProfile({ symbol: 'X', weeklyZoneWindow: 'bullish' });
    expect(bad.weeklyZoneWindow).toBeUndefined();

    const absent = mapSymbolProfile({ symbol: 'Y' });
    expect(absent.weeklyZoneWindow).toBeUndefined();
    expect(absent.weeklyZoneWindowBarDate).toBeUndefined();
  });
});

describe('isUntriaged', () => {
  const lists = { PRIMARY: ['AAPL', 'MSFT'], AVOID: ['TSLA'], Monitor: ['NVDA'] };
  const exclusiveKeys = ['PRIMARY', 'AVOID'];

  it('returns true for a symbol outside every exclusive list', () => {
    expect(isUntriaged('NVDA', lists, exclusiveKeys)).toBe(true);
  });

  it('returns false for membership in any exclusive list, case-insensitive on the symbol', () => {
    expect(isUntriaged('aapl', lists, exclusiveKeys)).toBe(false);
    expect(isUntriaged('TSLA', lists, exclusiveKeys)).toBe(false);
  });

  it('ignores nonexclusive memberships regardless of their key', () => {
    expect(isUntriaged('NVDA', lists, exclusiveKeys)).toBe(true);
    expect(isUntriaged('MSFT', lists, exclusiveKeys)).toBe(false);
  });
});

describe('shouldShowInListFilter', () => {
  const lists = { PRIMARY: ['AAPL', 'MSFT'], AVOID: ['TSLA'], 'user-list': ['NVDA'] };
  const exclusiveKeys = ['PRIMARY', 'AVOID'];
  const enabled = new Set(['AAPL', 'MSFT']);
  const noEnabled = new Set<string>();

  it('ALL shows every symbol', () => {
    expect(shouldShowInListFilter('NVDA', lists, 'ALL', exclusiveKeys, noEnabled)).toBe(true);
    expect(shouldShowInListFilter('AAPL', lists, 'ALL', exclusiveKeys, noEnabled)).toBe(true);
  });

  it('a catalog list key shows only its members', () => {
    expect(shouldShowInListFilter('AAPL', lists, 'PRIMARY', exclusiveKeys, noEnabled)).toBe(true);
    expect(shouldShowInListFilter('NVDA', lists, 'user-list', exclusiveKeys, noEnabled)).toBe(true);
    expect(shouldShowInListFilter('TSLA', lists, 'PRIMARY', exclusiveKeys, noEnabled)).toBe(false);
  });

  it('NO_MEMBERSHIP uses the supplied exclusive-role keys only', () => {
    expect(shouldShowInListFilter('NVDA', lists, NO_MEMBERSHIP, exclusiveKeys, noEnabled)).toBe(true);
    expect(shouldShowInListFilter('AAPL', lists, NO_MEMBERSHIP, exclusiveKeys, noEnabled)).toBe(false);
    expect(shouldShowInListFilter('TSLA', lists, NO_MEMBERSHIP, exclusiveKeys, noEnabled)).toBe(false);
  });

  it('OPTIONS_ENABLED shows only symbols in the enabled set — list membership is irrelevant', () => {
    expect(shouldShowInListFilter('AAPL', lists, OPTIONS_ENABLED, exclusiveKeys, enabled)).toBe(true);
    expect(shouldShowInListFilter('NVDA', lists, OPTIONS_ENABLED, exclusiveKeys, enabled)).toBe(false);
  });

  it('OPTIONS_ENABLED excludes symbols with no optionsEnabled flag', () => {
    expect(shouldShowInListFilter('TSLA', lists, OPTIONS_ENABLED, exclusiveKeys, enabled)).toBe(false);
    expect(shouldShowInListFilter('AAPL', lists, OPTIONS_ENABLED, exclusiveKeys, noEnabled)).toBe(false);
  });

  it('OPTIONS_ENABLED membership is case-insensitive', () => {
    expect(shouldShowInListFilter('aapl', lists, OPTIONS_ENABLED, exclusiveKeys, enabled)).toBe(true);
  });

  describe('derivedSymbols intersect (#1988)', () => {
    const derived = new Set(['AAPL']);

    it('narrows the list pick both directions — member-not-derived and derived-not-member both drop', () => {
      // AAPL in PRIMARY ∩ derived → kept; MSFT in PRIMARY but not derived → dropped.
      expect(shouldShowInListFilter('AAPL', lists, 'PRIMARY', exclusiveKeys, noEnabled, derived)).toBe(true);
      expect(shouldShowInListFilter('MSFT', lists, 'PRIMARY', exclusiveKeys, noEnabled, derived)).toBe(false);
      // TSLA in derived would still need list membership — derived never widens the pool.
      const derivedWithTsla = new Set(['AAPL', 'TSLA']);
      expect(shouldShowInListFilter('TSLA', lists, 'PRIMARY', exclusiveKeys, noEnabled, derivedWithTsla)).toBe(false);
    });

    it('narrows ALL — the sentinel pool still intersects', () => {
      expect(shouldShowInListFilter('AAPL', lists, 'ALL', exclusiveKeys, noEnabled, derived)).toBe(true);
      expect(shouldShowInListFilter('NVDA', lists, 'ALL', exclusiveKeys, noEnabled, derived)).toBe(false);
    });

    it('narrows OPTIONS_ENABLED and NO_MEMBERSHIP the same way', () => {
      expect(shouldShowInListFilter('AAPL', lists, OPTIONS_ENABLED, exclusiveKeys, enabled, derived)).toBe(true);
      expect(shouldShowInListFilter('MSFT', lists, OPTIONS_ENABLED, exclusiveKeys, enabled, derived)).toBe(false);
      // NVDA is untriaged + in derived → kept; AAPL is triaged → dropped regardless.
      const derivedNvda = new Set(['NVDA']);
      expect(shouldShowInListFilter('NVDA', lists, NO_MEMBERSHIP, exclusiveKeys, noEnabled, derivedNvda)).toBe(true);
      expect(shouldShowInListFilter('AAPL', lists, NO_MEMBERSHIP, exclusiveKeys, noEnabled, derivedNvda)).toBe(false);
    });

    it('empty derived set → empty intersect, no fallback to the list pool', () => {
      const empty = new Set<string>();
      expect(shouldShowInListFilter('AAPL', lists, 'PRIMARY', exclusiveKeys, noEnabled, empty)).toBe(false);
      expect(shouldShowInListFilter('AAPL', lists, 'ALL', exclusiveKeys, noEnabled, empty)).toBe(false);
    });

    it('undefined derived leaves the pool unchanged — no signature break', () => {
      expect(shouldShowInListFilter('MSFT', lists, 'PRIMARY', exclusiveKeys, noEnabled, undefined)).toBe(true);
      expect(shouldShowInListFilter('NVDA', lists, 'ALL', exclusiveKeys, noEnabled)).toBe(true);
    });

    it('derived membership is case-insensitive like list membership', () => {
      expect(shouldShowInListFilter('aapl', lists, 'ALL', exclusiveKeys, noEnabled, derived)).toBe(true);
      // Set-side contract pinned: derived sets carry uppercase symbols (the
      // store's zw derivation + catalog values are uppercase by construction);
      // a lowercase set silently narrows to nothing.
      expect(shouldShowInListFilter('AAPL', lists, 'ALL', exclusiveKeys, noEnabled, new Set(['aapl']))).toBe(false);
    });
  });
});

describe('resolveDerivedSymbols (#1990)', () => {
  const lists = { PRIMARY: ['AAPL'], 'zw:w-long': ['AAPL', 'MSFT'] };

  it('DERIVED_ANY → undefined — no narrowing', () => {
    expect(resolveDerivedSymbols(lists, DERIVED_ANY)).toBeUndefined();
  });

  it('a real key resolves its membership set', () => {
    expect(resolveDerivedSymbols(lists, 'zw:w-long')).toEqual(new Set(['AAPL', 'MSFT']));
  });

  it('a key absent from the record narrows to empty — never pass-through', () => {
    expect(resolveDerivedSymbols(lists, 'zw:w-short')).toEqual(new Set());
  });
});

describe('fillSignalClosePrices', () => {
  const bar = (d: string, c: number): OhlcBar => ({ d, o: c - 1, h: c + 1, l: c - 2, c });

  it('fills a daily signal closePrice from the firing bar', () => {
    const signals = [mockSignal({ barDate: '2026-10-02' })];
    const result = fillSignalClosePrices(signals, [bar('2026-10-02', 213.44)], []);
    expect(result[0].closePrice).toBe(213.44);
  });

  it('fills a weekly signal closePrice from the weekly bar, not a daily bar on the same date', () => {
    const signals = [mockSignal({ timeframe: SignalTimeframe.WEEKLY, barDate: '2026-09-29' })];
    const result = fillSignalClosePrices(
      signals,
      [bar('2026-09-29', 999)],
      [bar('2026-09-29', 187.5)],
    );
    expect(result[0].closePrice).toBe(187.5);
  });

  it('preserves an already-populated closePrice', () => {
    const signals = [mockSignal({ closePrice: 100 })];
    const result = fillSignalClosePrices(signals, [bar('2026-07-10', 200)], []);
    expect(result[0].closePrice).toBe(100);
  });

  it('leaves closePrice undefined when no bar matches the barDate', () => {
    const signals = [mockSignal({ barDate: '2026-10-02' })];
    const result = fillSignalClosePrices(signals, [bar('2026-10-01', 50)], []);
    expect(result[0].closePrice).toBeUndefined();
  });

  it('returns the same array reference when nothing needs filling', () => {
    const signals = [mockSignal({ closePrice: 1 })];
    expect(fillSignalClosePrices(signals, [bar('2026-07-10', 5)], [])).toBe(signals);
  });
});

describe('tradingDaysWindow (#2006 — lookback window enumeration)', () => {
  const bar = (d: string): OhlcBar => ({ d, o: 1, h: 1, l: 1, c: 1 });
  // Thu 2026-12-10, Fri 12-11, weekend, Mon 12-14 (asOf) — bars skip the
  // weekend because the series itself is the trading-day truth.
  const bars = ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14'].map(bar);

  it('returns the last `count` bar dates ≤ asOf, oldest-first', () => {
    expect(tradingDaysWindow(bars, '2026-12-14', 3)).toEqual(['2026-12-10', '2026-12-11', '2026-12-14']);
  });

  it('skips weekends/holidays — absent dates contribute nothing', () => {
    // Sat 12-12 and Sun 12-13 have no bars; a 2-day window from Fri 12-11
    // reaches back to Thu 12-10, not Wed.
    expect(tradingDaysWindow(bars, '2026-12-11', 2)).toEqual(['2026-12-10', '2026-12-11']);
  });

  it('asOf on a non-trading day still anchors — the window ends at the last bar ≤ asOf', () => {
    // Viewing a run whose marketDate was a Saturday: the window trails
    // the bars, not the calendar — last day is Fri 12-11.
    expect(tradingDaysWindow(bars, '2026-12-13', 2)).toEqual(['2026-12-10', '2026-12-11']);
  });

  it('returns everything ≤ asOf when count exceeds the available history', () => {
    expect(tradingDaysWindow(bars, '2026-12-14', 99)).toEqual(
      ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14'],
    );
  });

  it('drops bars after asOf — a stale run view never peeks forward', () => {
    expect(tradingDaysWindow(bars, '2026-12-10', 3)).toEqual(['2026-12-08', '2026-12-09', '2026-12-10']);
  });

  it('empty bars or an asOf before the series → empty window, no crash', () => {
    expect(tradingDaysWindow([], '2026-12-14', 3)).toEqual([]);
    expect(tradingDaysWindow(bars, '2020-01-01', 3)).toEqual([]);
  });
});

describe('getNextPdrWindowPt', () => {
  // December 2026 → PST (UTC-8). Mon=12-21, Tue=12-22, Fri=12-18.

  it('returns the 1:15 PM PT tick after the noon window passes', () => {
    const now = new Date('2026-12-21T20:30:00Z'); // Mon 12:30 PT
    expect(getNextPdrWindowPt(now)).toEqual(new Date('2026-12-21T21:15:00Z'));
  });

  it('rolls to 8 AM the next weekday after the 1:15 PM tick', () => {
    const now = new Date('2026-12-21T22:00:00Z'); // Mon 14:00 PT
    expect(getNextPdrWindowPt(now)).toEqual(new Date('2026-12-22T16:00:00Z'));
  });

  it('returns 8 AM same day before the first window', () => {
    const now = new Date('2026-12-21T15:00:00Z'); // Mon 07:00 PT
    expect(getNextPdrWindowPt(now)).toEqual(new Date('2026-12-21T16:00:00Z'));
  });

  it('returns noon between the 10 AM and 12 PM windows', () => {
    const now = new Date('2026-12-21T19:00:00Z'); // Mon 11:00 PT
    expect(getNextPdrWindowPt(now)).toEqual(new Date('2026-12-21T20:00:00Z'));
  });

  it('skips the weekend — Friday afternoon rolls to Monday 8 AM', () => {
    const now = new Date('2026-12-18T22:00:00Z'); // Fri 14:00 PT
    expect(getNextPdrWindowPt(now)).toEqual(new Date('2026-12-21T16:00:00Z'));
  });

  it('honors PDT — the 1:15 PM PT tick resolves through the UTC-7 offset', () => {
    const now = new Date('2026-07-20T19:30:00Z'); // Mon 12:30 PT (PDT)
    expect(getNextPdrWindowPt(now)).toEqual(new Date('2026-07-20T20:15:00Z'));
  });
});
