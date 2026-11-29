/**
 * IvMetricsService — the FE→BE seam for SA's IV endpoints (#1797,
 * Thread #1785).
 *
 * Thin `httpsCallable` wrappers over the live `getIvMetrics` /
 * `getIvRank` onCall callables (deployed #1749), typed end-to-end on
 * `@iv-metrics/contracts`. Dedicated service — the IV domain is
 * self-contained; `RelStrDbV2Service` does not grow. Errors propagate —
 * callers map failures to user-visible surfaces, never a silent empty.
 */
import { Injectable, inject, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { Functions, httpsCallable } from '@angular/fire/functions';
import { Observable, defer, map, tap } from 'rxjs';
import { CallableName } from '../../../core/common/constants';
import type {
  GetIvMetricsRequest,
  IvMetricField,
  IvMetricsResponse,
  GetIvRankRequest,
  IvRankResponse,
} from '@iv-metrics/contracts';

@Injectable({ providedIn: 'root' })
export class IvMetricsService {
  private readonly env = inject(EnvironmentInjector);
  private readonly functions = inject(Functions);

  private inCtx<T>(fn: () => T): T {
    return runInInjectionContext(this.env, fn);
  }

  /** Per-symbol daily `iv30` (+ optional windowed rank fields) over
   *  `[from, to]` — the callable validates dates/span (≤10y) server-side. */
  getIvMetrics$(
    symbol: string,
    from: string,
    to: string,
    metrics?: IvMetricField[],
  ): Observable<IvMetricsResponse> {
    const request: GetIvMetricsRequest = { symbol, from, to };
    if (metrics?.length) request.metrics = metrics;
    return defer(() =>
      this.inCtx(() => {
        const callable = httpsCallable<GetIvMetricsRequest, IvMetricsResponse>(
          this.functions,
          CallableName.GET_IV_METRICS,
        );
        return callable(request);
      }),
    ).pipe(
      map((res) => res.data),
      tap({ error: (err) => console.error('[IvMetricsService] getIvMetrics$ error', err) }),
    );
  }

  /** Cross-symbol latest-rank snapshot — SA's options-enabled tracked
   *  population; scoping to lists happens client-side in the store. */
  getIvRank$(request: GetIvRankRequest = {}): Observable<IvRankResponse> {
    return defer(() =>
      this.inCtx(() => {
        const callable = httpsCallable<GetIvRankRequest, IvRankResponse>(
          this.functions,
          CallableName.GET_IV_RANK,
        );
        return callable(request);
      }),
    ).pipe(
      map((res) => res.data),
      tap({ error: (err) => console.error('[IvMetricsService] getIvRank$ error', err) }),
    );
  }
}
