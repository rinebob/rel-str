/**
 * Option Chart Page
 *
 * Options contract viewer dashboard. Input an OCC contract ID, fetch the
 * historical time-series, and plot it on a dedicated chart with underlying
 * price overlay, Greeks, and volume/OI panes.
 *
 * Composition root only — coordination lives in the page-scoped services
 * (`option-chart-*.service.ts`); the members below are view state
 * (plotted/chips projection, panel toggles) plus thin aliases that keep
 * the template and spec surface unchanged. The facade deliberately
 * mirrors the full pre-refactor public surface — a few aliases (e.g.
 * builtOccId, the builder dropdown signals) are currently unbound
 * because the slimmed template doesn't reference them; they're kept so
 * the surface is verbatim, not because they carry load today.
 */
import { Component, inject, computed, viewChild, signal, OnInit, OnDestroy, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Overlay, OverlayModule, type ConnectedPosition } from '@angular/cdk/overlay';
import { DsDialogService } from '../../../../shared/ds/ds-dialog';

import { OptionsContractViewerStore } from '../../stores/options-contract-viewer.store';
import {
  OptionsContractChartComponent,
  type PlottedChartContract,
} from '../../components/options-contract-chart/options-contract-chart.component';
import { plottedSeriesColor, UNDERLYING_COLOR } from '../../components/options-contract-chart/options-contract-chart-series.builder';
import type { RejectedReason } from '../../utils/plotted-pairs.util';
import {
  isSpreadMeta,
  type DisplayWindow,
  type PlottedContract,
  type PlottedSpreadMeta,
} from '../../stores/plotted-contracts-feature';
import { UiStateService } from '../../../../core/services/ui-state.service';
import { padDateLabels, unionLabels } from '../../utils/chart-series.utils';
import { OptionType, parseOccContractId, type ParsedOccContractId } from '@options-contract/contracts';
import { OptionGroupGeneratorStore } from '../../stores/option-group-generator.store';
import { OptionGroupGeneratorComponent } from '../../components/option-group-generator/option-group-generator.component';
import { openDateWithinBound, type StudyRange } from '../../utils/option-group-generator.utils';
import type { ContractCatalogEntry } from '@options-contract/contracts';
import { ContractListSessionStore } from '../../stores/contract-list-session.store';
import type { OptionsContractListUi } from '../../backtest/common/options-replay.types';
import type { RowsToEntriesResult } from '../../utils/contract-list-emit.util';
import type { OptionsReplayRunUi } from '../../backtest/common/options-replay.types';
import { OptionChartPageService } from './option-chart-page.service';
import { OptionChartCatalogService, type SortField } from './option-chart-catalog.service';
import { OptionChartLoadService } from './option-chart-load.service';
import { OptionChartListService } from './option-chart-list.service';
import { OptionChartReplayService } from './option-chart-replay.service';
import { OptionChartGeneratorService } from './option-chart-generator.service';
import { OPTION_CHART_PAGE_PROVIDERS } from './option-chart-page.providers';

@Component({
  selector: 'app-option-chart',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    OverlayModule,
    OptionsContractChartComponent,
    OptionGroupGeneratorComponent],
  // Page-scoped — one generator instance + one list session + one set of
  // coordination units shared by this page, its drawer, and dialogs it
  // opens; dies with the page, never root-provided.
  providers: OPTION_CHART_PAGE_PROVIDERS,
  templateUrl: './option-chart.component.html',
  styleUrl: './option-chart.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:click)': 'closeMenus()' },
})
export class OptionChartComponent implements OnInit, OnDestroy {
  readonly store = inject(OptionsContractViewerStore);
  readonly genStore = inject(OptionGroupGeneratorStore);
  readonly listStore = inject(ContractListSessionStore);
  readonly uiStateService = inject(UiStateService);
  private readonly dialog = inject(DsDialogService);
  private readonly page = inject(OptionChartPageService);
  private readonly catalog = inject(OptionChartCatalogService);
  private readonly load = inject(OptionChartLoadService);
  private readonly list = inject(OptionChartListService);
  private readonly replay = inject(OptionChartReplayService);
  private readonly gen = inject(OptionChartGeneratorService);
  private readonly overlay = inject(Overlay);
  readonly chartRef = viewChild(OptionsContractChartComponent);

  /** ds-menu popovers render in a CDK overlay — body-level, so nothing
   *  inside the drawer's `overflow-y:auto` / `overflow-x:hidden` can
   *  clip them (#1423). openMenu state is unchanged: the signal still
   *  picks which menu is open; the overlay owns position + scroll
   *  follow, document:click still closes. */
  readonly menuScrollStrategy = this.overlay.scrollStrategies.reposition();
  readonly menuPositions: ConnectedPosition[] = [
    { originX: 'start', originY: 'bottom', overlayX: 'start', overlayY: 'top', offsetY: 4 },
  ];

  constructor() {
    // The catalog's filter-to-chart reads the chart's visible window —
    // the viewChild lives here, the query lives there.
    this.page.chartExtents = () => this.chartRef()?.visibleExtents() ?? null;
    // Every symbol swap — textarea, ?list=, chooser, replay, results —
    // drops the stale rejection notice: its wrong-underlying label would
    // otherwise re-render under the NEW symbol's name.
    this.page.onSymbolSwitched = () => this.load.rejectedEntries.set([]);
  }

  // ── Page context (option-chart-page.service.ts) ─────────────────────

  readonly symbol = this.page.symbol;
  readonly type = this.page.type;
  readonly catalogType = this.page.catalogType;
  get occIdInput(): string { return this.page.occIdInput; }
  set occIdInput(v: string) { this.page.occIdInput = v; }
  readonly listError = this.page.listError;
  readonly onSymbolChange = (value: string): void => this.page.onSymbolChange(value);

  // ── Catalog table (option-chart-catalog.service.ts) ─────────────────

  readonly expiration = this.catalog.expiration;
  readonly strike = this.catalog.strike;
  readonly contractLength = this.catalog.contractLength;
  readonly displayType = this.catalog.displayType;
  readonly selectedExpirations = this.catalog.selectedExpirations;
  readonly selectedLengthBuckets = this.catalog.selectedLengthBuckets;
  readonly selectedQueryLengthBuckets = this.catalog.selectedQueryLengthBuckets;
  readonly openMenu = this.catalog.openMenu;
  readonly queryExpGte = this.catalog.queryExpGte;
  readonly queryExpLte = this.catalog.queryExpLte;
  readonly builtOccId = this.catalog.builtOccId;
  readonly canSearch = this.catalog.canSearch;
  readonly catalogRows = this.catalog.catalogRows;
  readonly sortLevels = this.catalog.sortLevels;
  readonly sortedCatalogRows = this.catalog.sortedCatalogRows;
  readonly strikeMin = this.catalog.strikeMin;
  readonly strikeMax = this.catalog.strikeMax;
  readonly expMin = this.catalog.expMin;
  readonly expMax = this.catalog.expMax;
  readonly displayedRows = this.catalog.displayedRows;
  readonly displayedRowsWithShade = this.catalog.displayedRowsWithShade;
  readonly expirationOptions = this.catalog.expirationOptions;
  readonly chartExpirationOptions = this.catalog.chartExpirationOptions;
  readonly lengthLabel = this.catalog.lengthLabel;
  readonly lengthGroups = this.catalog.lengthGroups;
  readonly availableLengthBuckets = this.catalog.availableLengthBuckets;
  readonly availableLengthGroups = this.catalog.availableLengthGroups;
  readonly expFilterLabel = this.catalog.expFilterLabel;
  readonly lenFilterLabel = this.catalog.lenFilterLabel;
  readonly queryLenLabel = this.catalog.queryLenLabel;
  readonly catalogTotal = this.catalog.catalogTotal;
  readonly hasMorePages = this.catalog.hasMorePages;
  readonly chartFilterActive = this.catalog.chartFilterActive;
  readonly displayFilterActive = this.catalog.displayFilterActive;
  readonly canGoPrev = this.catalog.canGoPrev;
  readonly canGoNext = this.catalog.canGoNext;

  readonly onExpGteChange = (v: string): void => this.catalog.onExpGteChange(v);
  readonly onExpLteChange = (v: string): void => this.catalog.onExpLteChange(v);
  readonly onBuildChange = (): void => this.catalog.onBuildChange();
  readonly getSortInfo = (field: SortField) => this.catalog.getSortInfo(field);
  readonly onColumnSort = (field: SortField): void => this.catalog.onColumnSort(field);
  readonly onQueryCatalog = (): void => this.catalog.onQueryCatalog();
  readonly onSelectCatalogContract = (e: ContractCatalogEntry): void => this.catalog.onSelectCatalogContract(e);
  readonly onLengthChange = (v: string | null): void => this.catalog.onLengthChange(v);
  readonly toggleMenu = (key: 'queryLen' | 'exp' | 'len', event: Event): void => this.catalog.toggleMenu(key, event);
  readonly closeMenus = (): void => this.catalog.closeMenus();
  readonly toggleQueryLengthBucket = (v: string): void => this.catalog.toggleQueryLengthBucket(v);
  readonly toggleQueryLengthGroup = (name: string): void => this.catalog.toggleQueryLengthGroup(name);
  readonly clearQueryLengthBuckets = (): void => this.catalog.clearQueryLengthBuckets();
  readonly onFilterToChart = (): void => this.catalog.onFilterToChart();
  readonly onClearChartFilter = (): void => this.catalog.onClearChartFilter();
  readonly onLoadMore = (): void => this.catalog.onLoadMore();
  readonly onLoadAll = (): void => this.catalog.onLoadAll();
  readonly toggleExpiration = (v: string): void => this.catalog.toggleExpiration(v);
  readonly toggleLengthBucket = (v: string): void => this.catalog.toggleLengthBucket(v);
  readonly toggleLengthGroup = (name: string): void => this.catalog.toggleLengthGroup(name);
  readonly onClearAllDisplayFilters = (): void => this.catalog.onClearAllDisplayFilters();
  readonly clearSelectedExpirations = (): void => this.catalog.clearSelectedExpirations();
  readonly clearSelectedLengthBuckets = (): void => this.catalog.clearSelectedLengthBuckets();
  readonly onPrevContract = (): void => this.catalog.onPrevContract();
  readonly onNextContract = (): void => this.catalog.onNextContract();

  // ── Chart emit plumbing (option-chart-load.service.ts) ──────────────

  readonly rejectedEntries = this.load.rejectedEntries;
  readonly onLoad = (sentLines?: string): Promise<void> => this.load.onLoad(sentLines);
  readonly rejectionReasonLabel = (reason: RejectedReason): string => this.load.rejectionReasonLabel(reason);

  // ── Contract-list wiring (option-chart-list.service.ts) ─────────────

  readonly listErrorText = this.list.listErrorText;
  readonly emitSessionEntries = this.list.emitSessionEntries;
  readonly onContractListDocId = (docId: string): Promise<void> => this.list.onContractListDocId(docId);
  readonly onContractListDoc = (doc: OptionsContractListUi): void => this.list.onContractListDoc(doc);
  readonly openListChooser = (): void => this.list.openListChooser();
  readonly openListPicker = (): void => this.list.openListPicker();
  /** Picker handoff — entries channel (#1890): spreads can't serialize
   *  to `date,id` lines, so the session send rides the structured
   *  `emitEntriesToChart` path (the textarea stays the generator/paste
   *  channel). Spec seam — the picker calls `onSend` in dialog data. */
  readonly onListSend = (result: RowsToEntriesResult): void =>
    this.list.emitSessionEntries(result);

  // ── Replay selector (option-chart-replay.service.ts) ────────────────

  readonly replayRuns = this.replay.replayRuns;
  get selectedReplayRunId(): string | null { return this.replay.selectedReplayRunId; }
  set selectedReplayRunId(v: string | null) { this.replay.selectedReplayRunId = v; }
  readonly replayLoading = this.replay.replayLoading;
  readonly replayError = this.replay.replayError;
  readonly replayLabel = (run: OptionsReplayRunUi): string => this.replay.replayLabel(run);
  readonly onReplaySelected = (runId: string): Promise<void> => this.replay.onReplaySelected(runId);

  // ── Generator drawer (option-chart-generator.service.ts) ────────────

  get generatorOpen(): boolean { return this.gen.generatorOpen; }
  set generatorOpen(v: boolean) { this.gen.generatorOpen = v; }
  get catalogExpanded(): boolean { return this.gen.catalogExpanded; }
  set catalogExpanded(v: boolean) { this.gen.catalogExpanded = v; }
  get generatorExpanded(): boolean { return this.gen.generatorExpanded; }
  set generatorExpanded(v: boolean) { this.gen.generatorExpanded = v; }
  readonly brushArmed = this.gen.brushArmed;
  /** Data-window placement — cycles cursor-float → pinned corner → off.
   *  View pref only: survives a symbol swap, resets on page remount. */
  readonly dataWindowMode = signal<'float' | 'anchor' | 'hidden'>('float');
  readonly dataWindowLabel = computed(
    () => ({ float: 'cursor', anchor: 'pinned', hidden: 'off' })[this.dataWindowMode()],
  );
  cycleDataWindow(): void {
    const order = ['float', 'anchor', 'hidden'] as const;
    this.dataWindowMode.set(order[(order.indexOf(this.dataWindowMode()) + 1) % order.length]);
  }
  readonly onStudyRange = (range: StudyRange | null): void => this.gen.onStudyRange(range);
  readonly clearStudyRange = (): void => this.gen.clearStudyRange();
  readonly onGeneratorSend = (lines: string[]): void => this.gen.onGeneratorSend(lines);

  // ── Lifecycle ───────────────────────────────────────────────────────

  ngOnInit(): void {
    this.page.initSession();
    this.replay.bindRuns();
    this.list.bindDeepLink();
    this.list.bindResultsDeepLink();
  }

  ngOnDestroy(): void {
    this.uiStateService.setFullscreen(false);
    // DsDialogService is root-scoped — overlays outlive the route. A
    // picker left open over the next page would keep its `onSend`
    // callback alive against this destroyed component (and the root
    // viewer store); every dialog open at destroy is page-owned.
    this.dialog.closeAll();
  }

  // ── View state: plotted/chips projection ────────────────────────────

  /** Short legend/chip label — "600C 2026-01-16" for contracts; the
   *  `{openDate} {templateId}` meta label for spreads (#1891). */
  private plottedLabel(
    parsed: ParsedOccContractId | PlottedSpreadMeta | null,
    fallback = 'Mark',
  ): string {
    if (!parsed) return fallback;
    if (isSpreadMeta(parsed)) return parsed.label;
    const t = parsed.optionType === OptionType.CALL ? 'C' : 'P';
    return `${parsed.strike}${t} ${parsed.expiration}`;
  }

  /** #1389 study-range bound, per contract — every pick is a separate
   *  position sharing the contract, and the brush is about start dates:
   *  the contract stays visible when ANY pick opened within the bound,
   *  and only the in-bound positions render (their markers, and the
   *  earliest in-bound pick becomes the shown open date — in position
   *  mode the clip starts there, so an out-of-bound position's span does
   *  not draw). Bare-id contracts (no picks) proxy to their first
   *  rendered observation, and no date evidence yet stays visible.
   *  Returns null when the bound hides the contract. */
  private boundVisible(
    s: PlottedChartContract,
    bound: StudyRange | null,
    win: DisplayWindow,
  ): PlottedChartContract | null {
    if (!bound) return s;
    const picks = s.markerDates ?? [];
    if (!picks.length) {
      return openDateWithinBound(s.openDate, s.points[0]?.date, bound) ? s : null;
    }
    const inBound = picks.filter((d) => d >= bound.start && d <= bound.end);
    if (!inBound.length) return null;
    const openDate = inBound[0];
    const points = win === 'position'
      ? s.points.filter((p) => p.date >= openDate)
      : s.points;
    return { ...s, openDate, markerDates: inBound, points };
  }

  /** The chart shows the whole plotted set only when nothing is focused and
   *  at least one non-error contract remains — the one predicate behind both
   *  the series projection and the axis-label pick below. Loading contracts
   *  count toward the set so the pane layout doesn't flicker mid-fetch. */
  readonly showPlottedSet = computed(() =>
    this.store.chartFocusContractId() == null &&
    this.store.plottedList().some((c) => c.status !== 'error'),
  );

  /** Chart input — the plotted set, or the focused contract wrapped as a
   *  1-element array for the single-contract view (chip drill-down and any
   *  plain contract load set the store's focus flag). */
  readonly plottedChartSeries = computed<PlottedChartContract[]>(() => {
    if (this.showPlottedSet()) {
      const rendered = this.store.renderedSeries();
      // #1389 — the study-range bound hides out-of-bound series here, in
      // the display projection: the plotted set, chips, and loaded data
      // are untouched, so clearing the bound restores them unchanged.
      // Every pick is a separate position sharing the contract — see
      // boundVisible for the position-granular semantics. The bound does
      // not apply to the focused drill-down below.
      const bound = this.genStore.refine().aliveRange ?? null;
      const win = this.store.displayWindow();
      return this.store.plottedList()
        .filter((c) => c.status !== 'error')
        .map((c) => ({
          contractId: c.id,
          label: this.plottedLabel(c.parsed, c.id),
          // A spread record has no single strike — NaN lets the span
          // marker suppression land in FE-3 without a sentinel (#1891).
          strike: isSpreadMeta(c.parsed) ? NaN : c.parsed.strike,
          expiration: c.parsed.expiration,
          openDate: c.entry.openDate,
          markerDates: c.entry.markerDates ?? [],
          points: rendered[c.id] ?? [],
        }))
        .map((s) => this.boundVisible(s, bound, win))
        .filter((s): s is PlottedChartContract => s != null);
    }

    const data = this.store.contractData();
    if (!data) return [];
    const parsed = this.store.parsedOccId();
    // A focused contract keeps its plotted openDate so the span marker is
    // identical between set view and drill-down.
    const focusedId = this.store.chartFocusContractId();
    const focusedRecord = focusedId != null
      ? this.store.plottedContracts()[focusedId]
      : null;
    const openDate = focusedRecord?.entry.openDate ?? null;
    // The display-window clip applies here too — a focused contract with an
    // entry date clips the same way it does in the set.
    const raw = this.store.observations();
    const points = this.store.displayWindow() === 'position' && openDate
      ? raw.filter((p) => p.date >= openDate)
      : raw;
    // A focused spread carries its own meta — the OCC-derived parsed/data
    // fields don't apply (#1891).
    if (focusedRecord && isSpreadMeta(focusedRecord.parsed)) {
      const meta = focusedRecord.parsed;
      return [
        {
          contractId: meta.contractID,
          label: meta.label,
          strike: NaN,
          expiration: meta.expiration,
          openDate,
          markerDates: focusedRecord.entry.markerDates ?? [],
          points,
        },
      ];
    }
    // Stale focus on a spread payload can't describe a contract — nothing
    // to render (the meta arm above is the only spread path).
    if (!('contractID' in data)) return [];
    return [
      {
        contractId: parsed?.contractID ?? data.contractID,
        label: this.plottedLabel(parsed, data.contractID),
        strike: parsed?.strike ?? Number(data.strike),
        expiration: parsed?.expiration ?? data.expiration,
        openDate,
        // A focused contract keeps every pick day — the drill-down marker is
        // identical to the set view's (dots at each selection date).
        markerDates: focusedRecord?.entry.markerDates ?? [],
        points,
      },
    ];
  });

  /** Whether any displayed contract has an entry date — gates the
   *  Clip-to-entry button (the clip is a no-op without one). */
  readonly hasEntryDates = computed(() =>
    this.plottedChartSeries().some((c) => c.openDate != null),
  );

  /** Header-bar view model — a contract's own response fields, or the
   *  focused spread's meta (`{openDate} {templateId}` label + span
   *  endpoint; no strike/#1891). */
  readonly contractHeader = computed((): {
    id: string;
    type: 'call' | 'put' | 'spread';
    strike: string | null;
    expiration: string;
  } | null => {
    const data = this.store.contractData();
    if (!data) return null;
    const focused = this.store.chartFocusContractId();
    const record = focused != null ? this.store.plottedContracts()[focused] : null;
    if (record && isSpreadMeta(record.parsed)) {
      const meta = record.parsed;
      return { id: meta.label, type: 'spread', strike: null, expiration: meta.expiration };
    }
    if (!('contractID' in data)) return null;
    return { id: data.contractID, type: data.type, strike: data.strike, expiration: data.expiration };
  });

  /** Interpolated-OHLC disclosure text — deduped across the focused
   *  contract and every loaded plotted contract (the chart footnote must
   *  show whenever any rendered candle is a BSM model value). */
  readonly chartOhlcDisclaimer = computed(() => {
    const texts = new Set<string>();
    const single = this.store.contractData()?.ohlcDisclaimer;
    if (single) texts.add(single);
    for (const c of Object.values(this.store.plottedContracts())) {
      if (c.data?.ohlcDisclaimer) texts.add(c.data.ohlcDisclaimer);
    }
    return texts.size ? [...texts].join(' ') : null;
  });

  /** Category axis — rendered dates only; the chart unions in the marker
   *  endpoints itself. The set view uses the store's union across contracts
   *  extended by chartPadDays (the +Nd buttons pad the label domain — same
   *  mechanism padObservations uses for the single-contract axis), the
   *  single/focused view unions the loaded contract's already-padded dates
   *  with the underlying context window so a plotted contract's drill-down
   *  keeps the pick-day prefix. Bare loads have no window — no union. */
  readonly chartAxisLabels = computed<string[]>(() =>
    this.showPlottedSet()
      ? padDateLabels(this.store.allDates(), this.store.chartPadDays())
      : unionLabels(this.store.xLabels(), this.store.underlyingWindowDates()),
  );

  /** Chips strip — mirrors the chart: every plotted contract in set view, or
   *  just the focused contract while it owns the pane. A focused contract
   *  outside the set (catalog row / single-id load) synthesizes a chip from
   *  the loaded contractData so the strip never advertises contracts that
   *  aren't on screen — hover-dim only makes sense against displayed lines. */
  readonly chipContracts = computed<PlottedContract[]>(() => {
    const focused = this.store.chartFocusContractId();
    if (focused == null) return this.store.plottedList();
    const inSet = this.store.plottedContracts()[focused];
    if (inSet) return [inSet];
    const parsed = parseOccContractId(focused);
    if (!parsed) return [];
    const data = this.store.contractData();
    // contractData clears at load intent and only fills on success — its
    // presence marks the focused contract's own fetch as resolved.
    return [{ id: focused, entry: { contractId: focused, openDate: null }, parsed, status: data ? 'loaded' : 'loading', data, error: null }];
  });

  /** Chip swatch index — position in the DISPLAYED series input, which is
   *  what the chart's series palette indexes over. Indexes
   *  plottedChartSeries (not plottedList) so a study-range-bound-hidden
   *  contract can't shift every later chip's swatch off its line's color
   *  (#1389); a focused contract is always series 0 of its render. */
  readonly chipColorIndex = computed(() => {
    const map = new Map<string, number>();
    this.plottedChartSeries().forEach((s, i) => map.set(s.contractId, i));
    return map;
  });

  /** Chip swatch color — same palette entry as its chart series (errored
   *  contracts have no series and fall back to the first palette color). */
  chipColor(contract: PlottedContract): string {
    return plottedSeriesColor(this.chipColorIndex().get(contract.id) ?? 0);
  }

  /** The open date a chip displays — the shown position's open under a
   *  bound (earliest in-bound pick), falling back to the entry's earliest
   *  pick when the contract isn't displayed (#1389). */
  readonly displayedOpenDate = computed(() => {
    const map = new Map<string, string | null>();
    for (const s of this.plottedChartSeries()) map.set(s.contractId, s.openDate);
    return map;
  });

  chipOpenDate(contract: PlottedContract): string | null {
    return this.displayedOpenDate().get(contract.id) ?? contract.entry.openDate;
  }

  /** Highlight forwarded to the chart — null when the hovered id isn't
   *  in the displayed set. A bound-hidden (or otherwise unplotted) id
   *  would dim every visible line with nothing lit — the same failure
   *  the error-chip release guards against (#1389). The store keeps the
   *  hover: clearing the bound re-engages it on the returning line. Pins
   *  never reach this — they're chip-strip bookmarks (#1515). */
  readonly chartHighlight = computed(() => {
    const id = this.store.highlightedContractId();
    return id != null && this.chipColorIndex().has(id) ? id : null;
  });

  /** Non-error contracts hidden by the study-range bound — they keep a
   *  chip (still in the plotted set) but render dimmed so the strip
   *  doesn't advertise them as on-screen lines (#1389). */
  readonly boundHiddenIds = computed<Set<string>>(() => {
    const shown = new Set(this.plottedChartSeries().map((s) => s.contractId));
    const hidden = new Set<string>();
    for (const c of this.store.plottedList()) {
      if (c.status !== 'error' && !shown.has(c.id)) {
        hidden.add(c.id);
      }
    }
    return hidden;
  });

  /** Underlying chip swatch — same literal the builder paints the overlay. */
  readonly underlyingColor = UNDERLYING_COLOR;

  /** Chip text — readable strike/type/expiry, same rule as the series label. */
  chipLabel(contract: PlottedContract): string {
    return this.plottedLabel(contract.parsed, contract.id);
  }

  /** Chip hover emphasizes its line in the set view — visual only,
   *  no refetch, every plotted series stays on the chart. The highlight
   *  clears on container-level leave/focus-out — the gap between stacked
   *  chips is inside .plotted-chips, so sliding down the column never
   *  flashes the full set. Error chips have no line: entering one clears
   *  the hover. */
  onChipEnter(contract: PlottedContract): void {
    this.store.setHoveredContract(
      contract.status === 'error' ? null : contract.id,
    );
  }

  /** Pointer left the chip column entirely — gaps between chips never
   *  fire this, only a true exit. */
  onChipsMouseLeave(): void {
    this.store.setHoveredContract(null);
  }

  /** Focus moved — clear only when it lands outside the chip column
   *  (Tab between chips reports the next chip as relatedTarget). */
  onChipsFocusOut(event: FocusEvent): void {
    const host = event.currentTarget as HTMLElement;
    if (!host.contains(event.relatedTarget as Node | null)) {
      this.store.setHoveredContract(null);
    }
  }

  /** Chip click pins the chip as a bookmark — the push_pin icon marks
   *  the user's position while scrolling the column (never a chart
   *  highlight — #1515). Error chips can't pin: a bookmark on a dead
   *  chip could never be unpinned. */
  onChipClick(contract: PlottedContract): void {
    if (contract.status !== 'error') {
      this.store.togglePinnedContract(contract.id);
    }
  }

  onChipRemove(contract: PlottedContract): void {
    this.store.removePlotted(contract.id);
  }

  /** Clear all clears the whole set surface — chips, pin/hover/focus,
   *  loaded contract data, the send-skip notice, and the textarea. The
   *  store's own occIdInput is a shadow field: the visible textarea
   *  binds page.occIdInput and the notice lives on the load service, so
   *  only this handler can reach all three (#1579 UAT). */
  onClearPlotted(): void {
    this.store.clearPlotted();
    this.page.occIdInput = '';
    this.load.rejectedEntries.set([]);
  }
}
