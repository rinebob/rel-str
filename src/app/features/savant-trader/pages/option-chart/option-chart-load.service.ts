/**
 * Chart emit plumbing — turns textarea lines / programmatic sends into
 * parse → confirm → loadPlotted/loadContract, and surfaces rejected
 * tokens. Page-scoped: provided by the component, dies with the page.
 */
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { DsDialogService } from '../../../../shared/ds/ds-dialog';
import { ConfirmDialogComponent } from '../../../../shared/ds/confirm-dialog.component';
import { OptionsContractViewerStore } from '../../stores/options-contract-viewer.store';
import { parseOccContractId } from '@options-contract/contracts';
import {
  dominantUnderlying,
  parsePlottedEntries,
  type RejectedEntry,
  type RejectedReason,
} from '../../utils/plotted-pairs.util';
import type { PlottedEntry } from '@options-contract/contracts';
import { isSpreadEntry } from '@options-contract/contracts';
import { OptionChartPageService } from './option-chart-page.service';

/** Pasting more than this many contracts asks for confirmation first — the
 *  chart stays usable but the fetch batch and line count get unwieldy. */
export const LARGE_LIST_WARN_THRESHOLD = 50;

@Injectable()
export class OptionChartLoadService {
  private readonly page = inject(OptionChartPageService);
  private readonly store = inject(OptionsContractViewerStore);
  private readonly dialog = inject(DsDialogService);

  /** Tokens rejected by the last pair-list parse, shown as a notice. */
  readonly rejectedEntries = signal<RejectedEntry[]>([]);

  /** Re-entrancy flag for the >50 confirm — the only dialog that must
   *  block a second load. Scoped narrower than `openDialogs.length`:
   *  sends legitimately arrive while another dialog (chooser, a picker
   *  mid-close) is still registered open — an any-dialog check would
   *  dead-end them. */
  private loadConfirmOpen = false;

  /** Load dispatch: a single bare OCC ID keeps the existing single-contract
   *  view; anything else — dated pairs or a multi-line list — goes through
   *  the plotted-set path. Rejected tokens are surfaced, valid entries still
   *  load. `sentLines` is the programmatic-send variant (picker/generator):
   *  the textarea write is deferred past the >50 confirm so a cancelled
   *  send can't leave the field disagreeing with the plotted set. */
  async onLoad(sentLines?: string): Promise<void> {
    const text = sentLines ?? this.page.occIdInput;
    // Re-entrancy guard: a second click while the >50 confirm is open would
    // stack another dialog and spawn a concurrent batch.
    if (!text.trim() || this.loadConfirmOpen) return;

    // Parse unconstrained — the input's own underlying picks the page
    // symbol (auto-swap through the same reset path as a manual swap),
    // it doesn't gate the load. Entries on minority underlyings are
    // still rejected against the detected symbol.
    const { entries, rejected } = parsePlottedEntries(text);
    if (entries.length === 0) {
      this.rejectedEntries.set(rejected);
      return;
    }

    const keep = this.retargetUnderlying(entries, rejected);
    this.rejectedEntries.set(rejected);
    if (keep.length === 0) return;

    // The auto-swap cleared the input field — a textarea paste restores
    // it immediately so the field keeps matching the load intent even
    // across a cancelled confirm; sends still defer the write past the
    // >50 confirm so a cancel can't leave them disagreeing.
    if (sentLines === undefined) this.page.occIdInput = text;

    if (keep.length === 1 && !isSpreadEntry(keep[0]) && keep[0].openDate === null && rejected.length === 0) {
      if (sentLines !== undefined) this.page.occIdInput = text;
      this.store.loadContract(keep[0].contractId, this.store.contractLength());
      return;
    }

    // The textarea write stays past the confirm — a cancelled send can't
    // leave the field disagreeing with the plotted set.
    const loaded = await this.confirmAndLoad(keep);
    if (loaded && sentLines !== undefined) this.page.occIdInput = text;
  }

  /** Derive the load's target underlying from the entries and swap the
   *  page to it when it differs — a foreign-symbol paste or list send
   *  runs the full session reset rather than being blocked. Entries on
   *  minority underlyings are appended to `rejected` as wrong-underlying
   *  (the label resolves against the post-swap symbol). Runs before
   *  `rejectedEntries.set` — the swap's onSymbolSwitched hook clears the
   *  notice. */
  private retargetUnderlying(entries: PlottedEntry[], rejected: RejectedEntry[]): PlottedEntry[] {
    const target = dominantUnderlying(entries);
    if (!target) return entries;
    const keep: PlottedEntry[] = [];
    for (const e of entries) {
      const sym = isSpreadEntry(e) ? e.spread.symbol : parseOccContractId(e.contractId)?.symbol;
      if (sym === target) keep.push(e);
      else rejected.push({ raw: isSpreadEntry(e) ? e.label : e.contractId, reason: 'wrong-underlying' });
    }
    if (target !== this.page.symbol()) this.page.onSymbolChange(target);
    return keep;
  }

  /** The >50 confirm + loadPlotted tail — shared by the textarea path
   *  and programmatic entry sends (analysis results, #1431). Returns
   *  false when the user cancels the large-list confirm — or when the
   *  symbol swapped mid-confirm: the entries were parsed against the old
   *  session, and loading them now would re-plot foreign contracts under
   *  the new symbol (the same overlay defect the swap reset closes). */
  private async confirmAndLoad(entries: PlottedEntry[], skipLargeConfirm = false): Promise<boolean> {
    const symAtSend = this.page.symbol();
    if (!skipLargeConfirm && entries.length > LARGE_LIST_WARN_THRESHOLD) {
      this.loadConfirmOpen = true;
      try {
        const ok = await firstValueFrom(
          this.dialog
            .open(ConfirmDialogComponent, {
              data: {
                message: `This will load ${entries.length} option contracts — the chart may be slow and hard to read. Load all ${entries.length}?`,
                confirmLabel: 'Load',
                cancelLabel: 'Cancel',
              },
            })
            .afterClosed(),
        );
        if (!ok) return false;
      } finally {
        this.loadConfirmOpen = false;
      }
      if (this.page.symbol() !== symAtSend) return false;
    }
    await this.store.loadPlotted(entries);
    return true;
  }

  /** Send handoff — drawer/picker emits pair lines through the same
   *  textarea + loadPlotted path as a paste, so replace semantics stay
   *  identical. A pending >50 confirm drops the send rather than
   *  queueing a load the user hasn't approved. */
  emitLinesToChart(lines: string[]): void {
    if (this.loadConfirmOpen) return;
    void this.onLoad(lines.join('\n'));
  }

  /** Pre-built entry send (#1431) — analysis results arrive as
   *  PlottedEntry[] (markers already folded per contract) and skip
   *  parsing straight into the shared confirm+load tail. On a
   *  successful load the textarea is rewritten to one `date,id` line
   *  per marker date per CONTRACT entry — `parsePlottedEntries` unions
   *  repeated lines back into `markerDates`, so a re-paste/re-load of
   *  the field round-trips the contract set. Spread entries drop out
   *  of the rewrite: they have no `date,id` serialization (accepted
   *  v1 gap, #1890).
   *
   *  `skipLargeConfirm`: set when the entries already survived a
   *  narrowing choice (the `?results=` pick dialog, #1471) — asking
   *  "load all N?" again after the user just chose them is a
   *  dead-end second dialog.
   *
   *  `carryRejections`: rows the emitter already classified as
   *  unchartable (unsupported leg sets, stock legs, #1890) — merged
   *  into the same notice channel as parse/underlying rejects. */
  emitEntriesToChart(
    entries: PlottedEntry[],
    opts?: { skipLargeConfirm?: boolean; carryRejections?: RejectedEntry[] },
  ): void {
    if (this.loadConfirmOpen) return;
    // The send's own underlying picks the page symbol too — a
    // foreign-symbol results set auto-swaps rather than plotting under
    // the wrong underlying.
    const rejected: RejectedEntry[] = [...(opts?.carryRejections ?? [])];
    if (entries.length === 0) {
      if (rejected.length) this.rejectedEntries.set(rejected);
      return;
    }
    const keep = this.retargetUnderlying(entries, rejected);
    // Sends never parse tokens — a stale notice from a previous paste
    // shouldn't ride above the fresh send's chips.
    this.rejectedEntries.set(rejected);
    if (keep.length === 0) return;
    void this.confirmAndLoad(keep, opts?.skipLargeConfirm === true).then((loaded) => {
      if (!loaded) return;
      this.page.occIdInput = keep
        .flatMap((e) => {
          if (isSpreadEntry(e)) return [];
          return e.markerDates?.length
            ? e.markerDates.map((d) => `${d},${e.contractId}`)
            : [e.openDate ? `${e.openDate},${e.contractId}` : e.contractId];
        })
        .join('\n');
    });
  }

  rejectionReasonLabel(reason: RejectedReason): string {
    switch (reason) {
      case 'invalid-contract':
        return 'not a valid contract ID';
      case 'invalid-date':
        return 'invalid date (use YYYY-MM-DD)';
      case 'wrong-underlying':
        return `not a ${(this.page.symbol() || '').trim().toUpperCase()} contract`;
      case 'unsupported-spread':
        return 'option legs do not form a supported spread';
      case 'stock-legs':
        return 'position contains a stock leg';
      case 'missing-leg-data':
        return 'position has no leg data';
    }
  }
}
