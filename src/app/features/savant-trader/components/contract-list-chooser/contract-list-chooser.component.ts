/**
 * Contract List Chooser (#1361, #2046).
 *
 * Instance-selection dialog for the picker session — the "which list"
 * step. The inventory is `st-strategy-instances` via
 * `StrategyManageService.loadInstances$()` (uid-scoped, non-deleted
 * runStates, createdAt desc — the manage listing reused wholesale),
 * restricted to `lastFiredAt`-bearing instances — that stamp marks a
 * pass that opened a position, so unfired instances (zero positions)
 * never surface as rows that would only land on the "has no
 * positions" error. Default-filtered to the page's symbol with an
 * All-symbols widen toggle. A row select closes with the instance —
 * the page then fetches its positions and mints the session rows
 * (`onInstancePick`).
 */
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { DS_DIALOG_DATA, DsDialogRef } from '../../../../shared/ds/ds-dialog';

import type { ManageInstance } from '@manage/instance-contracts';
import { StrategyManageService } from '../../services/strategy-manage.service';

export interface ContractListChooserData {
  /** Page symbol — the default filter. */
  symbol: string;
}

@Component({
  selector: 'app-contract-list-chooser',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './contract-list-chooser.component.html',
  styleUrl: './contract-list-chooser.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContractListChooserComponent {
  private readonly svc = inject(StrategyManageService);
  protected readonly ref = inject(DsDialogRef<ContractListChooserComponent, ManageInstance>);
  readonly data = inject(DS_DIALOG_DATA) as ContractListChooserData;

  /** Widen toggle — off filters to the page symbol. */
  readonly showAll = signal(false);

  private readonly instances = toSignal(this.svc.loadInstances$());

  /** Pre-emission reads as `undefined` — an empty emitted array is a
   *  real "none found" result, the undefined seed is still loading
   *  (#2048 QA: the empty message flashed during the fetch). */
  readonly loading = computed(() => this.instances() === undefined);

  /** Service order (createdAt desc); `lastFiredAt`-bearing instances
   *  only (unfired ⇒ zero positions ⇒ the pick can only error), then
   *  symbol-filtered unless widened. */
  readonly visibleInstances = computed(() => {
    const fired = (this.instances() ?? []).filter((i) => i.lastFiredAt);
    if (this.showAll()) return fired;
    const sym = (this.data.symbol ?? '').trim().toUpperCase();
    return fired.filter((i) => i.symbol === sym);
  });

  select(instance: ManageInstance): void {
    this.ref.close(instance);
  }
}
