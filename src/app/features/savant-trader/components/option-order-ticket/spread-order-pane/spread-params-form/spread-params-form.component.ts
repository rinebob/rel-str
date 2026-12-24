/**
 * Spread Params Form — the params sub-mode of the spread pane
 * (Topic #942 / task #2033, IMPL-FE §2). Type + DTE + Δ-pair inputs;
 * edits mark the store's paramInputs stale and debounce into
 * SpreadResolutionService — the resolved pair lands in the shared leg
 * list above this form, staying editable.
 *
 * Injects the pane-scoped SpreadOrderStore + SpreadResolutionService
 * (declared on the pane's providers) — the form has no providers of
 * its own.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { CommonModule } from '@angular/common';

import { SpreadOrderStore } from '../../../../stores/spread-order.store';
import { SpreadResolutionService } from '../../../../services/spread-resolution.service';
import {
  PARAM_DELTA_OPTIONS,
  PARAM_DTE_OPTIONS,
} from '../../../../utils/spread-leg.util';

@Component({
  selector: 'app-spread-params-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  templateUrl: './spread-params-form.component.html',
  styleUrl: './spread-params-form.component.scss',
})
export class SpreadParamsFormComponent {
  protected readonly store = inject(SpreadOrderStore);
  protected readonly resolution = inject(SpreadResolutionService);

  /** Underlying ticker — forwarded to the resolver. */
  readonly symbol = input.required<string>();

  protected readonly dteOptions = PARAM_DTE_OPTIONS;
  protected readonly deltaOptions = PARAM_DELTA_OPTIONS;

  /** Deduped resolution errors — a whole-round fetch failure reports
   *  once, not once per leg. */
  protected readonly resolutionErrors = computed(() => [
    ...new Set(this.resolution.resolution().errors.filter((e): e is string => !!e)),
  ]);

  /** Width from the landed leg list — computed display, not an input. */
  protected readonly strikeWidth = computed(() => {
    const [a, b] = this.store.legs();
    if (a?.strike == null || b?.strike == null) return null;
    return Math.abs(a.strike - b.strike);
  });

  onParamType(type: 'call' | 'put'): void {
    this.store.setParam({ type });
    void this.resolution.scheduleResolveFromParams(this.symbol());
  }

  onParamDte(event: Event): void {
    const dte = Number((event.target as HTMLSelectElement).value);
    if (!Number.isFinite(dte)) return;
    this.store.setParam({ dte });
    void this.resolution.scheduleResolveFromParams(this.symbol());
  }

  onParamDelta(field: 'longDelta' | 'shortDelta', event: Event): void {
    const v = Number((event.target as HTMLSelectElement).value);
    if (!Number.isFinite(v)) return;
    this.store.setParam({ [field]: v });
    void this.resolution.scheduleResolveFromParams(this.symbol());
  }

  resolveNow(): void {
    void this.resolution.resolveFromParams(this.symbol());
  }
}
