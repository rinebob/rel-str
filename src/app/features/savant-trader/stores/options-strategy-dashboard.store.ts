/**
 * Signal-based store for the options strategy dashboard. Holds positions,
 * equity curve, stats, and loading/error state. Follows the existing
 * StStore pattern with NgRx SignalStore.
 *
 * Stats + equity curve read the canonical `getPaperStats` rollup docs
 * (#1564): a Population selector picks the scope family and the
 * instance selector narrows to `inst-{id}` under Strategies. Position
 * tables stay strategy-only by design.
 */

import { computed, inject, DestroyRef } from '@angular/core';
import {
  signalStore,
  withState,
  withComputed,
  withMethods,
  patchState,
} from '@ngrx/signals';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, finalize, forkJoin, map, of, Subscription } from 'rxjs';
import { DsToastService } from '../../../shared/ds/ds-toast.service';


import { OptionsStrategyService } from '../services/options-strategy.service';
import { PaperTradingService } from '../services/paper-trading.service';
import { ChartService } from '../services/chart.service';
import type { Position } from '../services/options-strategy.types';
import { strategyOf } from '../utils/strategy-position-display.util';
import { PaperTradeSource, type PaperStats, type EquityCurvePoint } from '@paper-trading/contracts';
import { statsScopeAll, statsScopeSource } from '@paper-trading/ids';

// ── State ────────────────────────────────────────────────────────────────────

export type StatsPopulation = 'ALL' | 'STRATEGY' | 'SIGNAL';

/** Sorted date list + date→close map for a symbol (symbol-data daily shards). */
export interface SymbolCloses {
  dates: string[];
  byDate: Record<string, number>;
}

export interface OptionsStrategyDashboardState {
  /** Client-side strategy-code table filter (null = all strategies). */
  selectedStrategy: string | null;
  /** Client-side symbol table filter (null = all symbols). */
  selectedSymbol: string | null;
  /** Stats population — which scope family feeds the stat cards + curve. */
  selectedPopulation: StatsPopulation;
  openPositions: Position[];
  closedPositions: Position[];
  equityCurve: EquityCurvePoint[];
  stats: PaperStats | null;
  /** Underlying daily closes per symbol (symbol-data daily shards). */
  symbolCloses: Record<string, SymbolCloses>;
  isLoadingPositions: boolean;
  isLoadingStats: boolean;
  error: string | null;
}

const initialState: OptionsStrategyDashboardState = {
  selectedStrategy: null,
  selectedSymbol: null,
  selectedPopulation: 'STRATEGY',
  openPositions: [],
  closedPositions: [],
  equityCurve: [],
  stats: null,
  symbolCloses: {},
  isLoadingPositions: false,
  isLoadingStats: false,
  error: null,
};

// ── Store ────────────────────────────────────────────────────────────────────

export const OptionsStrategyDashboardStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),

  withComputed((state) => ({
    /** True when either positions or equity curve is loading. */
    isLoading: computed(
      () => state.isLoadingPositions() || state.isLoadingStats(),
    ),

    /**
     * True when there is no data at all (day one, before first scheduled
     * run). Positions + curve only — a stats doc may carry counters
     * without an equityCurve under non-STRATEGY populations.
     */
    isEmpty: computed(
      () =>
        state.openPositions().length === 0 &&
        state.closedPositions().length === 0 &&
        state.equityCurve().length === 0,
    ),

    /**
     * Canonical stats-doc scope for the current population. Strategy-code
     * and symbol selections filter the tables client-side — no strategy- or
     * strategy×symbol-level stats scopes exist upstream, so the stat
     * cards + curve stay at the population scope.
     */
    statsScope: computed(() => {
      if (state.selectedPopulation() === 'STRATEGY') {
        return statsScopeSource(PaperTradeSource.STRATEGY);
      }
      return state.selectedPopulation() === 'SIGNAL'
        ? statsScopeSource(PaperTradeSource.SIGNAL)
        : statsScopeAll();
    }),

    /** Open-trade count from the stats doc for the stat strip. */
    openCount: computed(() => state.stats()?.openTradeCount ?? 0),

    /** Closed-trade count from the stats doc for the stat strip. */
    closedCount: computed(() => state.stats()?.closedTradeCount ?? 0),

    /** Max drawdown from stats, formatted for display. */
    maxDrawdown: computed(() => state.stats()?.maxDrawdown ?? 0),

    /** Unique strategy codes across loaded positions, for the selector. */
    availableStrategies: computed(() => {
      const all = [...state.openPositions(), ...state.closedPositions()];
      const codes = new Set(
        all.map((p) => strategyOf(p)).filter((c): c is string => !!c),
      );
      return [...codes].sort();
    }),

    /** Unique symbols across loaded positions, for the filter. */
    availableSymbols: computed(() => {
      const all = [...state.openPositions(), ...state.closedPositions()];
      const syms = new Set(all.map((p) => p.symbol).filter((s) => !!s));
      return [...syms].sort();
    }),

    /** Positions after the client-side symbol + strategy filters. */
    filteredOpenPositions: computed(() => {
      const sym = state.selectedSymbol();
      const strat = state.selectedStrategy();
      return state
        .openPositions()
        .filter(
          (p) =>
            (!sym || p.symbol === sym) &&
            (!strat || strategyOf(p) === strat),
        );
    }),
    filteredClosedPositions: computed(() => {
      const sym = state.selectedSymbol();
      const strat = state.selectedStrategy();
      return state
        .closedPositions()
        .filter(
          (p) =>
            (!sym || p.symbol === sym) &&
            (!strat || strategyOf(p) === strat),
        );
    }),
  })),

  withMethods(
    (
      state,
      service = inject(OptionsStrategyService),
      paperService = inject(PaperTradingService),
      chartService = inject(ChartService),
      snackBar = inject(DsToastService),
      destroyRef = inject(DestroyRef),
    ) => {
      // Track in-flight subscriptions so we can cancel before starting new ones.
      let positionsSub: Subscription | null = null;
      let statsSub: Subscription | null = null;
      let closesSub: Subscription | null = null;

      /** Fetch daily closes for every symbol in the loaded positions and
       *  merge into state (skips symbols already loaded). */
      const loadSymbolCloses = (positions: Position[]): void => {
        closesSub?.unsubscribe();
        const loaded = state.symbolCloses();
        const symbols = [
          ...new Set(positions.map((p) => p.symbol).filter((s) => !!s)),
        ].filter((s) => !loaded[s]);
        if (symbols.length === 0) return;
        closesSub = forkJoin(
          symbols.map((s) => chartService.dailyCloses$(s).pipe(map((byDate) => [s, byDate] as const))),
        )
          .pipe(takeUntilDestroyed(destroyRef))
          .subscribe({
            next: (entries) => {
              const merged = { ...state.symbolCloses() };
              for (const [sym, byDate] of entries) {
                merged[sym] = { dates: Object.keys(byDate).sort(), byDate };
              }
              patchState(state, { symbolCloses: merged });
            },
          });
      };

      return {
        /**
         * Load positions from the backend, splitting into open/closed arrays.
         * Symbol/strategy filters apply client-side — the callable always
         * returns the full set. Cancels any previous in-flight request.
         */
        loadPositions(): void {
          positionsSub?.unsubscribe();
          patchState(state, { isLoadingPositions: true, error: null });

          positionsSub = service
            .listStrategyPositions$({})
            .pipe(
              catchError((err) => {
                const msg = err?.code === 'unauthenticated'
                  ? 'Authentication required to view positions'
                  : 'Failed to load positions';
                patchState(state, { error: msg });
                snackBar.open(msg, 'Dismiss', { duration: 5000 });
                return of({ openPositions: [], closedPositions: [] });
              }),
              finalize(() => patchState(state, { isLoadingPositions: false })),
              takeUntilDestroyed(destroyRef),
            )
            .subscribe({
              next: (response) => {
                patchState(state, {
                  openPositions: response.openPositions,
                  closedPositions: response.closedPositions,
                });
                loadSymbolCloses([
                  ...response.openPositions,
                  ...response.closedPositions,
                ]);
              },
            });
        },

        /**
         * Load the stats doc + equity curve for the current population scope
         * from the canonical getPaperStats rollup. An absent scope doc
         * (pre-first-nightly-pass) yields `stats: []` — empty state, no error.
         * Cancels any previous in-flight stats request.
         */
        loadStats(): void {
          statsSub?.unsubscribe();
          patchState(state, { isLoadingStats: true, error: null });
          statsSub = paperService
            .getPaperStats$({ scope: state.statsScope() })
            .pipe(
              catchError((err) => {
                const msg = err?.code === 'unauthenticated'
                  ? 'Authentication required to view stats'
                  : 'Failed to load stats';
                patchState(state, { error: msg });
                snackBar.open(msg, 'Dismiss', { duration: 5000 });
                return of({ stats: [] });
              }),
              finalize(() => patchState(state, { isLoadingStats: false })),
              takeUntilDestroyed(destroyRef),
            )
            .subscribe({
              next: (response) => {
                const stats = response.stats[0] ?? null;
                patchState(state, {
                  stats,
                  equityCurve: stats?.equityCurve ?? [],
                });
              },
            });
        },

        /**
         * Load both positions and stats in parallel.
         */
        loadAll(): void {
          this.loadPositions();
          this.loadStats();
        },

        /** Set the client-side strategy-code table filter (null = all). */
        selectStrategy(code: string | null): void {
          patchState(state, { selectedStrategy: code });
        },

        /** Set the client-side symbol table filter (null = all). */
        selectSymbol(symbol: string | null): void {
          patchState(state, { selectedSymbol: symbol });
        },

        /**
         * Set the stats population (ALL / STRATEGY / SIGNAL) and refetch.
         * The strategy/symbol table filters are retained — they don't
         * feed the stats scope.
         */
        selectPopulation(population: StatsPopulation): void {
          patchState(state, { selectedPopulation: population });
          this.loadAll();
        },
      };
    },
  ),
);
