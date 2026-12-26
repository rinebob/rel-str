/**
 * Gallery UI Store
 *
 * Page-local UI state for the gallery view page (#743/#754/#783): timeframe /
 * direction / list filters, the group dimension, and group expansion.
 * Domain data (run, signals,
 * lists, tickets) stays in the existing domain stores — see GalleryFacade.
 * The list filter is gallery-local (unlike signal-review, which shares
 * SymbolListStore.activeListFilter) so it defaults to 'ALL' without
 * disturbing other surfaces.
 */
import {
  signalStore,
  withState,
  withMethods,
  patchState,
} from '@ngrx/signals';

import { CardChartTimeframe, DEFAULT_CARD_CHART_TIMEFRAME, DERIVED_ANY, GroupDimension, SignalDirection, SignalTimeframe, SymbolListFilter, type DerivedListFilter } from '../common/constants';

/** Which card pool the gallery renders (#2093): every filtered card, or
 *  only the user's checked subset (subtract-only — never adds cards). */
export type SelectionMode = 'all' | 'selected';

export interface GalleryUiState {
  timeframe: SignalTimeframe;
  direction: SignalDirection;
  listFilter: SymbolListFilter;
  /** Derived-filter pick — intersects the list pick to `list ∩ derived`
   *  (zw:* membership today; #1990). DERIVED_ANY = no narrowing. Page-local
   *  like `listFilter`; resetForPage restores the neutral sentinel. */
  derivedFilter: DerivedListFilter;
  /** Grouping dimension for the expando layout (#783) — mirrors signal-review. */
  groupDimension: GroupDimension;
  /** Chart interval for every card — DAILY|WEEKLY only, decoupled from the
   *  `timeframe` signal filter so e.g. daily signals can be reviewed on
   *  weekly charts. Per-card chips override locally until this changes. */
  chartTimeframe: CardChartTimeframe;
  /** Reset tick — bumps on every header Chart click, including a click on
   *  the already-active pill. Two-state toggles need this: "D" clicked
   *  while already daily still means "sync all cards to daily", so cards
   *  watch the tick (not just the value) to drop per-card overrides. */
  chartTimeframeSeq: number;
  /** Per-group expansion state; absent key = collapsed (default closed). */
  expandedGroups: Partial<Record<string, boolean>>;
  /** Trading-day lookback for card enumeration (#2006) — a plain day
   *  count, not a fixed enum: the picker offers 1–5 but larger values
   *  are legal for future picker options. Default 1 — the current day is
   *  the working view; multi-day is a cleanup/retrospection aid (#2054
   *  UAT). */
  lookbackDays: number;
  /** 'Select and compare' picks (#2093) — card keys (symbols) the user
   *  checked. Sparse record like `expandedGroups`: present+true =
   *  selected, unchecking deletes the key. Session-scoped — exempt from
   *  `resetForPage`; dead keys (filtered-out or absent symbols) persist
   *  invisibly until `clearSelection`. */
  selectedCards: Partial<Record<string, boolean>>;
  /** Selection view mode — see `SelectionMode`. Session-scoped with the
   *  record. */
  selectionMode: SelectionMode;
}

const initialState: GalleryUiState = {
  timeframe: SignalTimeframe.DAILY,
  direction: SignalDirection.LONG,
  listFilter: 'PRIMARY',
  derivedFilter: DERIVED_ANY,
  groupDimension: GroupDimension.NONE,
  chartTimeframe: DEFAULT_CARD_CHART_TIMEFRAME,
  chartTimeframeSeq: 0,
  expandedGroups: {},
  lookbackDays: 1,
  selectedCards: {},
  selectionMode: 'all',
};

export const GalleryUiStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),

  withMethods((state) => ({
    setTimeframe(timeframe: SignalTimeframe): void {
      patchState(state, { timeframe });
    },
    setDirection(direction: SignalDirection): void {
      patchState(state, { direction });
    },
    setListFilter(listFilter: SymbolListFilter): void {
      patchState(state, { listFilter });
    },
    /** Set the derived pick — DERIVED_ANY clears the intersect. */
    setDerivedFilter(filter: DerivedListFilter): void {
      patchState(state, { derivedFilter: filter });
    },
    setGroupDimension(dimension: GroupDimension): void {
      patchState(state, { groupDimension: dimension });
    },
    setChartTimeframe(timeframe: CardChartTimeframe): void {
      patchState(state, {
        chartTimeframe: timeframe,
        chartTimeframeSeq: state.chartTimeframeSeq() + 1,
      });
    },
    setGroupExpanded(key: string, expanded: boolean): void {
      patchState(state, { expandedGroups: { ...state.expandedGroups(), [key]: expanded } });
    },
    setAllGroupsExpanded(keys: string[], expanded: boolean): void {
      const next = { ...state.expandedGroups() };
      for (const key of keys) next[key] = expanded;
      patchState(state, { expandedGroups: next });
    },
    /** Lookback window pick (#2006) — the facade re-derives the trading-day
     *  window off this count; no reload needed (indicator payloads already
     *  carry every dot). */
    setLookbackDays(days: number): void {
      patchState(state, { lookbackDays: days });
    },
    /** Flip a card's compare membership — unchecking deletes the key so
     *  the record stays sparse (#2093). Emptying the set while in
     *  'selected' mode snaps back to view-all — the same invariant
     *  `clearSelection` enforces; otherwise the header would show a
     *  disabled-but-active "Selected (0)" over an empty grid (#2094
     *  review). */
    toggleCardSelected(key: string): void {
      const selectedCards = { ...state.selectedCards() };
      if (selectedCards[key]) {
        delete selectedCards[key];
      } else {
        selectedCards[key] = true;
      }
      const selectionMode: SelectionMode =
        state.selectionMode() === 'selected' &&
        !Object.values(selectedCards).some(Boolean)
          ? 'all'
          : state.selectionMode();
      patchState(state, { selectedCards, selectionMode });
    },
    setSelectionMode(selectionMode: SelectionMode): void {
      patchState(state, { selectionMode });
    },
    /** Empty the compare set and snap back to view-all — clear never
     *  strands the user on an empty selected view (#2093 PRD). */
    clearSelection(): void {
      patchState(state, { selectedCards: {}, selectionMode: 'all' });
    },
    /** Re-apply page-entry defaults (called on every gallery enter).
     *  Selection is session-scoped (#2093) — `selectedCards` and
     *  `selectionMode` carry through; only a full reload or
     *  `clearSelection` purges them. */
    resetForPage(): void {
      patchState(state, {
        ...initialState,
        selectedCards: state.selectedCards(),
        selectionMode: state.selectionMode(),
      });
    },
  })),
);
