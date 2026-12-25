/**
 * Spread Template List — the templates sub-mode of the spread pane
 * (Topic #942 / task #2034, IMPL-FE §3 / F3). One grouped dropdown of
 * the cds/pds variant family (QA #2098 F1: not a rendered row list —
 * catalog is 16+ variants): "Call debit spreads" / "Put debit spreads"
 * groups, seeded catalog first then this session's ad hoc variants
 * folded into their family (`StrategyManageStore.variants` merge).
 * A pick resolves through `resolveFromTemplate` — the same live
 * orchestrator path the param builder uses — landing in the shared
 * leg list.
 *
 * Injects the pane-scoped SpreadOrderStore + SpreadResolutionService
 * (declared on the pane's providers); StrategyManageStore is root.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { CommonModule } from '@angular/common';

import type { ManageVariant } from '@manage/variant-contracts';
import type { OptionLeg } from '@options-replay/contracts';
import { TradeSide } from '@common';
import {
  RhSelectMenuComponent,
  type RhSelectOption,
  type RhSelectOptionGroup,
} from '../../../rh-select-menu/rh-select-menu.component';
import { StrategyManageStore } from '../../../../stores/strategy-manage.store';
import { SpreadOrderStore } from '../../../../stores/spread-order.store';
import { SpreadResolutionService } from '../../../../services/spread-resolution.service';
import { isStageableSpreadVariant } from '../../../../utils/spread-leg.util';

@Component({
  selector: 'app-spread-template-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, RhSelectMenuComponent],
  templateUrl: './spread-template-list.component.html',
  styleUrl: './spread-template-list.component.scss',
})
export class SpreadTemplateListComponent {
  protected readonly store = inject(SpreadOrderStore);
  protected readonly resolution = inject(SpreadResolutionService);
  private readonly manage = inject(StrategyManageStore);

  /** Underlying ticker — forwarded to the resolver. */
  readonly symbol = input.required<string>();

  /** Trigger value before a pick / after provenance clears — selecting
   *  it clears templateId only (legs are the trader's to keep). */
  protected readonly sentinel: RhSelectOption<string>[] = [
    { value: '', label: '— pick a template —' },
  ];

  /** cds/pds variants, picker order (catalog → session) preserved. A
   *  session variant pushed mid-dialog re-renders on the next pass —
   *  `variants` is a computed over a live signal (AC2). */
  protected readonly templates = computed(() =>
    this.manage.variants().filter(isStageableSpreadVariant),
  );

  /** Family-grouped menu options — call debit first, put debit second;
   *  within each group, catalog order then session variants (the merge
   *  appends session rows, which now land inside their family rather
   *  than at the bottom of a long flat list — QA #2098 F3). Option
   *  `description` carries the registry id (row's title attr). */
  protected readonly templateGroups = computed<RhSelectOptionGroup<string>[]>(() => {
    const calls: RhSelectOption<string>[] = [];
    const puts: RhSelectOption<string>[] = [];
    for (const v of this.templates()) {
      const opt: RhSelectOption<string> = {
        value: v.id,
        label: v.name,
        badges: [this.coordsLabel(v)],
        description: v.id,
      };
      (v.templateId === 'cds' ? calls : puts).push(opt);
    }
    return [
      ...(calls.length ? [{ label: 'Call debit spreads', options: calls }] : []),
      ...(puts.length ? [{ label: 'Put debit spreads', options: puts }] : []),
    ];
  });

  /** Deduped resolution errors — same convention as the params form. */
  protected readonly resolutionErrors = computed(() => [
    ...new Set(this.resolution.resolution().errors.filter((e): e is string => !!e)),
  ]);

  onPick(id: string): void {
    if (!id) {
      this.store.selectTemplate(null);
      return;
    }
    const variant = this.templates().find((v) => v.id === id);
    if (variant) void this.resolution.resolveFromTemplate(variant, this.symbol());
  }

  /** Coordinate readout — "30d · 50/40Δ" (long then short). Rendered as
   *  the option's badge in the menu. */
  protected coordsLabel(variant: ManageVariant): string {
    const legs = variant.legs
      .filter((l): l is OptionLeg => l.kind === 'option')
      .sort((a, b) => Number(a.side === TradeSide.SHORT) - Number(b.side === TradeSide.SHORT));
    const fmt = legs.map((l) => `${Math.round(Math.abs(l.targetDelta) * 100)}`).join('/');
    return `${variant.dte}d · ${fmt}Δ`;
  }
}
