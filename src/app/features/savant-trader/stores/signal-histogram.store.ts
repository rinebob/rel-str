/**
 * Signal Histogram Store
 *
 * Owns the whole Signals-mode lifecycle on the flex-chart-sandbox page
 * (#1922, IMPL-BACKTEST-FE §Module 1): the committed artifact loads once on
 * first entry (version-validated — a stale asset surfaces loadError instead
 * of silently rendering old data), filter sets re-aggregate through the
 * SHARED aggregateSignalRows, the ETF overlay reads `symbol-data` via
 * LocalBarReadService, and click selection exposes the contributing symbol
 * lists for the drill-down panel. The component stays a dumb view per the
 * feature-state convention.
 */
import { computed, inject } from '@angular/core';
import {
  signalStore,
  withComputed,
  withMethods,
  withState,
  patchState,
} from '@ngrx/signals';
import { firstValueFrom } from 'rxjs';

import {
  ETF_INDUSTRY,
  SIGNAL_HISTOGRAM_ARTIFACT_VERSION,
  UNCLASSIFIED,
  type SignalHistogramArtifact,
  type SignalHistogramSymbolAttrs,
  type SignalHistogramTypeEntry,
} from '@st/signal-histogram';
import {
  aggregateSignalRows,
  aggregateSignalRowsByMember,
  ETF_UNIVERSE_TAG,
  type SignalHistogramBucket,
  type SignalHistogramFilter,
  type SignalHistogramMemberBucket,
  type SignalHistogramStackDim,
} from '@st/signal-histogram-aggregate';
import {
  LocalBarReadService,
  type OhlcBar,
} from '../../../core/services/local-bar-read.service';

const ASSET_URL = 'assets/data/signal-histogram.json';
const NO_OVERLAY = 'none';
/** The axis's trading-day calendar source — SPY daily bars over the
 *  signal range (#2058). Doubles as the default overlay symbol. */
const AXIS_CALENDAR_SYMBOL = 'SPY';
const GENERATOR_HINT =
  'run the generator: functions/scripts/analysis/signal-histogram-generate.ts';

export interface SignalHistogramFilterOptions {
  sectors: string[];
  industries: string[];
  marketCapTiers: string[];
  lists: string[];
  /** Artifact's registry snapshot (id = row.t value, label = display).
   *  Row-carried ids missing from the table append as raw-id entries —
   *  the dropdown must never hide a type the data actually carries. */
  signalTypes: SignalHistogramTypeEntry[];
}

export interface SignalHistogramSelectedDetail {
  date: string;
  longSymbols: string[];
  shortSymbols: string[];
}

/** Tie-break order when several dimensions select the same number of
 *  members — the actual pick is richest-breakdown-first (see `stacking`). */
const STACK_DIM_PRIORITY: SignalHistogramStackDim[] = [
  'sectors',
  'industries',
  'marketCapTiers',
  'lists',
];

export interface SignalHistogramStacking {
  dim: SignalHistogramStackDim;
  /** sorted member names of the active filter group — series order */
  members: string[];
}

interface SignalHistogramState {
  artifact: SignalHistogramArtifact | null;
  loading: boolean;
  loadError: string | null;
  filters: SignalHistogramFilter;
  /** Picked overlay symbol, or 'none'. Default SPY per IMPL-FE. */
  overlaySymbol: string;
  overlayBars: OhlcBar[];
  overlayLoading: boolean;
  /** SPY daily bars over the signal range — the axis's trading-day
   *  calendar (#2058). Fetched once at load; the default SPY overlay
   *  reuses the same set instead of re-reading the range. */
  calendarBars: OhlcBar[];
  selectedDate: string | null;
}

const initialState: SignalHistogramState = {
  artifact: null,
  loading: false,
  loadError: null,
  filters: {},
  overlaySymbol: AXIS_CALENDAR_SYMBOL,
  overlayBars: [],
  overlayLoading: false,
  calendarBars: [],
  selectedDate: null,
};

function distinctSorted(
  symbols: Readonly<Record<string, SignalHistogramSymbolAttrs>>,
  pick: (a: SignalHistogramSymbolAttrs) => string,
): string[] {
  const values = new Set<string>();
  for (const attrs of Object.values(symbols)) values.add(pick(attrs));
  return [...values].sort();
}

/** UNCLASSIFIED is always a selectable bucket (attr-missing symbols
 *  land there) — but the attr table can ALSO carry it as a stored
 *  value, so dedupe or the dropdown renders the option twice (#2073 QA). */
function withUnclassified(values: string[]): string[] {
  return values.includes(UNCLASSIFIED) ? values : [...values, UNCLASSIFIED];
}

/** Sector → its Select Sector SPDR overlay (#2073 QA). Only baselines
 *  with tracked daily bars map; 'ETF'/'unclassified'/'REAL ESTATE'
 *  (no XLRE baseline) fall through to the SPY default. */
const SECTOR_OVERLAY: Readonly<Record<string, string>> = {
  'BASIC MATERIALS': 'XLB',
  'COMMUNICATION SERVICES': 'XLC',
  'CONSUMER CYCLICAL': 'XLY',
  'CONSUMER DEFENSIVE': 'XLP',
  ENERGY: 'XLE',
  'FINANCIAL SERVICES': 'XLF',
  HEALTHCARE: 'XLV',
  INDUSTRIALS: 'XLI',
  TECHNOLOGY: 'XLK',
  UTILITIES: 'XLU',
};

/** Industries reachable under a sector selection — the union of attr
 *  industries over the picked sectors (#2073 QA cascade). UNCLASSIFIED
 *  is offered only when the sector pick includes it: an attr-missing
 *  symbol is UNCLASSIFIED on every dimension, so under a concrete
 *  sector pick an UNCLASSIFIED industry option could only produce
 *  zero rows. Empty/absent sector selection → the full list. */
/** Industry option derivation excludes 'Exchange Traded Fund' — the
 *  pseudo-industry st-symbols writes for funds; ETF members are
 *  reachable through the virtual 'ETF' Universe tag (#2073 QA). Sectors
 *  no longer need exclusion: ETF_SECTOR_OVERRIDES remaps funds to real
 *  sectors (Universe=ETF still filters on the industry tag). */
function nonEtf(
  symbols: Readonly<Record<string, SignalHistogramSymbolAttrs>>,
): Record<string, SignalHistogramSymbolAttrs> {
  const out: Record<string, SignalHistogramSymbolAttrs> = {};
  for (const [s, a] of Object.entries(symbols)) {
    if (a.industry !== ETF_INDUSTRY) out[s] = a;
  }
  return out;
}

function industriesForSectors(
  symbols: Readonly<Record<string, SignalHistogramSymbolAttrs>>,
  sectors: ReadonlySet<string> | undefined,
): string[] {
  if (!sectors?.size) {
    return withUnclassified(distinctSorted(symbols, (a) => a.industry));
  }
  const out = new Set<string>();
  for (const attrs of Object.values(symbols)) {
    if (sectors.has(attrs.sector)) out.add(attrs.industry);
  }
  if (sectors.has(UNCLASSIFIED)) out.add(UNCLASSIFIED);
  return [...out].sort();
}

export const SignalHistogramStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),

  withComputed(({ artifact, filters, overlayBars }) => ({
    /** Staleness cue for the header — a visibly old generatedAt is honest. */
    generatedAt: computed(() => artifact()?.generatedAt ?? null),

    /** Options derive from the generated universe's attr table so stale
     *  selections can't reference phantom buckets; UNCLASSIFIED is always
     *  a selectable scalar bucket (contract: "also a selectable filter
     *  bucket") — a symbol missing from the table is only reachable through
     *  it. `lists` has no UNCLASSIFIED: attr-miss symbols carry `[]`.
     *  `signalTypes` is the exception: it derives from the artifact's
     *  registry snapshot + a row.t scan (unregistered-id fallback), not
     *  the attr table. */
    filterOptions: computed<SignalHistogramFilterOptions>(() => {
      const art = artifact();
      const symbols = art?.symbols ?? {};
      const lists = new Set<string>();
      for (const attrs of Object.values(symbols)) {
        for (const l of attrs.lists) lists.add(l);
        // ETF is a universe, not a sector (#2073 QA): the virtual tag
        // is offered under Universe whenever ETF-industry symbols exist.
        if (attrs.industry === ETF_INDUSTRY) lists.add(ETF_UNIVERSE_TAG);
      }
      const types = art?.signalTypes ?? [];
      const registered = new Set(types.map((t) => t.id));
      const unregistered = new Set<string>();
      for (const row of art?.signals ?? []) {
        for (const id of row.t) {
          if (!registered.has(id)) unregistered.add(id);
        }
      }
      // 'Exchange Traded Fund' is excluded from industry options — a
      // pseudo-industry, not a real one (#2073 QA F9).
      const listed = nonEtf(symbols);
      return {
        sectors: withUnclassified(distinctSorted(symbols, (a) => a.sector)),
        // Cascades off the sector selection (#2073 QA) — a picked sector
        // shows only its own industries so cross-sector picks can't be
        // fat-fingered into a guaranteed-empty combination.
        industries: industriesForSectors(listed, filters().sectors),
        marketCapTiers: withUnclassified(
          distinctSorted(symbols, (a) => a.marketCapTier),
        ),
        lists: [...lists].sort(),
        signalTypes: [
          ...types,
          ...[...unregistered].sort().map((id) => ({ id, label: id })),
        ],
      };
    }),

    buckets: computed<SignalHistogramBucket[]>(() => {
      const a = artifact();
      if (!a) return [];
      return aggregateSignalRows(a.signals, a.symbols, filters());
    }),

    /** Stacked-column grouping — the active dimension with the most
     *  selected members wins (#2073 QA): a one-member stack renders the
     *  whole chart a single color, so the richest breakdown is always
     *  the useful one (e.g. Sector={TECH} + Industry={SW,SE} stacks by
     *  industry, not the singleton sector). Ties keep
     *  STACK_DIM_PRIORITY order; null → flat longs/shorts columns. */
    stacking: computed<SignalHistogramStacking | null>(() => {
      const f = filters();
      let dim: SignalHistogramStackDim | null = null;
      let best = 0;
      for (const d of STACK_DIM_PRIORITY) {
        const size = f[d]?.size ?? 0;
        if (size > best) {
          best = size;
          dim = d;
        }
      }
      if (!dim) return null;
      return { dim, members: [...f[dim]!].sort() };
    }),

    /** Overlay close per date — the component maps it onto categories;
     *  every calendar day has a close so the line joins continuously
     *  (pre-#2058 it gapped on non-signal days). */
    overlayByDate: computed<Record<string, number>>(() => {
      const map: Record<string, number> = {};
      for (const b of overlayBars()) map[b.d] = b.c;
      return map;
    }),
  })),

  withComputed(({ artifact, filters, buckets, stacking, selectedDate, calendarBars }) => ({
    /** x-axis domain — trading-day calendar (SPY bars over the signal
     *  range) ∪ every ARTIFACT signal date, sorted (#2058): zero-signal
     *  days keep their slots, and the domain is filter-independent —
     *  unioning filtered buckets would let a selection knock a
     *  non-calendar signal day off the axis, which the AC forbids.
     *  Falls back to signal dates until the calendar lands. */
    categories: computed<string[]>(() => {
      const cal = calendarBars();
      const signalDates = new Set<string>();
      for (const r of artifact()?.signals ?? []) signalDates.add(r.d);
      if (!cal.length) return [...signalDates].sort();
      const dates = new Set(cal.map((b) => b.d));
      for (const d of signalDates) dates.add(d);
      return [...dates].sort();
    }),

    /** Per-(date, member) segment rows feeding the stacked series —
     *  only computed while a stack dimension is active. */
    segments: computed<SignalHistogramMemberBucket[]>(() => {
      const a = artifact();
      const s = stacking();
      if (!a || !s) return [];
      return aggregateSignalRowsByMember(a.signals, a.symbols, filters(), s.dim);
    }),

    selectedDateDetail: computed<SignalHistogramSelectedDetail | null>(() => {
      const date = selectedDate();
      if (!date) return null;
      const bucket = buckets().find((b) => b.date === date);
      if (!bucket) return null;
      return {
        date: bucket.date,
        longSymbols: bucket.longSymbols,
        shortSymbols: bucket.shortSymbols,
      };
    }),
  })),

  withMethods((state, barRead = inject(LocalBarReadService)) => {
    /** Signal rows are sorted by (d, s) — first/last bound the overlay's
     *  read range. */
    function overlayRange(): { from: string; to: string } | null {
      const signals = state.artifact()?.signals;
      if (!signals?.length) return null;
      return { from: signals[0].d, to: signals[signals.length - 1].d };
    }

    /** Bar read degraded to [] on rejection — the service contract is
     *  already [], so a throwing Observable lands the same. */
    async function readBarsOrEmpty(symbol: string, range: { from: string; to: string }): Promise<OhlcBar[]> {
      try {
        return await firstValueFrom(
          barRead.getDailyBarsForRange$(symbol, range.from, range.to),
        );
      } catch {
        return [];
      }
    }

    async function refreshOverlayBars(): Promise<void> {
      const symbol = state.overlaySymbol();
      const range = overlayRange();
      if (symbol === NO_OVERLAY || !range) {
        patchState(state, { overlayBars: [], overlayLoading: false });
        return;
      }
      patchState(state, { overlayLoading: true });
      let bars: OhlcBar[] = [];
      // The axis's trading-day calendar (#2058) piggybacks the overlay's
      // SPY read — same symbol, same range, one fetch — and reuses it
      // when already populated. Coupling: if the default overlay ever
      // becomes 'none', the calendar needs its own fetch path.
      if (symbol === AXIS_CALENDAR_SYMBOL && state.calendarBars().length) {
        bars = state.calendarBars();
      } else {
        bars = await readBarsOrEmpty(symbol, range);
        if (symbol === AXIS_CALENDAR_SYMBOL) {
          if (!bars.length) {
            // Empty calendar → axis degrades to signal dates only —
            // the pre-#2058 bug resurfaces, so it must be loud.
            console.warn('[SignalHistogramStore] SPY calendar empty — axis falls back to signal dates');
          }
          patchState(state, { calendarBars: bars });
        }
      }
      // A newer pick wins — don't clobber it with a stale response.
      if (state.overlaySymbol() !== symbol) return;
      patchState(state, { overlayBars: bars, overlayLoading: false });
    }

    return {
      /** Loads + version-validates the artifact once; repeated calls
       *  (rapid mode toggling) hit the dedupe guard and don't refetch. */
      async ensureLoaded(): Promise<void> {
        // A failed load retries on the next entry — a transient miss
        // shouldn't lock the mode out for the session.
        if (state.artifact() || state.loading()) return;
        patchState(state, { loading: true, loadError: null });
        try {
          const res = await fetch(ASSET_URL);
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          const artifact = (await res.json()) as SignalHistogramArtifact;
          if (artifact.version !== SIGNAL_HISTOGRAM_ARTIFACT_VERSION) {
            patchState(state, {
              loading: false,
              loadError: `signal-histogram artifact version ${artifact.version} ≠ contract v${SIGNAL_HISTOGRAM_ARTIFACT_VERSION} — regenerate the asset (${GENERATOR_HINT})`,
            });
            return;
          }
          patchState(state, { artifact });
          // `loading` stays true through the SPY calendar read so the
          // chart mounts once on the full trading-day axis — patching
          // artifact first would mount the signal-date axis and then
          // re-expand it, resetting the initial zoom window (#2058).
          await refreshOverlayBars();
          patchState(state, { loading: false });
        } catch (err) {
          console.error('[SignalHistogramStore] artifact load failed', err);
          patchState(state, {
            loading: false,
            loadError: `signal-histogram asset failed to load — ${GENERATOR_HINT}`,
          });
        }
      },

      /** Replaces the given filter dimensions; empty/absent sets are
       *  unconstrained (aggregateSignalRows semantics). */
      setFilters(patch: Partial<SignalHistogramFilter>): void {
        const next = { ...state.filters(), ...patch };
        // Sector→industry cascade (#2073 QA): a sector change prunes
        // industry picks the narrowed list no longer offers — a hidden
        // selection still filtering would be an invisible constraint.
        if (patch.sectors !== undefined) {
          const allowed = new Set(
            industriesForSectors(state.artifact()?.symbols ?? {}, next.sectors),
          );
          next.industries = new Set(
            [...(next.industries ?? [])].filter((i) => allowed.has(i)),
          );
        }
        patchState(state, { filters: next });
        // Sector pick → the sector's SPDR overlay (#2073 QA feature):
        // exactly one mapped sector drives the overlay; any other sector
        // state (multi-pick, cleared, unmapped) falls back to SPY.
        if (patch.sectors !== undefined) {
          const picked = [...(next.sectors ?? [])];
          const target =
            picked.length === 1
              ? (SECTOR_OVERLAY[picked[0]!] ?? AXIS_CALENDAR_SYMBOL)
              : AXIS_CALENDAR_SYMBOL;
          if (target !== state.overlaySymbol()) {
            patchState(state, { overlaySymbol: target });
            void refreshOverlayBars();
          }
        }
      },

      /** 'none' (or blank) clears; otherwise refetches over the artifact
       *  signal-date range. */
      setOverlaySymbol(symbol: string): void {
        const sym = symbol.trim().toUpperCase();
        const next = sym === '' || sym === 'NONE' ? NO_OVERLAY : sym;
        if (next === state.overlaySymbol()) return;
        patchState(state, { overlaySymbol: next });
        void refreshOverlayBars();
      },

      /** Click selection → contributing symbol lists for the panel. */
      selectDate(date: string | null): void {
        patchState(state, { selectedDate: date });
      },
    };
  }),
);
