/**
 * Gallery Header
 *
 * Top bar of the gallery view page: title, viewed-run context, card count,
 * timeframe/direction filter pills, list filter, and the group-dimension
 * selector (#783 — same dimensions as signal-review), and the
 * card-selection panel (#2074 — Selected (n) / View all / Clear).
 */
import { Component, ChangeDetectionStrategy, input, output } from '@angular/core';

import { SymbolListFilter, SignalTimeframe, SignalDirection, GroupDimension, CardChartTimeframe, DEFAULT_CARD_CHART_TIMEFRAME, DERIVED_ANY, type DerivedListFilter } from '../../common/constants';
import { formatTimestampPT } from '../../utils/utils';
import { SignalFilterPillsComponent } from '../signal-filter-pills/signal-filter-pills.component';
import {
  RhSelectMenuComponent,
  RhSelectOption,
  RhSelectOptionGroup,
} from '../rh-select-menu/rh-select-menu.component';
import { DERIVED_FILTER_SENTINEL_OPTIONS, SYMBOL_LIST_SENTINEL_OPTIONS } from '../../common/symbol-list-filter-options';
import type { SelectionMode } from '../../stores/gallery-ui.store';

/** Same grouping dimensions as signal-review (#783), plus a flat-grid
 *  "None" mode (#820). */
const DIMENSION_OPTIONS: RhSelectOption<GroupDimension>[] = [
  { value: GroupDimension.SECTOR,          label: 'Sector' },
  { value: GroupDimension.INDUSTRY,        label: 'Industry' },
  { value: GroupDimension.MARKET_CAP_TIER, label: 'Market Cap' },
  { value: GroupDimension.NONE,            label: 'None' }];

/** Trading-day lookback pick (#2006) — 1–5 days back from the viewed
 *  run's marketDate. */
const LOOKBACK_OPTIONS: RhSelectOption<number>[] = [
  { value: 1, label: '1d' },
  { value: 2, label: '2d' },
  { value: 3, label: '3d' },
  { value: 4, label: '4d' },
  { value: 5, label: '5d' }];

@Component({
  selector: 'app-gallery-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ SignalFilterPillsComponent, RhSelectMenuComponent],
  templateUrl: './gallery-header.component.html',
  styleUrl: './gallery-header.component.scss',
})
export class GalleryHeaderComponent {
  readonly sentinelOptions = SYMBOL_LIST_SENTINEL_OPTIONS;
  readonly derivedSentinelOptions = DERIVED_FILTER_SENTINEL_OPTIONS;
  readonly dimensionOptions = DIMENSION_OPTIONS;
  readonly lookbackOptions = LOOKBACK_OPTIONS;

  /** Market date of the run the gallery is showing. */
  marketDate = input<string | null>(null);
  /** When the viewed run finished — shown as the data-refresh timestamp. */
  runCompletedAt = input<string | null>(null);
  /** Visible card count under the active filters. */
  cardCount = input(0);
  /** Total cards for the run, before filtering. */
  totalCardCount = input(0);

  timeframe = input<SignalTimeframe>(SignalTimeframe.ALL);
  /** Chart interval for every card (DAILY|WEEKLY) — independent of the
   *  `timeframe` signal filter. */
  chartTimeframe = input<CardChartTimeframe>(DEFAULT_CARD_CHART_TIMEFRAME);
  direction = input<SignalDirection>(SignalDirection.ALL);
  listFilter = input<SymbolListFilter>('ALL');
  listGroups = input<RhSelectOptionGroup<SymbolListFilter>[]>([]);
  /** Grouped derived-filter options — Zone window today (#1992). */
  derivedGroups = input<RhSelectOptionGroup<DerivedListFilter>[]>([]);
  /** The active derived pick — DERIVED_ANY = no narrowing. */
  derivedFilter = input<DerivedListFilter>(DERIVED_ANY);
  /** Lookback in trading days (#2006) — the window the cards were
   *  enumerated over. */
  lookbackDays = input(5);
  /** Grouping dimension for the expando layout (#783) — same as signal-review. */
  groupDimension = input.required<GroupDimension>();
  /** True when every rendered group is expanded — drives the toggle icon. */
  allGroupsExpanded = input(true);
  /** True while a run refresh is in flight — disables the refresh button. */
  refreshing = input(false);
  /** Cards in the session comparison set (#2074) — the Selected pill's
   *  count and the Selected/Clear disabled state. */
  selectionCount = input(0);
  /** Engaged selection view — 'all' (no narrowing) or 'selected'. */
  selectionMode = input<SelectionMode>('all');

  readonly formatTimestampPT = formatTimestampPT;
  readonly SignalTimeframe = SignalTimeframe;

  timeframeChange = output<SignalTimeframe>();
  chartTimeframeChange = output<CardChartTimeframe>();
  directionChange = output<SignalDirection>();
  listFilterChange = output<SymbolListFilter>();
  /** Emits the picked derived filter — DERIVED_ANY clears narrowing. */
  derivedChange = output<DerivedListFilter>();
  dimensionChange = output<GroupDimension>();
  lookbackChange = output<number>();
  expandAllToggle = output<void>();
  refresh = output<void>();
  /** Emits the picked selection view (#2074). */
  selectionModeChange = output<SelectionMode>();
  /** Emits on Clear — the store empties the set and snaps mode to 'all'. */
  selectionClear = output<void>();
}
