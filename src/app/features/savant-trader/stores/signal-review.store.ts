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
  /** #1805 — signalIds carrying a persisted signal-rejections record. */
  rejections: Record<string, true>;
}

/** A computed detector candidate — everything a row needs minus the
 *  ledger join (`checked`/`rejected`/`tradeId`/`tradeStatus` come from
 *  claims + rejections + confirmed patches). Pushed by the page from the
 *  indicator payload. */
export type SignalReviewCandidate =
  Omit<SignalReviewComputedOccurrence, 'checked' | 'rejected' | 'tradeId' | 'tradeStatus'>;

/** Picker sort modes (#1751) — 'newest' mirrors the server's
 *  lastDailySignalDate-desc order; 'alpha' orders ascending by symbol. */
export type PickerSort = 'alpha' | 'newest';

/** #1805 — the 4-way occurrence disposition filter. A row's disposition
 *  is derived: checked→'accepted', rejected→'rejected', else
 *  'undecided'. 'all' bypasses the filter. 'undecided' is the worklist
 *  default — ruled-out rows leave the list until the curator asks to
 *  audit them. */
export type OccurrenceFilter = 'all' | 'accepted' | 'rejected' | 'undecided';

/** #1805 — a row's tri-state curation disposition, derived ONCE on the
 *  joined row (checked→'accepted' wins over rejected, else 'rejected',
 *  else 'undecided'). The precedence lives here so the list filter and
 *  the chart-dot map can never disagree about a checked+rejected row
 *  (review MAJOR-2) — 'accepted' and 'rejected' match DotDisposition;
 *  'undecided' carries no dot. */
export type OccurrenceDisposition = 'accepted' | 'rejected' | 'undecided';

/** A joined occurrence row plus its derived disposition — the store's
 *  row type everywhere downstream of the join (`occurrences`,
 *  `visibleOccurrences`, the page's `dotDispositions`). */
export type SignalReviewRow = SignalReviewComputedOccurrence & {
  disposition: OccurrenceDisposition;
};

/** #1805 QA — rendered-row cap for the occurrence list: the full daily
 *  history runs to hundreds of rows and is the pane's dominant DOM cost.
 *  Newest-first, so the cap trims the oldest tail; the footer offers
 *  "show all" for audit. */
export const OCCURRENCE_ROW_LIMIT = 150;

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
  confirmedPatches: Record<string, Partial<Pick<SignalReviewComputedOccurrence, 'checked' | 'rejected' | 'tradeId' | 'tradeStatus'>>>;

  /** Per-row reject-toggle in-flight flags, keyed by occurrenceId — a
   *  separate map from `togglePending` for bookkeeping only: the
   *  dispatch guards cross-check BOTH maps, since the confirmed-not-
   *  optimistic contract means an in-flight peer hasn't flipped the
   *  row's disposition yet (review MAJOR-1). */
  rejectPending: Record<string, true>;

  /** #1805 — the 4-way list filter. 'all' is the default (QA — the
   *  worklist default read as dead controls); Not determined/Rejected
   *  isolate for audit. */
  occurrenceFilter: OccurrenceFilter;
  /** #1805 QA — cap on rendered occurrence rows: full daily signal
   *  history can run hundreds of rows and the list is the pane's main
   *  DOM cost. `visibleOccurrences` slices at this; the footer shows
   *  the hidden count and `showAllOccurrences` uncaps. */
  occurrenceLimit: number;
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
  rejectPending: {},
  // #1805 QA — default 'all': under 'undecided' every successful
  // mint/reject removed the row from view, which read as a dead control
  // and hid the checked state beside the accepted dot ring. Rejected
  // rows still leave via the Not determined/Rejected filters.
  occurrenceFilter: 'all',
  occurrenceLimit: OCCURRENCE_ROW_LIMIT,
  symbolOpenedAt: {},
  queueSeq: 0,
  pickerCollapsed: false,
  pickerFilter: '',
  // #1805 QA — alphabetical is the scannable default (owner direction);
  // 'newest' stays one toggle away in the sort select.
  pickerSort: 'alpha',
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
    occurrences: computed<SignalReviewRow[]>(() => {
      const sel = store.selectedSymbol();
      const c = store.candidates();
      if (!sel || !c || c.symbol !== sel) return [];
      const claims = store.open()?.symbol === sel ? store.open()!.claims : {};
      const rejections = store.open()?.symbol === sel ? store.open()!.rejections : {};
      const patches = store.confirmedPatches();
      return c.rows.map((r) => {
        const key = signalDedupeKey(r.symbol, r.signalType, r.signalBarDate);
        const claim = claims[key];
        const joined: SignalReviewComputedOccurrence = {
          ...r,
          checked: claim !== undefined,
          rejected: rejections[key] === true,
          ...(claim ? { tradeId: claim.tradeId, tradeStatus: claim.status } : {}),
        };
        const merged = { ...joined, ...patches[r.occurrenceId] };
        // Disposition derives post-patch — checked wins over rejected, so
        // the filtered views stay disjoint even if claim + ruling ever
        // coexist server-side (review MAJOR-2).
        return {
          ...merged,
          disposition: merged.checked ? 'accepted'
            : merged.rejected ? 'rejected'
            : 'undecided',
        };
      });
    }),
  })),
  withComputed((store) => ({
    /** #1805 — the rendered row set: `occurrences` through the 4-way
     *  disposition filter, capped at `occurrenceLimit` (QA — full
     *  history is the pane's dominant DOM cost; the footer expands).
     *  'undecided' drops accepted+rejected rows; the divider and the
     *  list both read this so a hidden row can't skew the new/old
     *  boundary. */
    visibleOccurrences: computed<SignalReviewRow[]>(() => {
      const f = store.occurrenceFilter();
      const rows = store.occurrences();
      // Single disposition source — the views are disjoint by
      // construction (a row lands in exactly one bucket).
      const filtered = f === 'all' ? rows : rows.filter((r) => r.disposition === f);
      return filtered.slice(0, store.occurrenceLimit());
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
  // Third block — `dividerIndex` divides the RENDERED list, so it must
  // read `visibleOccurrences`, a second-block computed.
  withComputed((store) => ({
    /** First "old" row's index = the count of new rows. Occurrences arrive
     *  newest-first; a row is new while `signalBarDate > previousOpenedAt`
     *  (same-day is NOT new — the bare date sorts before the ISO stamp).
     *  `null` stamp → every row new → index = length (no divider below).
     *  Runs on the filtered set — the divider divides the rendered list. */
    dividerIndex: computed(() => {
      const o = store.open();
      const rows = store.visibleOccurrences();
      if (!o || o.previousOpenedAt === null) return rows.length;
      const prev = o.previousOpenedAt;
      const idx = rows.findIndex((r) => r.signalBarDate <= prev);
      return idx === -1 ? rows.length : idx;
    }),
    /** #1805 QA — rows hidden by the cap, for the "show N older" footer.
     *  Third block — reads `visibleOccurrences`. */
    occurrenceHiddenCount: computed(() => {
      const f = store.occurrenceFilter();
      const rows = store.occurrences();
      const filtered = f === 'all' ? rows : rows.filter((r) => r.disposition === f);
      return Math.max(0, filtered.length - store.visibleOccurrences().length);
    }),
  })),
  withMethods((store, service = inject(SignalReviewService)) => {
    /** Per-row bookkeeping shared by `toggle` + `toggleReject` — pending
     *  flags live in field-keyed maps (togglePending/rejectPending), row
     *  errors and confirmed patches are common to both mutators
     *  (review MINOR-4). */
    const setRowPending = (
      field: 'togglePending' | 'rejectPending',
      occurrenceId: string,
      on: boolean,
    ): void => {
      const map = store[field]();
      patchState(store, {
        [field]: on ? { ...map, [occurrenceId]: true } : dropKey(map, occurrenceId),
      } as Partial<SignalReviewState>);
    };
    const setRowError = (occurrenceId: string, msg: string | null): void =>
      patchState(store, {
        rowErrors: msg === null
          ? dropKey(store.rowErrors(), occurrenceId)
          : { ...store.rowErrors(), [occurrenceId]: msg },
      });
    const patchRow = (
      occurrenceId: string,
      patch: Partial<SignalReviewComputedOccurrence>,
    ): void =>
      patchState(store, {
        // The outcome is confirmed server truth — the occurrences join
        // applies the overlay on top of whatever the claims/rejections say.
        confirmedPatches: { ...store.confirmedPatches(), [occurrenceId]: patch },
      });

    /** #1805 QA — mint burst queue. While one generatePaperSignalTrades
     *  call is on the wire, further unchecked-row toggles queue; the
     *  pump drains them as ONE batched request (the contract takes
     *  items[]): a single round trip, one shared bars read per symbol
     *  server-side, and no cross-call contention on the account ledger
     *  transaction — parallel calls serialized there anyway and each
     *  reloaded the symbol's full bar history. Entries resolve only
     *  after their own batch lands, so `toggle` still awaits its row's
     *  outcome. */
    const mintQueue: { id: string; resolve: () => void }[] = [];
    let mintInFlight = false;

    const runMintBatch = async (ids: string[]): Promise<void> => {
      // Re-resolve rows at dispatch — a row whose state moved while it
      // sat queued (rejected, unminted elsewhere, stale after re-open)
      // drops out of the pick and just unblocks its pending flag.
      const rows = ids
        .map((id) => store.occurrences().find((o) => o.occurrenceId === id))
        .filter((r): r is SignalReviewRow =>
          !!r && r.mintable && !r.checked && !r.rejected);
      const batched = new Set(rows.map((r) => r.occurrenceId));
      for (const id of ids) {
        if (!batched.has(id)) setRowPending('togglePending', id, false);
      }
      if (rows.length === 0) return;
      try {
        const res = await firstValueFrom(service.generatePaperSignalTrades$({
          items: rows.map(signalPickFromReviewOccurrence),
        }));
        // Results are positional — the handler appends one per pick, in
        // request order.
        rows.forEach((row, i) => {
          const r = res.results[i];
          if (r && r.status !== 'error' && r.tradeId) {
            // tradeStatus stays undefined — MintResult carries no status
            // field, and a deduped join could be any lifecycle state.
            patchRow(row.occurrenceId, { checked: true, tradeId: r.tradeId });
          } else {
            setRowError(row.occurrenceId,
              r?.error ?? (r ? 'mint result missing tradeId' : 'mint returned no result'));
          }
        });
      } catch (err) {
        for (const row of rows) setRowError(row.occurrenceId, errMessage(err));
      } finally {
        for (const row of rows) setRowPending('togglePending', row.occurrenceId, false);
      }
    };

    const pumpMintQueue = async (): Promise<void> => {
      if (mintInFlight) return;
      mintInFlight = true;
      try {
        // A while-drain, not a one-shot: picks landing mid-flight join
        // the NEXT batch in the same pump, so a rapid burst costs one
        // follow-up call, not one call per click.
        while (mintQueue.length > 0) {
          const batch = mintQueue.splice(0);
          await runMintBatch(batch.map((b) => b.id));
          for (const b of batch) b.resolve();
        }
      } finally {
        mintInFlight = false;
      }
    };
    return {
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
    /** #1805 — 4-way list filter. Plain patch; the transform lives in
     *  `visibleOccurrences`. */
    setOccurrenceFilter(f: OccurrenceFilter): void {
      patchState(store, { occurrenceFilter: f });
    },
    /** #1805 QA — uncap the rendered list (the footer expander). */
    showAllOccurrences(): void {
      patchState(store, { occurrenceLimit: Number.MAX_SAFE_INTEGER });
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
            // `?? []` — an open response predating the field's deploy
            // carries no rejections; treat as none rather than throwing
            // into openError (functions must deploy before this FE ships).
            rejections: Object.fromEntries((res.rejections ?? []).map((id) => [id, true as const])),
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
      // checkbox's disabled affordance (#1802). Rejected rows gate out
      // too — a row can't be accepted and rejected at once; un-reject
      // first (#1805). The reject-pending cross-check closes the race the
      // confirmed contract opens: an in-flight reject hasn't flipped
      // `rejected` yet, so disposition alone can't exclude it
      // (review MAJOR-1).
      if (!row || !row.mintable || row.rejected
        || store.togglePending()[occurrenceId]
        || store.rejectPending()[occurrenceId]) return;

      setRowPending('togglePending', occurrenceId, true);
      setRowError(occurrenceId, null); // retry clears the prior failure
      try {
        if (!row.checked) {
          // Enqueue + pump — a burst of picks rides one batched request;
          // the awaited promise resolves when THIS row's batch lands.
          await new Promise<void>((resolve) => {
            mintQueue.push({ id: occurrenceId, resolve });
            void pumpMintQueue();
          });
        } else {
          if (!row.tradeId) {
            setRowError(occurrenceId, 'row is checked but carries no tradeId — cannot delete');
            return;
          }
          const tradeId = row.tradeId;
          const res = await firstValueFrom(service.deletePaperTrades$({ tradeIds: [tradeId] }));
          const refusal = res.failed.find((f) => f.tradeId === tradeId);
          if (res.deleted.includes(tradeId) || res.notFound.includes(tradeId)) {
            patchRow(occurrenceId, { checked: false, tradeId: undefined, tradeStatus: undefined });
          } else {
            setRowError(occurrenceId, refusal?.error ?? 'delete reported no outcome');
          }
        }
      } catch (err) {
        setRowError(occurrenceId, errMessage(err));
      } finally {
        setRowPending('togglePending', occurrenceId, false);
      }
    },

    /** #1805 — flip one row's rejection record. Same confirmed-not-
     *  optimistic contract as `toggle`: the row resolves from the joined
     *  occurrences at dispatch, a second tap while pending is ignored,
     *  and the outcome lands in `confirmedPatches` so a later open-read
     *  can't resurrect the pre-toggle state. Checked rows can't be
     *  rejected — the accept must be unminted first (a row holds exactly
     *  one disposition). Un-reject restores the row to not-determined. */
    async toggleReject(occurrenceId: string): Promise<void> {
      const row = store.occurrences().find((o) => o.occurrenceId === occurrenceId);
      // Same cross-pending gate as toggle — an in-flight mint hasn't
      // flipped `checked` yet, so disposition alone can't exclude it
      // (review MAJOR-1).
      if (!row || row.checked
        || store.rejectPending()[occurrenceId]
        || store.togglePending()[occurrenceId]) return;

      setRowPending('rejectPending', occurrenceId, true);
      setRowError(occurrenceId, null);
      try {
        const next = !row.rejected;
        const res = await firstValueFrom(service.setSignalRejection$({
          symbol: row.symbol,
          signalType: row.signalType,
          signalBarDate: row.signalBarDate,
          rejected: next,
        }));
        // Verify the server keyed the doc the join resolves — a skewed
        // key would leave the row visually rejected but unjoined on the
        // next open.
        const expected = signalDedupeKey(row.symbol, row.signalType, row.signalBarDate);
        if (res.signalId !== expected) {
          setRowError(occurrenceId, `rejection keyed ${res.signalId} — expected ${expected}`);
          return;
        }
        patchRow(occurrenceId, { rejected: next });
      } catch (err) {
        setRowError(occurrenceId, errMessage(err));
      } finally {
        setRowPending('rejectPending', occurrenceId, false);
      }
    },
    };
  }),
);
