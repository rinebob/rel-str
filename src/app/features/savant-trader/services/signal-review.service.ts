/**
 * Angular wrapper around the signal-selection review callables (#1117).
 * Uses the same httpsCallable + runInInjectionContext pattern as
 * PaperTradingService.
 */

import { inject, Injectable, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { Functions, httpsCallable } from '@angular/fire/functions';
import { from, map, Observable } from 'rxjs';
import { CallableName } from '../../../core/common/constants';
import type {
  DeletePaperTradesRequest,
  DeletePaperTradesResponse,
  GeneratePaperSignalTradesRequest,
  GeneratePaperSignalTradesResponse,
  GetSignalReviewQueueRequest,
  GetSignalReviewQueueResponse,
  OpenSignalReviewRequest,
  OpenSignalReviewResponse,
  SetSignalRejectionRequest,
  SetSignalRejectionResponse,
} from '@paper-trading/contracts';

@Injectable({ providedIn: 'root' })
export class SignalReviewService {
  private readonly functions = inject(Functions);
  private readonly env = inject(EnvironmentInjector);

  private inCtx<T>(fn: () => T): T {
    return runInInjectionContext(this.env, fn);
  }

  private call<Req, Res>(name: CallableName, request: Req): Observable<Res> {
    return from(this.inCtx(() => {
      const callable = httpsCallable<Req, Res>(this.functions, name);
      return callable(request);
    })).pipe(map((res) => res.data));
  }

  /**
   * The review pane's symbol queue — one row per symbol with an un-groomed
   * signal, joined with the pane-open stamp for the new-signal dot.
   */
  getSignalReviewQueue$(): Observable<GetSignalReviewQueueResponse> {
    return this.call<GetSignalReviewQueueRequest, GetSignalReviewQueueResponse>(
      CallableName.GET_SIGNAL_REVIEW_QUEUE, {});
  }

  /**
   * Open one symbol for review (#1765) — stamps `openedAt` server-side
   * (the stamp feeds the next call's `previousOpenedAt` divider anchor)
   * and returns the curation ledger's claims for the symbol. The pane's
   * occurrence rows come from the computed indicator payload (#1759) —
   * no `st-signals` read.
   */
  openSignalReview$(symbol: string): Observable<OpenSignalReviewResponse> {
    return this.call<OpenSignalReviewRequest, OpenSignalReviewResponse>(
      CallableName.OPEN_SIGNAL_REVIEW, { symbol });
  }

  /**
   * Set or clear one occurrence's rejection record (#1805) — the server
   * resolves the `signalDedupeKey` doc id from the three pick fields,
   * so the request carries the row's own coordinates.
   */
  setSignalRejection$(
    request: SetSignalRejectionRequest,
  ): Observable<SetSignalRejectionResponse> {
    return this.call(CallableName.SET_SIGNAL_REJECTION, request);
  }

  /**
   * Mint real PaperTrades from checked occurrences — historical picks mint
   * backdated trades; deterministic trade ids make re-mints no-ops.
   */
  generatePaperSignalTrades$(
    request: GeneratePaperSignalTradesRequest,
  ): Observable<GeneratePaperSignalTradesResponse> {
    return this.call(CallableName.GENERATE_PAPER_SIGNAL_TRADES, request);
  }

  /**
   * Hard-delete unwanted curated signal trades plus the artifacts they own
   * (raw-quote audit docs, the `pap_{tradeId}` ticket). Idempotent.
   */
  deletePaperTrades$(request: DeletePaperTradesRequest): Observable<DeletePaperTradesResponse> {
    return this.call(CallableName.DELETE_PAPER_TRADES, request);
  }
}
