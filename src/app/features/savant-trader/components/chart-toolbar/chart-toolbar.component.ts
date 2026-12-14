/**
 * Chart Toolbar
 *
 * Toolbar for the signal-detail chart: indicators menu, interval/range toggles,
 * layout switch, fullscreen, and zoom-toolbar toggle.
 */
import { Component, ChangeDetectionStrategy, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';

import { BarsInterval } from '../../../../core/models/partner.types';
import { ChartLayout } from '../../../../core/services/ui-state.service';
import { IndicatorOption, ChartRange } from '../../../shared/components/flex-chart/flex-chart.types';
import type { FlexChartInterval } from '../../../shared/components/flex-chart/flex-chart.types';
import { IndicatorMenuComponent } from '../indicator-menu/indicator-menu.component';
import { ZONE_MARKER_VISIBILITIES, type ZoneMarkerVisibility } from '../../utils/chart-indicators';
import { intervalBadge } from '../../utils/chart-indicators/base-indicators';
import { LogScalePillComponent } from '../log-scale-pill/log-scale-pill.component';

@Component({
  selector: 'app-chart-toolbar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, IndicatorMenuComponent, LogScalePillComponent],
  templateUrl: './chart-toolbar.component.html',
  styleUrl: './chart-toolbar.component.scss',
})
export class ChartToolbarComponent {
  /** Exposed for template comparisons — Angular templates cannot reference imported enums directly. */
  readonly BarsInterval = BarsInterval;
  readonly ChartLayout = ChartLayout;
  /** Badge text for the active chart interval — shared helper so both
   *  toolbars render identical badges (#1826). */
  protected readonly intervalBadge = intervalBadge;

  /** The interval displayed as active (D/2D/W/M) — drives both the pill
   *  highlight and the indicator-menu badge. The host passes the
   *  layout-aware `ChartToolbarStateService.activeInterval` so the pills
   *  follow the rendered chart (single) / last-clicked cell (triple). */
  activeInterval = input.required<FlexChartInterval>();
  /** Currently selected time-range preset. Controls which range button appears active. */
  selectedRange = input.required<ChartRange>();
  /** Whether the Syncfusion zoom/pan toolbar is currently visible. */
  showZoomToolbar = input.required<boolean>();
  /** Current chart layout mode — controls visibility of the layout toggle button icon. */
  layout = input.required<ChartLayout>();
  /** Whether the view is currently in fullscreen mode. */
  fullscreen = input.required<boolean>();
  /** Whether the price axis is using logarithmic scale — defaults to the
   *  shared FlexChart default (log) so an unbound host stays consistent. */
  logScale = input<boolean>(true);
  /** Indicator options to display in the indicator menu. */
  indicatorOptions = input.required<IndicatorOption[]>();
  /** Currently selected indicator IDs — drives checkbox state in the indicator menu. */
  selectedIndicatorIds = input.required<Set<string>>();
  /** 0-based index of the active symbol in the review queue, or -1 when not in queue. */
  symbolIndex = input<number>(-1);
  /** Total number of symbols in the review queue (0 = not in queue mode). */
  symbolCount = input<number>(0);
  /** #1680 — zone-marker visibility state for the dots series; when bound,
   *  the toolbar renders its 3-state pill group (Emit / Supp / Both). */
  zoneVisibility = input<ZoneMarkerVisibility | null>(null);
  /** Shared tri-state for the pill group — the param def's own options. */
  readonly zoneVisibilityOptions = ZONE_MARKER_VISIBILITIES;
  zoneVisibilityLabel(v: ZoneMarkerVisibility): string {
    return v === 'both' ? 'Both' : v === 'suppressed' ? 'Supp' : 'Emit';
  }

  /** Emits the chosen interval when the user clicks a D/2D/W/M button. */
  intervalChange = output<FlexChartInterval>();
  /** Emits the chosen range preset when the user clicks a range button. */
  rangeChange = output<ChartRange>();
  /** Emits when the user clicks the zoom/pan toolbar toggle button. */
  zoomToggle = output<void>();
  /** Emits when the user clicks the single/triple layout toggle button. */
  layoutToggle = output<void>();
  /** Emits when the user clicks the fullscreen toggle button. */
  fullscreenToggle = output<void>();
  /** Emits when the user clicks the log/linear scale toggle button. */
  logScaleToggle = output<void>();

  /** Emits the batch of toggled indicator IDs from the indicator menu's debounce window. */
  indicatorToggle = output<string[]>();
  /** Emits when the user picks a zone-marker visibility state in the menu. */
  zoneVisibilityChange = output<ZoneMarkerVisibility>();
  /** Emits when the user clicks the previous-symbol nav button. */
  prevSymbol = output<void>();
  /** Emits when the user clicks the next-symbol nav button. */
  nextSymbol = output<void>();
}
