/**
 * Chart Toolbar State Service
 *
 * Page-scoped view state for the chart toolbar — hoisted out of
 * SignalDetailComponent (#1232/#1255) so the page-level merged toolbar
 * (chart-view) and the detail component's charts share one source.
 *
 * Scope: provide on the page component (`providers: [...]`) — instances die
 * with the page, so interval/range/indicator prefs reset per visit. Global
 * layout prefs (chart layout, fullscreen) stay in UiStateService.
 *
 * Indicator-selection semantics preserved verbatim from SignalDetailComponent:
 * - per-interval selection sets (`selectedIdsByInterval`)
 * - `indicatorScope` — triple layout: D/W/M; single: the active interval
 * - an id shows checked only when on in ALL in-scope supporting intervals
 * - `applyIndicatorToggle` writes the whole batch in one signal update
 */
import { Injectable, inject, signal, computed } from '@angular/core';

import { BarsInterval } from '../../../core/models/partner.types';
import { UiStateService, ChartLayout } from '../../../core/services/ui-state.service';
import type { IndicatorOption, ChartRange } from '../../shared/components/flex-chart/flex-chart.types';
import { ChartIntervalKey, StIndicator } from '../../shared/components/flex-chart/flex-chart.types';
import { chartIntervalKey } from '../utils/chart-indicators';
import { ST_INDICATOR_OPTIONS } from '../../shared/components/flex-chart/indicators/indicator-registry';
import { ST_SIGNAL_DOTS_INDICATOR } from '../../shared/components/flex-chart/indicators/st-signal-dots.indicator';
import { ST_IV30_OVERLAY_INDICATOR } from '../../shared/components/flex-chart/indicators/iv30-overlay.indicator';
import type { ZoneMarkerVisibility } from '../utils/chart-indicators';
import {
  ST_TRIGGER_BANDS_DOTS_INDICATOR,
  ST_TRIGGER_BANDS_INDICATOR,
} from '../../shared/components/flex-chart/indicators/st-trigger-bands.indicator';
import {
  ST_ZONE_V1_UPTICK_DOTS_INDICATOR,
  ST_ZONE_V2_UPTICK_DOTS_INDICATOR,
  ST_ZONE_WINDOW_MONTHLY_INDICATOR,
  ST_ZONE_WINDOW_WEEKLY_INDICATOR,
} from '../utils/chart-indicators';

/** Savant Trader indicator menu options: shared ST base (includes Trigger Bands
 *  bands since #932) + Savant Trader-specific HTF zone windows + the Trigger
 *  Bands dots — a separate opt-in entry so the pullback warning can be toggled
 *  independently of the bands. */
export const ST_EXTRA_INDICATOR_OPTIONS: IndicatorOption[] = [
  ...ST_INDICATOR_OPTIONS,
  ST_ZONE_WINDOW_WEEKLY_INDICATOR,
  ST_ZONE_WINDOW_MONTHLY_INDICATOR,
  ST_TRIGGER_BANDS_DOTS_INDICATOR,
  ST_IV30_OVERLAY_INDICATOR,
];

/** Indicator IDs offered in the menu per interval — a superset of
 *  `chart-indicators`' `INDICATORS_BY_INTERVAL` (the default-on base set):
 *  menu offers include opt-in entries the defaults exclude. All IDs reference
 *  the same option objects used in the menu (id === type by convention). */
export const INDICATOR_MENU_BY_INTERVAL: Record<ChartIntervalKey, string[]> = {
  [ChartIntervalKey.DAILY]: [
    StIndicator.TREND_BANDS, StIndicator.TREND_STRENGTH, StIndicator.ZONE, StIndicator.ZONE_V2,
    ST_SIGNAL_DOTS_INDICATOR.id, ST_ZONE_V1_UPTICK_DOTS_INDICATOR.id,
    ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id,
    ST_ZONE_WINDOW_WEEKLY_INDICATOR.id,
    StIndicator.ST_STD_DEV_LINES,
    ST_TRIGGER_BANDS_INDICATOR.id, ST_TRIGGER_BANDS_DOTS_INDICATOR.id,
    // #1799 — daily-grain only: iv30 is a daily series; it is hidden (never
    // offered/selectable) on W/M — the spec-pinned non-daily decision.
    ST_IV30_OVERLAY_INDICATOR.id,
  ],
  [ChartIntervalKey.WEEKLY]: [
    StIndicator.TREND_BANDS, StIndicator.TREND_STRENGTH, StIndicator.ZONE, StIndicator.ZONE_V2,
    ST_SIGNAL_DOTS_INDICATOR.id, ST_ZONE_V1_UPTICK_DOTS_INDICATOR.id,
    ST_ZONE_V2_UPTICK_DOTS_INDICATOR.id,
    ST_ZONE_WINDOW_MONTHLY_INDICATOR.id,
    ST_TRIGGER_BANDS_INDICATOR.id, ST_TRIGGER_BANDS_DOTS_INDICATOR.id,
  ],
  [ChartIntervalKey.MONTHLY]: [
    StIndicator.TREND_BANDS, StIndicator.TREND_STRENGTH, StIndicator.ZONE, StIndicator.ZONE_V2,
  ],
  // Not selectable here yet (the interval switch is BarsInterval D/W/M
  // until #1826 wires 2D) — present to keep the Record exhaustive.
  [ChartIntervalKey.TWO_DAY]: [
    StIndicator.TREND_BANDS, StIndicator.TREND_STRENGTH, StIndicator.ZONE, StIndicator.ZONE_V2,
  ],
};

/** Allowlisted ids that start UNCHECKED — enabling them triggers the opt-in
 *  Trigger Bands callable request, so they must not fire on first paint.
 *  Trigger Bands carries no monthly data (lean request is D/W only), which
 *  is also why monthly excludes it above. */
const OPT_IN_INDICATOR_IDS = new Set<string>([
  ST_TRIGGER_BANDS_INDICATOR.id,
  ST_TRIGGER_BANDS_DOTS_INDICATOR.id,
  // #1799 — enabling IV fires the getIvMetrics callable; must not fetch on first paint.
  ST_IV30_OVERLAY_INDICATOR.id,
]);

/** Default-on selection for an interval: the allowlist minus opt-in ids. */
function defaultSelection(key: ChartIntervalKey): Set<string> {
  return new Set(INDICATOR_MENU_BY_INTERVAL[key].filter((id) => !OPT_IN_INDICATOR_IDS.has(id)));
}

@Injectable()
export class ChartToolbarStateService {
  private readonly uiStateService = inject(UiStateService);

  /** The interval currently rendered in single-chart mode. */
  readonly selectedInterval = signal<BarsInterval>(BarsInterval.DAILY);
  /** Selected time-range preset PER CHART — keyed by ChartIntervalKey,
   *  same pattern as `selectedIdsByInterval`. Each chart owns its range;
   *  `setRange` writes the active chart only. Defaults: '50' on every
   *  interval (revised from D100/W100/M50 during #1623 UI verification). */
  readonly rangesByInterval = signal<Record<ChartIntervalKey, ChartRange>>({
    [ChartIntervalKey.DAILY]:   '50',
    [ChartIntervalKey.WEEKLY]:  '50',
    [ChartIntervalKey.MONTHLY]: '50',
    // Not selectable until #1826 wires the prod picker — present to keep
    // the Record exhaustive.
    [ChartIntervalKey.TWO_DAY]: '50',
  });
  /** The interval key the range pills display/affect. Single mode renders
   *  `selectedInterval`; triple mode renders all three, and the active chart
   *  is the last-clicked cell — `activeChartInterval`. `activeChartInterval`
   *  alone can't key both layouts: a triple-mode cell click moves it without
   *  touching `selectedInterval`, so after a triple→single toggle the pills
   *  would write a chart that isn't on screen. */
  private readonly activeRangeKey = computed(() =>
    chartIntervalKey(
      this.uiStateService.chartLayout() === ChartLayout.SINGLE
        ? this.selectedInterval()
        : this.activeChartInterval(),
    ),
  );
  /** The range the pills display/affect — the active chart's selection. */
  readonly activeRange = computed(() => this.rangesByInterval()[this.activeRangeKey()]);
  /** Whether the Syncfusion zoom/pan toolbar is visible on all charts. */
  readonly showZoomToolbar = signal(false);
  /** The chart interval whose indicator-menu badge reads 'active' — tracks
   *  `selectedInterval` in single mode, last-clicked chart in triple. */
  readonly activeChartInterval = signal<BarsInterval>(BarsInterval.DAILY);
  /** Price-axis scale mode shared across all charts — defaults to log. */
  readonly logScale = signal(true);

  /** #1680 — which zone-marker sets the dots series render: `emitted`
   *  (default — prod-identical), `suppressed` (ghosts only — what the IBS
   *  filter rejected), or `both`. Display-only; the suppressed sets arrive
   *  pre-computed in the dotMarkers doc. */
  readonly zoneMarkerVisibility = signal<ZoneMarkerVisibility>('emitted');
  setZoneMarkerVisibility(vis: ZoneMarkerVisibility): void {
    this.zoneMarkerVisibility.set(vis);
  }

  /** Per-interval selected indicator ID sets. Written atomically once per
   *  batch (see `applyIndicatorToggle`) so a single signal write triggers one
   *  reactive propagation through the indicator computed chain. */
  readonly selectedIdsByInterval = signal<Record<ChartIntervalKey, Set<string>>>({
    [ChartIntervalKey.DAILY]:   defaultSelection(ChartIntervalKey.DAILY),
    [ChartIntervalKey.WEEKLY]:  defaultSelection(ChartIntervalKey.WEEKLY),
    [ChartIntervalKey.MONTHLY]: defaultSelection(ChartIntervalKey.MONTHLY),
    [ChartIntervalKey.TWO_DAY]: defaultSelection(ChartIntervalKey.TWO_DAY),
  });

  /** The interval keys currently in scope for indicator menu actions.
   *  Triple layout: all three intervals. Single: the active interval only. */
  readonly indicatorScope = computed<ChartIntervalKey[]>(() => {
    if (this.uiStateService.chartLayout() === ChartLayout.TRIPLE) {
      return [ChartIntervalKey.DAILY, ChartIntervalKey.WEEKLY, ChartIntervalKey.MONTHLY];
    }
    return [chartIntervalKey(this.activeChartInterval())];
  });

  /** Indicator options visible in the menu — union of all in-scope intervals. */
  readonly activeChartIndicatorOptions = computed<IndicatorOption[]>(() => {
    const allowed = new Set(this.indicatorScope().flatMap((k) => INDICATOR_MENU_BY_INTERVAL[k]));
    return ST_EXTRA_INDICATOR_OPTIONS.filter((o) => allowed.has(o.id));
  });

  /** Selected indicator IDs for the menu. An indicator is checked only if it
   *  is on in ALL in-scope intervals that support it. */
  readonly activeSelectedIndicatorIds = computed<Set<string>>(() => {
    const scope = this.indicatorScope();
    const current = this.selectedIdsByInterval();
    return new Set(
      ST_EXTRA_INDICATOR_OPTIONS
        .filter((o) => {
          const supportingKeys = scope.filter((k) => INDICATOR_MENU_BY_INTERVAL[k].includes(o.id));
          return supportingKeys.length > 0 && supportingKeys.every((k) => current[k].has(o.id));
        })
        .map((o) => o.id),
    );
  });

  /** D/W/M pill click — updates both `selectedInterval` (single-mode data)
   *  and `activeChartInterval` (toolbar badge). */
  setInterval(interval: BarsInterval): void {
    this.selectedInterval.set(interval);
    this.activeChartInterval.set(interval);
  }

  /** Triple-mode chart-cell click — moves the badge only. */
  setActiveChart(interval: BarsInterval): void {
    this.activeChartInterval.set(interval);
  }

  /** Writes the range to the ACTIVE chart's slot — `selectedInterval` in
   *  single mode, the clicked cell's `activeChartInterval` in triple. */
  setRange(range: ChartRange): void {
    const key = this.activeRangeKey();
    this.rangesByInterval.update((current) => ({ ...current, [key]: range }));
  }

  toggleZoomToolbar(): void {
    this.showZoomToolbar.update((v) => !v);
  }

  toggleLogScale(): void {
    this.logScale.update((v) => !v);
  }

  /** Apply a batch of toggled indicator IDs atomically — a single
   *  `selectedIdsByInterval` update so Angular emits exactly one change
   *  notification regardless of batch size. Each ID toggles on every
   *  in-scope interval that supports it. */
  applyIndicatorToggle(optionIds: string[]): void {
    const scope = this.indicatorScope();
    this.selectedIdsByInterval.update((current) => {
      const updated = { ...current };
      for (const optionId of optionIds) {
        const keysToUpdate = scope.filter((k) => INDICATOR_MENU_BY_INTERVAL[k].includes(optionId));
        for (const k of keysToUpdate) {
          const next = new Set(updated[k]);
          if (next.has(optionId)) next.delete(optionId); else next.add(optionId);
          updated[k] = next;
        }
      }
      return updated;
    });
  }

  /** Scope-bypassing set-on write to one interval's selection — used by
   *  deep-link consumers (`?iv=1`) that must land the option regardless of
   *  which interval is mounted (`applyIndicatorToggle` only writes in-scope
   *  supporting keys, so a same-route re-emit in single-W/M layout would
   *  silently drop the set-on). No-op when already selected. */
  setIndicatorOn(key: ChartIntervalKey, optionId: string): void {
    this.selectedIdsByInterval.update((current) => {
      if (current[key].has(optionId)) return current;
      const next = new Set(current[key]);
      next.add(optionId);
      return { ...current, [key]: next };
    });
  }
}
