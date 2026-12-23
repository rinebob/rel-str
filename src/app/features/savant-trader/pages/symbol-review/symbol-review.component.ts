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
  viewChild,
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
import { computedOccurrences } from '../../utils/computed-occurrences';
import type { SignalReviewComputedOccurrence } from '@paper-trading/contracts';
import type { FlexChartBarSnap, FlexChartDotClick, FlexChartPagingState } from '../../../shared/components/flex-chart/flex-chart.types';
import type { ChartScatterPoint, DotDisposition } from '../../utils/chart-indicators';
import { dotDispositionKey } from '../../utils/chart-indicators';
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

  /** #1805 — the hovered picker row's bar date, null on leave. */
  private readonly rowHoverDate = signal<string | null>(null);

  /** #1805 — the date whose dots ring on the daily chart: a hovered
   *  row wins (the more deliberate pointing action), else the chart
   *  cursor's snapped bar. Feeds `signal-detail.highlightBarDate`. */
  readonly chartHighlightDate = computed<string | null>(
    () => this.rowHoverDate() ?? this.snappedBarDate(),
  );

  /** The embedded signal-detail — the row→chart nav + go-to-date
   *  targets resolve through its per-chart targeting (#1805). */
  private readonly detail = viewChild(SignalDetailComponent);

  /** #1805 QA — the pager controls moved off the chart overlay into the
   *  page-top band; these forward to the embedded detail's active-cell
   *  pager (null until the detail view instantiates). A method, not a
   *  computed — the spec seam swaps `detail` post-render and a memoized
   *  signal would never see the swap. */
  pagerState(): FlexChartPagingState | null { return this.detail()?.pagingState() ?? null; }
  pageCharts(direction: -1 | 1): void { this.detail()?.pageActive(direction); }
  jumpCharts(edge: 'start' | 'end'): void { this.detail()?.jumpToActive(edge); }

  /** #1805 — the go-to-date input's value; the button stays disabled
   *  until a date is entered. */
  readonly goToDateValue = signal('');

  /** #1805 — per-dot curation disposition for the chart. Reads the
   *  join-stamped `disposition` — the single derivation point (review
   *  MAJOR-2) — through the shared `dotDispositionKey` builder, so this
   *  map and `partitionByDisposition`'s lookup can never drift. Reads
   *  the full occurrence set — a filtered-out row's dot still needs its
   *  disposition on the chart. */
  readonly dotDispositions = computed<ReadonlyMap<string, DotDisposition>>(() => {
    const m = new Map<string, DotDisposition>();
    for (const o of this.store.occurrences()) {
      if (o.disposition !== 'undecided') {
        m.set(dotDispositionKey(o.signalBarDate, o.signalType), o.disposition);
      }
    }
    return m;
  });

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

  /** #1805 — the row's reject button → the confirmed toggleReject path
   *  (same not-optimistic contract as mint). */
  onReject(occ: SignalReviewComputedOccurrence): void {
    void this.store.toggleReject(occ.occurrenceId);
  }

  /** #1805 — row click → pan the daily chart to the row's bar and light
   *  the row's `.bar-hit` ring. The highlight reuses the snappedBarDate
   *  path the cursor-snap feed drives — one highlight seam, two
   *  triggers. The chart nav targets the DAILY cell in triple (the row
   *  grain; documented on `SignalDetailComponent.navigateToBarDate`). */
  onRowNavigate(occ: SignalReviewComputedOccurrence): void {
    this.snappedBarDate.set(occ.signalBarDate);
    this.detail()?.navigateToBarDate(occ.signalBarDate);
  }

  /** #1805 — go-to-date: pan the ACTIVE chart to the entered date
   *  (single layout's one chart, or the triple cell last touched — the
   *  same targeting the pager buttons use). */
  onGoToDate(): void {
    const d = this.goToDateValue();
    if (d) this.detail()?.goToActiveChartDate(d);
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
   *  `store.toggle` path handles mint/unmint. Shift+click routes to
   *  `store.toggleReject` instead (#1805 QA — the chart-side reject
   *  gesture). Daily-grain only — the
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
    if (!row) return;
    // Shift+click = reject/unreject (#1805 QA): the 'X' ghosts join the
    // same rows, so a Shift+click on a rejected ghost restores it. The
    // store's own guards keep the mutual exclusion — a Shift+click on
    // an accepted dot no-ops until the mint is removed, a plain click
    // on a rejected ghost can't mint.
    void (click.shiftKey
      ? this.store.toggleReject(row.occurrenceId)
      : this.store.toggle(row.occurrenceId));
  }

  /** #1805 — picker-row hover feed → `chartHighlightDate` (rings the
   *  row's dots on the daily chart). */
  onRowHover(occ: SignalReviewComputedOccurrence | null): void {
    this.rowHoverDate.set(occ?.signalBarDate ?? null);
  }
}
