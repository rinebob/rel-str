/**
 * IvRankStore — feature state for the `/options/iv-rank` table
 * (#1798, Thread #1785).
 *
 * Fetches SA's daily `getIvRank` snapshot once per `load()` and renders
 * the intersection with PRIMARY ∪ SECONDARY list membership. Members
 * with no snapshot row are NOT rendered — SA's IV universe (~130
 * options-enabled symbols) is far smaller than a typical list, so
 * `—` rows would flood the table; coverage is shown as a header stat
 * instead. A snapshot row for a non-member is dropped entirely.
 *
 * All refinement is client-side on the snapshot: `filter` (symbol
 * substring) and a single-level `sortField`/`sortDir`. Missing values
 * sink last in both directions — an absent rank never sorts as zero.
 */

import { computed, inject, DestroyRef } from '@angular/core';
import {
  signalStore,
  withState,
  withComputed,
  withMethods,
  patchState,
} from '@ngrx/signals';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, finalize, of, Subscription } from 'rxjs';
import { DsToastService } from '../../../shared/ds/ds-toast.service';

import { IvMetricsService } from '../services/iv-metrics.service';
import { SymbolListStore } from './symbol-list.store';
import { SYSTEM_LIST_KEYS } from '../common/symbol-list-defs';
import type { IvRankDirection, IvRankRow, IvRankSortField } from '@iv-metrics/contracts';

// ── Row + sort types ─────────────────────────────────────────────────────────

/** A table row: a snapshot row for a list member, carrying the member's
 *  canonical casing. */
export interface IvRankDisplayRow extends Partial<IvRankRow> {
  symbol: string;
}

/** Columns the table sorts on — the wire's rank/pct/N fields plus symbol. */
export type IvRankTableSortField = 'symbol' | IvRankSortField;

export type IvRankSortDir = IvRankDirection;

// ── State ────────────────────────────────────────────────────────────────────

export interface IvRankState {
  /** Fetched snapshot — the raw `getIvRank` rows. */
  rows: IvRankRow[];
  loading: boolean;
  error: string | null;
  /** Symbol substring filter (case-insensitive). */
  filter: string;
  sortField: IvRankTableSortField;
  sortDir: IvRankSortDir;
}

const initialState: IvRankState = {
  rows: [],
  loading: false,
  error: null,
  filter: '',
  sortField: 'ivRank360',
  sortDir: 'desc',
};

// ── Sort compare ─────────────────────────────────────────────────────────────

/** Missing/absent values sink last in BOTH directions — an absent rank
 *  is not a zero. */
export function compareRows(
  a: IvRankDisplayRow,
  b: IvRankDisplayRow,
  field: IvRankTableSortField,
  dir: IvRankSortDir,
): number {
  const av: string | number | undefined =
    field === 'symbol' ? a.symbol : a[field];
  const bv: string | number | undefined =
    field === 'symbol' ? b.symbol : b[field];
  const aMiss = av === undefined || av === null;
  const bMiss = bv === undefined || bv === null;
  if (aMiss && bMiss) return 0;
  if (aMiss) return 1;
  if (bMiss) return -1;
  const c =
    typeof av === 'string' && typeof bv === 'string'
      ? av.localeCompare(bv, undefined, { sensitivity: 'base' })
      : (av as number) - (bv as number);
  return dir === 'asc' ? c : -c;
}

/**
 * Members ∩ snapshot — the displayRows seam. Only members WITH a snapshot
 * row render (membership-scoped intersect): non-member snapshot rows and
 * no-data members are both dropped. Snapshot symbols normalize to
 * uppercase at lookup — the contract doesn't pin wire casing; display
 * rows carry the member's canonical casing, not the wire's.
 * Exported for the #1801 verify script's offline + live legs.
 */
export function intersectRankRows(
  snapshotRows: readonly IvRankRow[],
  listMembers: readonly string[],
): IvRankDisplayRow[] {
  const bySymbol = new Map(
    snapshotRows.map((r) => [r.symbol.toUpperCase(), r] as const),
  );
  const rows: IvRankDisplayRow[] = [];
  for (const sym of listMembers) {
    const row = bySymbol.get(sym);
    if (row) rows.push({ ...row, symbol: sym });
  }
  return rows;
}

// ── Store ────────────────────────────────────────────────────────────────────

export const IvRankStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),

  withComputed((state, lists = inject(SymbolListStore)) => ({
    /** PRIMARY ∪ SECONDARY members — sorted, deduped. */
    listMembers: computed(() => {
      const map = lists.symbolLists();
      return [
        ...new Set([
          ...(map[SYSTEM_LIST_KEYS.PRIMARY] ?? []),
          ...(map[SYSTEM_LIST_KEYS.SECONDARY] ?? []),
        ]),
      ].sort();
    }),

  })),

  withComputed((state) => ({
    /** Members ∩ snapshot — only members WITH a snapshot row render
     *  (membership-scoped intersect). Non-member snapshot rows and
     *  no-data members are both dropped; the header shows coverage. */
    displayRows: computed<IvRankDisplayRow[]>(() =>
      intersectRankRows(state.rows(), state.listMembers()),
    ),
  })),

  withComputed((state) => ({
    /** displayRows → symbol filter → single-level sort. */
    visibleRows: computed<IvRankDisplayRow[]>(() => {
      const filter = state.filter().trim().toUpperCase();
      const filtered = state
        .displayRows()
        .filter((r) => !filter || r.symbol.toUpperCase().includes(filter));
      return filtered.sort((a, b) =>
        compareRows(a, b, state.sortField(), state.sortDir()),
      );
    }),

    /** Snapshot freshness for the header — the newest `asOfDate`. */
    asOfDate: computed(() => {
      const dates = state.rows().map((r) => r.asOfDate).filter(Boolean);
      return dates.length ? dates.reduce((a, b) => (a > b ? a : b)) : null;
    }),

    isEmpty: computed(
      () => !state.loading() && !state.error() && state.rows().length === 0,
    ),
  })),

  withMethods(
    (
      state,
      service = inject(IvMetricsService),
      lists = inject(SymbolListStore),
      snackBar = inject(DsToastService),
      destroyRef = inject(DestroyRef),
    ) => {
      let rankSub: Subscription | null = null;

      return {
        /**
         * Fetch the snapshot once + open the live list subscription
         * (guarded — a no-op when another surface already opened it).
         * Refinement is client-side; no refetch on filter/sort.
         */
        load(): void {
          lists.loadSymbolLists();
          rankSub?.unsubscribe();
          patchState(state, { loading: true, error: null });

          rankSub = service
            .getIvRank$()
            .pipe(
              catchError((err) => {
                const msg =
                  err?.code === 'unauthenticated'
                    ? 'Authentication required to view IV ranks'
                    : 'Failed to load IV ranks';
                patchState(state, { error: msg });
                snackBar.open(msg, 'Dismiss', { duration: 5000 });
                return of(null);
              }),
              finalize(() => patchState(state, { loading: false })),
              takeUntilDestroyed(destroyRef),
            )
            .subscribe({
              next: (res) => {
                if (res) patchState(state, { rows: res.rows });
              },
            });
        },

        setFilter(filter: string): void {
          patchState(state, { filter });
        },

        /** Click-cycle: same field toggles direction; a new field lands
         *  on its natural direction — `asc` for symbol text, `desc` for
         *  rank/pct/N numerics (high values first). */
        setSort(field: IvRankTableSortField): void {
          if (field === state.sortField()) {
            patchState(state, {
              sortDir: state.sortDir() === 'asc' ? 'desc' : 'asc',
            });
            return;
          }
          patchState(state, {
            sortField: field,
            sortDir: field === 'symbol' ? 'asc' : 'desc',
          });
        },

      };
    },
  ),
);
