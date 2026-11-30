/**
 * @topic #137 — Strategy Builder UI
 *
 * Dashboard component for the options strategy engine. Shows open/closed
 * position tables and an equity curve chart with per-symbol/combined toggle.
 * Follows the existing DashboardComponent pattern.
 */

import { Component, ChangeDetectionStrategy, inject, OnInit, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  ChartModule,
  LineSeriesService,
  DateTimeService,
  TooltipService,
  LegendService,
} from '@syncfusion/ej2-angular-charts';

import { OptionsStrategyDashboardStore } from '../../stores/options-strategy-dashboard.store';
import { AppRoutes } from '../../../../core/common/interfaces';
import {
  OPTIONS_POSITION_STATUS_LABELS,
  type Position,
  type PositionLeg,
} from '../../services/options-strategy.types';
import {
  dteRemaining,
  formatPositionDate,
  legSummary,
  strategyOf,
  tradingDaysRemaining,
} from '../../utils/strategy-position-display.util';

// ── Mark staleness (#1716) ───────────────────────────────────────────────────

/** PT-market-date formatter — staleness is a market-date property, not an
 *  instant property: option rows stamp quote-observation times while
 *  ASSIGNED rows stamp pass write-times, so only PT-date normalization
 *  puts them on one axis. */
const PT_DATE_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Market date of a mark stamp — date-only stamps (`YYYY-MM-DD`, the
 *  backfill/migration grammar) are already market dates; ISO datetimes
 *  normalize to their PT calendar day. '' for an absent stamp. */
function markMarketDate(stamp: string): string {
  if (!stamp) return '';
  if (!stamp.includes('T')) return stamp;
  return PT_DATE_FMT.format(new Date(stamp));
}

// ── Multi-column sort (#1716 — option-chart catalog convention) ─────────────

type SortDir = 'asc' | 'desc';
interface SortLevel<F extends string> {
  field: F;
  direction: SortDir;
}

export type OpenSortField =
  | 'openDate' | 'symbol' | 'close' | 'strategy' | 'dte' | 'expiration'
  | 'legs' | 'capital' | 'netCost' | 'currentValue' | 'netPnl' | 'tdays' | 'instance';
export type ClosedSortField =
  | 'symbol' | 'close' | 'strategy' | 'outcome' | 'realized' | 'capital'
  | 'shares' | 'unrealized' | 'instance';

/** Click-to-add, asc→desc→remove sort cycle (catalog table convention). */
function nextSortLevels<F extends string>(
  levels: SortLevel<F>[],
  field: F,
): SortLevel<F>[] {
  const next = [...levels];
  const idx = next.findIndex((l) => l.field === field);
  if (idx === -1) next.push({ field, direction: 'asc' });
  else if (next[idx].direction === 'asc') next[idx] = { field, direction: 'desc' };
  else next.splice(idx, 1);
  return next;
}

const MISS_STR = '￿'; // missing strings sort last in asc
const cmpNum = (a: number | undefined | null, b: number | undefined | null): number =>
  (a ?? Infinity) - (b ?? Infinity);
const cmpStr = (a: string | undefined, b: string | undefined): number =>
  (a ?? MISS_STR).localeCompare(b ?? MISS_STR);

/** Stable multi-level sort over filtered rows (order of levels = priority). */
function applySort<F extends string>(
  rows: Position[],
  levels: SortLevel<F>[],
  cmp: (a: Position, b: Position, f: F) => number,
): Position[] {
  if (levels.length === 0) return rows;
  return [...rows].sort((a, b) => {
    for (const { field, direction } of levels) {
      const c = cmp(a, b, field);
      if (c !== 0) return direction === 'asc' ? c : -c;
    }
    return 0;
  });
}

/** Attach a 0/1 band that flips whenever the primary sort field's group
 *  value changes between consecutive rows (option-chart catalog
 *  convention — the sort grouping reads visually). Empty sort → all 0. */
function withShade<F extends string>(
  rows: Position[],
  levels: SortLevel<F>[],
  groupKey: (p: Position, f: F) => unknown,
): { pos: Position; shade: 0 | 1 }[] {
  const primary = levels[0]?.field;
  let lastKey: unknown = Symbol('init');
  let shade: 0 | 1 = 0;
  return rows.map((pos) => {
    if (primary !== undefined) {
      const key = groupKey(pos, primary);
      if (!Object.is(key, lastKey)) {
        shade = shade === 0 ? 1 : 0;
        lastKey = key;
      }
    }
    return { pos, shade };
  });
}

// ── Chart point transform ────────────────────────────────────────────────────

interface ChartPoint {
  date: Date;
  value: number;
}

export function toChartPoints(
  points: { date: string; cumulativePnl: number }[],
): ChartPoint[] {
  return points
    .filter((p) => p.date)
    .map((p) => ({ date: new Date(p.date), value: p.cumulativePnl }))
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}

// ── Component ────────────────────────────────────────────────────────────────

@Component({
  selector: 'app-options-strategy-dashboard',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    RouterLink,
    ChartModule],
  providers: [
    LineSeriesService,
    DateTimeService,
    TooltipService,
    LegendService],
  templateUrl: './options-strategy-dashboard.component.html',
  styleUrl: './options-strategy-dashboard.component.scss',
})
export class OptionsStrategyDashboardComponent implements OnInit {
  readonly store = inject(OptionsStrategyDashboardStore);
  protected readonly appRoutes = AppRoutes;

  // Chart config
  readonly primaryXAxis = {
    valueType: 'DateTime' as const,
    labelFormat: 'MMM d',
    majorGridLines: { width: 0 },
  };
  readonly primaryYAxis = {
    labelFormat: '${value}',
    rangePadding: 'Round' as const,
  };
  readonly tooltip = { enable: true };
  readonly animation = { enable: false };

  ngOnInit(): void {
    this.store.loadAll();
  }

  // ── Template helpers ───────────────────────────────────────────────────────

  /** Transform equity curve points for the chart. */
  readonly chartPoints = computed(() => toChartPoints(this.store.equityCurve()));

  /** Freshness anchor for the open table (#1716) — the freshest mark
   *  market date across rows. Rows stamped an earlier market day flag
   *  stale individually; absent stamps flag stale too. */
  readonly marksAsOf = computed(() => {
    const stamps = this.store
      .filteredOpenPositions()
      .map((p) => markMarketDate(p.currentValueAsOf))
      .filter((s) => !!s);
    return stamps.length ? stamps.reduce((a, b) => (a > b ? a : b)) : null;
  });

  /** Row-level staleness — a mark from an earlier market day than the
   *  table's freshest (or no stamp at all). */
  isStaleMark(pos: Position): boolean {
    const asOf = this.marksAsOf();
    return asOf !== null && markMarketDate(pos.currentValueAsOf) < asOf;
  }

  /** Tab selection (post-#1716-QA — tables + equity curve share one tab
   *  group so the bounded page holds a single scroll region and the
   *  full-width table doesn't compete with the chart). */
  readonly positionsTab = signal<'open' | 'closed' | 'equity'>('open');

  // ── Multi-column sort ──────────────────────────────────────────────────────

  readonly openSortLevels = signal<SortLevel<OpenSortField>[]>([]);
  readonly closedSortLevels = signal<SortLevel<ClosedSortField>[]>([]);

  onOpenSort(field: OpenSortField): void {
    this.openSortLevels.set(nextSortLevels(this.openSortLevels(), field));
  }
  onClosedSort(field: ClosedSortField): void {
    this.closedSortLevels.set(nextSortLevels(this.closedSortLevels(), field));
  }

  openSortInfo(field: OpenSortField): { priority: number; direction: SortDir } | null {
    const idx = this.openSortLevels().findIndex((l) => l.field === field);
    return idx === -1 ? null : { priority: idx + 1, direction: this.openSortLevels()[idx].direction };
  }
  closedSortInfo(field: ClosedSortField): { priority: number; direction: SortDir } | null {
    const idx = this.closedSortLevels().findIndex((l) => l.field === field);
    return idx === -1 ? null : { priority: idx + 1, direction: this.closedSortLevels()[idx].direction };
  }

  /** Filtered open rows after the multi-level sort. */
  readonly sortedOpenPositions = computed(() =>
    applySort(this.store.filteredOpenPositions(), this.openSortLevels(), (a, b, f) =>
      this.openCompare(a, b, f),
    ),
  );

  /** Filtered closed rows after the multi-level sort. */
  readonly sortedClosedPositions = computed(() =>
    applySort(this.store.filteredClosedPositions(), this.closedSortLevels(), (a, b, f) =>
      this.closedCompare(a, b, f),
    ),
  );

  /** Row banding tied to the primary sort column (catalog convention):
   *  shade flips each time the primary sort field's group value changes —
   *  the sorted structure reads at a glance. No sort → no banding. */
  readonly openRowsWithShade = computed(() =>
    withShade(this.sortedOpenPositions(), this.openSortLevels(), (p, f) => this.openGroupKey(p, f)),
  );
  readonly closedRowsWithShade = computed(() =>
    withShade(this.sortedClosedPositions(), this.closedSortLevels(), (p, f) => this.closedGroupKey(p, f)),
  );

  /** Group key per sort field — consecutive rows sharing a key stay one band. */
  private openGroupKey(p: Position, f: OpenSortField): unknown {
    switch (f) {
      case 'openDate': return p.openDate;
      case 'symbol': return p.symbol;
      case 'close': return this.symbolClose(p);
      case 'strategy': return this.strategyOf(p);
      case 'dte': return this.dteRemaining(this.primaryLeg(p)?.expiration);
      case 'expiration': return this.primaryLeg(p)?.expiration;
      case 'legs': return this.legSummary(p);
      case 'capital': return p.capitalRequired;
      case 'netCost': return p.netCost;
      case 'currentValue': return p.currentValue;
      case 'netPnl': return p.unrealizedPnl;
      case 'tdays': return this.tradingDaysRemaining(this.primaryLeg(p)?.expiration);
      case 'instance': return p.instanceId;
    }
  }

  private closedGroupKey(p: Position, f: ClosedSortField): unknown {
    switch (f) {
      case 'symbol': return p.symbol;
      case 'close': return this.symbolClose(p);
      case 'strategy': return this.strategyOf(p);
      case 'outcome': return this.statusLabel(p);
      case 'realized': return this.realizedPnl(p);
      case 'capital': return p.capitalRequired;
      case 'shares': return p.shares?.quantity;
      case 'unrealized': return p.unrealizedPnl;
      case 'instance': return p.instanceId;
    }
  }

  private openCompare(a: Position, b: Position, f: OpenSortField): number {
    switch (f) {
      case 'openDate': return cmpStr(a.openDate, b.openDate);
      case 'symbol': return cmpStr(a.symbol, b.symbol);
      case 'close': return cmpNum(this.symbolClose(a), this.symbolClose(b));
      case 'strategy': return cmpStr(this.strategyOf(a), this.strategyOf(b));
      case 'dte': return cmpNum(this.dteRemaining(this.primaryLeg(a)?.expiration), this.dteRemaining(this.primaryLeg(b)?.expiration));
      case 'expiration': return cmpStr(this.primaryLeg(a)?.expiration, this.primaryLeg(b)?.expiration);
      case 'legs': return cmpStr(this.legSummary(a), this.legSummary(b));
      case 'capital': return cmpNum(a.capitalRequired, b.capitalRequired);
      case 'netCost': return cmpNum(a.netCost, b.netCost);
      case 'currentValue': return cmpNum(a.currentValue, b.currentValue);
      case 'netPnl': return cmpNum(a.unrealizedPnl, b.unrealizedPnl);
      case 'tdays': return cmpNum(this.tradingDaysRemaining(this.primaryLeg(a)?.expiration), this.tradingDaysRemaining(this.primaryLeg(b)?.expiration));
      case 'instance': return cmpStr(a.instanceId, b.instanceId);
    }
  }

  private closedCompare(a: Position, b: Position, f: ClosedSortField): number {
    switch (f) {
      case 'symbol': return cmpStr(a.symbol, b.symbol);
      case 'close': return cmpNum(this.symbolClose(a), this.symbolClose(b));
      case 'strategy': return cmpStr(this.strategyOf(a), this.strategyOf(b));
      case 'outcome': return cmpStr(this.statusLabel(a), this.statusLabel(b));
      case 'realized': return cmpNum(this.realizedPnl(a), this.realizedPnl(b));
      case 'capital': return cmpNum(a.capitalRequired, b.capitalRequired);
      case 'shares': return cmpNum(a.shares?.quantity, b.shares?.quantity);
      case 'unrealized': return cmpNum(a.unrealizedPnl, b.unrealizedPnl);
      case 'instance': return cmpStr(a.instanceId, b.instanceId);
    }
  }

  /** Underlying close on the row's mark date (or the last bar on or
   *  before it) — '—' when symbol-data has nothing for the symbol. */
  symbolClose(pos: Position): number | undefined {
    const markDate = markMarketDate(pos.currentValueAsOf) || pos.openDate?.slice(0, 10);
    const closes = this.store.symbolCloses()[pos.symbol];
    if (!closes || !markDate) return undefined;
    if (closes.byDate[markDate] !== undefined) return closes.byDate[markDate];
    const dates = closes.dates;
    let lo = 0, hi = dates.length - 1, prior: string | undefined;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (dates[mid] <= markDate) { prior = dates[mid]; lo = mid + 1; }
      else hi = mid - 1;
    }
    return prior !== undefined ? closes.byDate[prior] : undefined;
  }

  /** Readable strategy code — trade expression when emitted, else parsed
   *  from the instanceId (covers pre-deploy wires). */
  strategyOf = strategyOf;

  /** Compact leg notation for the Legs column — 'L 560p · S 580p'. */
  legSummary = legSummary;

  /** DTE + date formatting — shared with the results dialog so the two
   *  surfaces can't drift (the UTC off-by-one fix lives in one place). */
  dteRemaining = dteRemaining;
  tradingDaysRemaining = tradingDaysRemaining;
  formatDate = formatPositionDate;

  /** Format currency for display — accounting sign: negatives render in
   *  parens `($582.00)`, positives bare (`$606.00`). */
  currency(value: number | undefined): string {
    if (value == null) return '—';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      currencySign: 'accounting',
    }).format(value);
  }

  /** Human-readable status label. */
  statusLabel(pos: Position): string {
    return OPTIONS_POSITION_STATUS_LABELS[pos.status] ?? pos.status;
  }

  /** Primary leg (first leg) for expiration/DTE display. */
  primaryLeg(pos: Position): PositionLeg | null {
    return pos.legs?.[0] ?? null;
  }

  /** Realized P&L for a closed position. */
  realizedPnl(pos: Position): number {
    return pos.realizedPnl ?? pos.premiumCollected;
  }

  /** Per-row leg-detail expansion — a Set so multiple rows stay open
   *  independently. */
  readonly expandedPosIds = signal<ReadonlySet<string>>(new Set());

  toggleExpand(pos: Position): void {
    const next = new Set(this.expandedPosIds());
    if (next.has(pos.id)) next.delete(pos.id);
    else next.add(pos.id);
    this.expandedPosIds.set(next);
  }

  isExpanded(pos: Position): boolean {
    return this.expandedPosIds().has(pos.id);
  }

  /** Manage page deep link — ?instance= seeds the manage filter to this
   *  row's instance. */
  manageLink(pos: Position): string {
    return `/${AppRoutes.STRATEGY_MANAGE}?instance=${encodeURIComponent(pos.instanceId)}`;
  }

  /** Analysis page deep link — instanceId IS the listDocId. */
  analysisLink(pos: Position): string {
    return '/' + AppRoutes.STRATEGY_BACKTEST_ANALYSIS.replace(
      ':listDocId',
      encodeURIComponent(pos.instanceId),
    );
  }
}
