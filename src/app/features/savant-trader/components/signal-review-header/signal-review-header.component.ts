/**
 * Signal Review Header
 *
 * Top bar of the signal review page: navigation, signal counts, status chips,
 * pipeline actions, group/list selectors, and view controls.
 */
import { Component, ChangeDetectionStrategy, input, output } from '@angular/core';

import { RouterLink } from '@angular/router';
import { AppRoutes } from '../../../../core/common/interfaces';
import { SymbolListFilter, GroupDimension, SignalTimeframe, SignalDirection, DERIVED_ANY, type DerivedListFilter } from '../../common/constants';
import { DERIVED_FILTER_SENTINEL_OPTIONS } from '../../common/symbol-list-filter-options';
import { SignalFilterPillsComponent } from '../signal-filter-pills/signal-filter-pills.component';
import { RhSelectMenuComponent, RhSelectOption, RhSelectOptionGroup } from '../rh-select-menu/rh-select-menu.component';

const DIMENSION_OPTIONS: RhSelectOption[] = [
  { value: GroupDimension.SECTOR,          label: 'Sector' },
  { value: GroupDimension.INDUSTRY,        label: 'Industry' },
  { value: GroupDimension.MARKET_CAP_TIER, label: 'Market Cap' }];

const SENTINEL: RhSelectOption<SymbolListFilter>[] = [
  { value: 'ALL', label: 'All' }];

@Component({
  selector: 'app-signal-review-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    SignalFilterPillsComponent,
    RhSelectMenuComponent],
  templateUrl: './signal-review-header.component.html',
  styleUrl: './signal-review-header.component.scss',
})
export class SignalReviewHeaderComponent {
  readonly dimensionOptions = DIMENSION_OPTIONS;
  readonly sentinelOptions = SENTINEL;
  readonly derivedSentinelOptions = DERIVED_FILTER_SENTINEL_OPTIONS;
  protected readonly appRoutes = AppRoutes;

  totalSignalCount = input(0);
  weeklySignalCount = input(0);
  dailySignalCount = input(0);
  longCount = input(0);
  shortCount = input(0);
  reviewCount = input(0);
  /** Non-terminal tickets in the order queue (#1017 — replaced the
   *  durable-accept count; ticket existence is the decision). */
  orderCount = input(0);
  /** Total signals represented by the visible rows — display-only pill. */
  filteredSignalCount = input(0);
  groupDimension = input<GroupDimension>(GroupDimension.SECTOR);
  activeListFilter = input<SymbolListFilter>('ALL');
  /** Grouped catalog options — Triage then My lists, from the store. */
  listGroups = input<RhSelectOptionGroup<SymbolListFilter>[]>([]);
  /** Grouped derived-filter options — Zone window today (#1992). */
  derivedGroups = input<RhSelectOptionGroup<DerivedListFilter>[]>([]);
  /** The active derived pick — DERIVED_ANY = no narrowing. */
  derivedFilter = input<DerivedListFilter>(DERIVED_ANY);
  timeframe = input<SignalTimeframe>(SignalTimeframe.ALL);
  direction = input<SignalDirection>(SignalDirection.ALL);
  showAllSymbols = input(false);
  allExpanded = input(false);
  fullscreen = input(false);
  loading = input(false);
  quickChartSymbol = input<string | null>(null);
  flatSymbols = input<string[]>([]);
  /** When false, mutation actions in the header are disabled for the viewed historical run. */
  isActionableRun = input(true);

  back = output<void>();
  goToChartView = output<void>();
  goToOrder = output<void>();
  dimensionChange = output<string>();
  listFilterChange = output<SymbolListFilter>();
  /** Emits the picked derived filter — DERIVED_ANY clears narrowing. */
  derivedChange = output<DerivedListFilter>();
  timeframeFilterChange = output<SignalTimeframe>();
  directionFilterChange = output<SignalDirection>();
  prev = output<void>();
  next = output<void>();
  toggleShowAllSymbols = output<void>();
  toggleExpandAll = output<void>();
  refresh = output<void>();
  clearReviewFlags = output<void>();
  toggleFullscreen = output<void>();
  exportList = output<void>();
}
