/**
 * Selection Replay UI types.
 *
 * UI-facing shapes for `st-options-replay-runs` and
 * `st-options-contract-lists` docs — the shared contracts with
 * Firestore timestamps flattened to ISO strings (same convention as
 * `backtest.types.ts`).
 */

import type {
  ContractListRow,
  ContractListRowV1,
  OptionsContractListStatus,
  OptionsReplayRunStatus,
  PickDocMeta,
} from '@options-replay/contracts';
import type { BacktestSortDirection } from './backtest.types';

export type { ContractListRow, ContractListRowV1, OptionsContractListStatus, OptionsReplayRunStatus, PickDocMeta };

/** Run header — UI view of `st-options-replay-runs/{runId}`. A run is ONE
 *  (template, symbol, startDate) selection (#1430) — its status IS its
 *  contract list's status. */
export interface OptionsReplayRunUi {
  runId: string;
  templateId: string;
  symbol: string;
  startDate: string;
  status: OptionsReplayRunStatus;
  createdAtIso: string;
  updatedAtIso?: string;
  completedAtIso?: string;
  error?: string;
}

/** Per-run contract list — UI view of `st-options-contract-lists/{runId}`
 *  (listId IS the runId under single-symbol runs). `rows` are always the
 *  v2 position-row schema: the converter narrows legacy v1 docs through
 *  `v1RowsToPositionRows` so readers see one row shape (#1890). */
export interface OptionsContractListUi {
  listId: string;
  runId: string;
  symbol: string;
  templateId: string;
  status: OptionsContractListStatus;
  rows: ContractListRow[];
  /** Pick-doc provenance per option leg, `legs[i]` order — `[pickDocMeta]`
   *  on v1-narrowed docs. */
  legMetas: readonly PickDocMeta[];
  /** Derived aggregate over `legMetas` — summed pick/miss counts, unioned
   *  date window, first leg's coordinate/gridVersion. Kept for the
   *  coverage/provenance readouts that predate per-leg metas; present iff
   *  `legMetas` is non-empty. */
  pickDocMeta?: PickDocMeta;
  generatedAtIso?: string;
  error?: string;
  /** List provenance — 'contract-list' (default, pick-doc backed) or
   *  'strategy-instance' (rows minted from a strategy instance's
   *  positions, Thread #1963). Drives validation + picker rendering
   *  branches; absent reads as 'contract-list'. */
  source?: 'contract-list' | 'strategy-instance';
}

// ==========================
// Run-list rows + filters
// ==========================

/** Row status vocabulary — the run's status with 'completed' mapped
 *  to 'success' (the contract-list vocabulary the row presents). */
export type ReplayRowStatus = 'pending' | 'running' | 'success' | 'failed' | 'cancelled';

/** One row per run — runs are single-symbol (#1430), so a row IS a run. */
export interface ReplayListRow {
  runId: string;
  symbol: string;
  templateId: string;
  startDate: string;
  createdAtIso: string;
  status: ReplayRowStatus;
}

/** Status filter composes on the row's mapped status. */
export type ReplayStatusFilter = 'all' | ReplayRowStatus;
export type ReplaySortBy = 'createdAt' | 'startDate' | 'symbol';
export type ReplaySortDirection = BacktestSortDirection;
