/**
 * SpreadResolutionService — the param builder's resolver (Topic #942 /
 * task #2033, IMPL-FE §2). Implements the SHARED `LiveOptionFetchers`
 * contract over `RobinhoodMcpClient` (get_option_chains →
 * get_option_instruments → get_option_quotes) and drives
 * `resolveOptionLegsLive` — the resolved pair writes into the pane-
 * scoped `SpreadOrderStore`'s leg list via `applyResolved`, the single
 * convergence point manual rows and templates share.
 *
 * Pane-scoped like the store: it must inject the pane's store instance,
 * so the pane declares it in `providers` next to SpreadOrderStore.
 */
import { inject, Injectable, signal } from '@angular/core';

import { TradeSide } from '@common';
import { OptionType } from '@options/common';
import {
  resolveOptionLegsLive,
  type LiveInstrumentRow,
  type LiveLegResolution,
  type LiveOptionFetchers,
  type LiveQuoteRow,
} from '@options/live-resolution';
import type { OptionLeg } from '@options-replay/contracts';
import type { ManageVariant } from '@manage/variant-contracts';
import { RobinhoodMcpClient } from '../../../core/robinhood-mcp/robinhood-mcp-client.service';
import { chainsToExpirations } from '../utils/option-contract.util';
import { emptyLegDraft, type OptionLegDraft } from '../utils/spread-leg.util';
import { formatError } from '../utils/format-error.util';
import { formatLocalDate } from '../utils/utils';
import { SpreadOrderStore, type SpreadParamInputs } from '../stores/spread-order.store';

/** Param inputs → the two OptionLeg coordinates the orchestrator
 *  resolves. Deltas sign by type — calls positive, puts negative
 *  (SA wire convention). */
export function paramLegs(inputs: SpreadParamInputs): OptionLeg[] {
  const type = inputs.type === 'call' ? OptionType.CALL : OptionType.PUT;
  const sign = inputs.type === 'call' ? 1 : -1;
  return [
    { kind: 'option', type, targetDelta: sign * inputs.longDelta, dte: inputs.dte, side: TradeSide.LONG },
    { kind: 'option', type, targetDelta: sign * inputs.shortDelta, dte: inputs.dte, side: TradeSide.SHORT },
  ];
}

/** One resolution result + its coordinate → the landed draft. The
 *  coordinate is the single source of side/type (param legs fix
 *  [LONG, SHORT] + one type; variant legs carry them natively). An
 *  unresolved leg lands as an empty draft — user resolves the slot
 *  manually from the leg row. */
function draftFromCoord(coord: OptionLeg, r: LiveLegResolution): OptionLegDraft {
  const side = coord.side === TradeSide.LONG ? ('buy' as const) : ('sell' as const);
  const optionType = coord.type === OptionType.CALL ? ('call' as const) : ('put' as const);
  if (r.kind !== 'resolved') return { ...emptyLegDraft(side), optionType };
  return {
    side,
    optionType,
    expiration: r.expiration,
    strike: r.strike,
    positionEffect: 'open',
    contract: { occSymbol: r.contractId, optionId: r.optionId },
    source: 'resolved',
  };
}

/** The three client methods the adapter consumes — the factory takes
 *  this surface (not the whole client) so specs pass a typed stub
 *  without casts. */
export type OptionQuoteSource = Pick<
  RobinhoodMcpClient,
  'getOptionChains' | 'getOptionInstruments' | 'getOptionQuotes'
>;

/** The FE `LiveOptionFetchers` adapter — mirrors the BE
 *  `liveOptionFetchers` in functions/…/rh-mcp-shapes.ts as a pure
 *  factory so any future live-resolution consumer reuses the same
 *  translation (and so the seam is spec-able without the service). */
export function feLiveOptionFetchers(mcp: OptionQuoteSource): LiveOptionFetchers {
  return {
    fetchExpirations: async (symbol) => {
      const upper = symbol.toUpperCase();
      // Sibling chains can come back — the BE filters to the request
      // symbol; nearest-DTE must never pick a foreign chain's dates.
      const chains = (await mcp.getOptionChains(upper)).filter((c) => c.symbol === upper);
      return chainsToExpirations(chains);
    },
    fetchInstruments: async (symbol, expiration, type) => {
      const rows = await mcp.getOptionInstruments({
        chainSymbol: symbol.toUpperCase(),
        expirationDates: [expiration],
        type: type === OptionType.CALL ? 'call' : 'put',
      });
      return rows.map(
        (r): LiveInstrumentRow => ({
          id: r.instrumentId,
          expiration_date: r.expirationDate,
          strike_price: r.strikePrice != null ? String(r.strikePrice) : undefined,
        }),
      );
    },
    fetchQuotes: async (instrumentIds) => {
      const quotes = await mcp.getOptionQuotes(instrumentIds);
      const out = new Map<string, LiveQuoteRow>();
      for (const [id, q] of quotes) {
        out.set(id, {
          // BE quoteMark parity — adjusted → mark → last trade.
          mark: q.adjustedMarkPrice ?? q.markPrice ?? q.lastTradePrice ?? undefined,
          delta: q.delta ?? undefined,
          bid: q.bidPrice ?? undefined,
          ask: q.askPrice ?? undefined,
        });
      }
      return out;
    },
  };
}

/** One param-resolution round's outcome — the pane renders the
 *  resolved-delta readout and per-leg failure reasons off this. */
export interface SpreadResolutionState {
  loading: boolean;
  /** Per-leg failure text (no_contract reason or a fetch error on the
   *  whole round); null per slot on success. */
  errors: (string | null)[];
  /** Raw per-leg outcomes — observed delta/mark/strike feed the
   *  "resolved" readout. null until the first completed round. */
  results: LiveLegResolution[] | null;
}

@Injectable()
export class SpreadResolutionService {
  private readonly mcp = inject(RobinhoodMcpClient);
  private readonly store = inject(SpreadOrderStore);

  readonly resolution = signal<SpreadResolutionState>({
    loading: false,
    errors: [null, null],
    results: null,
  });

  /** Stale-write guard — a newer resolve supersedes a still-in-flight
   *  earlier one (its results must not overwrite newer state). */
  private seq = 0;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private debounceDone: (() => void) | null = null;

  /** Resolve the store's current param inputs into concrete legs and
   *  land them via applyResolved. A whole-round fetch failure leaves
   *  the leg list untouched; a per-leg `no_contract` lands that leg
   *  with a null contract + a named reason. A direct call also cancels
   *  any armed debounce — the "resolve now" button must not leave a
   *  redundant second round queued behind it. Landing a param round
   *  clears `templateId` — the legs no longer came from a template
   *  pick (provenance follows the round that produced them). */
  async resolveFromParams(
    symbol: string,
    marketDate: string = formatLocalDate(new Date()),
  ): Promise<LiveLegResolution[]> {
    return this.resolveRound(paramLegs(this.store.paramInputs()), symbol, marketDate);
  }

  /** Resolve a picked template/variant into concrete legs — the SAME
   *  orchestrator + landing path as `resolveFromParams` (IMPL-FE §2:
   *  both write `applyResolved`). The variant's option legs ARE the
   *  coordinates (signed targetDelta, side, dte — no param-translation),
   *  so equal coordinates produce an identical leg list. Records the
   *  pick on `store.templateId` — both as pick intent (up front, so
   *  the row highlights + stale marks immediately) and as landed
   *  provenance (applyResolved re-stamps it). A variant without
   *  exactly 2 option legs reports a named error and leaves the leg
   *  list untouched. */
  async resolveFromTemplate(
    variant: ManageVariant,
    symbol: string,
    marketDate: string = formatLocalDate(new Date()),
  ): Promise<LiveLegResolution[]> {
    const optionLegs = variant.legs.filter(
      (l): l is OptionLeg => l.kind === 'option',
    );
    if (optionLegs.length !== 2) {
      ++this.seq; // void any in-flight round, same as a real pick
      const msg = `template '${variant.id}' is not a two-leg option spread`;
      this.resolution.set({ loading: false, errors: [msg, msg], results: null });
      return [];
    }
    this.store.selectTemplate(variant.id);
    return this.resolveRound(optionLegs, symbol, marketDate, variant.id);
  }

  /** Shared resolution round for both entry paths (IMPL-FE §2 —
   *  "both land via the same applyResolved path"): cancel pending
   *  debounce → seq guard → orchestrator → drafts → applyResolved.
   *  Coordinates are normalized [long, short] before resolving so the
   *  landed draft order always honors the store's documented leg
   *  invariant regardless of caller authoring order. `templateId`
   *  stamps provenance when the round came from a template pick;
   *  absent → applyResolved clears it. */
  private async resolveRound(
    coords: OptionLeg[],
    symbol: string,
    marketDate: string,
    templateId: string | null = null,
  ): Promise<LiveLegResolution[]> {
    this.cancelPending();
    const seq = ++this.seq;
    const ordered = [...coords].sort((a, b) =>
      Number(a.side === TradeSide.SHORT) - Number(b.side === TradeSide.SHORT),
    );
    this.resolution.set({ loading: true, errors: [null, null], results: null });
    try {
      const results = await resolveOptionLegsLive(
        feLiveOptionFetchers(this.mcp),
        marketDate,
        symbol.toUpperCase(),
        ordered,
      );
      if (seq !== this.seq) return results;

      const drafts = results.map((r, i) => draftFromCoord(ordered[i], r));
      this.store.applyResolved(drafts, null, templateId);
      this.resolution.set({
        loading: false,
        errors: results.map((r) => (r.kind === 'resolved' ? null : r.reason)),
        results,
      });
      return results;
    } catch (err) {
      if (seq !== this.seq) return [];
      const msg = formatError(err);
      this.resolution.set({ loading: false, errors: [msg, msg], results: null });
      return [];
    }
  }

  /** Debounced re-resolve for param edits — rapid changes collapse into
   *  one round. The returned promise settles when the (last scheduled)
   *  round completes; superseded schedules settle immediately. */
  scheduleResolveFromParams(symbol: string, delayMs = 400): Promise<void> {
    this.debounceDone?.();
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    return new Promise<void>((resolve) => {
      this.debounceDone = resolve;
      this.debounceTimer = setTimeout(() => {
        this.debounceTimer = null;
        this.debounceDone = null;
        void this.resolveFromParams(symbol).then(() => resolve());
      }, delayMs);
    });
  }

  /** Drop a pending debounce — called from the pane's ngOnDestroy. */
  cancelPending(): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = null;
    this.debounceDone?.();
    this.debounceDone = null;
  }

  /** Clear everything — the pane calls this on symbol change so a
   *  stale readout (or a still-in-flight round) for the prior symbol
   *  can't survive onto the new one. */
  reset(): void {
    ++this.seq;
    this.cancelPending();
    this.resolution.set({ loading: false, errors: [null, null], results: null });
  }
}
