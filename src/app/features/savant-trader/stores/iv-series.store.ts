/**
 * IvSeriesStore — per-symbol `iv30` series state for the chart-view IV
 * overlay (#1799, Thread #1785).
 *
 * One-shot semantics: `ensure(symbol)` issues a single `getIvMetrics`
 * call for the full available range (the callable caps the span at 10y)
 * and caches the rows for the session — no refetch on pan/zoom, range
 * change, interval change, or re-toggle. In-flight requests dedupe, so
 * the store is safe to hit from reactive gates on every computation.
 *
 * The earnings leg (`earningsFor`) is #1800's — deferred by spec.
 */
import { inject, DestroyRef } from '@angular/core';
import {
  signalStore,
  withState,
  withMethods,
  patchState,
} from '@ngrx/signals';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { DsToastService } from '../../../shared/ds/ds-toast.service';

import { IvMetricsService } from '../services/iv-metrics.service';
import type { IvMetricsRow } from '@iv-metrics/contracts';

export type IvSeriesStatus = 'loading' | 'ready' | 'error';

export interface IvSeriesState {
  /** Session cache — rows keyed by symbol. */
  seriesBySymbol: Record<string, IvMetricsRow[]>;
  statusBySymbol: Record<string, IvSeriesStatus>;
}

const initialState: IvSeriesState = {
  seriesBySymbol: {},
  statusBySymbol: {},
};

/** Request window — the callable caps spans at 10y; 9.9y stays safely
 *  inside every interpretation (leap days, inclusive bounds). */
const IV_SERIES_LOOKBACK_YEARS = 9.9;

// UTC slice — codebase convention is PT, but this is a loose fetch bound
// (SA clips to its own corpus); a ±1-day skew can't change what returns.
function isoDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

export const IvSeriesStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),

  withMethods(
    (
      state,
      service = inject(IvMetricsService),
      snackBar = inject(DsToastService),
      destroyRef = inject(DestroyRef),
    ) => {
      /** Non-reactive in-flight set — dedupe must not depend on the status
       *  patch landing before the next ensure() call. */
      const inFlight = new Set<string>();

      return {
        /** Fetch the symbol's full-range iv30 series once. No-op when
         *  cached or already in flight; retries after an error. */
        ensure(symbol: string): void {
          const sym = symbol.trim().toUpperCase();
          if (!sym || inFlight.has(sym) || state.seriesBySymbol()[sym]) return;
          inFlight.add(sym);
          patchState(state, {
            statusBySymbol: { ...state.statusBySymbol(), [sym]: 'loading' },
          });

          service
            .getIvMetrics$(sym, isoDaysAgo(IV_SERIES_LOOKBACK_YEARS * 365), isoDaysAgo(0), ['iv30'])
            .pipe(
              catchError((err) => {
                patchState(state, {
                  statusBySymbol: { ...state.statusBySymbol(), [sym]: 'error' },
                });
                snackBar.open(
                  `Failed to load IV series for ${sym}`,
                  'Dismiss',
                  { duration: 5000 },
                );
                return of(null);
              }),
              takeUntilDestroyed(destroyRef),
            )
            .subscribe({
              next: (res) => {
                inFlight.delete(sym);
                if (res) {
                  patchState(state, {
                    seriesBySymbol: { ...state.seriesBySymbol(), [sym]: res.rows },
                    statusBySymbol: { ...state.statusBySymbol(), [sym]: 'ready' },
                  });
                }
              },
            });
        },

        /** The cached rows for a symbol — `undefined` until resolved.
         *  Reads the state signal, so consumers recompute on arrival. */
        seriesFor(symbol: string): IvMetricsRow[] | undefined {
          return state.seriesBySymbol()[symbol.trim().toUpperCase()];
        },

        statusFor(symbol: string): IvSeriesStatus | undefined {
          return state.statusBySymbol()[symbol.trim().toUpperCase()];
        },
      };
    },
  ),
);
