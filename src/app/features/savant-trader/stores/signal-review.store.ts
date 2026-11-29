/**
 * @topic #553 — Paper Trading | @task #1653 | @task #1654 | @task #1759 | @task #1751
 *
 * Signal-review store — the /signals/symbol-review pane's session state.
 * Holds the symbol queue (one row per review-list member, joined with the
 * pane-open stamp for the new-signal dot) and the selected symbol's open
 * record.
 *
 * #1759 pivoted the row source: occurrences are **computed detector
 * candidates** (the indicator payload's dotMarkers, pushed by the page via
 * `setCandidates`), never `st-signals` docs — the ledger is
 * forward-only and can't reach the full bar history. `selectSymbol` calls
 * `openSignalReview` (#1765): the stamp semantics are unchanged (every
 * select is a deliberate re-open that advances the divider), and the
 * response's `claims` are the curation ledger's trades for the symbol —
 * joined onto candidates by `signalDedupeKey`. A checked row means a
 * PaperTrade claims that occurrence; no persisted occurrence doc exists.
 *
 * `selectSymbol` re-fires the open callable every call — the read itself
 * stamps `lastOpenedAt[symbol]` server-side. The monotonic `openSeq`
 * discards stale responses. `open`/`candidates` are symbol-keyed records:
 * a failed cross-symbol select can never render the previous symbol's
 * data under the new one's header. `confirmedPatches` overlays confirmed
 * toggle outcomes so a claims refetch that predates a commit can't
 * resurrect the pre-toggle row.
 */
import { computed, inject } from '@angular/core';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withState,
} from '@ngrx/signals';
import { firstValueFrom } from 'rxjs';

import { SignalReviewService } from '../services/signal-review.service';
import { signalPickFromReviewOccurrence } from '@paper-trading/contracts';
import { signalDedupeKey } from '@paper-trading/ids';
import type {
  SignalReviewComputedOccurrence,
  SignalReviewQueueRow,
  SignalTradeClaim,
} from '@paper-trading/contracts';

/** One symbol's open record — `symbol` keys it so a kept record can never
 *  be displayed under a different selection. `claims` maps each ledger
 *  `signalId` (the dedupe key) to its claiming trade. */
export interface SignalReviewOpen {
  symbol: string;
  /** `null` on first open → every occurrence is "new". */
  previousOpenedAt: string | null;
  /** The stamp written by this open read. */
  openedAt: string;
  /** signalId (`{SYM}_{signalType}_{barDate}`) → claiming trade. */
  claims: Record<string, SignalTradeClaim>;
}

/** A computed detector candidate — everything a row needs minus the
 *  ledger join (`checked`/`tradeId`/`tradeStatus` come from claims +
 *  confirmed patches). Pushed by the page from the indicator payload. */
export type SignalReviewCandidate =
  Omit<SignalReviewComputedOccurrence, 'checked' | 'tradeId' | 'tradeStatus'>;

/** Picker sort modes (#1751) — 'newest' mirrors the server's
 *  lastDailySignalDate-desc order; 'alpha' orders ascending by symbol. */
export type PickerSort = 'alpha' | 'newest';

interface SignalReviewState {
  /** The symbol queue — sorted by lastDailySignalDate desc server-side. */
  queueRows: SignalReviewQueueRow[];
  queueLoading: boolean;
  queueError: string | null;

  /** The selected symbol + its open record (symbol-keyed — the pane
   *  renders it only while open.symbol === selectedSymbol). */
  selectedSymbol: string | null;
  open: SignalReviewOpen | null;
  openLoading: boolean;
  openError: string | null;
  /** Stale-response guard — bumped per open fetch; only the newest owns
   *  the slot. */
  openSeq: number;

  /** Detector candidates pushed by the page (symbol-keyed — rendered
   *  only while candidates.symbol === selectedSymbol). `null` until the
   *  indicator payload lands. */
  candidates: { symbol: string; rows: SignalReviewCandidate[] } | null;

  /** Per-row toggle in-flight flags, keyed by occurrenceId — the checkbox
   *  disables while its mint/delete is on the wire. */
  togglePending: Record<string, true>;
  /** Per-row failure messages, keyed by occurrenceId — mint `error` and
   *  delete `failed` reasons land here, legible instead of silent. */
  rowErrors: Record<string, string>;
  /** Confirmed toggle outcomes, keyed by occurrenceId — applied in the
   *  occurrences join so a claims refetch that read the ledger before a
   *  mint/delete committed can't resurrect the pre-toggle row (the
   *  select×toggle interleave). This pane is the sole mutator of these
   *  rows, so the overlay is the freshest truth the session holds. */
  confirmedPatches: Record<string, Partial<Pick<SignalReviewComputedOccurrence, 'checked' | 'tradeId' | 'tradeStatus'>>>;
  /** Session's freshest open stamp per symbol — written on every open
   *  read and merged into queue rows whenever they (re)arrive, so a queue
   *  response carrying a pre-open stamp can't resurrect the dot. */
  symbolOpenedAt: Record<string, string>;
  /** Stale-response guard for loadQueue — a queue response dispatched
   *  before an open must not overwrite the openedAt propagation
   *  (the dot would reappear on the just-opened symbol). */
  queueSeq: number;

  /** Picker rail collapsed — the freed width goes to the list + chart.
   *  Store-level (root store) so it survives in-session navigation (#1751). */
  pickerCollapsed: boolean;
  /** Picker text filter (case-insensitive symbol substring). Applied in
   *  `visiblePickerRows` — transforms the row set rather than replacing
   *  it, so it survives selection + queue refetch (#1751). */
  pickerFilter: string;
  /** Picker sort — 'newest' mirrors the server's lastDailySignalDate-desc
   *  order (and is the default); 'alpha' orders ascending by symbol. */
  pickerSort: PickerSort;
}

const initialState: SignalReviewState = {
  queueRows: [],
  queueLoading: false,
  queueError: null,
  selectedSymbol: null,
  open: null,
  openLoading: false,
  openError: null,
  openSeq: 0,
  candidates: null,
  togglePending: {},
  rowErrors: {},
  confirmedPatches: {},
  symbolOpenedAt: {},
  queueSeq: 0,
  pickerCollapsed: false,
  pickerFilter: '',
  pickerSort: 'newest',
};

const errMessage = (err: unknown): string =>
  err instanceof Error ? err.message : String(err);

/** Drop one key from a record (pending/error/patch bookkeeping). */
const dropKey = <T>(rec: Record<string, T>, key: string): Record<string, T> =>
  Object.fromEntries(Object.entries(rec).filter(([k]) => k !== key));

export const SignalReviewStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),
  withComputed((store) => ({
    /** The picker row set — queue rows annotated with the new-signal dot
     *  flag (`lastDailySignalDate > lastOpenedAt`, date-granular: a signal
     *  bar-dated the same day as the last open does not flag — the ISO
     *  stamp sorts after the bare date). */
    pickerRows: computed(() =>
      store.queueRows().map((row) => ({
        ...row,
        hasNewSignal: !!row.lastDailySignalDate
          && (!row.lastOpenedAt || row.lastDailySignalDate > row.lastOpenedAt),
      }))),
    /** The joined occurrence rows — the selected symbol's candidates
     *  overlaid with the open record's claims (checked = a PaperTrade
     *  claims the dedupe key) and the session's confirmed patches. Empty
     *  until the candidates' symbol matches the selection — a kept set
     *  can never render under a different symbol's header. */
    occurrences: computed<SignalReviewComputedOccurrence[]>(() => {
      const sel = store.selectedSymbol();
      const c = store.candidates();
      if (!sel || !c || c.symbol !== sel) return [];
      const claims = store.open()?.symbol === sel ? store.open()!.claims : {};
      const patches = store.confirmedPatches();
      return c.rows.map((r) => {
        const claim = claims[signalDedupeKey(r.symbol, r.signalType, r.signalBarDate)];
        const joined: SignalReviewComputedOccurrence = {
          ...r,
          checked: claim !== undefined,
          ...(claim ? { tradeId: claim.tradeId, tradeStatus: claim.status } : {}),
        };
        return { ...joined, ...patches[r.occurrenceId] };
      });
    }),
  })),
  withComputed((store) => ({
    /** First "old" row's index = the count of new rows. Occurrences arrive
     *  newest-first; a row is new while `signalBarDate > previousOpenedAt`
     *  (same-day is NOT new — the bare date sorts before the ISO stamp).
     *  `null` stamp → every row new → index = length (no divider below). */
    dividerIndex: computed(() => {
      const o = store.open();
      const rows = store.occurrences();
      if (!o || o.previousOpenedAt === null) return rows.length;
      const prev = o.previousOpenedAt;
      const idx = rows.findIndex((r) => r.signalBarDate <= prev);
      return idx === -1 ? rows.length : idx;
    }),
    /** The rendered picker set — `pickerRows` through the pane's filter +
     *  sort controls (#1751). The transform is pure: the source rows keep
     *  the server's order so clearing the controls restores the queue.
     *  Second withComputed block — same-block computeds can't see
     *  `pickerRows`. */
    visiblePickerRows: computed(() => {
      const q = store.pickerFilter().trim().toLowerCase();
      let rows = store.pickerRows();
      if (q) rows = rows.filter((r) => r.symbol.toLowerCase().includes(q));
      const alpha = (a: SignalReviewQueueRow, b: SignalReviewQueueRow) =>
        a.symbol.localeCompare(b.symbol);
      return store.pickerSort() === 'alpha'
        ? [...rows].sort(alpha)
        : [...rows].sort((a, b) =>
            (b.lastDailySignalDate ?? '').localeCompare(a.lastDailySignalDate ?? '')
            || alpha(a, b));
    }),
    /** Flagged-row count for the collapsed rail's badge (#1751) — counts
     *  the real set, not the filtered view, so a filter can't hide an
     *  unviewed signal from the rail. */
    newSignalCount: computed(() =>
      store.pickerRows().filter((r) => r.hasNewSignal).length),
  })),
  withMethods((store, service = inject(SignalReviewService)) => ({
    /** Collapse/expand the picker rail (#1751). Store-level so it
     *  survives in-session navigation. */
    togglePickerCollapsed(): void {
      patchState(store, { pickerCollapsed: !store.pickerCollapsed() });
    },
    /** Picker filter/sort setters — plain patches; the transform lives
     *  in `visiblePickerRows` so the row set is never rewritten. */
    setPickerFilter(q: string): void {
      patchState(store, { pickerFilter: q });
    },
    setPickerSort(s: PickerSort): void {
      patchState(store, { pickerSort: s });
    },

    /** Fetch the symbol queue. Safe to re-fire on Refresh — it replaces
     *  the row set wholesale. The seq guard keeps a slow earlier fetch
     *  from clobbering a newer one (or a propagated open stamp). */
    async loadQueue(): Promise<void> {
      const seq = store.queueSeq() + 1;
      patchState(store, { queueSeq: seq, queueLoading: true, queueError: null });
      try {
        const res = await firstValueFrom(service.getSignalReviewQueue$());
        if (store.queueSeq() !== seq) return; // stale — a newer fetch owns the rows
        patchState(store, {
          // Keep the session's freshest lastOpenedAt per row — a queue
          // response dispatched before an open can carry the pre-open
          // stamp; merging preserves the propagated openedAt so the dot
          // can't resurrect on the just-opened symbol.
          queueRows: res.rows.map((r) => {
            const opened = store.symbolOpenedAt()[r.symbol];
            return opened && (!r.lastOpenedAt || opened > r.lastOpenedAt)
              ? { ...r, lastOpenedAt: opened }
              : r;
          }),
          queueLoading: false,
        });
      } catch (err) {
        if (store.queueSeq() !== seq) return;
        // Prior rows stay put — the pane keeps its last-good queue under
        // the error banner rather than blanking on a transient failure.
        patchState(store, { queueLoading: false, queueError: errMessage(err) });
      }
    },

    /** Select a symbol and open it — stamps lastOpenedAt server-side and
     *  returns the curation claims. Always re-fires — every select is a
     *  deliberate re-open that advances the divider. */
    async selectSymbol(symbol: string): Promise<void> {
      const seq = store.openSeq() + 1;
      patchState(store, {
        openSeq: seq,
        selectedSymbol: symbol,
        openLoading: true,
        openError: null,
      });
      try {
        const res = await firstValueFrom(service.openSignalReview$(symbol));
        if (store.openSeq() !== seq) return; // stale — a newer select owns the slot
        patchState(store, {
          open: {
            // Keyed by the RESPONSE's symbol — a wrong-payload response
            // can't launder another symbol's claims under this selection.
            symbol: res.symbol,
            previousOpenedAt: res.previousOpenedAt,
            openedAt: res.openedAt,
            claims: Object.fromEntries(res.claims.map((c) => [c.signalId, c])),
          },
          openLoading: false,
          // The read just stamped lastOpenedAt server-side — reflect it so
          // the new-signal dot clears without a queue refetch. The
          // symbolOpenedAt map holds it for rows that haven't arrived yet.
          symbolOpenedAt: { ...store.symbolOpenedAt(), [symbol]: res.openedAt },
          queueRows: store.queueRows().map((r) =>
            r.symbol === symbol ? { ...r, lastOpenedAt: res.openedAt } : r),
          // A fresh open means fresh join state — this symbol's stale
          // per-row errors (e.g. a transient mint failure) don't carry
          // across the re-open.
          rowErrors: Object.fromEntries(
            Object.entries(store.rowErrors())
              .filter(([k]) => !k.startsWith(`${symbol}_`))),
        });
      } catch (err) {
        if (store.openSeq() !== seq) return;
        // The kept record stays keyed to its own symbol — last-good for a
        // same-symbol re-open, never displayed under a different one.
        patchState(store, { openLoading: false, openError: errMessage(err) });
      }
    },

    /** The page pushes the detector candidates for the selected symbol as
     *  the indicator payload lands (and as its suppressed opt-in flips).
     *  Symbol-keyed — a payload resolving for a stale selection can't
     *  displace the current one. */
    setCandidates(symbol: string, rows: SignalReviewCandidate[]): void {
      patchState(store, { candidates: { symbol, rows } });
    },

    /** Flip one row's ledger membership — confirmed, not optimistic.
     *  The row is looked up in the joined occurrences at dispatch (a stale
     *  emit can't mint against state the pane no longer holds), and a
     *  second tap while pending is ignored. Unchecked → mint via
     *  generatePaperSignalTrades; checked → delete via deletePaperTrades.
     *  The outcome lands in `confirmedPatches` — the occurrences join
     *  re-derives, and a later claims refetch can't resurrect the
     *  pre-toggle state. */
    async toggle(occurrenceId: string): Promise<void> {
      const row = store.occurrences().find((o) => o.occurrenceId === occurrenceId);
      // Non-mintable rows (suppressed ghosts, non-tradable types) never
      // dispatch — enforced here so chart-dot clicks can't bypass the
      // checkbox's disabled affordance (#1802).
      if (!row || !row.mintable || store.togglePending()[occurrenceId]) return;

      const setPending = (on: boolean) =>
        patchState(store, {
          togglePending: on
            ? { ...store.togglePending(), [occurrenceId]: true }
            : dropKey(store.togglePending(), occurrenceId),
        });
      const setRowError = (msg: string | null) =>
        patchState(store, {
          rowErrors: msg === null
            ? dropKey(store.rowErrors(), occurrenceId)
            : { ...store.rowErrors(), [occurrenceId]: msg },
        });
      const patchRow = (patch: Partial<SignalReviewComputedOccurrence>) =>
        patchState(store, {
          // The outcome is confirmed server truth — the occurrences join
          // applies the overlay on top of whatever the claims say.
          confirmedPatches: {
            ...store.confirmedPatches(),
            [occurrenceId]: patch,
          },
        });

      setPending(true);
      setRowError(null); // retry clears the prior failure
      try {
        if (!row.checked) {
          const res = await firstValueFrom(service.generatePaperSignalTrades$({
            items: [signalPickFromReviewOccurrence(row)],
          }));
          const r = res.results[0];
          if (r && r.status !== 'error' && r.tradeId) {
            // tradeStatus stays undefined — MintResult carries no status
            // field, and a deduped join could be any lifecycle state.
            patchRow({ checked: true, tradeId: r.tradeId });
          } else {
            setRowError(r?.error ?? (r ? 'mint result missing tradeId' : 'mint returned no result'));
          }
        } else {
          if (!row.tradeId) {
            setRowError('row is checked but carries no tradeId — cannot delete');
            return;
          }
          const tradeId = row.tradeId;
          const res = await firstValueFrom(service.deletePaperTrades$({ tradeIds: [tradeId] }));
          const refusal = res.failed.find((f) => f.tradeId === tradeId);
          if (res.deleted.includes(tradeId) || res.notFound.includes(tradeId)) {
            patchRow({ checked: false, tradeId: undefined, tradeStatus: undefined });
          } else {
            setRowError(refusal?.error ?? 'delete reported no outcome');
          }
        }
      } catch (err) {
        setRowError(errMessage(err));
      } finally {
        setPending(false);
      }
    },
  })),
);
