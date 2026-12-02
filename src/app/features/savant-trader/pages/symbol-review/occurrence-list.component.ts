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
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import type { SignalReviewComputedOccurrence } from '@paper-trading/contracts';

const EMPTY_SET: ReadonlySet<string> = new Set<string>();

@Component({
  selector: 'app-occurrence-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [],
  templateUrl: './occurrence-list.component.html',
  styleUrl: './occurrence-list.component.scss',
})
export class OccurrenceListComponent {
  private readonly el = inject(ElementRef);

  /** Newest-first joined computed rows from the store. */
  readonly occurrences = input.required<SignalReviewComputedOccurrence[]>();
  /** Occurrence ids on the bar the chart cursor snapped to — matching
   *  rows flag `.bar-hit` and the first scrolls into view (#1761). */
  readonly highlightedIds = input<ReadonlySet<string>>(EMPTY_SET);
  /** Count of "new" rows — the divider sits before this index. */
  readonly dividerIndex = input.required<number>();
  /** Per-row in-flight toggles, keyed by occurrenceId. */
  readonly togglePending = input<Record<string, true>>({});
  /** #1805 — per-row in-flight reject toggles, keyed by occurrenceId. */
  readonly rejectPending = input<Record<string, true>>({});
  /** Per-row failure messages, keyed by occurrenceId. */
  readonly rowErrors = input<Record<string, string>>({});
  /** Emits the tapped row — the page forwards its id to the store. */
  readonly toggle = output<SignalReviewComputedOccurrence>();
  /** #1805 — emits the row whose reject/unreject button was tapped. */
  readonly reject = output<SignalReviewComputedOccurrence>();
  /** #1805 — emits the row whose body was clicked (not the checkbox or
   *  reject button) — the page pans the chart to its bar. */
  readonly navigate = output<SignalReviewComputedOccurrence>();
  /** #1805 — row hover feed (null on leave) — the page rings the
   *  hovered row's dots on the chart. */
  readonly hovered = output<SignalReviewComputedOccurrence | null>();

  /** #1802 — alternating month bands, one flag per row: flips each time
   *  the `signalBarDate` YYYY-MM changes down the (newest-first) list, so
   *  same-month runs share a shade and month groups alternate. Rows are
   *  date-sorted upstream, so bands are contiguous by construction. */
  readonly monthBands = computed<boolean[]>(() => {
    let band = false;
    let prevMonth: string | null = null;
    return this.occurrences().map((o) => {
      const month = o.signalBarDate.slice(0, 7);
      if (prevMonth !== null && month !== prevMonth) band = !band;
      prevMonth = month;
      return band;
    });
  });

  constructor() {
    // Scroll the first flagged row into view when the highlight set
    // lands — the `.bar-hit` class is the single source of truth, so
    // the only dep is the set itself (occurrence-list rebuilds don't
    // re-scroll). `block:'nearest'` is a no-op when already visible.
    afterRenderEffect(() => {
      this.highlightedIds();
      const row = this.el.nativeElement.querySelector('.occ-row.bar-hit');
      (row as HTMLElement | null)?.scrollIntoView?.({ block: 'nearest' });
    });
  }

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

  protected isRejectPending(occ: SignalReviewComputedOccurrence): boolean {
    return this.rejectPending()[occ.occurrenceId] === true;
  }

  /** Row-body click → chart nav (#1805). The checkbox and reject button
   *  stop their own propagation, so this only fires on the row body —
   *  a tap that's clearly "show me this bar", not a toggle. */
  protected onRowClick(occ: SignalReviewComputedOccurrence): void {
    this.navigate.emit(occ);
  }

  protected onRejectClick(occ: SignalReviewComputedOccurrence, event: Event): void {
    event.stopPropagation();
    this.reject.emit(occ);
  }

  protected onRowEnter(occ: SignalReviewComputedOccurrence): void {
    this.hovered.emit(occ);
  }

  protected onRowLeave(): void {
    this.hovered.emit(null);
  }

  protected rowError(occ: SignalReviewComputedOccurrence): string | undefined {
    return this.rowErrors()[occ.occurrenceId];
  }
}
