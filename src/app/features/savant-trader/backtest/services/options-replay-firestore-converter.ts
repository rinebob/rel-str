/**
 * Selection Replay Firestore converter.
 *
 * Pure helpers converting Firestore `DocumentData` snapshots into the
 * UI-facing `OptionsReplayRunUi` and `OptionsContractListUi` shapes —
 * same approach as `backtest-firestore-converter.ts`.
 */

import {
  v1RowsToPositionRows,
  type ContractListRow,
  type ContractListRowV1,
  type PickDocMeta,
} from '@options-replay/contracts';
import type { OptionsContractListUi, OptionsReplayRunUi } from '../common/options-replay.types';

type TimestampLike = { toDate: () => Date } | Date | string | number | undefined;

function toIso(ts: TimestampLike): string | undefined {
  if (!ts) return undefined;
  if (typeof ts === 'object' && 'toDate' in ts && typeof ts.toDate === 'function') {
    return ts.toDate().toISOString();
  }
  if (ts instanceof Date) return ts.toISOString();
  if (typeof ts === 'string') return ts;
  if (typeof ts === 'number') return new Date(ts).toISOString();
  return undefined;
}

export function convertOptionsReplayRunDoc(id: string, data: Record<string, unknown>): OptionsReplayRunUi {
  return {
    runId: id,
    templateId: String(data['templateId'] ?? ''),
    symbol: String(data['symbol'] ?? '').toUpperCase(),
    startDate: String(data['startDate'] ?? ''),
    status: String(data['status'] ?? 'pending') as OptionsReplayRunUi['status'],
    createdAtIso: toIso(data['createdAt'] as TimestampLike) ?? '',
    updatedAtIso: toIso(data['updatedAt'] as TimestampLike),
    completedAtIso: toIso(data['completedAt'] as TimestampLike),
    error: data['error'] ? String(data['error']) : undefined,
  };
}

/** Coverage aggregate over leg metas — summed counts, unioned window,
 *  first leg's coordinate/grid. Kept so the pre-v2 coverage/provenance
 *  readouts work unchanged on position-row docs (#1890). */
function aggregateLegMetas(metas: readonly PickDocMeta[]): PickDocMeta | undefined {
  if (metas.length === 0) return undefined;
  return {
    coordinate: metas[0].coordinate,
    gridVersion: metas[0].gridVersion,
    pickCount: metas.reduce((n, m) => n + m.pickCount, 0),
    missCount: metas.reduce((n, m) => n + m.missCount, 0),
    firstDate: metas.map((m) => m.firstDate).sort()[0],
    lastDate: metas.map((m) => m.lastDate).sort()[metas.length - 1],
  };
}

export function convertOptionsContractListDoc(id: string, data: Record<string, unknown>): OptionsContractListUi {
  // Rows surface as the v2 position-row schema for every doc: schemaVersion
  // 2 reads verbatim; a legacy v1 doc narrows through the shared shim when
  // its pickDocMeta is present (the leg coordinate lives there). A v1 doc
  // without pickDocMeta can't resolve coordinates — it exposes empty rows
  // and the caller's validation names the missing meta.
  const rowsIn = Array.isArray(data['rows']) ? data['rows'] : [];
  let rows: ContractListRow[] = [];
  let legMetas: PickDocMeta[] = [];
  if (data['schemaVersion'] === 2) {
    rows = rowsIn as ContractListRow[];
    legMetas = Array.isArray(data['legMetas']) ? (data['legMetas'] as PickDocMeta[]) : [];
  } else {
    const meta = data['pickDocMeta'] as PickDocMeta | undefined;
    if (meta) {
      rows = v1RowsToPositionRows(rowsIn as ContractListRowV1[], meta.coordinate);
      legMetas = [meta];
    }
  }
  return {
    listId: id,
    runId: String(data['runId'] ?? ''),
    symbol: String(data['symbol'] ?? ''),
    templateId: String(data['templateId'] ?? ''),
    status: String(data['status'] ?? 'pending') as OptionsContractListUi['status'],
    rows,
    legMetas,
    pickDocMeta: aggregateLegMetas(legMetas),
    generatedAtIso: toIso(data['generatedAt'] as TimestampLike),
    error: data['error'] ? String(data['error']) : undefined,
  };
}
