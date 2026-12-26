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
  effect,
  ElementRef,
  inject,
  NgZone,
  signal,
  viewChild,
} from '@angular/core';
import {
  CategoryService,
  ChartComponent as SfChartComponent,
  ChartModule,
  ColumnSeriesService,
  IAxisLabelRenderEventArgs,
  IMouseEventArgs,
  ISharedTooltipRenderEventArgs,
  IZoomCompleteEventArgs,
  LegendService,
  LineSeriesService,
  ScrollBarService,
  StackingColumnSeriesService,
  TooltipService,
  ZoomService,
} from '@syncfusion/ej2-angular-charts';
import { MatSelectModule } from '@angular/material/select';
import type { SignalHistogramFilter } from '@st/signal-histogram-aggregate';
import { ZOOM_ENABLED_CONFIG } from '../../../common/constants-rs';
import {
  computeIvAxisViewport,
  type IvOverlayPoint,
} from '../../../shared/components/flex-chart/indicators/iv30-overlay.indicator';
import { toLogAxis, fromLogAxis, formatPrice } from '@flex-chart/scale-math';

import { SignalHistogramStore } from '../../stores/signal-histogram.store';

// literal-sweep exception #1214: e-series fills are Syncfusion canvas
// inputs — literals required, same convention as analysis-histogram.
const LONG_FILL = '#2e7d32';
const SHORT_FILL = '#c62828';
const OVERLAY_FILL = '#1976d2';
const OVERLAY_AXIS = 'overlayYAxis';
/** Member palette for stacked bars — a member's long and short stacks
 *  share a hue; direction is read from above/below zero. Sized for
 *  hash-assignment (members claim a slot by name hash, so adjacent
 *  entries needn't contrast — pairwise distinctness is what counts). */
const MEMBER_PALETTE = [
  '#42a5f5',
  '#ef5350',
  '#66bb6a',
  '#ffa726',
  '#ab47bc',
  '#26c6da',
  '#d4e157',
  '#ec407a',
  '#8d6e63',
  '#78909c',
  '#5c6bc0',
  '#ffca28',
  '#9ccc65',
  '#ff7043',
  '#26a69a',
  '#7e57c2',
  '#c0ca33',
  '#f06292',
  '#a1887f',
  '#4db6ac',
  '#7986cb',
  '#ffb74d',
  '#827717',
  '#37474f',
];

/** djb2 — a deterministic member-name hash so a sector/industry keeps
 *  the SAME hue across selections and sessions (#2073 QA: index-based
 *  assignment recolored members whenever the pick changed). */
function hashMember(name: string): number {
  let h = 5381;
  for (let i = 0; i < name.length; i++) {
    h = ((h << 5) + h + name.charCodeAt(i)) >>> 0;
  }
  return h;
}

/** Stable member→hue map for one stacked render — each member claims
 *  its hash slot; a collision bumps forward within the current set
 *  (members processed in sorted order, so the outcome is deterministic
 *  for a given selection). */
function memberFills(members: readonly string[]): Map<string, string> {
  const fills = new Map<string, string>();
  const taken = new Set<number>();
  for (const m of members) {
    let i = hashMember(m) % MEMBER_PALETTE.length;
    while (taken.has(i)) i = (i + 1) % MEMBER_PALETTE.length;
    taken.add(i);
    fills.set(m, MEMBER_PALETTE[i]);
  }
  return fills;
}

interface CountPoint {
  d: string;
  n: number;
}

interface ClosePoint {
  d: string;
  /** log10(close) — the axis is Double over log units (#2073 QA) */
  c: number;
  /** raw close — tooltip display */
  r: number;
}

type FilterDim = keyof SignalHistogramFilter;

/** Structural SeriesModel — the imperative addSeries payload. */
interface SeriesSpec {
  type: string;
  name: string;
  dataSource: unknown[];
  xName: string;
  yName: string;
  stackingGroup?: string;
  yAxisName?: string;
  fill?: string;
  marker?: { visible: boolean };
  width?: number;
}

interface PointClickArgs {
  point?: { x?: unknown };
}

@Component({
  selector: 'app-signal-histogram',
  standalone: true,
  imports: [ChartModule, MatSelectModule],
  providers: [
    CategoryService,
    ColumnSeriesService,
    StackingColumnSeriesService,
    LineSeriesService,
    TooltipService,
    LegendService,
    ScrollBarService,
    ZoomService,
  ],
  templateUrl: './signal-histogram.component.html',
  styleUrl: './signal-histogram.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignalHistogramComponent {
  protected readonly store = inject(SignalHistogramStore);
  private readonly chart = viewChild<SfChartComponent>('chart');
  private readonly el = inject(ElementRef);
  private readonly zone = inject(NgZone);

  protected readonly LONG_FILL = LONG_FILL;
  protected readonly SHORT_FILL = SHORT_FILL;
  protected readonly OVERLAY_FILL = OVERLAY_FILL;
  protected readonly OVERLAY_AXIS = OVERLAY_AXIS;

  constructor() {
    // Mount is the Signals-mode entry — #1924's toggle calls the same;
    // the store's dedupe guard makes a double call free.
    void this.store.ensureLoaded();
  }

  /** Bucket lookup shared by the flat series — one index, two maps. */
  private readonly bucketsByDate = computed(
    () => new Map(this.store.buckets().map((b) => [b.date, b])),
  );

  // #2058 — flat series dense-map over the full trading-day axis (the
  // member-series pattern): every category emits a point so zero-signal
  // days keep their slots instead of collapsing out of the axis.
  protected readonly longsData = computed<CountPoint[]>(() =>
    this.store
      .categories()
      .map((d) => ({ d, n: this.bucketsByDate().get(d)?.longs ?? 0 })),
  );

  protected readonly shortsData = computed<CountPoint[]>(() =>
    // `-x || 0` — a zero-shorts bucket must emit +0, not -0.
    this.store
      .categories()
      .map((d) => ({ d, n: -(this.bucketsByDate().get(d)?.shorts ?? 0) || 0 })),
  );

  /** The signal columns — ALWAYS StackingColumn in one 'signals' group:
   *  negatives stack below zero inside the same column, so a date gets a
   *  single bar (unfiltered = the flat green/red mirror; filtered = one
   *  series per member per direction, member = hue). Keeping the type
   *  constant avoids the renderer swap — only the series COUNT changes,
   *  which applyViewports re-renders for (seriesSig → chart.refresh()). */
  protected readonly columnSeries = computed(() => {
    const stacking = this.store.stacking();
    if (!stacking) {
      return [
        {
          key: 'longs',
          name: 'longs',
          group: 'signals',
          fill: LONG_FILL,
          data: this.longsData(),
        },
        {
          key: 'shorts',
          name: 'shorts',
          group: 'signals',
          fill: SHORT_FILL,
          data: this.shortsData(),
        },
      ];
    }
    const segments = this.store.segments();
    const categories = this.store.categories();
    const fills = memberFills(stacking.members);
    return stacking.members.flatMap((member) => {
      const fill = fills.get(member)!;
      // Dense emission — every member covers every category (zeros for
      // absent dates). EJ2 stacking aligns points across series by
      // category; sparse per-member sources leave the point indexing
      // misaligned and the segments render unstacked.
      const byDate = new Map(
        segments.filter((s) => s.member === member).map((s) => [s.date, s]),
      );
      const data = categories.map((d) => {
        const r = byDate.get(d);
        return { d, l: r?.longs ?? 0, s: -(r?.shorts ?? 0) || 0 };
      });
      return [
        {
          key: `${member}|long`,
          name: member,
          group: 'signals',
          fill,
          data: data.map((p) => ({ d: p.d, n: p.l })),
        },
        {
          key: `${member}|short`,
          name: `${member} (short)`,
          group: 'signals',
          fill,
          data: data.map((p) => ({ d: p.d, n: p.s })),
        },
      ];
    });
  });

  /** Every rendered series as plain EJ2 models — signal columns + the
   *  overlay line. Consumed ONLY by the imperative write in
   *  applyViewports: declarative e-series children go through the
   *  wrapper's length-only collection diff, which ghosts same-count
   *  composition swaps (flat 2 → single-member 2, deselect N→2). */
  private readonly seriesModels = computed<SeriesSpec[]>(() => [
    ...this.columnSeries().map((s) => ({
      type: 'StackingColumn',
      name: s.name,
      dataSource: s.data,
      xName: 'd',
      yName: 'n',
      stackingGroup: s.group,
      fill: s.fill,
    })),
    ...(this.overlayData().length > 0
      ? [
          {
            type: 'Line',
            name: this.store.overlaySymbol(),
            dataSource: this.overlayData(),
            xName: 'd',
            yName: 'c',
            yAxisName: OVERLAY_AXIS,
            marker: { visible: false },
            width: 2,
            fill: OVERLAY_FILL,
          },
        ]
      : []),
  ]);

  /** Overlay joins to categories by date — with the trading-day axis
   *  (#2058) every calendar day carries a close so the line is
   *  continuous; emitting only matching dates keeps it on real
   *  categories. Values are log10-space (#2073 QA): the opposed axis is
   *  a plain Double axis over log units — Syncfusion's native
   *  `Logarithmic` valueType snaps to powers of 10 and ignores the
   *  imperative window min/max, so the transform is manual (the
   *  flex-chart log strategy's precedent). `r` keeps the raw close for
   *  the shared tooltip. */
  protected readonly overlayData = computed<ClosePoint[]>(() => {
    const byDate = this.store.overlayByDate();
    return this.store
      .categories()
      .filter((d) => byDate[d] != null)
      .map((d) => ({ d, c: toLogAxis(byDate[d]!), r: byDate[d]! }));
  });

  /** Any signal buckets under the current filters — zero drives the
   *  empty-filter overlay while the (zeroed) axis stays mounted (#2058). */
  protected readonly hasSignalBuckets = computed(() => this.store.buckets().length > 0);

  /** Overlay closes in category-index space — the IvOverlayPoint shape
   *  computeIvAxisViewport scans (flex-chart #1799 named-axis mechanism).
   *  y is log10-space so the viewport it returns is already in axis
   *  units. */
  private readonly overlayPoints = computed<IvOverlayPoint[]>(() => {
    const byDate = this.store.overlayByDate();
    const points: IvOverlayPoint[] = [];
    this.store.categories().forEach((d, i) => {
      const y = byDate[d];
      if (y != null) points.push({ index: i, y: toLogAxis(y), date: new Date(d) });
    });
    return points;
  });

  /** Per-category max |count| (largest of |longs|, |shorts|) — the
   *  signals axis snaps symmetric ±max rather than per-side. Keyed
   *  through categories so index always matches the axis position.
   *  While stacked, uses summed member totals — a multi-list symbol
   *  can count in several members, so segment sums can exceed the
   *  bucket's distinct-symbol total and the axis must fit the STACK. */
  private readonly countPoints = computed<IvOverlayPoint[]>(() => {
    const segments = this.store.segments();
    const byDate = new Map(this.store.buckets().map((b) => [b.date, b]));
    const stackTotals = new Map<string, { l: number; s: number }>();
    for (const seg of segments) {
      const t = stackTotals.get(seg.date) ?? { l: 0, s: 0 };
      t.l += seg.longs;
      t.s += seg.shorts;
      stackTotals.set(seg.date, t);
    }
    return this.store.categories().map((d, i) => {
      const stacked = stackTotals.get(d);
      const b = byDate.get(d);
      return {
        index: i,
        y: stacked
          ? Math.max(stacked.l, stacked.s)
          : Math.max(Math.abs(b?.longs ?? 0), Math.abs(b?.shorts ?? 0)),
        date: new Date(d),
      };
    });
  });

  /** The opposed overlay axis' windowed viewport — refit from the
   *  zoom-props window when data/domain changes (below), and updated
   *  by the zoom/scroll handlers on every gesture. null → the axis
   *  auto-ranges over the full dataSource. */
  private readonly overlayViewport = signal<{ min: number; max: number } | null>(null);
  /** Signals axis viewport — symmetric ±max(|count|) over the window. */
  private readonly countViewport = signal<{ min: number; max: number } | null>(null);

  /** #1799 refit, for BOTH axes: when data lands or the category domain
   *  changes, recompute the window from primaryXAxis zoomFactor /
   *  zoomPosition props — axisCollections is stale mid-CD and a series
   *  arriving after the initial zoom would otherwise auto-range over
   *  the whole dataSource. Setting overlayViewport here also feeds the
   *  DECLARATIVE axes() min/max, so the dynamically-created opposed
   *  axis is born already snapped — no post-creation write needed. */
  private readonly refitViewports = effect(() => {
    const chart = this.chart();
    const total = this.store.categories().length;
    if (!chart || total === 0) {
      this.overlayViewport.set(null);
      this.countViewport.set(null);
      return;
    }
    const xAxis = chart.primaryXAxis;
    const fac = xAxis?.zoomFactor ?? 1;
    const pos = xAxis?.zoomPosition ?? 0;
    const minIdx = Math.floor(pos * total);
    const maxIdx = Math.ceil((pos + fac) * total);
    this.overlayViewport.set(
      computeIvAxisViewport(this.overlayPoints(), minIdx, maxIdx),
    );
    let maxCount = 0;
    for (const p of this.countPoints()) {
      if (p.index >= minIdx && p.index <= maxIdx && p.y != null && p.y > maxCount) {
        maxCount = p.y;
      }
    }
    const m = Math.max(1, Math.ceil(maxCount));
    this.countViewport.set({ min: -m, max: m });
  });

  /** Single site where Y-axis min/max land — writes the axis MODEL
   *  objects (chart.axes / chart.primaryYAxis, not the internal
   *  axisCollections: those are rebuilt when the dynamically-added
   *  opposed axis appears, and a write to a stale instance is silently
   *  lost), then rebinds — the ChartLifecycleFacade's apply-viewport
   *  shape. Deferred one macrotask so the write lands after Angular has
   *  pushed a swapped axes() array into the chart's inputs. */
  /** Last-rendered series signature — a change means the rendered series
   *  SET changed; same signature = same composition, only dataSources
   *  need refreshing (a filter toggle can change buckets while the
   *  member list stays). */
  private lastSeriesSig = '';

  private readonly applyViewports = effect(() => {
    const chart = this.chart();
    const overlayVp = this.overlayViewport();
    const countVp = this.countViewport();
    const models = this.seriesModels();
    const sig = models.map((m) => `${m.type}:${m.name}`).join('|');
    this.axes(); // track config swaps — a rebuilt model loses the imperative write
    if (!chart) return;
    setTimeout(() => {
      const c = chart as unknown as {
        series?: Record<string, unknown>[];
        clearSeries?: () => void;
        addSeries?: (m: SeriesSpec[]) => void;
        refresh?: () => void;
      };
      if (!Array.isArray(c.series)) c.series = [];
      if (sig !== this.lastSeriesSig) {
        this.lastSeriesSig = sig;
        // Rebuild through the documented public API: addSeries wraps
        // each model in a real Series instance — splicing raw model
        // objects in leaves the render pipeline's internal fields unset.
        if (c.clearSeries && c.addSeries) {
          c.clearSeries();
          c.addSeries(models);
        } else {
          c.series.splice(0, c.series.length, ...(models as never[]));
          c.refresh?.();
        }
      } else {
        for (let i = 0; i < models.length && i < c.series.length; i++) {
          c.series[i].dataSource = models[i].dataSource;
        }
      }
      if (chart.primaryYAxis && countVp) {
        // Integer extents + integer interval — counts can't render
        // decimal ticks; interval-alignment keeps 0 on a tick.
        chart.primaryYAxis.minimum = countVp.min;
        chart.primaryYAxis.maximum = countVp.max;
        chart.primaryYAxis.interval = Math.max(1, Math.ceil(countVp.max / 4));
      }
      // The opposed axis exists in TWO objects: the config model in
      // chart.axes (rebuilt with the axes() input) and the live Axis in
      // axisCollections (carries visibleRange — the value EJ2 actually
      // renders). A dynamically-added axis only derives its range from
      // the model at creation — runtime fits need BOTH written.
      interface OverlayAxisTarget {
        name?: string;
        minimum?: number;
        maximum?: number;
        visibleRange?: { min: number; max: number };
      }
      const applyBounds = (a: OverlayAxisTarget) => {
        if (overlayVp) {
          a.minimum = overlayVp.min;
          a.maximum = overlayVp.max;
          if (a.visibleRange) {
            a.visibleRange.min = overlayVp.min;
            a.visibleRange.max = overlayVp.max;
          }
        } else {
          // Clear-to-auto-range = DELETE the keys: assigning `undefined`
          // leaves the property present and EJ2 can compute a NaN range
          // (series clipped → "lost overlay"). Deleted = true unset.
          delete a.minimum;
          delete a.maximum;
        }
      };
      const byName = (a: OverlayAxisTarget) => a.name === OVERLAY_AXIS;
      const cfgAxis = (chart.axes as OverlayAxisTarget[] | undefined)?.find(byName);
      if (cfgAxis) applyBounds(cfgAxis);
      const internalAxis = (
        chart as unknown as { axisCollections?: OverlayAxisTarget[] }
      ).axisCollections?.find(byName);
      if (internalAxis) applyBounds(internalAxis);
      chart.animateSeries = false;
      try {
        // The refresh pair Syncfusion's pan uses (facade's
        // setXZoomPosition precedent): refreshAxis + refreshBound
        // re-runs layout so visibleRange re-derives from the mutated
        // axis min/max — plain dataBind() only re-binds series data
        // and can leave stale axis ranges after a runtime mutation.
        (chart as { refreshAxis?: () => void }).refreshAxis?.();
        (chart as { refreshBound?: () => void }).refreshBound?.();
        chart.dataBind();
      } catch {
        /* residual Syncfusion race */
      }
    });
  });

  // ~2000 categories: thinned labels + a right-anchored initial zoom
  // window (~90 categories) — EJ2 only renders the scrollbar/pan when
  // zoomFactor < 1, so the default view must start zoomed; the toolbar's
  // Zoom/Reset restores the full range. Recomputes on category changes,
  // so a filter change resets the window to the newest edge.
  protected readonly primaryXAxis = computed(() => {
    const count = this.store.categories().length;
    const zoomFactor = Math.min(1, 90 / Math.max(1, count));
    return {
      valueType: 'Category' as const,
      labelIntersectAction: 'Rotate45' as const,
      interval: Math.max(1, Math.floor(count / 12)),
      labelStyle: { size: '10px' },
      edgeLabelPlacement: 'Shift' as const,
      majorGridLines: { width: 0 },
      zoomFactor,
      zoomPosition: 1 - zoomFactor,
    };
  });

  protected readonly primaryYAxis = {
    title: 'signals',
    majorGridLines: { width: 0.5 },
  };

  protected readonly axes = computed(() => {
    if (this.overlayData().length === 0) return [];
    const vp = this.overlayViewport();
    return [
      {
        name: OVERLAY_AXIS,
        opposedPosition: true,
        title: `${this.store.overlaySymbol()} close`,
        // Plain Double axis over log10-space values (#2073 QA) — the
        // series data is pre-transformed; axisLabelRender inverts for
        // display. Syncfusion's native `Logarithmic` valueType can't be
        // used: it snaps extents to powers of 10 and ignores the
        // imperative window min/max (flex-chart's manual-transform
        // precedent). Left signals axis stays linear.
        labelFormat: '${value}',
        rangePadding: 'None' as const,
        majorTickLines: { width: 0 },
        // Declarative min/max: ngOnChanges is the proven runtime-apply
        // path for axes config; undefined → Syncfusion auto-ranges the
        // full overlay series until the first snap trigger.
        minimum: vp?.min,
        maximum: vp?.max,
      },
    ];
  });

  /** Shared tooltip → one popup per date carrying both counts + the
   *  close, pinned to the upper-left corner — a mouse-following tooltip
   *  covers the columns being inspected. */
  protected readonly tooltip = {
    enable: true,
    shared: true,
    // location is relative to the whole chart element — x clears the
    // left axis-label gutter so the popup lands inside the plot.
    location: { x: 70, y: 8 },
  };
  protected readonly legendSettings = { visible: true, position: 'Bottom' };
  /** EJ2's built-in crosshair stays off — the DOM overlay below draws
   *  full H/V lines + edge labels the flex-chart way. */
  protected readonly crosshair = { enable: false };
  // Canonical zoom-on config minus the toolbar (#2073 QA — EJ2's Zoom
  // toggle disarms on toolbar interaction, #2083; the horizontal
  // scrollbar carries navigation). Selection zoom + wheel + pinch +
  // pan + scrollbar unchanged.
  protected readonly zoomSettings = {
    ...ZOOM_ENABLED_CONFIG,
    showToolbar: false,
  };

  /** Overlay picks — 'none' clears the line + opposed axis. Sector ETFs
   *  are the heatmap baselines from baseline-registry.service.ts
   *  (STATIC_BASELINES — mirrors pairs-registry.mvp.json): every one has
   *  daily bars in the db. */
  protected readonly OVERLAY_GROUPS: { label: string; options: string[] }[] = [
    { label: 'index', options: ['none', 'SPY', 'QQQ', 'DIA', 'IWM'] },
    {
      label: 'sector etfs',
      options: [
        'XLB', 'XLC', 'XLE', 'XLF', 'XLI', 'XLK', 'XLP',
        'XLU', 'XLV', 'XLY', 'XME', 'XPH', 'XSD',
      ],
    },
  ];

  /** Selected members for a filter dimension — mat-select's [value]
   *  wants an array, the store keeps Sets. */
  protected selectedFilters(dim: FilterDim): string[] {
    return [...(this.store.filters()[dim] ?? [])];
  }

  protected onFilterSelect(dim: FilterDim, values: string[]): void {
    this.store.setFilters({ [dim]: new Set(values) });
  }

  protected onOverlaySelect(value: string): void {
    this.store.setOverlaySymbol(value);
  }

  /** Click → select that date; re-click the selected date clears it. */
  protected onPointClick(args: PointClickArgs): void {
    const x = args.point?.x;
    if (typeof x !== 'string' || x === '') return;
    this.store.selectDate(x === this.store.selectedDate() ? null : x);
  }

  /** snapYAxisToVisibleRange analog — gesture window comes from the
   *  event's currentVisibleRange (post-gesture, authoritative). */
  protected onZoomComplete(event: IZoomCompleteEventArgs): void {
    const r = event.currentVisibleRange;
    if (r?.min == null || r?.max == null) return;
    this.snapViewportsToRange(r.min, r.max);
  }

  /** snapYAxisToCurrentVisibleRange analog — scrollbar drags leave the
   *  settled range on axisCollections[0].visibleRange. */
  protected onScrollEnd(): void {
    const r = (this.chart() as
      | { axisCollections?: { visibleRange?: { min: number; max: number } }[] }
      | undefined)?.axisCollections?.[0]?.visibleRange;
    if (r?.min == null || r?.max == null) return;
    this.snapViewportsToRange(r.min, r.max);
  }

  /** Opposed-axis labels arrive in log10 units — invert to real prices
   *  (#2073 QA manual-log convention; primaryYAxis labels pass through). */
  protected onAxisLabelRender(args: IAxisLabelRenderEventArgs): void {
    if (args.axis?.name !== OVERLAY_AXIS) return;
    const v = Number(args.value);
    if (!Number.isNaN(v)) args.text = formatPrice(fromLogAxis(v));
  }

  /** Shared tooltip fires once per date with a text[] parallel to the
   *  series[] — the overlay entry carries a log-space y; invert it to
   *  the raw close. Signal count lines pass through untouched. */
  protected onSharedTooltipRender(args: ISharedTooltipRenderEventArgs): void {
    const sym = this.store.overlaySymbol();
    args.series?.forEach((s, i) => {
      if ((s as { name?: string })?.name !== sym || !args.text) return;
      const y = Number(
        args.data?.[i]?.pointY ?? (args.point?.[i] as unknown as { y?: number })?.y,
      );
      if (!Number.isNaN(y)) args.text[i] = `${sym}: ${formatPrice(fromLogAxis(y))}`;
    });
  }

  /** Recompute both Y viewports for a category-index window — overlay
   *  gets its own extents; the signals axis gets symmetric ±max|count|. */
  private snapViewportsToRange(rangeMin: number, rangeMax: number): void {
    const minIdx = Math.floor(rangeMin);
    const maxIdx = Math.ceil(rangeMax);
    this.overlayViewport.set(
      computeIvAxisViewport(this.overlayPoints(), minIdx, maxIdx),
    );
    // Signals axis: raw max|count| in the window → symmetric integer
    // extents (no pad — ceil IS the headroom; an all-zero window gets
    // ±1 so the flat zero line still renders).
    let maxCount = 0;
    for (const p of this.countPoints()) {
      if (p.index >= minIdx && p.index <= maxIdx && p.y != null && p.y > maxCount) {
        maxCount = p.y;
      }
    }
    const m = Math.max(1, Math.ceil(maxCount));
    this.countViewport.set({ min: -m, max: m });
  }

  // ---------------------------------------------------------------------
  // DOM crosshair (flex-chart mechanism): RAF-positioned lines + edge
  // labels, mousemove outside Angular, geometry read off the live axis.
  // ---------------------------------------------------------------------

  private pendingCrosshairRaf: number | null = null;

  protected onChartMouseMove(event: IMouseEventArgs): void {
    this.zone.runOutsideAngular(() => {
      const chart = this.chart() as
        | {
            axisCollections?: {
              rect?: { x: number; y: number; width: number; height: number };
              visibleRange?: { min: number; max: number };
            }[];
            primaryYAxis?: {
              rect?: { x: number; y: number; width: number; height: number };
              visibleRange?: { min: number; max: number };
            };
          }
        | undefined;
      const xAxis = chart?.axisCollections?.[0];
      const yAxis = chart?.primaryYAxis;
      const cats = this.store.categories();
      const xr = xAxis?.rect;
      const xvr = xAxis?.visibleRange;
      const yr = yAxis?.rect;
      const yvr = yAxis?.visibleRange;
      if (!xr || !xvr || !yr || !yvr || cats.length === 0) {
        this.hideCrosshair();
        return;
      }
      const px = event.x - xr.x;
      const xSpan = xvr.max - xvr.min;
      const insideX = px >= 0 && px <= xr.width && xSpan > 0;
      if (!insideX) {
        this.hideCrosshair();
        return;
      }
      // Snap the V-line to the category under the cursor (flex-chart's
      // snapToBar math — always-on here, categories are the whole chart).
      const idx = Math.max(
        0,
        Math.min(cats.length - 1, Math.round(xvr.min + (px / xr.width) * xSpan)),
      );
      const lineX = xr.x + ((idx - xvr.min) / xSpan) * xr.width;

      const py = event.y - yr.y;
      const ySpan = yvr.max - yvr.min;
      const insideY = py >= 0 && py <= yr.height && ySpan > 0;
      const count = insideY
        ? Math.round(yvr.max - (py / yr.height) * ySpan)
        : null;
      this.positionCrosshair(lineX, event.y, cats[idx], count);
    });
  }

  protected onChartMouseLeave(): void {
    this.hideCrosshair();
  }

  /** Single RAF per move — dedupes the write the way flex-chart's
   *  pendingHoverCrosshairRaf does. Elements are queried per frame
   *  because they live inside the conditional chart branch and die on
   *  view-mode unmounts. */
  private positionCrosshair(
    x: number,
    y: number,
    date: string,
    count: number | null,
  ): void {
    if (this.pendingCrosshairRaf) cancelAnimationFrame(this.pendingCrosshairRaf);
    this.pendingCrosshairRaf = requestAnimationFrame(() => {
      this.pendingCrosshairRaf = null;
      const host = this.el.nativeElement as HTMLElement;
      const v = host.querySelector<HTMLElement>('.crosshair-line-v');
      const h = host.querySelector<HTMLElement>('.crosshair-line-h');
      const dateEl = host.querySelector<HTMLElement>('.crosshair-date-label');
      const countEl = host.querySelector<HTMLElement>('.crosshair-count-label');
      if (v && h) {
        v.style.display = 'block';
        h.style.display = 'block';
        v.style.left = `${x}px`;
        h.style.top = `${y}px`;
      }
      if (dateEl) {
        // Display + text before measuring — offsetWidth reads 0 while
        // display:none or stale. Then clamp inside the wrap so the label
        // can't slide half off-chart at the edges (flex-chart's clamp).
        dateEl.style.display = 'block';
        dateEl.textContent = date;
        const half = dateEl.offsetWidth / 2;
        const max = host.clientWidth - half;
        dateEl.style.left = `${Math.min(Math.max(x, half), Math.max(half, max))}px`;
      }
      if (countEl) {
        if (count === null) {
          countEl.style.display = 'none';
        } else {
          countEl.style.display = 'block';
          countEl.textContent = `${count}`;
          countEl.style.top = `${y}px`;
        }
      }
    });
  }

  private hideCrosshair(): void {
    if (this.pendingCrosshairRaf) {
      cancelAnimationFrame(this.pendingCrosshairRaf);
      this.pendingCrosshairRaf = null;
    }
    const host = this.el.nativeElement as HTMLElement;
    for (const sel of [
      '.crosshair-line-v',
      '.crosshair-line-h',
      '.crosshair-date-label',
      '.crosshair-count-label',
    ]) {
      const el = host.querySelector<HTMLElement>(sel);
      if (el) el.style.display = 'none';
    }
  }
}
