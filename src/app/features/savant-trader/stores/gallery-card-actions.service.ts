/**
 * Gallery Card Actions Service
 *
 * Owns the gallery card's action mutations (#755) — extracted from
 * GalleryFacade so the facade stays a view-model seam. Actions per card:
 * Trade stages a quantity ticket and opens it for editing, Reject parks
 * the card in Actioned for the session (ephemeral — no writes; #1017),
 * Paper mints the curated signal cohort through
 * `generatePaperSignalTrades` (#1935 — indistinguishable at the BE from
 * a signal-review accept).
 * Actioned-section exit: Requeue regenerates a failed card's terminal
 * ticket to STAGED.
 *
 * Guards (re-checks alongside the card's disabled buttons):
 * - `isActionableRun` — mutations require the viewed run to be completed.
 * - `canTradeCard`/`canRejectCard`/`canRequeueCard` —
 *   each actioned card exposes only the inverse of its sinking action;
 *   settled is terminal.
 * - `busyCardKeys` — an in-flight action per card blocks re-entry so a
 *   double-click can't double-stage or double-send (#755 review).
 *
 * Ticket provenance operates on the card's FULL occurrence set —
 * `card.allOccurrences`, not the timeframe-trimmed `occurrences` (#819 r2
 * consolidated every full-set reader onto the card field).
 */
import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DsToastService } from '../../../shared/ds/ds-toast.service';


import { GroupStore } from './group.store';
import { OrderTicketStore } from './order-ticket.store';
import { TradingConfigService } from '../services/trading-config.service';
import { EquityPriceService } from '../services/equity-price.service';
import { SignalReviewService } from '../services/signal-review.service';
import { PaperTradeStatus, type SignalPick, type SignalTradeClaim } from '@paper-trading/contracts';
import { todayDate } from '../utils/utils';
import {
  EquityOrderTicket,
  EtfOrderTicket,
  InstrumentType,
  isLiveOrderTicket,
  OrderTicketStatus,
  REQUEUEABLE_TICKET_STATUSES,
} from '../services/order-ticket.types';
import {
  buildSignalOrderTickets,
  buildTicketId,
  DEFAULT_DOLLAR_AMOUNT,
  NO_ACCOUNT_SNACKBAR,
  requeueTicketPatch,
} from '../utils/signal-order-staging.util';
import { computePositionSize } from '../utils/position-sizing.util';
import { formatError } from '../utils/format-error.util';
import {
  GalleryActionContext,
  GalleryCard,
} from '../utils/gallery-cards.util';
import {
  canRejectCard,
  canRequeueCard,
  canTradeCard,
  findCardTickets,
} from '../utils/gallery-card-actions.util';

@Injectable({ providedIn: 'root' })
export class GalleryCardActionsService {
  private readonly groupStore = inject(GroupStore);
  private readonly ticketStore = inject(OrderTicketStore);
  private readonly priceService = inject(EquityPriceService);
  private readonly configService = inject(TradingConfigService);
  private readonly signalReview = inject(SignalReviewService);
  private readonly snackBar = inject(DsToastService);

  /** Trading config — warmed on page enter, read by ticket staging and
   *  the ticket dialog. Lives on TradingConfigService (#1177) so every
   *  order-staging surface shares one cache. */
  readonly config = this.configService.config;

  /** Mutation actions require the viewed run to be completed. */
  readonly isActionableRun = computed(() => this.groupStore.isActionableRun());

  /** Viewed run id — exposed for the option-tab seed the ticket dialog
   *  binds (#964). */
  readonly activeRunId = this.groupStore.activeRunId;

  /** Session-rejected cards — `${runId}:${card.key}` → reject timestamp
   *  (#1017 — replaced the durable REJECT write). Run-scoped so a card
   *  rejected under one run can't sink the same symbol+side's card under
   *  a later run — the durable model got run scope free from the doc id,
   *  the session map carries it explicitly. Clears only on full reload. */
  private readonly _rejectedByRun = signal<ReadonlyMap<string, string>>(new Map());

  /** Rejected cards for the ACTIVE run, projected back to plain card
   *  keys — the pipeline reads `${symbol}:${side}`, never the run-scoped
   *  storage key. */
  readonly rejectedCards = computed((): ReadonlyMap<string, string> => {
    const runId = this.groupStore.activeRunId();
    const out = new Map<string, string>();
    if (!runId) return out;
    const prefix = `${runId}:`;
    for (const [key, ts] of this._rejectedByRun()) {
      if (key.startsWith(prefix)) out.set(key.slice(prefix.length), ts);
    }
    return out;
  });

  /** Card keys with an action in flight — the page binds these to each
   *  card's `actionBusy` input; methods also re-check them so a rapid
   *  second click can't double-stage or double-send. */
  private readonly _busyKeys = signal<ReadonlySet<string>>(new Set());
  readonly busyCardKeys = this._busyKeys.asReadonly();

  /** Signals papered THIS session — `signalDedupeKey`s fed by `created`/
   *  `deduped` mint results (#1951). NOT run-scoped: a minted cohort is
   *  durable, so the set survives run switches within the session. */
  private readonly _mintedSignalIds = signal(new Set<string>());

  /** Cross-session claims — `signalDedupeKey` → ledger claim warmed
   *  from `st-paper-trading/trades/items` (#2082). A map, not a bare
   *  set, on purpose: #2007's per-occurrence join needs each row's
   *  tradeId/status. Deliberately a second claims home alongside
   *  signal-review.store's per-symbol `claims` — that one is scoped to
   *  the review pane's open symbol and stamps `lastOpenedAt` per read;
   *  this one is the gallery-wide, side-effect-free warm. */
  private readonly _paperClaims = signal<ReadonlyMap<string, SignalTradeClaim>>(new Map());
  readonly paperClaims = this._paperClaims.asReadonly();

  /** All papered dedupe keys — session mints ∪ warmed ledger claims.
   *  The card's papered badge + Paper-disable read this (#1952/#2082). */
  readonly mintedSignalIds = computed((): ReadonlySet<string> => {
    const ids = new Set(this._mintedSignalIds());
    for (const id of this._paperClaims().keys()) ids.add(id);
    return ids;
  });

  /** Session warm guard — claims are window-independent (unbounded
   *  ledger read) and durable, so repeat enumerations skip the read.
   *  Resets on failure so the next load retries. */
  private _claimsWarmed = false;

  /** The card pipeline's action context — public so facades feeding the
   *  same enrich/filter utils share one derivation (#1017 r1). */
  readonly actionContext = computed((): GalleryActionContext => ({
    runId: this.groupStore.activeRunId() ?? '',
    rejectedCards: this.rejectedCards(),
    ticketsBySymbol: this.ticketStore.ticketsBySymbol(),
  }));

  /** Eagerly load the trading config on page enter so the first Trade
   *  click doesn't wait on it. Deliberately does NOT touch `busyCardKeys`
   *  — a key can be legitimately held by an action that outlived the page
   *  (this service is root-scoped; `withBusy`'s finally releases it when
   *  the in-flight work actually finishes). Clearing mid-flight would
   *  re-open the double-stage/double-send window the keys exist to close
   *  (#755 review r3). */
  warmConfig(): void {
    this.configService.warmConfig();
  }

  /** Cross-session warm (#2082): one anchored ledger read seeds the
   *  claims map so a card papered on an earlier run/session shows the
   *  disabled state instead of re-firing the mint callable into a
   *  `deduped`. Session-guarded — repeat calls are free; `force`
   *  re-reads (page refresh picks up mints made on other surfaces
   *  mid-session). Fire-and-forget: a failed read logs and re-arms. */
  warmPaperClaims(force = false): void {
    if (this._claimsWarmed && !force) return;
    this._claimsWarmed = true;
    firstValueFrom(this.signalReview.getSignalTradeClaims$())
      .then((claims) => {
        // Replace, never merge — `deletePaperTrades` hard-deletes ledger
        // docs, so a claim absent from the read must drop. Merging would
        // pin a papered-then-deleted card as claimed for the session
        // (#2082 review). Session mints live in `_mintedSignalIds` — a
        // replace can't un-claim a self-mint.
        this._paperClaims.set(new Map(claims.map((c) => [c.signalId, c])));
      })
      .catch((err) => {
        this._claimsWarmed = false;
        console.error('[GalleryCardActions] paper claims warm failed:', err);
      });
  }

  /** Trade result — `created` marks a ticket staged by this click, so the
   *  caller (dialog close) can distinguish "cancel removes it" from a
   *  reopened pre-existing ticket, which must survive (#759). */
  async tradeCard(
    card: GalleryCard,
  ): Promise<{ ticket: EquityOrderTicket | EtfOrderTicket; created: boolean } | null> {
    if (!this.isActionableRun() || !canTradeCard(card)) return null;
    const runId = this.groupStore.activeRunId();
    if (!runId || this._busyKeys().has(card.key)) return null;
    // Reopen-check inside the busy window — two rapid clicks must not
    // both pass the staged-ticket check and open two dialogs (#755
    // review). The check sees ANY matching ticket — the card argument is
    // a render snapshot, so a ticket submitted elsewhere between render
    // and click must stop a duplicate stage, not just the STAGED reopen.
    return this.withBusy(card.key, async () => {
      // Re-check session rejection inside the busy window — a Reject
      // click may have landed after the card snapshot rendered (#1017 r1).
      if (this.rejectedCards().has(card.key)) return null;
      // Symbol-wide equity probe BEFORE the card-scoped reopen: a live
      // ticket for this symbol from ANY surface (manual, other run, the
      // review rows) must block re-staging — provenance-scoped matching
      // alone is blind to tickets without this card's decisionIds
      // (#1017 r2). Live = non-terminal and not STAGED; terminal-only
      // tickets don't block.
      const symbolEquity = (this.ticketStore.ticketsBySymbol()[card.symbol] ?? []).filter(
        (t): t is EquityOrderTicket | EtfOrderTicket => t.instrumentType !== InstrumentType.OPTION,
      );
      if (symbolEquity.some(isLiveOrderTicket)) {
        this.snackBar.open(`${card.symbol}: a live order already exists for this symbol`, 'Dismiss', { duration: 5000 });
        return null;
      }
      // Equity-scope the reopen check — findCardTickets admits OPTION
      // tickets (#964), but they never gate the stock tab: an existing
      // STAGED option ticket is adopted by the option component itself,
      // and a live option ticket already sank the card (canTradeCard).
      const equity = findCardTickets(card, this.actionContext()).filter(
        (t): t is EquityOrderTicket | EtfOrderTicket => t.instrumentType !== InstrumentType.OPTION,
      );
      const existing = equity.find((t) => t.status === OrderTicketStatus.STAGED)
        // Adopt a same-side STAGED twin even without matching provenance
        // (manual or prior-run ticket — don't stage a parallel duplicate).
        ?? symbolEquity.find((t) => t.status === OrderTicketStatus.STAGED && t.side === card.side);
      if (existing) return { ticket: existing, created: false };
      const ticket = await this.stageCardTicket(card, runId);
      return ticket ? { ticket, created: true } : null;
    });
  }

  /** Reject toggle — session-ephemeral (#1017): parks the card in
   *  Actioned for the session only, no decision writes (removing the
   *  card's staged tickets IS a durable write — ticket existence is the
   *  decision). Clicking Restore on a rejected card returns it to
   *  pending. Synchronous — no busy key of its own; a reject landing
   *  while Trade/Paper is mid-flight is dropped (the card's buttons are
   *  busy-disabled anyway) so the in-flight stage can't complete into a
   *  submittable ticket on a card the user just rejected (#1017 r1). */
  rejectCard(card: GalleryCard): void {
    if (!this.isActionableRun() || !canRejectCard(card)) return;
    const runId = this.groupStore.activeRunId();
    if (!runId) return;
    if (this._busyKeys().has(card.key)) {
      this.snackBar.open(`${card.symbol}: action in flight — reject after it finishes`, 'Dismiss', { duration: 3000 });
      return;
    }
    const scopedKey = `${runId}:${card.key}`;
    const next = new Map(this._rejectedByRun());
    if (card.status === 'rejected' || card.allRejected) {
      next.delete(scopedKey);
      this._rejectedByRun.set(next);
      return;
    }
    next.set(scopedKey, new Date().toISOString());
    this._rejectedByRun.set(next);
    this.removeStagedTickets(card);
  }

  /** Mint the curated paper cohort for the card's newest signal
   *  occurrence — `generatePaperSignalTrades` with a single SignalPick,
   *  the same call the signal-review accept runs (#1935). No liv_ ticket
   *  is staged, so no accountNumber/quantity requirement reaches this
   *  action. The result feeds the session `mintedSignalIds` set
   *  (created/deduped) and a snackbar that distinguishes fill mode: a
   *  backdated pick's cohort fills at the signal-bar marks; a same-day
   *  pick's expression tickets stay staged for the noon-PT fill pass. */
  async paperCard(card: GalleryCard): Promise<void> {
    if (!this.isActionableRun() || !canTradeCard(card)) return;
    const runId = this.groupStore.activeRunId();
    if (!runId || this._busyKeys().has(card.key)) return;
    // Newest VISIBLE mintable — occurrences are barDate descending and
    // timeframe-trimmed, and a non-mintable head (zone-family/suppressed
    // dot) can't mint; the pick tracks cardMintKey's key.
    const occ = card.occurrences.find((o) => o.mintable);
    if (!occ) {
      this.snackBar.open(`${card.symbol}: no mintable signal on this card`, 'Dismiss', { duration: 3000 });
      return;
    }
    await this.withBusy(card.key, async () => {
      // Same stale-snapshot guard as tradeCard — the card may have been
      // session-rejected after render (#1017 r1).
      if (this.rejectedCards().has(card.key)) return;
      // Same stale-snapshot guard as before: a matching EQUITY ticket in
      // a non-STAGED state means the card's real state advanced past
      // actionable since render — don't mint on a stale pending card.
      // A lone STAGED ticket doesn't block (the mint doesn't consume it).
      const equity = findCardTickets(card, this.actionContext()).filter(
        (t): t is EquityOrderTicket | EtfOrderTicket => t.instrumentType !== InstrumentType.OPTION,
      );
      if (equity.some((t) => t.status !== OrderTicketStatus.STAGED)) return;
      // `card.direction` deliberately does not reach the pick — the
      // server resolves LONG/SHORT from the st-signals doc.
      const pick: SignalPick = {
        symbol: occ.symbol,
        signalType: occ.signalType,
        signalBarDate: occ.barDate,
      };
      try {
        const res = await firstValueFrom(
          this.signalReview.generatePaperSignalTrades$({ items: [pick] }),
        );
        const r = res.results[0];
        if (r?.status === 'created' || r?.status === 'deduped') {
          // r.signalId IS the signalDedupeKey the mint persisted — the
          // server's canonical echo, not a client-rebuilt key.
          const next = new Set(this._mintedSignalIds());
          next.add(r.signalId);
          this._mintedSignalIds.set(next);
          // Seed the claims map too — #2007's row-level join reads
          // paperClaims and should see the mint just made (#2082 review).
          // 'created' is reliably OPEN; a 'deduped' hit's live status is
          // unknowable here — the next forced warm corrects it.
          if (r.status === 'created' && r.tradeId) {
            const claims = new Map(this._paperClaims());
            claims.set(r.signalId, { signalId: r.signalId, tradeId: r.tradeId, status: PaperTradeStatus.OPEN });
            this._paperClaims.set(claims);
          }
        }
        if (r?.status === 'created') {
          this.snackBar.open(
            occ.barDate < todayDate()
              ? `${occ.symbol} paper cohort minted — filled at ${occ.barDate} marks`
              : `${occ.symbol} paper cohort minted — options fill at the noon-PT pass`,
            'Dismiss', { duration: 3000 },
          );
        } else if (r?.status === 'deduped') {
          this.snackBar.open(`${occ.symbol} already papered`, 'Dismiss', { duration: 3000 });
        } else {
          this.snackBar.open(
            `${occ.symbol} paper mint failed: ${r?.error ?? 'no result returned'}`,
            'Dismiss', { duration: 5000 },
          );
        }
      } catch (err) {
        console.error(`[GalleryCardActions] paper mint failed for ${occ.symbol}:`, err);
        this.snackBar.open(
          `${occ.symbol} paper mint failed: ${formatError(err)}`,
          'Dismiss', { duration: 5000 },
        );
      }
    });
  }

  /** Requeue: regenerate the failed card's terminal ticket to STAGED —
   *  the card returns to pending and Trade reopens the ticket for
   *  resubmission. The patch mints a fresh refId (RH burns a terminal
   *  order's refId, #717) via the shared requeueTicketPatch. */
  async requeueCard(card: GalleryCard): Promise<void> {
    if (!this.isActionableRun() || !canRequeueCard(card)) return;
    if (this._busyKeys().has(card.key)) return;
    const ticket = findCardTickets(card, this.actionContext()).find(
      (t) => REQUEUEABLE_TICKET_STATUSES.has(t.status),
    );
    if (!ticket) return;
    await this.withBusy(card.key, async () => {
      // Re-read inside the busy window — the resolved snapshot may have
      // advanced past a requeueable status; requeueTicketPatch would
      // otherwise revert a live-order ticket and strip brokerOrderId
      // (#1017 r2).
      const cur = this.ticketStore.tickets()[ticket.id];
      if (!cur || !REQUEUEABLE_TICKET_STATUSES.has(cur.status)) return;
      const ok = await this.ticketStore.updateTicketAndWait(ticket.id, requeueTicketPatch());
      if (ok) this.snackBar.open(`${card.symbol} moved to staged`, 'Dismiss', { duration: 3000 });
    });
  }

  /** Remove a ticket the card's Trade click staged — the ticket-dialog
   *  close path calls this when the dialog was cancelled (still STAGED),
   *  restoring the card to pending (#759). */
  discardStagedTicket(ticketId: string): void {
    this.ticketStore.discardIfStaged(ticketId);
  }

  private async withBusy<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const entered = new Set(this._busyKeys());
    entered.add(key);
    this._busyKeys.set(entered);
    try {
      return await fn();
    } finally {
      const next = new Set(this._busyKeys());
      next.delete(key);
      this._busyKeys.set(next);
    }
  }

  /** Stage the card's side-scoped ticket — whole-share quantity sized on
   *  the signal's close price (live quote fallback), no decision writes
   *  (#759). Same shared builder as signal-review — provenance/decisionIds
   *  parity, only the sizing differs. The ticket is persisted BEFORE this
   *  resolves (`stageTicketAndWait`) so a following backend callable
   *  never races the write. Reject is card-level and session-ephemeral
   *  (#1017) — `canTradeCard` already gates a rejected card, so the FULL
   *  occurrence set always reaches the builder. */
  private async stageCardTicket(
    card: GalleryCard,
    runId: string,
  ): Promise<EquityOrderTicket | EtfOrderTicket | null> {
    const config = await this.configService.ensureConfig();
    // Run switch or reject mid-stage — the config await is a live
    // interleave point; a ticket persisted under the stale run id or
    // for a just-rejected card would strand (#1017 r2).
    if (this.groupStore.activeRunId() !== runId || this.rejectedCards().has(card.key)) return null;
    const accountNumber = config?.accountNumber ?? '';
    const defaultDollarAmount = config?.defaultDollarAmount ?? DEFAULT_DOLLAR_AMOUNT;
    if (!accountNumber) {
      this.snackBar.open(NO_ACCOUNT_SNACKBAR, 'Dismiss', { duration: 4000 });
      return null;
    }

    // Stage on the card's displayed side only — the symbol grain folds
    // both directions onto one card; passing the full occurrence set
    // would mint a per-side ticket pair and silently drop the other
    // (#2006 review). direction === card.direction = the displayed pick.
    const occurrences = card.allOccurrences.filter((o) => o.direction === card.direction);
    let price = occurrences.find((o) => o.closePrice)?.closePrice;
    if (!price) {
      await this.priceService.fetchPrices([card.symbol]);
      price = this.priceService.prices()[card.symbol.toUpperCase()];
    }
    const shares = price ? computePositionSize(price, defaultDollarAmount).shares : 0;
    if (!price || shares <= 0) {
      this.snackBar.open(`${card.symbol}: no price — cannot size ticket`, 'Dismiss', { duration: 4000 });
      return null;
    }

    // Last async boundary before the write — a live equity ticket that
    // appeared during the config/price awaits must veto the stage, the
    // caller's probe ran before them (#1017 r3).
    const liveNow = (this.ticketStore.ticketsBySymbol()[card.symbol] ?? []).some(
      (t) => t.instrumentType !== InstrumentType.OPTION && isLiveOrderTicket(t),
    );
    if (liveNow) {
      this.snackBar.open(`${card.symbol}: a live order already exists for this symbol`, 'Dismiss', { duration: 5000 });
      return null;
    }

    const [ticket] = buildSignalOrderTickets(card.symbol, occurrences, {
      runId,
      accountNumber,
      defaultDollarAmount,
      quantity: String(shares),
      now: new Date(),
      buildId: buildTicketId,
      buildRefId: () => crypto.randomUUID(),
    });
    if (!ticket) return null;
    const persisted = await this.ticketStore.stageTicketAndWait(ticket);
    return persisted ? ticket : null;
  }

  /** Remove the card's staged tickets (reject path). Matches by canonical
   *  occurrence ids — not just symbol+side — so a same-symbol
   *  staged ticket from a DIFFERENT run survives (#755 review).
   *  findCardTickets reads allOccurrences, so a hidden timeframe leg can't
   *  hide a matching id. */
  private removeStagedTickets(card: GalleryCard): void {
    for (const t of findCardTickets(card, this.actionContext())) {
      if (t.status === OrderTicketStatus.STAGED) {
        this.ticketStore.removeTicket(t.id);
      }
    }
  }
}
