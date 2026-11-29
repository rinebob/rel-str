/**
 * Symbol Review page — the signal-selection pane's shell (#553/#1117,
 * task #1653 shell + picker; #1654 occurrence list + toggles; #1655
 * chart; #1759 computed-source pivot; #1751 pane UX — picker collapse +
 * filter/sort + full toolbar + dot hover).
 *
 * Chart-view-style two-pane layout: a left symbol picker bound to the
 * review queue (one row per review-list member; a dot marks
 * `lastDailySignalDate > lastOpenedAt`) and a right detail pane holding
 * the occurrence list beside chart-view's signal-detail stack. Selecting
 * a symbol fires `openSignalReview`, which stamps
 * `lastOpenedAt[symbol]` server-side — every select is a deliberate
 * re-open that advances the divider — and returns the curation ledger's
 * claims for the symbol.
 *
 * #1759 pivoted the row source: the list enumerates **computed detector
 * candidates** — the same `dotMarkers` payload the chart draws — never
 * `st-signals` docs. The page derives candidates from the indicator
 * response (shared cache key with the detail's own load, so no second
 * fetch) and pushes them into the store, which joins claims +
 * confirmed patches into the rendered rows. ONE dot series renders —
 * the detector dots; the #1655 occurrence-marker overlay is gone.
 */
import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';

import {
  DEFAULT_CHART_INDICATORS,
  DEFAULT_CHART_INTERVALS,
  DEFAULT_CHART_STRATEGIES,
} from '../../index';
import { SignalReviewStore } from '../../stores/signal-review.store';
import { ChartStore } from '../../stores/chart.store';
import { IndicatorSeriesStore } from '../../stores/indicator-series.store';
import { ChartToolbarStateService } from '../../services/chart-toolbar-state.service';
import { UiStateService } from '../../../../core/services/ui-state.service';
import { ChartToolbarComponent } from '../../components/chart-toolbar/chart-toolbar.component';
import { OccurrenceListComponent } from './occurrence-list.component';
import { SignalDetailComponent } from '../../components/signal-detail/signal-detail.component';
import { computedOccurrences } from './computed-occurrences';
import type { SignalReviewComputedOccurrence } from '@paper-trading/contracts';
import type { FlexChartBarSnap, FlexChartDotClick } from '../../../shared/components/flex-chart/flex-chart.types';
import type { ChartScatterPoint } from '../../utils/chart-indicators/base-indicators';
import { BarsInterval } from '../../../../core/models/partner.types';

const EMPTY_OCC_SET: ReadonlySet<string> = new Set<string>();

@Component({
  selector: 'app-symbol-review',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ChartToolbarStateService],
  imports: [OccurrenceListComponent, SignalDetailComponent, ChartToolbarComponent],
  templateUrl: './symbol-review.component.html',
  styleUrl: './symbol-review.component.scss',
})
export class SymbolReviewComponent implements OnInit {
  readonly store = inject(SignalReviewStore);
  readonly toolbarState = inject(ChartToolbarStateService);
  readonly uiStateService = inject(UiStateService);
  private readonly chartStore = inject(ChartStore);
  private readonly indicatorStore = inject(IndicatorSeriesStore);

  /** The suppressed-set opt-in (#1759) — emitted candidates list by
   *  default; IBS-filtered candidates appear flagged when enabled. */
  readonly showSuppressed = signal(false);

  /** The bar the chart cursor snapped to (#1761) — YYYY-MM-DD from
   *  `barSnap`, null when the pointer leaves the charts. */
  readonly snappedBarDate = signal<string | null>(null);

  /** Occurrence rows on the snapped bar — every signal sharing the bar
   *  highlights (#1761 AC4). Emits a fresh Set so the list's
   *  scroll-into-view effect re-fires on each new bar. */
  readonly highlightedOccurrenceIds = computed<ReadonlySet<string>>(() => {
    const d = this.snappedBarDate();
    if (!d) return EMPTY_OCC_SET;
    return new Set(
      this.store.occurrences()
        .filter((o) => o.signalBarDate === d)
        .map((o) => o.occurrenceId),
    );
  });

  /** The selected symbol's indicator response — the same cache key the
   *  embedded signal-detail reads (shared fetch via chartStore.loadCharts,
   *  no second request). Undefined until the payload lands. */
  private readonly indicatorResponse = computed(() => {
    const symbol = this.store.selectedSymbol();
    const version = this.chartStore.symbolDataVersion();
    if (!symbol || !version) return undefined;
    return this.indicatorStore.responseFor()(
      symbol,
      version,
      DEFAULT_CHART_INTERVALS,
      DEFAULT_CHART_INDICATORS,
      DEFAULT_CHART_STRATEGIES,
    );
  });

  /** True while the indicator payload for the selection is in flight —
   *  the list shows its loading placeholder until rows can derive. */
  readonly indicatorsLoading = computed(() => {
    const symbol = this.store.selectedSymbol();
    const version = this.chartStore.symbolDataVersion();
    if (!symbol || !version) return false;
    return this.indicatorStore.loadingFor()(
      symbol,
      version,
      DEFAULT_CHART_INTERVALS,
      DEFAULT_CHART_INDICATORS,
      DEFAULT_CHART_STRATEGIES,
    );
  });

  /** Detector candidates for the selected symbol — daily dotMarkers,
   *  newest-first, suppressed set behind the opt-in. Response symbol is
   *  re-checked: a payload keyed to a stale selection contributes
   *  nothing (same guard the store applies). */
  private readonly candidates = computed(() => {
    const sel = this.store.selectedSymbol();
    const res = this.indicatorResponse();
    if (!sel || !res || res.symbol !== sel) return [];
    return computedOccurrences(res.intervals?.daily?.dotMarkers, sel, this.showSuppressed());
  });

  constructor() {
    // Push candidates into the store as the payload lands or the opt-in
    // flips — the store joins claims + patches into the rendered rows.
    effect(() => {
      const sel = this.store.selectedSymbol();
      if (sel) this.store.setCandidates(sel, this.candidates());
    });
  }

  ngOnInit(): void {
    void this.store.loadQueue();
    // Session store survives navigation — a retained selection is
    // re-opened deliberately so the open re-fetches and re-stamps
    // (silent staleness would show a claims join the server has moved on).
    const retained = this.store.selectedSymbol();
    if (retained) void this.store.selectSymbol(retained);
  }

  onSymbolSelected(symbol: string): void {
    void this.store.selectSymbol(symbol);
  }

  onToggle(occ: SignalReviewComputedOccurrence): void {
    void this.store.toggle(occ.occurrenceId);
  }

  /** Chart snap feed (#1761) — the bar's own date string or null when
   *  the pointer leaves; `highlightedOccurrenceIds` maps it to rows.
   *  Daily-grain only: the list's occurrences are daily dotMarker dates,
   *  so a W/M bar's anchor date would join coincidentally at best. */
  onBarSnap(snap: FlexChartBarSnap | null): void {
    this.snappedBarDate.set(
      snap?.interval === BarsInterval.DAILY ? snap.date : null,
    );
  }

  /** Dot→occurrence toggle (#1802) — the clicked scatter point's `d` +
   *  `signalType` joins the rendered row list directly (the same fields
   *  `computedOccurrences` stamps on rows), then the confirmed
   *  `store.toggle` path handles mint/unmint. Daily-grain only — the
   *  list enumerates daily dotMarkers, so a W/M chart's dot can't join
   *  (same gate as `onBarSnap`). Non-zone dots (trigger bands, HTF
   *  windows) carry no `d`/`signalType` → no row → no-op; a
   *  suppressed/ghost dot joins its non-mintable row, which the store's
   *  toggle already refuses — selection semantics stay mint-safe. */
  onDotClick(click: FlexChartDotClick): void {
    if (click.interval !== BarsInterval.DAILY) return;
    const point = click.datum as ChartScatterPoint | undefined;
    if (!point?.d || !point.signalType) return;
    const row = this.store
      .occurrences()
      .find((o) => o.signalBarDate === point.d && o.signalType === point.signalType);
    if (row) void this.store.toggle(row.occurrenceId);
  }
}
