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
 * `ensureEarnings(symbol)` is the parallel one-shot leg for the earnings
 * markers (#1800) — one `getEarningsResults` call per symbol, session
 * cached, in-flight deduped. The client returns a Promise; the store
 * subscribes via `from()` so the same catchError/takeUntilDestroyed
 * discipline applies.
 */
import { inject, DestroyRef } from '@angular/core';
import {
  signalStore,
  withState,
  withMethods,
  patchState,
} from '@ngrx/signals';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, from, of } from 'rxjs';
import { DsToastService } from '../../../shared/ds/ds-toast.service';

import { IvMetricsService } from '../services/iv-metrics.service';
import { RobinhoodMcpClient } from '../../../core/robinhood-mcp/robinhood-mcp-client.service';
import type { IvMetricsRow } from '@iv-metrics/contracts';
import type { EarningsResult } from '../../../core/robinhood-mcp/types/robinhood-mcp.types';

export type IvSeriesStatus = 'loading' | 'ready' | 'error';

export interface IvSeriesState {
  /** Session cache — rows keyed by symbol. */
  seriesBySymbol: Record<string, IvMetricsRow[]>;
  statusBySymbol: Record<string, IvSeriesStatus>;
  /** Earnings leg (#1800) — one `getEarningsResults` per symbol. */
  earningsBySymbol: Record<string, EarningsResult[]>;
  earningsStatusBySymbol: Record<string, IvSeriesStatus>;
}

const initialState: IvSeriesState = {
  seriesBySymbol: {},
  statusBySymbol: {},
  earningsBySymbol: {},
  earningsStatusBySymbol: {},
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
      mcp = inject(RobinhoodMcpClient),
      snackBar = inject(DsToastService),
      destroyRef = inject(DestroyRef),
    ) => {
      /** Non-reactive in-flight set — dedupe must not depend on the status
       *  patch landing before the next ensure() call. */
      const inFlight = new Set<string>();
      const earningsInFlight = new Set<string>();
      const normSym = (symbol: string) => symbol.trim().toUpperCase();

      return {
        /** Fetch the symbol's full-range iv30 series once. No-op when
         *  cached or already in flight; retries after an error. */
        ensure(symbol: string): void {
          const sym = normSym(symbol);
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
          return state.seriesBySymbol()[normSym(symbol)];
        },

        statusFor(symbol: string): IvSeriesStatus | undefined {
          return state.statusBySymbol()[normSym(symbol)];
        },

        /** Fetch the symbol's earnings history once — parallel leg for the
         *  markers (#1800). Same OPT_IN contract: no fetch on first paint;
         *  no-op when cached or in flight; retries after an error. */
        ensureEarnings(symbol: string): void {
          const sym = normSym(symbol);
          if (!sym || earningsInFlight.has(sym) || state.earningsBySymbol()[sym]) return;
          earningsInFlight.add(sym);
          patchState(state, {
            earningsStatusBySymbol: { ...state.earningsStatusBySymbol(), [sym]: 'loading' },
          });

          from(mcp.getEarningsResults(sym))
            .pipe(
              catchError(() => {
                patchState(state, {
                  earningsStatusBySymbol: { ...state.earningsStatusBySymbol(), [sym]: 'error' },
                });
                snackBar.open(
                  `Failed to load earnings for ${sym}`,
                  'Dismiss',
                  { duration: 5000 },
                );
                return of(null);
              }),
              takeUntilDestroyed(destroyRef),
            )
            .subscribe({
              next: (rows) => {
                earningsInFlight.delete(sym);
                if (rows) {
                  patchState(state, {
                    earningsBySymbol: { ...state.earningsBySymbol(), [sym]: rows },
                    earningsStatusBySymbol: { ...state.earningsStatusBySymbol(), [sym]: 'ready' },
                  });
                }
              },
            });
        },

        /** The cached earnings rows for a symbol — `undefined` until
         *  resolved. */
        earningsFor(symbol: string): EarningsResult[] | undefined {
          return state.earningsBySymbol()[normSym(symbol)];
        },

        earningsStatusFor(symbol: string): IvSeriesStatus | undefined {
          return state.earningsStatusBySymbol()[normSym(symbol)];
        },
      };
    },
  ),
);
