/**
 * Savant Trader Group Store
 *
 * Manages the symbol-centric grouped review state.
 * Primary data model for Phase 5 grouped review UI.
 *
 * Responsibilities:
 * - Load symbols with signals for a given run ID
 * - Group symbols by the selected dimension (sector, industry, marketCapTier)
 * - Track selected symbol for the detail panel
 * - Track quick-chart symbol and show-all mode
 * - Narrow the rendered set by list ∩ derived filter (#1989)
 */
import { inject, effect, computed, DestroyRef } from '@angular/core';
import {
  signalStore,
  withState,
  withComputed,
  withMethods,
  withHooks,
  patchState,
} from '@ngrx/signals';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';
import { DsToastService } from '../../../shared/ds/ds-toast.service';


import {
  type StSymbolProfile,
  type StSignalItem,
  type StRun,
  isCompletedRun,
} from '../services/types';
import { SignalService } from '../services/signal.service';
import { StStore } from './st.store';
import { TriageStore } from './triage.store';
import { SymbolListStore } from './symbol-list.store';
import { SymbolHistoryStore } from './symbol-history.store';
import {
  DERIVED_ANY,
  GroupDimension,
  SignalTimeframe,
  SignalDirection,
  type DerivedListFilter,
} from '../common/constants';
import {
  buildFilteredCandidates,
  buildSymbolGroups,
  computeProfileCounts,
  profileMatchesSignalFilter,
} from '../utils/utils';
import { SignalReviewUiStore } from './signal-review-ui.store';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** A symbol row in the grouped list — profile + triage state. */
export interface SymbolRow {
  profile: StSymbolProfile;
  /** True if the symbol has a signal for the active run. */
  hasSignal: boolean;
  signals?: StSignalItem[];
  signalsLoading?: boolean;
  /** True if the symbol is flagged for review (bookmark), independent of ticket actions. */
  isReviewed: boolean;
}

/** A rendered group in the expansion panel list. */
export interface SymbolGroup {
  /** Group key — e.g. 'Technology', 'large', 'NASDAQ' */
  key: string;
  /** Display label — e.g. 'Technology', 'LARGE', '(Unknown)' */
  label: string;
  rows: SymbolRow[];
  /** Long signal count for the active timeframe. */
  longCount: number;
  /** Short signal count for the active timeframe. */
  shortCount: number;
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export interface GroupState {
  /** Active run ID being reviewed. */
  activeRunId: string | null;
  /** Cached market date of the active run (YYYY-MM-DD). Prefer the canonical value from viewedRun(). */
  _activeRunMarketDate: string | null;
  /** Current grouping dimension. */
  groupDimension: GroupDimension;
  /** All signal symbols returned from the callable (W + D merged). */
  signalSymbols: StSymbolProfile[];
  /** Loading state for the main symbol list query. */
  symbolsLoading: boolean;
  symbolsError: string | null;
  /** Currently selected symbol for the detail panel. */
  selectedSymbol: string | null;
  /** Symbol currently displayed in the quick-charts panel. */
  quickChartSymbol: string | null;
  /** Whether the "show all symbols" mode is active. */
  showAllSymbols: boolean;
  /** All enabled symbols — loaded on demand when showAllSymbols is toggled on. */
  allSymbols: StSymbolProfile[];
  /** Loading state for the all-symbols query. */
  allSymbolsLoading: boolean;
  /** Active derived-filter pick — narrows the list selection to
   *  `list ∩ derived` (zw:* membership keys today; #1989). DERIVED_ANY =
   *  no narrowing. Session-scoped; no persistence. zw:* keys are
   *  compile-time constants, so unlike `activeListFilter` the pick can't
   *  go stale against a catalog emission — no reset guard needed. */
  activeDerivedFilter: DerivedListFilter;
}

const initialState: GroupState = {
  activeRunId: null,
  _activeRunMarketDate: null,
  groupDimension: GroupDimension.INDUSTRY,
  signalSymbols: [],
  symbolsLoading: false,
  symbolsError: null,
  selectedSymbol: null,
  quickChartSymbol: null,
  showAllSymbols: false,
  allSymbols: [],
  allSymbolsLoading: false,
  activeDerivedFilter: DERIVED_ANY,
};

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export const GroupStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),

  withMethods((
    state,
    signalService = inject(SignalService),
    snackBar = inject(DsToastService),
    destroyRef = inject(DestroyRef),
    triageStore = inject(TriageStore),
    symbolListStore = inject(SymbolListStore),
    historyStore = inject(SymbolHistoryStore),
  ) => ({
    /** Set the active run, clear in-memory triage state, and reload symbols. */
    setActiveRun(runId: string, marketDate: string): void {
      patchState(state, { activeRunId: runId, _activeRunMarketDate: marketDate, signalSymbols: [], selectedSymbol: null });
      triageStore.resetForRun();
      // #1016 — review flags are session-local; the persisted load seam
      // (triageStore.loadReviewFlags) was deleted with review-list.
      this.loadSymbolsWithSignals();
    },

    /** Change group dimension (no reload needed — regrouping is computed). */
    setGroupDimension(dimension: GroupDimension): void {
      patchState(state, { groupDimension: dimension });
    },

    /**
     * Load signal symbols for current marketDate — fetches both W and D,
     * merges by symbol (union). A symbol appears if it has either timeframe signal.
     * Profile fields from the W result take precedence (arbitrary — they're the same doc).
     */
    loadSymbolsWithSignals(): void {
      const runId = state.activeRunId();
      if (!runId) return;
      patchState(state, { symbolsLoading: true, symbolsError: null });

      // Fetch both timeframes in parallel and merge
      const w$ = signalService.getSymbolsWithSignals(runId, SignalTimeframe.WEEKLY);
      const d$ = signalService.getSymbolsWithSignals(runId, SignalTimeframe.DAILY);

      forkJoin([w$, d$])
        .pipe(takeUntilDestroyed(destroyRef))
        .subscribe({
          next: ([weeklySymbols, dailySymbols]) => {
            // Stale-response guard (#838 review M1): a superseded load — the
            // active run changed while this fetch was in flight (refresh
            // promote, cross-page setActiveRun) — must not clobber the new
            // run's symbols, clear its loading flag, or fan out this run's
            // symbol history under the new runId (that would poison the
            // `sym::runId` cache with wrong-run docs).
            if (state.activeRunId() !== runId) return;
            // Merge: build map keyed by symbol, W first then D overlay
            const map = new Map<string, StSymbolProfile>();
            for (const s of weeklySymbols) map.set(s.symbol, s);
            for (const s of dailySymbols) {
              if (!map.has(s.symbol)) map.set(s.symbol, s);
            }
            const symbols = [...map.values()];
            patchState(state, { signalSymbols: symbols, symbolsLoading: false });
            symbolListStore.loadSymbolLists();
            for (const s of symbols) {
              historyStore.loadSignalHistoryForRun(s.symbol, runId);
            }
          },
          error: (err: unknown) => {
            if (state.activeRunId() !== runId) return;
            const message = err instanceof Error ? err.message : 'Load failed';
            patchState(state, { symbolsLoading: false, symbolsError: message });
            snackBar.open('Failed to load symbols', 'Dismiss', { duration: 5000 });
          },
        });
    },

    /** Select a symbol — delegates signal history loading to the history store. */
    selectSymbol(symbol: string): void {
      patchState(state, { selectedSymbol: symbol });
      historyStore.loadSignalHistory(symbol);
    },

    /** Clear selected symbol. */
    clearSelectedSymbol(): void {
      patchState(state, { selectedSymbol: null });
    },

    /** Toggle show-all-symbols mode. Loads all symbols on first activation. */
    toggleShowAllSymbols(): void {
      const next = !state.showAllSymbols();
      patchState(state, { showAllSymbols: next });
      if (next && state.allSymbols().length === 0) {
        this.loadAllSymbols();
      }
    },

    /** Load all enabled symbols from Firestore (no callable). */
    loadAllSymbols(): void {
      patchState(state, { allSymbolsLoading: true });
      signalService.getAllSymbols()
        .pipe(takeUntilDestroyed(destroyRef))
        .subscribe({
          next: (symbols) => {
            patchState(state, { allSymbols: symbols, allSymbolsLoading: false });
            symbolListStore.loadSymbolLists();
          },
          error: (err: unknown) => {
            patchState(state, { allSymbolsLoading: false });
            snackBar.open('Failed to load all symbols', 'Dismiss', { duration: 5000 });
            console.error('[GroupStore] Failed to load all symbols:', err);
          },
        });
    },

    /** Set the symbol shown in the quick-charts panel. */
    setQuickChartSymbol(symbol: string | null): void {
      patchState(state, { quickChartSymbol: symbol });
    },

    /** Set the active derived filter — DERIVED_ANY clears the intersect. */
    setActiveDerivedFilter(filter: DerivedListFilter): void {
      patchState(state, { activeDerivedFilter: filter });
    },
  })),

  withComputed((state, symbolListStore = inject(SymbolListStore)) => ({
    /** Resolved membership set for the active derived pick (#1989) —
     *  intersect-narrows the candidate pool in `groups`/`filteredProfiles`.
     *  DERIVED_ANY → `undefined` (no narrowing); any other key resolves
     *  through `symbolLists` (zw:* entries derive from st-symbols profile
     *  fields, membership uppercase) — a key absent from the record
     *  narrows to empty rather than silently passing the pool through. */
    derivedSymbols: computed((): ReadonlySet<string> | undefined => {
      const key = state.activeDerivedFilter();
      if (key === DERIVED_ANY) return undefined;
      return new Set(symbolListStore.symbolLists()[key] ?? []);
    }),
  })),

  withComputed((state, triageStore = inject(TriageStore), symbolListStore = inject(SymbolListStore), historyStore = inject(SymbolHistoryStore), uiStore = inject(SignalReviewUiStore)) => ({
    /**
     * Grouped view groups built from signalSymbols, sorted by marketCap desc within group.
     * Reads signalFilter directly from SignalReviewUiStore — single source of truth, no copy.
     * When showAllSymbols is true, non-signal symbols are included; otherwise only signal symbols.
     */
    groups: computed((): SymbolGroup[] =>
      buildSymbolGroups({
        signalSymbols: state.signalSymbols(),
        allSymbols: state.allSymbols(),
        showAll: state.showAllSymbols(),
        dimension: state.groupDimension(),
        symbolLists: symbolListStore.symbolLists(),
        exclusiveListKeys: symbolListStore.exclusiveListKeys(),
        optionsEnabledSymbols: new Set(symbolListStore.optionsEnabledSymbols()),
        derivedSymbols: state.derivedSymbols(),
        activeListFilter: symbolListStore.activeListFilter(),
        reviewFlagSymbols: new Set(
          Object.entries(triageStore.reviewFlags())
            .filter(([, f]) => f)
            .map(([s]) => s)
        ),
        historyCache: historyStore.signalHistoryCache(),
        historyLoading: historyStore.signalHistoryLoading(),
        activeRunId: state.activeRunId(),
        signalFilter: uiStore.signalFilter(),
      })
    ),
  })),

  withComputed((state, symbolListStore = inject(SymbolListStore), uiStore = inject(SignalReviewUiStore)) => ({
    /**
     * Profiles that pass the active list and signal filters, using profile data.
     * Kept separate from the history-backed `groups()` so header counts and the
     * flat symbol list are stable while per-symbol signal histories finish loading.
     */
    filteredProfiles: computed((): StSymbolProfile[] => {
      const candidates = buildFilteredCandidates({
        signalSymbols: state.signalSymbols(),
        allSymbols: state.allSymbols(),
        showAll: state.showAllSymbols(),
        symbolLists: symbolListStore.symbolLists(),
        exclusiveListKeys: symbolListStore.exclusiveListKeys(),
        optionsEnabledSymbols: new Set(symbolListStore.optionsEnabledSymbols()),
        derivedSymbols: state.derivedSymbols(),
        activeListFilter: symbolListStore.activeListFilter(),
      });
      return candidates.filter((p) => profileMatchesSignalFilter(p, uiStore.signalFilter()));
    }),
  })),

  withComputed((state, uiStore = inject(SignalReviewUiStore)) => ({
    /**
     * Counts derived from the stable profile-filtered set.
     * These update only when the symbol list, list filter, or signal filter changes.
     */
    filteredProfileCounts: computed(() =>
      computeProfileCounts(state.filteredProfiles(), uiStore.signalFilter())
    ),

    /**
     * Stable flat list of visible symbols for prev/next navigation.
     * Follows grouped list order (top-to-bottom) so prev/next doesn't jump
     * across groups alphabetically.
     */
    flatFilteredSymbols: computed((): string[] => {
      // Read groups() so this recomputes when grouping/filters change.
      const groups = state.groups();
      return groups.flatMap((g) => g.rows.map((r) => r.profile.symbol));
    }),
  })),

  withComputed((state, historyStore = inject(SymbolHistoryStore)) => ({
    /** Total visible symbol count across all groups. */
    totalSignalCount: computed(() => state.filteredProfileCounts().total),

    /** Count of visible symbols with a weekly signal. */
    weeklySignalCount: computed(() => state.filteredProfileCounts().weekly),

    /** Count of visible symbols with a daily signal. */
    dailySignalCount: computed(() => state.filteredProfileCounts().daily),

    /** Long/short breakdown across visible rows. */
    longCount: computed(() => state.filteredProfileCounts().long),

    shortCount: computed(() => state.filteredProfileCounts().short),

    /** Currently selected symbol's loaded signals (from the history store cache). */
    selectedSymbolSignals: computed((): StSignalItem[] => {
      const sym = state.selectedSymbol();
      if (!sym) return [];
      return historyStore.signalHistoryCache()[sym] ?? [];
    }),

    /** Profile of the currently selected symbol. */
    selectedSymbolProfile: computed((): StSymbolProfile | null => {
      const sym = state.selectedSymbol();
      if (!sym) return null;
      return state.signalSymbols().find((p) => p.symbol === sym) ?? null;
    }),
  })),

  withComputed((state, agentStore = inject(StStore)) => ({
    /** The full run document for the currently viewed run, if available in the runs stream. */
    viewedRun: computed((): StRun | null => {
      const id = state.activeRunId();
      if (!id) return null;
      return agentStore.runs().find((r) => r.id === id) ?? null;
    }),
  })),

  withComputed((state) => ({
    /**
     * Market date of the viewed run.
     * Derived from canonical run metadata when available; falls back to the cached value set by setActiveRun.
     */
    activeRunMarketDate: computed((): string | null =>
      state.viewedRun()?.marketDate ?? state._activeRunMarketDate()
    ),

    /** True when the viewed run is a completed run (SUCCESS/PARTIAL with
     *  completedAt). Run age is not a restriction — prior-run signals remain
     *  actionable for triage and order staging. */
    isActionableRun: computed(() => isCompletedRun(state.viewedRun())),
  })),

  withHooks((store, agentStore = inject(StStore), uiStore = inject(SignalReviewUiStore)) => {
    /** Tracks the previous latest completed run ID to detect new-run transitions. */
    let previousLatestRunId: string | null = null;

    return {
      onInit() {
        /**
         * When a newer completed run becomes latest and the viewed run was the
         * previous latest, clear only ephemeral screening state. Historical research
         * and navigation remain available.
         */
        effect(() => {
          const latestId = agentStore.latestCompletedRun()?.id ?? null;
          const previousId = previousLatestRunId;
          previousLatestRunId = latestId;

          if (!latestId || !previousId || latestId === previousId) return;

          const viewedId = store.activeRunId();
          if (viewedId !== previousId) return;

          uiStore.setTimeframeFilter(SignalTimeframe.ALL);
          uiStore.setDirectionFilter(SignalDirection.ALL);
          uiStore.setAllExpanded(false, []);
          patchState(store, { selectedSymbol: null, quickChartSymbol: null });
        });
      },
    };
  }),
);
