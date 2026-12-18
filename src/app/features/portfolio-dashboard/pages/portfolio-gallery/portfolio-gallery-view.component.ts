/**
 * Portfolio Gallery View (#926/#950; actions #953)
 *
 * portfolio-v2 page shell: account summary + facet header, a
 * market-cap-ordered card grid (flat, or group-sorted rows when a
 * dimension is picked — the expando render path is retained behind
 * useExpandos but currently dormant), and the loading / error /
 * no-agentic-account / empty states. Live equity positions only —
 * one card per held position, no triage state.
 *
 * Card Close/Stop actions dispatch the v1 dialogs on the same data
 * contract the positions table uses — close(true) mutates broker state:
 * Close runs the full refresh, Stop silently reconciles orders (#1397).
 */
import { ChangeDetectionStrategy, Component, effect, inject, OnInit } from '@angular/core';
import { ComponentType } from '@angular/cdk/portal';

import { DsDialogService } from '../../../../shared/ds/ds-dialog';
import { PortfolioGalleryFacade } from './portfolio-gallery.facade';
import { GalleryCardChartStore } from '../../../savant-trader/stores/gallery-card-chart.store';
import { PortfolioGalleryHeaderComponent } from './portfolio-gallery-header.component';
import { PositionCardAction, PositionCardComponent } from './components/position-card/position-card.component';
import { PositionGalleryGroupComponent } from './components/position-gallery-group/position-gallery-group.component';
import { ClosePositionDialogComponent, ClosePositionDialogData } from '../../components/close-position-dialog/close-position-dialog.component';
import { StopLossDialogComponent, StopLossDialogData } from '../../components/stop-loss-dialog/stop-loss-dialog.component';
import { scheduleIdle, cancelIdle } from '../../../shared/utils/schedule-idle.util';

@Component({
  selector: 'app-portfolio-gallery-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PortfolioGalleryHeaderComponent,
    PositionCardComponent,
    PositionGalleryGroupComponent],
  templateUrl: './portfolio-gallery-view.component.html',
  styleUrl: './portfolio-gallery-view.component.scss',
})
export class PortfolioGalleryViewComponent implements OnInit {
  readonly facade = inject(PortfolioGalleryFacade);
  private readonly cardCharts = inject(GalleryCardChartStore);
  private readonly dialog = inject(DsDialogService);

  /**
   * Expando render path — kept live but dormant while the grouped-sort
   * flat grid proves out. Flip to true to restore expando groups
   * (expansion state, toggleAll wiring, and the group component are all
   * still in place); delete with PositionGalleryGroupComponent once the
   * flat layout is confirmed.
   */
  useExpandos = false;

  constructor() {
    // Warm per-symbol daily bars on idle after first paint so the card
    // charts (#952) render without a data wait. The store dedupes per
    // symbol — reschedules are no-ops for cached entries.
    effect((onCleanup) => {
      const symbols = new Set(this.facade.flatCards().map((c) => c.symbol));
      if (!symbols.size) return;
      const id = scheduleIdle(() => this.cardCharts.prefetch(symbols));
      onCleanup(() => cancelIdle(id));
    });
  }

  ngOnInit(): void {
    this.facade.enterPage();
  }

  /** Card Close/Stop dispatch (#953) — mirrors the v1 table's handlers:
   *  resolve the position record, open the same dialog on the same data
   *  contract, reconcile on close(true). */
  onCardAction(action: PositionCardAction): void {
    const position = this.facade.equityPositionFor(action.card.symbol);
    if (!position) return; // position vanished mid-click — stale card
    const accountNumber = action.card.accountNumber;
    if (action.type === 'close') {
      const data: ClosePositionDialogData = {
        position,
        currentPrice: position.currentPrice ?? 0,
        accountNumber,
      };
      this.openThenRefresh(ClosePositionDialogComponent, data);
      return;
    }
    // Stop — update mode when the dashboard's candidate logic identifies
    // an updatable protective stop, otherwise add (a non-updatable
    // protection like a stop-limit also lands here).
    const candidates = this.facade.updatableStops().get(action.card.symbol);
    const data: StopLossDialogData = {
      position,
      currentPrice: position.currentPrice ?? 0,
      accountNumber,
      ...this.facade.peakContext(action.card.symbol),
      ...(action.card.protected && candidates?.length ? { update: { candidates } } : {}),
    };
    this.openThenRefresh(StopLossDialogComponent, data, 'orders');
  }

  /** Same close contract as the v1 dashboard: close(true) means a broker
   *  mutation — 'orders' silently reconciles the orders slice, 'all' runs
   *  the full refresh. */
  private openThenRefresh<T>(
    component: ComponentType<T>,
    data: unknown,
    scope: 'all' | 'orders' = 'all',
  ): void {
    this.dialog
      .open(component, { data })
      .afterClosed()
      .subscribe((result) => {
        if (result !== true) return;
        if (scope === 'orders') {
          this.facade.reconcileOrders();
          return;
        }
        this.facade.refresh();
      });
  }
}
