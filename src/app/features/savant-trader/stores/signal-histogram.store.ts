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
  SIGNAL_HISTOGRAM_ARTIFACT_VERSION,
  UNCLASSIFIED,
  type SignalHistogramArtifact,
  type SignalHistogramSymbolAttrs,
  type SignalHistogramTypeEntry,
} from '@st/signal-histogram';
import {
  aggregateSignalRows,
  aggregateSignalRowsByMember,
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

/** The stack grouping follows whichever filter dimension is active —
 *  this fixed priority picks one when several are set. */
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
  selectedDate: string | null;
}

const initialState: SignalHistogramState = {
  artifact: null,
  loading: false,
  loadError: null,
  filters: {},
  overlaySymbol: 'SPY',
  overlayBars: [],
  overlayLoading: false,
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
      }
      const types = art?.signalTypes ?? [];
      const registered = new Set(types.map((t) => t.id));
      const unregistered = new Set<string>();
      for (const row of art?.signals ?? []) {
        for (const id of row.t) {
          if (!registered.has(id)) unregistered.add(id);
        }
      }
      return {
        sectors: [...distinctSorted(symbols, (a) => a.sector), UNCLASSIFIED],
        industries: [...distinctSorted(symbols, (a) => a.industry), UNCLASSIFIED],
        marketCapTiers: [
          ...distinctSorted(symbols, (a) => a.marketCapTier),
          UNCLASSIFIED,
        ],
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

    /** Stacked-column grouping — the first active filter dimension by
     *  STACK_DIM_PRIORITY; null → the component renders flat longs/shorts
     *  columns. */
    stacking: computed<SignalHistogramStacking | null>(() => {
      const f = filters();
      const dim = STACK_DIM_PRIORITY.find((d) => (f[d]?.size ?? 0) > 0);
      if (!dim) return null;
      return { dim, members: [...f[dim]!].sort() };
    }),

    /** Overlay close per date — the component maps it onto categories;
     *  non-signal days simply gap (IMPL-FE domain-mismatch decision). */
    overlayByDate: computed<Record<string, number>>(() => {
      const map: Record<string, number> = {};
      for (const b of overlayBars()) map[b.d] = b.c;
      return map;
    }),
  })),

  withComputed(({ artifact, filters, buckets, stacking, selectedDate }) => ({
    /** x-axis domain — bucket dates are already sorted (d,s) from
     *  aggregateSignalRows; independent of the overlay's trading calendar. */
    categories: computed<string[]>(() => buckets().map((b) => b.date)),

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

    async function refreshOverlayBars(): Promise<void> {
      const symbol = state.overlaySymbol();
      const range = overlayRange();
      if (symbol === NO_OVERLAY || !range) {
        patchState(state, { overlayBars: [], overlayLoading: false });
        return;
      }
      patchState(state, { overlayLoading: true });
      let bars: OhlcBar[] = [];
      try {
        bars = await firstValueFrom(
          barRead.getDailyBarsForRange$(symbol, range.from, range.to),
        );
      } catch {
        // Overlay absence is silent by design — a rejecting Observable
        // lands the same as empty bars (service contract is already []).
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
          patchState(state, { artifact, loading: false });
          await refreshOverlayBars();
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
        patchState(state, { filters: { ...state.filters(), ...patch } });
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
