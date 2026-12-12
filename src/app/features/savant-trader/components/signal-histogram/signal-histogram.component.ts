/**
 * Signal Date Histogram (#1923, IMPL-BACKTEST-FE §Module 2) — dumb
 * `ejs-chart` view over the SignalHistogramStore: a Category x-axis of
 * signal dates with scrollbar panning, signed Column series (longs +N /
 * shorts −N, grouped so dual-direction dates show both), a picked ETF's
 * close as a Line series on a secondary opposed axis, click → drill-down
 * panel, and a filter bar wired to the store's filterOptions. All
 * lifecycle state lives in the store (feature-state convention) — this
 * view only derives chart inputs.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import {
  CategoryService,
  ChartModule,
  ColumnSeriesService,
  LegendService,
  LineSeriesService,
  ScrollBarService,
  TooltipService,
} from '@syncfusion/ej2-angular-charts';
import type { SignalHistogramFilter } from '@st/signal-histogram-aggregate';

import { SignalHistogramStore } from '../../stores/signal-histogram.store';

// literal-sweep exception #1214: e-series fills are Syncfusion canvas
// inputs — literals required, same convention as analysis-histogram.
const LONG_FILL = '#2e7d32';
const SHORT_FILL = '#c62828';
const OVERLAY_FILL = '#1976d2';
const OVERLAY_AXIS = 'overlayYAxis';

interface CountPoint {
  d: string;
  n: number;
}

interface ClosePoint {
  d: string;
  c: number;
}

type FilterDim = keyof SignalHistogramFilter;

interface PointClickArgs {
  point?: { x?: unknown };
}

@Component({
  selector: 'app-signal-histogram',
  standalone: true,
  imports: [ChartModule],
  providers: [
    CategoryService,
    ColumnSeriesService,
    LineSeriesService,
    TooltipService,
    LegendService,
    ScrollBarService,
  ],
  templateUrl: './signal-histogram.component.html',
  styleUrl: './signal-histogram.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignalHistogramComponent {
  protected readonly store = inject(SignalHistogramStore);

  protected readonly LONG_FILL = LONG_FILL;
  protected readonly SHORT_FILL = SHORT_FILL;
  protected readonly OVERLAY_FILL = OVERLAY_FILL;
  protected readonly OVERLAY_AXIS = OVERLAY_AXIS;

  constructor() {
    // Mount is the Signals-mode entry — #1924's toggle calls the same;
    // the store's dedupe guard makes a double call free.
    void this.store.ensureLoaded();
  }

  protected readonly longsData = computed<CountPoint[]>(() =>
    this.store.buckets().map((b) => ({ d: b.date, n: b.longs })),
  );

  protected readonly shortsData = computed<CountPoint[]>(() =>
    // `-x || 0` — a zero-shorts bucket must emit +0, not -0.
    this.store.buckets().map((b) => ({ d: b.date, n: -b.shorts || 0 })),
  );

  /** Overlay joins to categories by date — non-signal days simply gap
   *  (IMPL-FE domain-mismatch decision). Emitting only matching dates
   *  keeps the line on real categories. */
  protected readonly overlayData = computed<ClosePoint[]>(() => {
    const byDate = this.store.overlayByDate();
    return this.store
      .categories()
      .filter((d) => byDate[d] != null)
      .map((d) => ({ d, c: byDate[d] }));
  });

  protected readonly hasChartData = computed(() => this.longsData().length > 0);

  // ~2000 categories: thinned labels + scrollbar panning from day one.
  protected readonly primaryXAxis = computed(() => ({
    valueType: 'Category' as const,
    labelIntersectAction: 'Rotate45' as const,
    interval: Math.max(1, Math.floor(this.store.categories().length / 12)),
    labelStyle: { size: '10px' },
    edgeLabelPlacement: 'Shift' as const,
    majorGridLines: { width: 0 },
  }));

  protected readonly primaryYAxis = {
    title: 'signals',
    majorGridLines: { width: 0.5 },
  };

  protected readonly axes = computed(() =>
    this.overlayData().length === 0
      ? []
      : [
          {
            name: OVERLAY_AXIS,
            opposedPosition: true,
            title: `${this.store.overlaySymbol()} close`,
            labelFormat: '${value}',
            rangePadding: 'None' as const,
            majorTickLines: { width: 0 },
          },
        ],
  );

  /** Shared tooltip → one popup per date carrying both counts + the close. */
  protected readonly tooltip = { enable: true, shared: true };
  protected readonly legendSettings = { visible: true, position: 'Bottom' };
  protected readonly zoomSettings = {
    enableScrollbar: true,
    enablePan: true,
    enableMouseWheelZooming: true,
    mode: 'X' as const,
  };

  protected onFilterChange(dim: FilterDim, event: Event): void {
    const selected = (event.target as HTMLSelectElement).selectedOptions;
    const set = new Set<string>();
    for (let i = 0; i < selected.length; i++) set.add(selected[i].value);
    this.store.setFilters({ [dim]: set });
  }

  protected onOverlayInput(event: Event): void {
    this.store.setOverlaySymbol((event.target as HTMLInputElement).value);
  }

  /** Click → select that date; re-click the selected date clears it. */
  protected onPointClick(args: PointClickArgs): void {
    const x = args.point?.x;
    if (typeof x !== 'string' || x === '') return;
    this.store.selectDate(x === this.store.selectedDate() ? null : x);
  }
}
