/**
 * Options Replay Contract-List Table
 *
 * Renders one contract-list doc's rows — position rows in entry-date
 * order, one table row per leg (#1890: a position can hold several
 * option legs plus stock legs; stock legs show their side with the
 * option-only columns dashed), explicit marker rows for `no-selection`
 * days (never omitted), and a ↻ repeat badge where `repeatsPrevious`
 * flags an identical leg set as the prior day (each repeat stays its
 * own row). The coverage header derives from `pickDocMeta` — pick/miss
 * counts, date range, gridVersion. Pure presentational — the inspect
 * action is an output; the parent owns the dialog.
 */
import { Component, input, output, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';

import { TradeSide } from '@common';
import type {
  ContractListPositionRow,
  ContractListRow,
  NoSelectionReason,
} from '@options-replay/contracts';
import type { PickDocMeta } from '../../common/options-replay.types';
import {
  mintedLeg,
  pickDocLeg,
  stockLeg,
} from '../../../utils/contract-list-emit.util';

/** View row — a position row verbatim, or a marker row with a resolved label. */
interface TableRow {
  kind: 'position' | 'no-selection';
  entryDate: string;
  position?: ContractListPositionRow;
  markerLabel?: string;
}

/** Inspect handoff — one option leg of a position row; the series
 *  dialog only needs the contract + its entry day. */
export interface ContractInspectTarget {
  contractId: string;
  entryDate: string;
}

const REASON_LABELS: Record<NoSelectionReason, string> = {
  miss: 'no match',
  gap: 'data gap',
  'out-of-range': 'out of range',
};

function sideLabel(side: TradeSide): string {
  return side === TradeSide.SHORT ? 'STO' : 'BTO';
}

@Component({
  selector: 'app-options-replay-contract-list-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  templateUrl: './options-replay-contract-list-table.component.html',
  styleUrl: './options-replay-contract-list-table.component.scss',
})
export class OptionsReplayContractListTableComponent {
  readonly rows = input.required<ContractListRow[]>();
  readonly pickDocMeta = input<PickDocMeta | undefined>(undefined);

  /** Row inspect action — the parent opens the contract-series dialog. */
  readonly inspect = output<ContractInspectTarget>();

  readonly sideLabel = sideLabel;
  readonly pickDocLeg = pickDocLeg;
  readonly mintedLeg = mintedLeg;
  readonly stockLeg = stockLeg;

  /** Coverage header text — only on success docs carrying pickDocMeta. */
  readonly coverageText = computed(() => {
    const meta = this.pickDocMeta();
    if (!meta) return null;
    return `${meta.pickCount} picks · ${meta.missCount} misses · ${meta.firstDate} → ${meta.lastDate} · grid v${meta.gridVersion}`;
  });

  /** Rows sorted by entryDate — marker rows keep their place in the sequence. */
  readonly tableRows = computed<TableRow[]>(() =>
    [...this.rows()]
      .sort((a, b) => a.entryDate.localeCompare(b.entryDate))
      .map((row) =>
        row.kind === 'position'
          ? { kind: 'position', entryDate: row.entryDate, position: row }
          : {
              kind: 'no-selection',
              entryDate: row.entryDate,
              markerLabel: `no selection${row.reason ? ` — ${REASON_LABELS[row.reason] ?? row.reason}` : ''}`,
            }
      )
  );
}
