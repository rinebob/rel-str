/**
 * Gallery Card
 *
 * Card for the gallery view (#743/#754/#755): signal details, the derived
 * status chip and ticket-status line, and the action toolbar — labeled
 * Trade / Reject / Paper actions for one-step orders (#759), plus the
 * @defer-mounted card chart cell (#756).
 */
import { Component, ChangeDetectionStrategy, booleanAttribute, computed, inject, input, output } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AppRoutes } from '../../../../core/common/interfaces';
import { GalleryCardChartComponent } from '../gallery-card-chart/gallery-card-chart.component';
import { GalleryCardChartStore } from '../../stores/gallery-card-chart.store';
import { SignalTimeframe } from '../../common/constants';
import { OrderTicketStatus } from '../../services/order-ticket.types';
import { orderTicketTerms } from '../../utils/signal-order-staging.util';
import { GalleryCard, GalleryCardStatus } from '../../utils/gallery-cards.util';
import {
  canRejectCard,
  canRequeueCard,
  canTradeCard,
  cardMintKey,
  GALLERY_MANUAL_PAPER_ENABLED,
  isActionedCard,
} from '../../utils/gallery-card-actions.util';
import { tierLabel } from '../../utils/utils';

const STATUS_LABELS: Record<Exclude<GalleryCardStatus, 'pending'>, string> = {
  submitting: 'Submitting',
  resting: 'Resting',
  settled: 'Settled',
  failed: 'Failed',
  rejected: 'Rejected',
};

const TICKET_STATUS_LABELS: Record<OrderTicketStatus, string> = {
  [OrderTicketStatus.STAGED]: 'Staged',
  [OrderTicketStatus.SUBMITTING]: 'Submitting',
  [OrderTicketStatus.SUBMITTED]: 'Submitted',
  [OrderTicketStatus.QUEUED]: 'Queued',
  [OrderTicketStatus.RESTING]: 'Resting',
  [OrderTicketStatus.FILLED]: 'Filled',
  [OrderTicketStatus.FAILED]: 'Failed',
  [OrderTicketStatus.CANCELLED]: 'Cancelled',
  [OrderTicketStatus.CANCEL_PENDING]: 'Cancelling',
  [OrderTicketStatus.EXPIRED]: 'Expired',
  [OrderTicketStatus.PAPER]: 'Paper',
};

/** Single action channel — one output to forward through the group shell.
 *  'select' routes to the facade/UI store (session comparison set), not
 *  the card-actions service (#2074). */
export type GalleryCardAction =
  | { type: 'trade' | 'reject' | 'paper' | 'requeue'; card: GalleryCard }
  | { type: 'select'; card: GalleryCard };

@Component({
  selector: 'app-gallery-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, RouterLink, GalleryCardChartComponent],
  templateUrl: './gallery-card.component.html',
  styleUrl: './gallery-card.component.scss',
})
export class GalleryCardComponent {
  card = input.required<GalleryCard>();
  /** When true, the action buttons are disabled (non-actionable run). */
  actionsDisabled = input(false, { transform: booleanAttribute });
  /** When true, a Trade/Paper/Reject is in flight on this card — the
   *  buttons stay disabled until it resolves (no double-stage/send). */
  actionBusy = input(false, { transform: booleanAttribute });
  /** This card's newest signal was paper-minted this session — Paper
   *  alone disables (Trade/Reject stay live; #1952). Session-scoped:
   *  a reload clears it and a re-click adopts via the callable's dedupe. */
  papered = input(false, { transform: booleanAttribute });
  /** Checked = the card is in the session comparison set (#2074) — the
   *  header checkbox emits 'select' through the same action channel. */
  selected = input(false, { transform: booleanAttribute });

  action = output<GalleryCardAction>();

  readonly SignalTimeframe = SignalTimeframe;
  /** Route enum for the Option chain deep link (#1055). */
  readonly OPTION_CHAIN_ROUTE = AppRoutes.OPTION_CHAIN;
  /** Route enum for the ticket-line order deep link (#762). */
  readonly ORDER_ROUTE = AppRoutes.SIGNAL_ORDER;
  readonly tierLabel = tierLabel;

  private readonly chartStore = inject(GalleryCardChartStore);

  /** Last-close price + day-over-day change from the card's prefetched
   *  daily bars — renders on the financial meta row once the idle
   *  prefetch lands; absent until then (leaf selector, cheap reads). */
  readonly priceChange = computed(() => {
    const bars = this.chartStore.barsFor()(this.card().symbol);
    if (!bars || bars.length < 2) return undefined;
    const price = bars[bars.length - 1].close;
    const prev = bars[bars.length - 2].close;
    if (!prev) return undefined;
    const change = price - prev;
    return { price, change, pct: (change / prev) * 100 };
  });

  readonly actioned = computed(() => isActionedCard(this.card()));
  /** Per-button disabled state: the page-level flag, an in-flight action,
   *  or the card's own decidable state. Actioned cards expose the inverse
   *  of the action that actioned them — rejected →
   *  Restore, failed → Requeue/Reject; settled is terminal. */
  readonly tradeDisabled = computed(
    () => this.actionsDisabled() || this.actionBusy() || !canTradeCard(this.card()),
  );
  /** Manual Paper renders while GALLERY_MANUAL_PAPER_ENABLED — a kill
   *  switch over the cohort-mint action (#1951), not a duplicate of the
   *  retired auto-paper ingest. */
  readonly manualPaperEnabled = GALLERY_MANUAL_PAPER_ENABLED;
  /** Paper shares Trade's precondition, but is its own computed —
   *  an alias would silently couple the buttons if paper's rule ever
   *  diverges (#819 r2). Reached only when manualPaperEnabled renders
   *  the button. */
  /** A mintable occurrence is visible on the card — expressed through
   *  `cardMintKey` (null when no mintable pick exists) so the disable
   *  and the `paperCard` pick can never drift apart (#2082). */
  readonly hasMintable = computed(() => cardMintKey(this.card()) !== null);
  readonly paperDisabled = computed(
    () => this.actionsDisabled() || this.actionBusy() || this.papered() || !GALLERY_MANUAL_PAPER_ENABLED || !this.hasMintable() || !canTradeCard(this.card()),
  );
  readonly rejectDisabled = computed(
    () => this.actionsDisabled() || this.actionBusy() || !canRejectCard(this.card()),
  );
  readonly requeueDisabled = computed(
    () => this.actionsDisabled() || this.actionBusy() || !canRequeueCard(this.card()),
  );
  readonly statusLabel = computed(() => {
    const s = this.card().status;
    return s === 'pending' ? '' : STATUS_LABELS[s];
  });
  /** REJECTed card — drives the Restore label/active state. `allRejected`
   *  belts-and-braces the status so session rejects stay restorable even
   *  if a card's status derivation ever lags the reject map (#1017). */
  readonly rejected = computed(
    () => this.card().status === 'rejected' || this.card().allRejected,
  );
  /** `limit 10 @ 210.50 · Resting` for quantity tickets; `market $200 ·
   *  Staged` for the dollar-based market tickets the signal stager emits.
   *  Option tickets (#964) render `opt 2 @ 1.25` — quantity is contracts
   *  and the price field is `price`, not `limitPrice`. */
  readonly ticketLine = computed(() => {
    const t = this.card().ticket;
    if (!t) return '';
    return `${t.orderType} ${orderTicketTerms(t)} · ${TICKET_STATUS_LABELS[t.status]}`;
  });
}
