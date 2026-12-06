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
export interface IvRankColumnDef {
  field: IvRankTableSortField;
  label: string;
  /** The gating ivN field for rank/pct columns; null for symbol/N. */
  gateNField?: keyof IvRankDisplayRow;
  /** Minimum ivN for the value to render ('—' below the gate). */
  gateMinN?: number;
}

export const IV_RANK_COLUMNS: IvRankColumnDef[] = [
  { field: 'symbol', label: 'Symbol' },
  ...IV_RANK_WINDOWS.flatMap((w: IvRankWindow): IvRankColumnDef[] => [
    { field: `ivRank${w}`, label: `ivRank${w}`, gateNField: `ivN${w}`, gateMinN: 2 },
    { field: `ivPct${w}`, label: `ivPct${w}`, gateNField: `ivN${w}`, gateMinN: 1 },
    { field: `ivN${w}`, label: `ivN${w}` },
  ]),
];

/**
 * Cell text — a gated rank/pct renders `—` below its ivN floor or when
 * absent; symbol/N always render. The ivN{W} gate contract:
 * ivRank{W} trustworthy only when ivN{W} >= 2, ivPct{W} when ivN{W} > 0.
 * Exported for the #1801 verify script.
 */
export function ivRankCellText(row: IvRankDisplayRow, col: IvRankColumnDef): string {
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

/**
 * Row-click deep-link args — chart-view consumes `?symbol=X&iv=1` by
 * set-on'ing the IV30 overlay on DAILY (#1799). Exported so the verify
 * script pins the emitted args against the consume-side contract.
 */
export function ivRankRowDeepLink(symbol: string): { symbol: string; iv: number } {
  return { symbol, iv: 1 };
}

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

  readonly columns = IV_RANK_COLUMNS;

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

  /** Cell text — delegates to the module-scope seam (verify script). */
  cellText(row: IvRankDisplayRow, col: IvRankColumnDef): string {
    return ivRankCellText(row, col);
  }

  onRowClick(row: IvRankDisplayRow): void {
    this.router.navigate(['/' + AppRoutes.CHART_VIEW], {
      queryParams: ivRankRowDeepLink(row.symbol),
    });
  }
}
