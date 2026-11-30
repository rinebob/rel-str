/**
 * IV Rank table page — `/options/iv-rank` (#1798, Thread #1785).
 *
 * Dumb view over {@link IvRankStore}: SA's daily `getIvRank` snapshot
 * intersected with PRIMARY ∪ SECONDARY membership. The store owns
 * fetch → intersect → filter/sort; this component binds chrome and
 * routes a row click to chart-view with `?iv=1` — the deep-link the
 * overlay task (Task C) consumes; a defined no-op until then.
 *
 * Column semantics (`@iv-metrics/contracts`): `ivRank{W}` is trustworthy
 * only when `ivN{W} >= 2`, `ivPct{W}` when `ivN{W} > 0`; absent keys and
 * `—` rows never render as 0.
 */
import { Component, ChangeDetectionStrategy, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';

import { IvRankStore, type IvRankDisplayRow, type IvRankTableSortField } from '../../stores/iv-rank.store';
import { IV_RANK_WINDOWS, type IvRankWindow } from '@iv-metrics/contracts';
import { AppRoutes } from '../../../../core/common/interfaces';

/** Column descriptor — the 13-column contract pinned by the spec:
 *  symbol + ivRank{W}/ivPct{W}/ivN{W} for each window. */
interface ColumnDef {
  field: IvRankTableSortField;
  label: string;
  /** The gating ivN field for rank/pct columns; null for symbol/N. */
  gateNField?: keyof IvRankDisplayRow;
  /** Minimum ivN for the value to render ('—' below the gate). */
  gateMinN?: number;
}

const COLUMNS: ColumnDef[] = [
  { field: 'symbol', label: 'Symbol' },
  ...IV_RANK_WINDOWS.flatMap((w: IvRankWindow): ColumnDef[] => [
    { field: `ivRank${w}`, label: `ivRank${w}`, gateNField: `ivN${w}`, gateMinN: 2 },
    { field: `ivPct${w}`, label: `ivPct${w}`, gateNField: `ivN${w}`, gateMinN: 1 },
    { field: `ivN${w}`, label: `ivN${w}` },
  ]),
];

@Component({
  selector: 'app-iv-rank',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  templateUrl: './iv-rank.component.html',
  styleUrl: './iv-rank.component.scss',
})
export class IvRankComponent implements OnInit {
  readonly store = inject(IvRankStore);
  private readonly router = inject(Router);

  readonly columns = COLUMNS;

  ngOnInit(): void {
    this.store.load();
  }

  onFilterInput(event: Event): void {
    this.store.setFilter((event.target as HTMLInputElement).value);
  }

  onSort(field: IvRankTableSortField): void {
    this.store.setSort(field);
  }

  sortIndicator(field: IvRankTableSortField): string {
    if (this.store.sortField() !== field) return '';
    return this.store.sortDir() === 'asc' ? '↑' : '↓';
  }

  /** Cell text — a gated rank/pct renders `—` below its ivN floor or
   *  when absent; symbol/N always render. */
  cellText(row: IvRankDisplayRow, col: ColumnDef): string {
    if (col.field === 'symbol') return row.symbol;
    const v = row[col.field];
    if (v === undefined || v === null) return '—';
    if (col.gateNField && col.gateMinN !== undefined) {
      const n = (row[col.gateNField] as number | undefined) ?? 0;
      if (n < col.gateMinN) return '—';
    }
    return typeof v === 'number'
      ? (v % 1 === 0 ? String(v) : v.toFixed(1))
      : String(v);
  }

  onRowClick(row: IvRankDisplayRow): void {
    this.router.navigate(['/' + AppRoutes.CHART_VIEW], {
      queryParams: { symbol: row.symbol, iv: 1 },
    });
  }
}
