/**
 * Gallery Facade
 *
 * Page-level composition seam for the gallery view (#743/#754, #2006).
 * Composes the domain stores — GroupStore owns the active run, SignalService
 * the lookback range read + symbol profiles, LocalBarReadService the SPY
 * trading-day series, SymbolHistoryStore the per-symbol st-signals history
 * (the card rows), SymbolListStore the list catalog,
 * GalleryCardActionsService the session reject set,
 * OrderTicketStore the staged/live tickets — and derives symbol-grain card
 * view-models via the pure gallery-cards utils. Page-local filter/group
 * state lives in GalleryUiStore.
 *
 * #2006 enumerates the lookback window (SPY trading days anchored at the
 * viewed run's marketDate → st-signals range read → st-symbols join) to
 * pick card SYMBOLS; each card's rows are the symbol's full st-signals
 * history trimmed at the window end (#2006 QA — doc-backed: a per-symbol
 * indicator-payload gate made every card wait on a server-side compute,
 * ~1 callable per candidate symbol). The indicator payload is back to
 * chart-only duty via the lazy @defer card charts.
 *
 * Card action mutations live in GalleryCardActionsService — this facade
 * stays the read-only view-model seam.
 */
import { computed, effect, inject, Injectable, linkedSignal, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { StStore } from './st.store';
import { GroupStore } from './group.store';
import { GalleryCardActionsService } from './gallery-card-actions.service';
import { SymbolListStore } from './symbol-list.store';
import { OrderTicketStore } from './order-ticket.store';
import { GalleryCardChartStore } from './gallery-card-chart.store';
import { GalleryUiStore, type SelectionMode } from './gallery-ui.store';
import { SymbolHistoryStore } from './symbol-history.store';
import { SignalService } from '../services/signal.service';
import { LocalBarReadService } from '../../../core/services/local-bar-read.service';
import { StRun, StSymbolProfile } from '../services/types';
import type { OhlcBar } from '../../../core/models/market-data.types';
import { CardChartTimeframe, GroupDimension, SignalDirection, SignalTimeframe, SymbolListFilter, type DerivedListFilter } from '../common/constants';
import { resolveDerivedSymbols, tradingDaysWindow } from '../utils/utils';
import { formatError } from '../utils/format-error.util';
import {
  actionedGalleryCards,
  buildGalleryCards,
  filterGalleryCards,
  galleryOccurrenceFromItem,
  groupGalleryCards,
  retainGalleryCards,
  GalleryActionContext,
  GalleryCard,
  GalleryCardStatus,
  GalleryFilter,
  GalleryGroup,
  GalleryListContext,
  GalleryOccurrence,
} from '../utils/gallery-cards.util';
import { enrichGalleryCards, isActionedCard } from '../utils/gallery-card-actions.util';

@Injectable({ providedIn: 'root' })
export class GalleryFacade {
  private readonly agentStore = inject(StStore);
  private readonly groupStore = inject(GroupStore);
  private readonly actionsService = inject(GalleryCardActionsService);
  private readonly symbolListStore = inject(SymbolListStore);
  private readonly ticketStore = inject(OrderTicketStore);
  private readonly uiStore = inject(GalleryUiStore);
  private readonly cardChartStore = inject(GalleryCardChartStore);
  private readonly symbolHistoryStore = inject(SymbolHistoryStore);
  private readonly signalService = inject(SignalService);
  private readonly barRead = inject(LocalBarReadService);

  /** Active-run context for the header. */
  readonly viewedRun = computed((): StRun | null => this.groupStore.viewedRun());
  /** Viewed run's market date — falls back to the value captured at
   *  setActiveRun when the run has aged out of the realtime stream window. */
  readonly runMarketDate = computed(() => this.groupStore.activeRunMarketDate());

  // -- Lookback window enumeration (#2006) -----------------------------------
  //
  // SPY's own bars define the trading days (weekends/holidays are absent
  // bars, not calendar math); the window anchors to the viewed run's
  // marketDate and spans `lookbackDays` trading days. The st-signals range
  // read enumerates candidate symbols; profiles join from st-symbols.

  /** Trading days in the active window, oldest-first. */
  private readonly _window = signal<string[]>([]);
  /** Profiles of symbols that fired inside the window. */
  private readonly _windowProfiles = signal<StSymbolProfile[]>([]);
  private readonly _windowLoading = signal(false);
  private readonly _windowError = signal<string | null>(null);
  /** Cached SPY series — cleared on entry/refresh so a new trading day
   *  can't hide behind a session-stale series. */
  private readonly _spyBars = signal<OhlcBar[]>([]);
  /** Stale-write guard — a superseded enumeration must not clobber state
   *  (lookback change or promote while a read is in flight). */
  private _loadSeq = 0;
  /** Identity of the run context the current `_window`/`_windowProfiles`
   *  were loaded under — `runId|marketDate|lookback`. `loadWindow`
   *  drops the pair immediately when the requested key differs so a
   *  promoted run can't render the previous run's cards while its own
   *  enumeration is in flight (#2006 review). */
  private _loadedKey: string | null = null;
  /** Enter/refresh bump — the constructor's window effect is the single
   *  `loadWindow` caller so entry/refresh can't fire a duplicate
   *  enumeration alongside the dependency-driven one (#2006 review). */
  private readonly _reloadSeq = signal(0);

  /**
   * Enumerate the window: SPY bars → tradingDaysWindow → st-signals range
   * read [windowStart, windowEnd] → st-symbols profile join. Async seam —
   * the window effect and enter/refresh both route here; `_loadSeq`
   * serializes overlapping loads.
   */
  private async loadWindow(): Promise<void> {
    const seq = ++this._loadSeq;
    // Cross-session paper-claims warm (#2082) — window-independent
    // (unbounded ledger read) and session-guarded internally, so
    // lookback re-enumerations are a no-op.
    this.actionsService.warmPaperClaims();
    const runId = this.groupStore.activeRunId();
    const marketDate = this.groupStore.activeRunMarketDate();
    const lookbackDays = this.uiStore.lookbackDays();
    const key = runId && marketDate ? `${runId}|${marketDate}|${lookbackDays}` : null;
    if (key !== this._loadedKey) {
      // Stale-window guard — the rendered pair was loaded under a
      // different run/lookback; clear it now rather than letting the old
      // run's cards render through the new load's in-flight gap.
      this._loadedKey = key;
      this._window.set([]);
      this._windowProfiles.set([]);
    }
    if (!key || !marketDate) {
      this._windowError.set(null);
      this._windowLoading.set(false);
      return;
    }
    this._windowLoading.set(true);
    this._windowError.set(null);
    try {
      let spy = this._spyBars();
      if (!spy.length) {
        spy = await firstValueFrom(this.barRead.getAllDailyBars$('SPY'));
        if (seq !== this._loadSeq) return;
        this._spyBars.set(spy);
      }
      const window = tradingDaysWindow(spy, marketDate, lookbackDays);
      if (seq !== this._loadSeq) return;
      this._window.set(window);
      if (!window.length) {
        this._windowProfiles.set([]);
        return;
      }
      const [symbols, profiles] = await Promise.all([
        firstValueFrom(
          this.signalService.getSignalSymbolsInRange(window[0], window[window.length - 1]),
        ),
        firstValueFrom(this.signalService.getAllSymbols()),
      ]);
      if (seq !== this._loadSeq) return;
      const wanted = new Set(symbols);
      this._windowProfiles.set(profiles.filter((p) => wanted.has(p.symbol)));
    } catch (err) {
      if (seq !== this._loadSeq) return;
      this._windowProfiles.set([]);
      this._windowError.set(formatError(err));
    } finally {
      // Unconditional clear — the seq guard on the early returns only
      // protects state WRITES; the loading flag is per-load, and a
      // superseded load resolving after its successor must not leave it
      // latched (the successor's own finally already cleared or will).
      // A stale load clearing a live load's flag is impossible: the live
      // load re-set true AFTER the stale one was superseded.
      if (seq === this._loadSeq) this._windowLoading.set(false);
    }
  }

  /** Every window candidate gets its st-signals history warmed — the
   *  card's rows read from this fan-out (#2006 QA — doc reads, not the
   *  indicator callable: a per-symbol compute gate made the card list
   *  trickle in over minutes). The card chart's bar/payload prefetch
   *  stays lazy on visibleCards (page effect + @defer mount). */
  private readonly _warmCandidates = effect(() => {
    for (const p of this._windowProfiles()) {
      this.symbolHistoryStore.loadSignalHistory(p.symbol);
    }
  });

  /**
   * Per-symbol occurrence rows — the symbol's full st-signals history
   * trimmed at the window end (rows are history, not window-scoped —
   * #2006 QA: the lookback pick gates WHICH symbols get cards, not how
   * far back a card's rows read; the end trim keeps a viewed old run
   * from leaking post-marketDate firings). closePrice comes off the
   * item — the history store already bar-enriched it.
   */
  private readonly occurrencesBySymbol = computed((): Record<string, GalleryOccurrence[]> => {
    const window = this._window();
    const windowEnd = window[window.length - 1];
    if (!windowEnd) return {};
    const cache = this.symbolHistoryStore.signalHistoryCache();
    const out: Record<string, GalleryOccurrence[]> = {};
    for (const p of this._windowProfiles()) {
      const items = cache[p.symbol];
      if (!items) continue;
      const occurrences: GalleryOccurrence[] = [];
      for (const item of items) {
        if (item.barDate > windowEnd) continue;
        const row = galleryOccurrenceFromItem(item);
        if (row) occurrences.push(row);
      }
      if (occurrences.length) out[p.symbol] = occurrences;
    }
    return out;
  });

  /** All gallery cards — ONE per candidate symbol (#2006), every side,
   *  type, and window day merged. */
  readonly cards = computed((): GalleryCard[] =>
    buildGalleryCards(this._windowProfiles(), this.occurrencesBySymbol()),
  );

  /** Resolved membership for the page's derived pick (#1990) — narrows the
   *  card pool to `list ∩ derived` through `filterGalleryCards`. The
   *  undefined-vs-empty contract lives in `resolveDerivedSymbols`. */
  private readonly derivedSymbols = computed((): ReadonlySet<string> | undefined =>
    resolveDerivedSymbols(this.symbolListStore.symbolLists(), this.uiStore.derivedFilter()),
  );

  private readonly listContext = computed((): GalleryListContext => ({
    symbolLists: this.symbolListStore.symbolLists(),
    exclusiveListKeys: this.symbolListStore.exclusiveListKeys(),
    optionsEnabledSymbols: new Set(this.symbolListStore.optionsEnabledSymbols()),
    derivedSymbols: this.derivedSymbols(),
  }));

  private readonly activeFilter = computed((): GalleryFilter => ({
    timeframe: this.uiStore.timeframe(),
    direction: this.uiStore.direction(),
    listFilter: this.uiStore.listFilter(),
    windowStart: this._window()[0],
  }));

  /** Session/ticket context for reject + status derivation — delegated
   *  to the actions service so both owners share one derivation (#1017 r1). */
  private readonly actionContext = this.actionsService.actionContext;

  /** Filtered, status-enriched cards feeding the grouped grid.
   *  linkedSignal carries the previous result so retainGalleryCards can
   *  keep unchanged cards' object identity across upstream patches
   *  (tickets, session rejects, indicator payloads) — without it each patch
   *  churns every card input and re-renders every mounted card chart
   *  (#838, #819 r2). A custom `equal` couldn't retain per-element
   *  identity — it would keep/drop the whole array. */
  private readonly _visibleCards = linkedSignal({
    source: (): GalleryCard[] => {
      const filtered = filterGalleryCards(this.cards(), this.activeFilter(), this.listContext(), this.actionContext().rejectedCards);
      // Selection subtract (#2093) — mode 'selected' keeps only checked
      // cards, applied after the regular filters so a pick can never
      // resurrect a filtered card. One predicate inside the derivation:
      // groups, flatCards, actionedCards, and cardCount all inherit it.
      const narrowed = this.uiStore.selectionMode() === 'selected'
        ? filtered.filter((c) => this.uiStore.selectedCards()[c.key])
        : filtered;
      return enrichGalleryCards(narrowed, this.actionContext());
    },
    computation: (next: GalleryCard[], prev?: { value: GalleryCard[] }) =>
      retainGalleryCards(prev?.value ?? [], next),
  });
  readonly visibleCards = this._visibleCards.asReadonly();

  /** Cards exist for the run but every one is filtered out. Also true
   *  when the selection subtract leaves nothing visible — the page's
   *  empty-state chain must read `selectionEmpty`/`selectedAllHidden`
   *  first so a selection-driven empty never reads as a filter miss. */
  readonly allFilteredOut = computed(() => this.cards().length > 0 && this.visibleCards().length === 0);

  // -- Selection ('select and compare', #2093) --------------------------------

  /** Which pool renders — 'all' shows the filtered cards, 'selected'
   *  subtracts unchecked cards in place. Session-scoped in the UI store. */
  readonly selectionMode = computed(() => this.uiStore.selectionMode());
  /** Sparse pick record — bound on the page/group/cards for check state. */
  readonly selectedCards = computed(() => this.uiStore.selectedCards());
  /** Checked keys as a Set — mirrors busyKeys/mintedKeys input convention. */
  readonly selectedKeys = computed(() => {
    const rec = this.uiStore.selectedCards();
    return new Set(Object.keys(rec).filter((k) => rec[k]));
  });
  /** Count of checked cards — drives the header's `Selected (n)` label. */
  readonly selectedCount = computed(() => this.selectedKeys().size);
  /** Dedicated empty state: selected mode engaged with nothing checked. */
  readonly selectionEmpty = computed(
    () => this.uiStore.selectionMode() === 'selected' && this.selectedCount() === 0,
  );
  /** Dedicated empty state: cards are checked but none render — the
   *  regular filters hide them, OR the checked keys are dead (symbol has
   *  no card in this run). "No selected card is visible" is the exact
   *  semantics; the page copy should not blame filters alone. */
  readonly selectedAllHidden = computed(
    () =>
      this.uiStore.selectionMode() === 'selected' &&
      this.selectedCount() > 0 &&
      this.visibleCards().length === 0 &&
      this.cards().length > 0,
  );

  /**
   * Visible cards bucketed by the active grouping dimension (#783) —
   * sector/industry/market-cap, mirroring signal-review. Filters apply
   * first (visibleCards), then grouping; within-group order is
   * marketCap desc. Actioned cards (#755 — settled/failed/
   * rejected) leave the dimension groups entirely; the page renders them
   * in the Actioned section below via `actionedCards`.
   */
  readonly groups = computed((): GalleryGroup[] => {
    const cards = this.visibleCards();
    const dim = this.uiStore.groupDimension();
    return dim === GroupDimension.NONE
      ? []
      : groupGalleryCards(
          cards.filter((c) => !isActionedCard(c)),
          dim,
        );
  });

  /** Actioned-section cards (#755) — settled/failed/rejected,
   *  ordered by action time desc. Rendered below the flat grid or the
   *  dimension groups in both modes. */
  readonly actionedCards = computed((): GalleryCard[] =>
    actionedGalleryCards(this.visibleCards().filter(isActionedCard)),
  );

  /**
   * Actioned cards bucketed per status — one labeled sub-section each so
   * failed/settled/rejected are distinguishable at a glance. Order is by
   * attention: failed needs an exit decision, settled are confirmations,
   * rejected are dismissals.
   */
  readonly actionedGroups = computed(
    (): { status: GalleryCardStatus; label: string; cards: GalleryCard[] }[] => {
      const groups: { status: GalleryCardStatus; label: string; cards: GalleryCard[] }[] = [
        { status: 'failed', label: 'Failed', cards: [] },
        { status: 'settled', label: 'Settled', cards: [] },
        { status: 'rejected', label: 'Rejected', cards: [] },
      ];
      for (const card of this.actionedCards()) {
        groups.find((g) => g.status === card.status)?.cards.push(card);
      }
      return groups.filter((g) => g.cards.length > 0);
    },
  );

  /** Flat gallery mode (#820) — true when the Group dropdown selects
   *  "None"; the page renders `flatCards` with no expandos. */
  readonly ungrouped = computed(() => this.uiStore.groupDimension() === GroupDimension.NONE);

  /** Non-actioned visible cards in flat mode, ordered by market cap desc —
   *  the same comparator groups use within each bucket. */
  readonly flatCards = computed((): GalleryCard[] =>
    this.visibleCards()
      .filter((c) => !isActionedCard(c))
      .sort((a, b) => (b.profile.marketCap ?? 0) - (a.profile.marketCap ?? 0)),
  );

  /** True when every visible group is expanded (drives the expand-all icon). */
  readonly allGroupsExpanded = computed(() =>
    this.groups().length > 0 &&
    this.groups().every((g) => this.uiStore.expandedGroups()[g.key] ?? false),
  );

  /** Expansion overrides — read by the template as `map[key] ?? false`. */
  readonly expandedGroups = computed(() => this.uiStore.expandedGroups());

  /** Error from the window enumeration, surfaced as an empty-state message. */
  readonly loadError = computed(() => this._windowError());

  /** A candidate is still acquiring its signal history — see
   *  _warmCandidates. A settled-but-failed read is NOT pending (uncached +
   *  not loading settles the symbol cardless, retryable on next load —
   *  matches the history store's don't-cache-failures contract). */
  private readonly _occurrencesPending = computed(() =>
    this._windowProfiles().some(
      (p) => this.symbolHistoryStore.signalHistoryLoading()[p.symbol],
    ),
  );

  /**
   * True while the page is still acquiring its initial data — covers the run
   * resolution, the symbol-list load, the window enumeration, and the
   * per-candidate signal-history fan-out. Without the history leg
   * the grid would flash "No signals for this run" while occurrences are
   * still arriving.
   */
  readonly pageInitializing = computed(() => {
    const runId = this.groupStore.activeRunId();
    // No run yet: still initializing until the stream emits AND any latest
    // completed run has been claimed by the auto-select effect — otherwise
    // the grid flashes "No signals" for the frame between emission and the
    // effect's setActiveRun.
    if (!runId) {
      return !this.agentStore.runsReceived() || !!this.agentStore.latestCompletedRun();
    }
    // Once cards exist the grid stays mounted through reloads — refresh
    // patches state in place (retainGalleryCards). Tearing down here would
    // reset scroll position, per-card chart overrides, and every mounted
    // chart on every refresh click (#838 review M2).
    if (this.cards().length > 0) return false;
    return (
      this._windowLoading() ||
      this.symbolListStore.symbolListsLoading() ||
      this._occurrencesPending()
    );
  });

  /**
   * Window data still streaming after first paint — an enumeration reload
   * or a late candidate's history read in flight. `pageInitializing`
   * intentionally flips false once any card exists (keeps the grid mounted
   * through reloads, #838 M2); the page suppresses its empty states while
   * this holds so it can't flash "No signals" between the loading phase
   * and late-arriving cards. Already-visible cards keep rendering —
   * progressive fill, not a remount (#762).
   */
  readonly dataPending = computed(() => {
    if (!this.groupStore.activeRunId()) return false;
    return (
      this._windowLoading() ||
      // Same leg pageInitializing carries — the catalog stream's
      // open/retry window re-derives the PRIMARY/MONITOR list filters,
      // which can transiently empty visibleCards (#762 review).
      // One-shot after first emission — writes go through enqueueWrite
      // and never re-arm it.
      this.symbolListStore.symbolListsLoading() ||
      this._occurrencesPending()
    );
  });

  // -- Header bindings -------------------------------------------------------

  readonly timeframe = computed(() => this.uiStore.timeframe());
  /** Interval every card chart renders on (DAILY|WEEKLY) — decoupled from
   *  the `timeframe` signal filter. */
  readonly chartTimeframe = computed(() => this.uiStore.chartTimeframe());
  readonly direction = computed(() => this.uiStore.direction());
  readonly listFilter = computed(() => this.uiStore.listFilter());
  /** Trading-day lookback pick (#2006) — binds the header select. */
  readonly lookbackDays = computed(() => this.uiStore.lookbackDays());
  readonly groupDimension = computed(() => this.uiStore.groupDimension());
  readonly filterOptionGroups = computed(() => this.symbolListStore.filterOptionGroups());
  /** Derived-filter pick + its dropdown groups (#1990) — narrows the card
   *  pool to `list ∩ derived` via the `derivedSymbols` seam. */
  readonly activeDerivedFilter = computed(() => this.uiStore.derivedFilter());
  readonly derivedFilterOptionGroups = computed(() => this.symbolListStore.derivedFilterOptionGroups());
  readonly cardCount = computed(() => this.visibleCards().length);

  constructor() {
    /**
     * Auto-select the latest completed run on direct page load — same
     * pattern as SignalReviewFacade. setActiveRun updates the market date,
     * which re-fires the window effect.
     */
    effect(() => {
      const latest = this.agentStore.latestCompletedRun();
      if (!latest) return;
      if (this.groupStore.activeRunId()) return;
      this.groupStore.setActiveRun(latest.id, latest.marketDate ?? '');
    });

    /**
     * Re-enumerate the window whenever the viewed run's identity/marketDate
     * or the lookback pick changes (#2006) — the window is derived, so a
     * lookback change re-fires only the range read; cached histories carry
     * every firing and need no reload.
     */
    effect(() => {
      this.groupStore.activeRunId();
      this.groupStore.activeRunMarketDate();
      this.uiStore.lookbackDays();
      // Sole loadWindow trigger — enter/refresh bump _reloadSeq rather
      // than calling loadWindow directly, so the page can't fire two
      // enumerations for one logical reload (#2006 review).
      this._reloadSeq();
      // untracked: loadWindow reads _spyBars (and writes it post-await) —
      // tracked, the cache fill would re-fire this effect and fan out a
      // second enumeration per load.
      void untracked(() => this.loadWindow());
    });
  }

  /**
   * Enter the gallery page: reset page-local filters, resolve the latest
   * completed run (via the runs stream when not yet selected), and eagerly
   * enumerate the lookback window + tickets.
   */
  enterGallery(): void {
    this.uiStore.resetForPage();
    // Clear the bar + history caches on entry, not just refresh — a run can
    // change while the user is on another page (shared GroupStore), and the
    // caches are session-permanent otherwise (#819 r2 review; history rows
    // are the card feed post-#2006 QA).
    this.cardChartStore.clearCache();
    this.symbolHistoryStore.clearCache();
    if (this.groupStore.activeRunId()) {
      this.reloadRunData();
    } else {
      this.agentStore.loadData();
    }
  }

  /** Re-enumerate the window and reload tickets — the shared
   *  enter/refresh reload path. The SPY series is dropped first so a new
   *  trading day can't hide behind the session-cached series. */
  private reloadRunData(): void {
    this._spyBars.set([]);
    this._reloadSeq.update((n) => n + 1);
    this.ticketStore.loadTickets();
    // Forced claims re-read — a fresh entry/refresh should pick up
    // mints made on other surfaces since the session warm (#2082).
    this.actionsService.warmPaperClaims(true);
  }

  /** True while the window enumeration is (re)loading — disables the
   *  header refresh button so a double-click can't fan out duplicate reads. */
  readonly refreshing = computed(() => this._windowLoading());

  /**
   * Header refresh (#838): if a newer completed run has landed in the
   * realtime stream, switch to it — setActiveRun re-fires the window
   * effect via the marketDate change. Otherwise re-enumerate the
   * current run's window. Page filters/group expansion are preserved —
   * unlike enterGallery this does NOT resetForPage. The card-chart bar
   * cache is cleared either way so a new trading day's bars (or a promoted
   * run) aren't hidden by session-permanent entries.
   */
  refresh(): void {
    this.cardChartStore.clearCache();
    this.symbolHistoryStore.clearCache();
    this._spyBars.set([]);
    const latest = this.agentStore.latestCompletedRun();
    const activeId = this.groupStore.activeRunId();
    if (latest && latest.id !== activeId) {
      // Promote path — setActiveRun cascades the window enumeration via
      // the effect but not the global ticket list (838 review: tickets
      // staged elsewhere would stay stale until next page entry).
      this.ticketStore.loadTickets();
      this.actionsService.warmPaperClaims(true);
      this.groupStore.setActiveRun(latest.id, latest.marketDate ?? '');
      return;
    }
    if (!activeId) {
      this.agentStore.loadData();
      return;
    }
    this.reloadRunData();
  }

  // -- Filter/group events ---------------------------------------------------

  setTimeframe(timeframe: SignalTimeframe): void {
    this.uiStore.setTimeframe(timeframe);
  }

  setDirection(direction: SignalDirection): void {
    this.uiStore.setDirection(direction);
  }

  setListFilter(listFilter: SymbolListFilter): void {
    this.uiStore.setListFilter(listFilter);
  }

  /** Set the derived pick — DERIVED_ANY clears the intersect. */
  setActiveDerivedFilter(filter: DerivedListFilter): void {
    this.uiStore.setDerivedFilter(filter);
  }

  /** Lookback pick (#2006) — the window effect re-derives the range. */
  setLookbackDays(days: number): void {
    this.uiStore.setLookbackDays(days);
  }

  setGroupDimension(dimension: GroupDimension): void {
    this.uiStore.setGroupDimension(dimension);
  }

  /** Header chart D/W toggle — re-syncs every card chart (per-card chip
   *  overrides reset via the chart's linkedSignal). Does NOT touch the
   *  signal-timeframe filter. */
  setChartTimeframe(timeframe: CardChartTimeframe): void {
    this.uiStore.setChartTimeframe(timeframe);
  }

  setGroupExpanded(key: string, expanded: boolean): void {
    this.uiStore.setGroupExpanded(key, expanded);
  }

  /** Expand-all / collapse-all over the currently rendered groups. */
  toggleAllGroups(): void {
    const keys = this.groups().map((g) => g.key);
    if (!keys.length) return; // flat mode — no dimension groups to toggle
    this.uiStore.setAllGroupsExpanded(keys, !this.allGroupsExpanded());
  }

  // -- Selection events (#2093) -------------------------------------------------

  /** Card checkbox → union `select` action → here (the page's read/write
   *  seam — selection is UI state, not a card *action*). */
  toggleCardSelected(key: string): void {
    this.uiStore.toggleCardSelected(key);
  }

  setSelectionMode(mode: SelectionMode): void {
    this.uiStore.setSelectionMode(mode);
  }

  /** Header Clear — empties the set and returns to view-all. */
  clearSelection(): void {
    this.uiStore.clearSelection();
  }

}
