/**
 * Occurrence list — the dumb-view half of the symbol-review detail pane
 * (#553/#1117, task #1654; #1759 computed-source pivot). One row per
 * **computed detector candidate**: a checkbox whose state IS ledger
 * membership (checked = a signal-scoped PaperTrade claims the
 * occurrence's dedupe key — no st-signals doc exists), the bar date,
 * signal type, direction, and the detector-family chip. Rows flagged
 * `suppressed` (the pane's opt-in IBS-filtered set) carry a suppressed
 * chip; rows the mint path can't take (`mintable: false` — non-trend-rider
 * signal types) render with a disabled checkbox instead of erroring.
 * Toggles are confirmed server-side — the box disables while the row's
 * mint/delete is in flight and the per-row error line carries mint
 * `error` / delete `failed` reasons so a refusal reads as an answer, not
 * a bug.
 *
 * The "new since last visit" divider renders at the store-computed
 * `dividerIndex` — the count of rows whose barDate postdates the prior
 * pane-open stamp. All-new (`index === length`) and all-old (`0`) lists
 * render no divider: there is nothing to separate.
 */
import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import type { SignalReviewComputedOccurrence } from '@paper-trading/contracts';

@Component({
  selector: 'app-occurrence-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [],
  templateUrl: './occurrence-list.component.html',
  styleUrl: './occurrence-list.component.scss',
})
export class OccurrenceListComponent {
  /** Newest-first joined computed rows from the store. */
  readonly occurrences = input.required<SignalReviewComputedOccurrence[]>();
  /** Count of "new" rows — the divider sits before this index. */
  readonly dividerIndex = input.required<number>();
  /** Per-row in-flight toggles, keyed by occurrenceId. */
  readonly togglePending = input<Record<string, true>>({});
  /** Per-row failure messages, keyed by occurrenceId. */
  readonly rowErrors = input<Record<string, string>>({});
  /** Emits the tapped row — the page forwards its id to the store. */
  readonly toggle = output<SignalReviewComputedOccurrence>();

  /** Confirmed toggles own the checkbox: a native click flips the DOM
   *  immediately, but the store only patches `checked` on the server's
   *  answer — and `[checked]` never rewrites the DOM when the bound
   *  value is unchanged. Snapping the element back to model state on
   *  every tap means a refused delete never renders unchecked and a
   *  failed mint never renders checked. */
  protected onBoxChange(occ: SignalReviewComputedOccurrence, event: Event): void {
    (event.target as HTMLInputElement).checked = occ.checked;
    this.toggle.emit(occ);
  }

  protected isPending(occ: SignalReviewComputedOccurrence): boolean {
    return this.togglePending()[occ.occurrenceId] === true;
  }

  protected rowError(occ: SignalReviewComputedOccurrence): string | undefined {
    return this.rowErrors()[occ.occurrenceId];
  }
}
