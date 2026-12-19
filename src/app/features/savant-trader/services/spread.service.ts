/**
 * @topic #77 — Spread Time Series Viewer (opened 2026-08-02)
 *
 * Thin transport wrappers around the spread callables. The plotted-set
 * pipeline (#1891) consumes `getSpreadTimeSeriesBatch$`; the legacy
 * `submitSpreadRun$` path dies with the retiring spread page (#1893).
 */
import { Injectable, EnvironmentInjector, inject, runInInjectionContext } from '@angular/core';
import { Functions, httpsCallable } from '@angular/fire/functions';
import { defer, from, map, Observable, throwError } from 'rxjs';

import { CallableName } from '../../../core/common/constants';
import type {
  SpreadBatchRequest,
  SpreadBatchResponse,
  SubmitSpreadRunRequest,
  SubmitSpreadRunResponse,
  SpreadDefinition,
} from '@spread/contracts';

@Injectable({ providedIn: 'root' })
export class SpreadService {
  private readonly env = inject(EnvironmentInjector);
  private readonly functions = inject(Functions);

  private inCtx<T>(fn: () => T): T {
    return runInInjectionContext(this.env, fn);
  }

  /** Batch spread time-series fetch — one callable round-trip per
   *  ≤200-spread chunk (the caller chunks). Per-item success/failure rides
   *  on `results[].ok`. */
  getSpreadTimeSeriesBatch$(req: SpreadBatchRequest): Observable<SpreadBatchResponse> {
    return defer(() => from(this.inCtx(() => {
      const callable = httpsCallable<SpreadBatchRequest, SpreadBatchResponse>(
        this.functions,
        CallableName.GET_SPREAD_TIME_SERIES_BATCH,
      );
      return callable(req);
    }))).pipe(
      map((res) => res.data as SpreadBatchResponse),
    );
  }

  /** @deprecated Legacy spread page only — `submitSpreadRun` is already
   *  decommissioned BE-side; deleted with spread-viewer.store (#1893). */
  submitSpreadRun$(spreads: SpreadDefinition[]): Observable<SubmitSpreadRunResponse> {
    if (!spreads || spreads.length === 0) {
      return throwError(() => new Error('At least one spread is required'));
    }

    console.log('[SpreadService] submitSpreadRun$ — sending', spreads.length, 'spreads', spreads);

    return defer(() => from(this.inCtx(() => {
      const callable = httpsCallable<SubmitSpreadRunRequest, SubmitSpreadRunResponse>(
        this.functions,
        CallableName.SUBMIT_SPREAD_RUN,
      );
      const req: SubmitSpreadRunRequest = { spreads };
      console.log('[SpreadService] calling callable', CallableName.SUBMIT_SPREAD_RUN, 'with', JSON.stringify(req).slice(0, 500));
      return callable(req);
    }))).pipe(
      map((res) => {
        console.log('[SpreadService] callable response:', res);
        return res.data as SubmitSpreadRunResponse;
      }),
    );
  }
}
