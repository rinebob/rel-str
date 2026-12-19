/// <reference types="jest" />
/**
 * Store → chart projection tests for OptionChartComponent. The component is
 * instantiated but never rendered — the specs exercise plottedChartSeries and
 * chartAxisLabels (the wiring between OptionsContractViewerStore and
 * OptionsContractChartComponent) with the real store and mocked services.
 */
import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { DsDialogService } from '../../../../shared/ds/ds-dialog';
import { of, throwError, delay } from 'rxjs';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';

import { OptionChartComponent } from './option-chart.component';
import { OptionsContractViewerStore } from '../../stores/options-contract-viewer.store';
import { OptionGroupGeneratorStore } from '../../stores/option-group-generator.store';
import { ContractListService } from '../../services/contract-list.service';
import { OPTION_CHART_PAGE_PROVIDERS } from './option-chart-page.providers';
import { OptionsAnalysisRunsService } from '../../backtest/services/options-analysis-runs.service';
import { OptionsContractService } from '../../services/options-contract.service';
import { ContractAvailabilityService } from '../../services/contract-availability.service';
import { Functions } from '@angular/fire/functions';
import { LocalBarReadService } from '../../../../core/services/local-bar-read.service';
import { plottedSeriesColor } from '../../components/options-contract-chart/options-contract-chart-series.builder';
import type { PartnerHistoricalOptionsContractV2Response } from '../../../../core/models/partner.types';
import type { OhlcBar } from '../../../../core/models/market-data.types';
import { OptionsReplayRunsService } from '../../backtest/services/options-replay-runs.service';
import type { OptionsContractListUi } from '../../backtest/common/options-replay.types';
import type {
  ContractListRow,
  ContractListPositionRow,
  PickDocCoordinate,
} from '@options-replay/contracts';
import { OptionType } from '@options/common';
import type { PlottedContractEntry } from '@options-contract/contracts';
import { TradeSide } from '@common';

const QQQ_PUT = 'QQQ260619P00470000';
const QQQ_CALL = 'QQQ260619C00475000';

const bar = (d: string, c = 100): OhlcBar => ({ d, o: c, h: c, l: c, c, v: 0 });
const days = (start: string, n: number): OhlcBar[] =>
  Array.from({ length: n }, (_, i) =>
    bar(new Date(Date.parse(`${start}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10)),
  );

function contractResponse(
  contractID: string,
  dates: string[],
  strike = '470.00',
): PartnerHistoricalOptionsContractV2Response {
  return {
    ok: true,
    symbol: 'QQQ',
    contractID,
    expiration: '2026-06-19',
    type: 'put',
    strike,
    startDate: dates[0],
    endDate: dates[dates.length - 1],
    series: dates.map((date) => ({ date, mark: '1.23' })),
  };
}

function setup(getHistorical?: jest.Mock, dialogResult = true, bars: OhlcBar[] = [], replayLists: OptionsContractListUi[] = []): Setup {
  const optionsService = {
    getHistoricalOptionsContract$:
      getHistorical ?? jest.fn((_s: string, cid: string) => of(contractResponse(cid, ['2026-06-01', '2026-06-10']))),
    getContractIndex$: jest.fn(() => of({ expirations: [], strikes: [] })),
    getContractCatalogSummary$: jest.fn(() => of(null)),
  };
  const barService = { getDailyBarsForRange$: jest.fn(() => of(bars)) };
  const replayService = {
    watchRuns: jest.fn(() => of([])),
    watchContractList: jest.fn(() => of(replayLists[0] ?? null)),
  };
  const dialog = {
    open: jest.fn(() => ({ afterClosed: () => of(dialogResult) })),
    openDialogs: [] as unknown[],
  };

  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      // Page-scoped in the real component — the same provider list the
      // component registers, spread so the manual instantiation resolves
      // its store + unit injects.
      ...OPTION_CHART_PAGE_PROVIDERS,
      { provide: ContractListService, useValue: { getList$: jest.fn(() => of(null)), recentLists$: jest.fn(() => of([])) } },
      { provide: ActivatedRoute, useValue: { queryParamMap: of(convertToParamMap({})) } },
      { provide: Router, useValue: { navigate: jest.fn() } },
      { provide: ContractAvailabilityService, useValue: { queryContractAvailability$: jest.fn() } },
      { provide: OptionsContractService, useValue: optionsService },
      { provide: LocalBarReadService, useValue: barService },
      { provide: Functions, useValue: {} },
      { provide: DsDialogService, useValue: dialog },
      { provide: OptionsReplayRunsService, useValue: replayService },
      { provide: OptionsAnalysisRunsService, useValue: { getResultDoc$: jest.fn(() => of(null)) } },
    ],
  });

  const store = TestBed.inject(OptionsContractViewerStore);
  const genStore = TestBed.inject(OptionGroupGeneratorStore);
  // Instantiated outside a view — ngOnInit never runs; specs only read computeds.
  const component = TestBed.runInInjectionContext(() => new OptionChartComponent());
  return { store, component, dialog, barService, genStore };
}

interface Setup {
  store: InstanceType<typeof OptionsContractViewerStore>;
  component: OptionChartComponent;
  dialog: { open: jest.Mock };
  barService: { getDailyBarsForRange$: jest.Mock };
  genStore: InstanceType<typeof OptionGroupGeneratorStore>;
}

async function flush(): Promise<void> {
  await new Promise<void>((r) => setTimeout(r, 0));
}

describe('OptionChartComponent — chart projection', () => {
  it('returns no series when nothing is loaded', () => {
    const { component } = setup();
    expect(component.plottedChartSeries()).toEqual([]);
    expect(component.chartAxisLabels()).toEqual([]);
  });

  it('wraps a single loaded contract as a 1-element series with a readable label', async () => {
    const { store, component } = setup();
    store.loadContract(QQQ_PUT);
    await flush();

    const series = component.plottedChartSeries();
    expect(series).toHaveLength(1);
    expect(series[0].contractId).toBe(QQQ_PUT);
    expect(series[0].label).toBe('470P 2026-06-19');
    expect(series[0].strike).toBe(470);
    expect(series[0].expiration).toBe('2026-06-19');
    expect(series[0].openDate).toBeNull();
    expect(series[0].points.map((p) => p.date)).toEqual(['2026-06-01', '2026-06-10']);
  });

  it('single-contract axis carries the rendered dates — the chart unions marker endpoints itself', async () => {
    const { store, component } = setup();
    store.loadContract(QQQ_PUT);
    await flush();

    expect(component.chartAxisLabels()).toEqual(['2026-06-01', '2026-06-10']);
  });

  it('projects every non-error plotted contract with clip-filtered points', async () => {
    const getHistorical = jest.fn((_s: string, cid: string) =>
      of(contractResponse(cid, ['2026-06-01', '2026-06-10', '2026-06-15'])),
    );
    const { store, component } = setup(getHistorical);
    await store.loadPlotted([
      { contractId: QQQ_PUT, openDate: '2026-06-10' },
      { contractId: QQQ_CALL, openDate: null },
    ]);
    store.setDisplayWindow('position');

    const series = component.plottedChartSeries();
    expect(series.map((s) => s.contractId)).toEqual([QQQ_PUT, QQQ_CALL]);
    // Position window clips the dated contract; the bare one renders in full.
    expect(series[0].points.map((p) => p.date)).toEqual(['2026-06-10', '2026-06-15']);
    expect(series[1].points.map((p) => p.date)).toEqual(['2026-06-01', '2026-06-10', '2026-06-15']);
    expect(series[0].openDate).toBe('2026-06-10');
    expect(series[1].openDate).toBeNull();
    // Axis union = rendered dates + marker endpoints (open dates + expirations).
    expect(component.chartAxisLabels()).toEqual([
      '2026-06-01', '2026-06-10', '2026-06-15', '2026-06-19',
    ]);
  });

  it('keeps a loading contract in the series so pane gating does not flicker', async () => {
    const { store, component } = setup(jest.fn(() => of(contractResponse('x', []))));
    store.loadPlotted([
      { contractId: QQQ_PUT, openDate: null },
      { contractId: QQQ_CALL, openDate: null },
    ]);
    // Not flushed — both still 'loading'.
    expect(component.plottedChartSeries()).toHaveLength(2);
    expect(component.plottedChartSeries()[0].points).toEqual([]);
    await flush();
  });

  it('focusPlotted switches the projection to the focused single contract keeping its openDate', async () => {
    const { store, component } = setup();
    await store.loadPlotted([
      { contractId: QQQ_PUT, openDate: '2026-06-05' },
      { contractId: QQQ_CALL, openDate: null },
    ]);

    store.focusPlotted(QQQ_PUT);
    await flush();

    const series = component.plottedChartSeries();
    expect(series).toHaveLength(1);
    expect(series[0].contractId).toBe(QQQ_PUT);
    expect(series[0].openDate).toBe('2026-06-05');
    // Drill-down shows the full fetched series, not the clipped window.
    expect(series[0].points.map((p) => p.date)).toEqual(['2026-06-01', '2026-06-10']);
    // Focused view uses the contract's own axis — the chart unions the
    // marker endpoints (openDate + expiration) into it internally.
    expect(component.chartAxisLabels()).toEqual(['2026-06-01', '2026-06-10']);
  });

  it('passes every pick day through as markerDates for the span-marker vertices', async () => {
    const { store, component } = setup();
    await store.loadPlotted([
      { contractId: QQQ_PUT, openDate: '2026-06-01', markerDates: ['2026-06-01', '2026-06-05', '2026-06-10'] },
      { contractId: QQQ_CALL, openDate: null },
    ]);

    const series = component.plottedChartSeries();
    expect(series[0].markerDates).toEqual(['2026-06-01', '2026-06-05', '2026-06-10']);
    expect(series[1].markerDates).toEqual([]);
  });

  it('the focused contract keeps its pick days for the drill-down marker', async () => {
    const { store, component } = setup();
    await store.loadPlotted([
      { contractId: QQQ_PUT, openDate: '2026-06-01', markerDates: ['2026-06-01', '2026-06-05'] },
      { contractId: QQQ_CALL, openDate: null },
    ]);

    store.focusPlotted(QQQ_PUT);
    await flush();

    expect(component.plottedChartSeries()[0].markerDates).toEqual(['2026-06-01', '2026-06-05']);
  });

  it('the focused axis unions the underlying context window', async () => {
    const { store, component } = setup(undefined, true, days('2026-03-20', 90));
    store.loadUnderlyingBars('QQQ');
    await flush();
    await store.loadPlotted([
      { contractId: QQQ_PUT, openDate: '2026-06-05', markerDates: ['2026-06-05'] },
      { contractId: QQQ_CALL, openDate: null },
    ]);

    store.focusPlotted(QQQ_PUT);
    await flush();

    // 77 bar-sessions precede the 06-05 pick → the window opens 50 sessions
    // back at 04-16 and the axis runs to the last bar (06-17), unioning the
    // contract's own observations — the prefix survives drill-down.
    const labels = component.chartAxisLabels();
    expect(labels[0]).toBe('2026-04-16');
    expect(labels[labels.length - 1]).toBe('2026-06-17');
  });

  it('clearChartFocus returns the projection to the whole set', async () => {
    const { store, component } = setup();
    await store.loadPlotted([
      { contractId: QQQ_PUT, openDate: null },
      { contractId: QQQ_CALL, openDate: null },
    ]);

    store.focusPlotted(QQQ_PUT);
    await flush();
    expect(component.plottedChartSeries()).toHaveLength(1);

    store.clearChartFocus();
    expect(component.plottedChartSeries()).toHaveLength(2);
  });

  it('a plain contract load while a set is plotted takes over the chart', async () => {
    const { store, component } = setup();
    await store.loadPlotted([
      { contractId: QQQ_PUT, openDate: null },
      { contractId: QQQ_CALL, openDate: null },
    ]);
    expect(component.plottedChartSeries()).toHaveLength(2);

    store.loadContract('QQQ260717C00500000');
    await flush();

    const series = component.plottedChartSeries();
    expect(series).toHaveLength(1);
    expect(series[0].contractId).toBe('QQQ260717C00500000');
    // The set itself is untouched — clearing focus returns to it.
    store.clearChartFocus();
    expect(component.plottedChartSeries()).toHaveLength(2);
  });

  describe('pair-list input', () => {
    it('a single bare OCC input loads through the existing single-contract path', async () => {
      const { store, component } = setup();
      component.occIdInput = QQQ_PUT;
      component.onLoad();
      await flush();

      expect((store.contractData() as PartnerHistoricalOptionsContractV2Response | null)?.contractID).toBe(QQQ_PUT);
      expect(store.plottedContracts()).toEqual({});
      expect(component.rejectedEntries()).toEqual([]);
    });

    it('multi-line pair input loads the plotted set', async () => {
      const { store, component } = setup();
      component.occIdInput = `2026-06-10,${QQQ_PUT}\n${QQQ_CALL}`;
      component.onLoad();
      await flush();

      expect(store.plottedContracts()[QQQ_PUT]?.entry.openDate).toBe('2026-06-10');
      expect(store.plottedContracts()[QQQ_CALL]?.status).toBe('loaded');
      expect(component.showPlottedSet()).toBe(true);
    });

    it('rejected tokens surface in rejectedEntries; valid entries still load', async () => {
      const { store, component } = setup();
      component.occIdInput = `2026-06-10,${QQQ_PUT}\nbogus\n06/15/2026,${QQQ_CALL}`;
      component.onLoad();
      await flush();

      const rejected = component.rejectedEntries();
      expect(rejected).toHaveLength(2);
      expect(rejected.map((r) => r.reason)).toEqual(['invalid-contract', 'invalid-date']);
      expect(store.plottedContracts()[QQQ_PUT]?.status).toBe('loaded');
      expect(store.plottedContracts()[QQQ_CALL]).toBeUndefined();
    });

    it('all-rejected input makes no fetch calls', async () => {
      const getHistorical = jest.fn();
      const { store, component } = setup(getHistorical);
      component.occIdInput = 'garbage\nalso-garbage';
      component.onLoad();
      await flush();

      expect(getHistorical).not.toHaveBeenCalled();
      expect(store.plottedContracts()).toEqual({});
      expect(component.rejectedEntries()).toHaveLength(2);
    });

    it('rejectedEntries clears on the next load', async () => {
      const { component } = setup();
      component.occIdInput = 'bogus';
      component.onLoad();
      await flush();
      expect(component.rejectedEntries()).toHaveLength(1);

      component.occIdInput = QQQ_PUT;
      component.onLoad();
      await flush();
      expect(component.rejectedEntries()).toEqual([]);
    });

    it('a symbol swap drops the stale notice via the swap hook — every switch path clears it (#1423)', async () => {
      const { component } = setup();
      component.occIdInput = 'bogus';
      component.onLoad();
      await flush();
      expect(component.rejectedEntries()).toHaveLength(1);

      component.onSymbolChange('SPY');
      expect(component.rejectedEntries()).toEqual([]);
    });

    it('more than 50 entries confirms before loading', async () => {
      const { store, component, dialog } = setup(undefined, true);
      // Distinct strikes — dedupe would otherwise collapse the list to one.
      const ids = Array.from(
        { length: 51 },
        (_, i) => `QQQ260619P00${String(470 + i).padStart(5, '0')}0`,
      );
      component.occIdInput = ids.join('\n');
      await component.onLoad();
      await flush();

      expect(dialog.open).toHaveBeenCalledTimes(1);
      expect(Object.keys(store.plottedContracts())).toHaveLength(51);
    });

    it('declining the >50 warning skips the load', async () => {
      const getHistorical = jest.fn((_s: string, cid: string) => of(contractResponse(cid, ['2026-06-01'])));
      const { store, component, dialog } = setup(getHistorical, false);
      const ids = Array.from(
        { length: 51 },
        (_, i) => `QQQ260619P00${String(470 + i).padStart(5, '0')}0`,
      );
      component.occIdInput = ids.join('\n');
      await component.onLoad();
      await flush();

      expect(dialog.open).toHaveBeenCalledTimes(1);
      expect(store.plottedContracts()).toEqual({});
    });

    it('a pasted set after a single-contract load replaces the focused view', async () => {
      const { store, component } = setup();
      component.occIdInput = QQQ_PUT;
      await component.onLoad();
      await flush();
      // loadContract sets the focus flag — the set load must clear it or the
      // chart keeps showing the old contract under the new chips.
      expect(store.chartFocusContractId()).toBe(QQQ_PUT);

      component.occIdInput = `2026-06-10,${QQQ_PUT}\n${QQQ_CALL}`;
      await component.onLoad();
      await flush();

      expect(store.chartFocusContractId()).toBeNull();
      expect(component.showPlottedSet()).toBe(true);
      expect(component.plottedChartSeries().map((s) => s.contractId)).toEqual([QQQ_PUT, QQQ_CALL]);
    });
  });

  describe('plotted chips', () => {
    it('chip color matches the series palette index of its contract', async () => {
      const { store, component } = setup();
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: null },
        { contractId: QQQ_CALL, openDate: null },
      ]);

      const chips = component.chipContracts();
      expect(component.chipColor(chips[0])).toBe(plottedSeriesColor(0));
      expect(component.chipColor(chips[1])).toBe(plottedSeriesColor(1));
    });

    it('entering a chip highlights its line while keeping the whole set; leaving clears it', async () => {
      const { store, component } = setup();
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: null },
        { contractId: QQQ_CALL, openDate: null },
      ]);

      component.onChipEnter(component.chipContracts()[0]);
      expect(store.hoveredContractId()).toBe(QQQ_PUT);
      // Emphasis is visual only — every plotted contract stays rendered.
      expect(component.plottedChartSeries()).toHaveLength(2);

      // Clear fires on the column's mouseleave — the gap between stacked
      // chips is inside .plotted-chips, so only a true exit clears.
      component.onChipsMouseLeave();
      expect(store.hoveredContractId()).toBeNull();
    });

    it('sliding chip-to-chip keeps the highlight — no leave fires between chips', async () => {
      const { store, component } = setup();
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: null },
        { contractId: QQQ_CALL, openDate: null },
      ]);

      // Container-leave semantics: the pointer never exits .plotted-chips
      // while sliding, so the highlight moves straight to the next chip
      // with no repaint-to-full-set gap.
      component.onChipEnter(component.chipContracts()[0]);
      component.onChipEnter(component.chipContracts()[1]);
      expect(store.hoveredContractId()).toBe(QQQ_CALL);
    });

    it('focus leaving the chip column clears the hover; focus between chips does not', async () => {
      const { store, component } = setup();
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: null },
        { contractId: QQQ_CALL, openDate: null },
      ]);

      const host = document.createElement('div');
      const inner = document.createElement('button');
      host.appendChild(inner);

      component.onChipEnter(component.chipContracts()[0]);
      // Tab to the next chip — relatedTarget stays inside the column.
      component.onChipsFocusOut({ currentTarget: host, relatedTarget: inner } as unknown as FocusEvent);
      expect(store.hoveredContractId()).toBe(QQQ_PUT);

      // Focus lands outside the column — hover clears.
      component.onChipsFocusOut({ currentTarget: host, relatedTarget: document.body } as unknown as FocusEvent);
      expect(store.hoveredContractId()).toBeNull();
    });

    it('chip click pins a bookmark — the chart stays unlit', async () => {
      const { store, component } = setup();
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: null },
        { contractId: QQQ_CALL, openDate: null },
      ]);

      const put = component.chipContracts()[0];
      const call = component.chipContracts()[1];

      component.onChipClick(put);
      expect(store.pinnedContractId()).toBe(QQQ_PUT);
      // Pin is chip-local (bookmark for scrolling) — it must NOT light
      // the series or dim the others (#1515).
      expect(store.highlightedContractId()).toBeNull();
      expect(component.chartHighlight()).toBeNull();

      component.onChipsMouseLeave();
      expect(store.hoveredContractId()).toBeNull();
      expect(store.highlightedContractId()).toBeNull();

      // Clicking a different chip re-pins; clicking the pinned chip unpins.
      component.onChipClick(call);
      expect(store.pinnedContractId()).toBe(QQQ_CALL);
      component.onChipClick(call);
      expect(store.pinnedContractId()).toBeNull();
      expect(store.highlightedContractId()).toBeNull();
    });

    it('an error chip cannot be pinned — the bookmark could never be unpinned', async () => {
      const getHistorical = jest.fn((_s: string, cid: string) =>
        cid === QQQ_PUT
          ? throwError(() => new Error('no data'))
          : of(contractResponse(cid, ['2026-06-01', '2026-06-10'])),
      );
      const { store, component } = setup(getHistorical);
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: null },
        { contractId: QQQ_CALL, openDate: null },
      ]);

      const errChip = component.chipContracts().find((c) => c.status === 'error')!;
      component.onChipClick(errChip);
      expect(store.pinnedContractId()).toBeNull();
    });

    it('an error chip has no line to highlight', async () => {
      const getHistorical = jest.fn((_s: string, cid: string) =>
        cid === QQQ_PUT
          ? throwError(() => new Error('no data'))
          : of(contractResponse(cid, ['2026-06-01', '2026-06-10'])),
      );
      const { store, component } = setup(getHistorical);
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: null },
        { contractId: QQQ_CALL, openDate: null },
      ]);

      const errChip = component.chipContracts().find((c) => c.status === 'error')!;
      component.onChipEnter(errChip);
      expect(store.hoveredContractId()).toBeNull();
    });

    it('focused view mirrors the chart — only the focused contract gets a chip', async () => {
      const { store, component } = setup();
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: null },
        { contractId: QQQ_CALL, openDate: null },
      ]);
      store.focusPlotted(QQQ_CALL);
      await flush();

      const chips = component.chipContracts();
      expect(chips).toHaveLength(1);
      expect((chips[0].entry as PlottedContractEntry).contractId).toBe(QQQ_CALL);
      // A focused contract is series 0 of its single-series render — the
      // swatch indexes the displayed list, not the hidden set.
      expect(component.chipColor(chips[0])).toBe(plottedSeriesColor(0));
    });

    it('a focused contract outside the set synthesizes its chip from contractData', async () => {
      const { store, component } = setup();
      await store.loadPlotted([{ contractId: QQQ_PUT, openDate: null }]);
      store.loadContract(QQQ_CALL); // foreign focus — not a plotted member
      await flush();

      const chips = component.chipContracts();
      expect(chips).toHaveLength(1);
      expect((chips[0].entry as PlottedContractEntry).contractId).toBe(QQQ_CALL);
      expect(chips[0].status).toBe('loaded');
      expect((chips[0].data as PartnerHistoricalOptionsContractV2Response | null)?.contractID).toBe(QQQ_CALL);
      expect(component.chipColor(chips[0])).toBe(plottedSeriesColor(0));
    });

    it('clearing focus puts the set chips back', async () => {
      const { store, component } = setup();
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: null },
        { contractId: QQQ_CALL, openDate: null },
      ]);
      store.focusPlotted(QQQ_CALL);
      await flush();
      expect(component.chipContracts()).toHaveLength(1);

      store.clearChartFocus();
      expect(component.chipContracts()).toHaveLength(2);
    });

    it('the chip swaps to the incoming contract on load intent — not on data arrival', async () => {
      const FOREIGN = 'QQQ260619C00480000';
      const getHistorical = jest.fn((_s: string, cid: string) =>
        of(contractResponse(cid, ['2026-06-01', '2026-06-10'])).pipe(delay(0)),
      );
      const { store, component } = setup(getHistorical);
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: null },
        { contractId: QQQ_CALL, openDate: null },
      ]);

      store.loadContract(FOREIGN); // claims focus before data arrives
      const chips = component.chipContracts();
      expect(chips).toHaveLength(1);
      expect((chips[0].entry as PlottedContractEntry).contractId).toBe(FOREIGN);
      expect(chips[0].status).toBe('loading');

      await flush();
      expect(component.chipContracts()[0].status).toBe('loaded');
    });

    it('chip remove drops the contract from the set', async () => {
      const { store, component } = setup();
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: null },
        { contractId: QQQ_CALL, openDate: null },
      ]);

      component.onChipRemove(component.chipContracts()[0]);
      expect(store.plottedContracts()[QQQ_PUT]).toBeUndefined();
      expect(store.plottedContracts()[QQQ_CALL]).toBeTruthy();
    });
  });

  describe('study-range bound (#1389)', () => {
    const bound = { start: '2026-06-01', end: '2026-06-30' };

    it('hides a dated contract whose openDate falls outside the bound; keeps the in-bound one', async () => {
      const { store, component, genStore } = setup();
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: '2026-05-01' }, // before bound
        { contractId: QQQ_CALL, openDate: '2026-06-10' }, // inside
      ]);
      genStore.applyRange(bound);

      expect(component.plottedChartSeries().map((s) => s.contractId)).toEqual([QQQ_CALL]);
      // The plotted set itself is untouched — hide, not unload.
      expect(store.plottedContracts()[QQQ_PUT]).toBeTruthy();
      expect(component.chipContracts()).toHaveLength(2);
    });

    it('boundary openDates are inclusive', async () => {
      const { store, component, genStore } = setup();
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: '2026-06-01' },
        { contractId: QQQ_CALL, openDate: '2026-06-30' },
      ]);
      genStore.applyRange(bound);
      expect(component.plottedChartSeries()).toHaveLength(2);
    });

    it('a bare-id contract filters by its first rendered observation date', async () => {
      const getHistorical = jest.fn((_s: string, cid: string) =>
        of(
          contractResponse(
            cid,
            cid === QQQ_PUT ? ['2026-06-05', '2026-06-10'] : ['2026-07-05', '2026-07-10'],
          ),
        ),
      );
      const { store, component, genStore } = setup(getHistorical);
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: null },
        { contractId: QQQ_CALL, openDate: null },
      ]);
      genStore.applyRange(bound);

      // PUT's first obs 06-05 is in-bound; CALL's first obs 07-05 is out.
      expect(component.plottedChartSeries().map((s) => s.contractId)).toEqual([QQQ_PUT]);
    });

    it('a bare-id contract with no observations yet stays visible', async () => {
      const { store, component, genStore } = setup(jest.fn(() => of(contractResponse('x', []))));
      store.loadPlotted([{ contractId: QQQ_PUT, openDate: null }]); // still loading
      genStore.applyRange(bound);
      expect(component.plottedChartSeries()).toHaveLength(1);
      await flush();
    });

    it('clearing the bound restores the hidden series unchanged', async () => {
      const { store, component, genStore } = setup();
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: '2026-05-01' },
        { contractId: QQQ_CALL, openDate: '2026-06-10' },
      ]);
      genStore.applyRange(bound);
      expect(component.plottedChartSeries()).toHaveLength(1);

      genStore.applyRange(null);
      expect(component.plottedChartSeries().map((s) => s.contractId)).toEqual([QQQ_PUT, QQQ_CALL]);
      // Data carried through — no refetch happened.
      expect(component.plottedChartSeries()[0].points.length).toBeGreaterThan(0);
    });

    it('composes with clip-to-entry — the visible series still clips at openDate', async () => {
      const getHistorical = jest.fn((_s: string, cid: string) =>
        of(contractResponse(cid, ['2026-06-01', '2026-06-10', '2026-06-15'])),
      );
      const { store, component, genStore } = setup(getHistorical);
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: '2026-06-10' },
        { contractId: QQQ_CALL, openDate: '2026-05-01' }, // filtered out by the bound
      ]);
      store.setDisplayWindow('position');
      genStore.applyRange(bound);

      const series = component.plottedChartSeries();
      expect(series.map((s) => s.contractId)).toEqual([QQQ_PUT]);
      expect(series[0].points.map((p) => p.date)).toEqual(['2026-06-10', '2026-06-15']);
    });

    it('does not apply to the focused drill-down view', async () => {
      const { store, component, genStore } = setup();
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: '2026-05-01' },
        { contractId: QQQ_CALL, openDate: '2026-06-10' },
      ]);
      genStore.applyRange(bound);

      store.focusPlotted(QQQ_PUT);
      await flush();
      // Drilling into an out-of-bound contract still shows it.
      expect(component.plottedChartSeries().map((s) => s.contractId)).toEqual([QQQ_PUT]);
    });

    it('a bound-hidden contract cannot shift later chips off their line colors', async () => {
      const { store, component, genStore } = setup();
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: '2026-05-01' }, // hidden by the bound
        { contractId: QQQ_CALL, openDate: '2026-06-10' }, // series index 0 on the chart
      ]);
      genStore.applyRange(bound);

      // CALL is the chart's first (only) series → palette 0; its chip must
      // match, not palette 1 from its position in the unfiltered set.
      const callChip = component.chipContracts().find((c) => c.id === QQQ_CALL)!;
      expect(component.chipColor(callChip)).toBe(plottedSeriesColor(0));
    });

    it('hover on a bound-hidden chip never reaches the chart — a stranded id would dim every line', async () => {
      const { store, component, genStore } = setup();
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: '2026-05-01' }, // will be bound-hidden
        { contractId: QQQ_CALL, openDate: '2026-06-10' },
      ]);
      genStore.applyRange(bound);

      // Hover a hidden chip — the chart must see no highlight (the id
      // matches no series; passing it would dim every visible line).
      store.setHoveredContract(QQQ_PUT);
      expect(component.chartHighlight()).toBeNull();

      // A visible chip's hover still passes through.
      store.setHoveredContract(QQQ_CALL);
      expect(component.chartHighlight()).toBe(QQQ_CALL);
    });

    it('a pin survives bound cycles as a chip bookmark — the chart is never lit', async () => {
      const { store, component, genStore } = setup();
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: '2026-05-01' },
        { contractId: QQQ_CALL, openDate: '2026-06-10' },
      ]);
      store.togglePinnedContract(QQQ_PUT);
      // Pins never reach the chart — bound-hidden or not (#1515).
      expect(component.chartHighlight()).toBeNull();

      genStore.applyRange(bound);
      expect(component.chartHighlight()).toBeNull();

      genStore.applyRange(null);
      expect(component.chartHighlight()).toBeNull();
      // The bookmark itself is unaffected by the bound — it marks the
      // chip, not the line.
      expect(store.pinnedContractId()).toBe(QQQ_PUT);
    });

    it('boundHiddenIds marks only the hidden contracts and empties on clear', async () => {
      const { store, component, genStore } = setup();
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: '2026-05-01' },
        { contractId: QQQ_CALL, openDate: '2026-06-10' },
      ]);

      expect(component.boundHiddenIds().size).toBe(0);
      genStore.applyRange(bound);
      expect([...component.boundHiddenIds()]).toEqual([QQQ_PUT]);
      genStore.applyRange(null);
      expect(component.boundHiddenIds().size).toBe(0);
    });

    it('a bound that hides every contract leaves an empty series input — the set itself is intact', async () => {
      const { store, component, genStore } = setup();
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: '2026-05-01' },
        { contractId: QQQ_CALL, openDate: '2026-05-10' },
      ]);
      genStore.applyRange(bound);

      expect(component.plottedChartSeries()).toEqual([]);
      expect(store.plottedList()).toHaveLength(2);
      expect(component.boundHiddenIds().size).toBe(2);
    });

    it('any pick inside the bound keeps the contract — picks are positions sharing a contract; only the in-bound one shows', async () => {
      const { store, component, genStore } = setup();
      await store.loadPlotted([
        // Opened 05-01 AND 06-10 — two positions on one contract.
        { contractId: QQQ_PUT, openDate: '2026-05-01', markerDates: ['2026-05-01', '2026-06-10'] },
      ]);
      genStore.applyRange(bound);

      const series = component.plottedChartSeries();
      expect(series.map((s) => s.contractId)).toEqual([QQQ_PUT]);
      // Only the in-bound position shows: the projected open date is its
      // pick and only its pick renders a marker — the 05-01 position is
      // not drawn.
      expect(series[0].openDate).toBe('2026-06-10');
      expect(series[0].markerDates).toEqual(['2026-06-10']);

      // The chip shows the SHOWN position's open, not the entry's
      // earliest pick — a 05-01 chip date would contradict the rendered
      // 06-10 marker.
      const chip = component.chipContracts().find((c) => c.id === QQQ_PUT)!;
      expect(component.chipOpenDate(chip)).toBe('2026-06-10');
    });

    it('a contract whose picks all opened outside the bound hides', async () => {
      const { store, component, genStore } = setup();
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: '2026-05-01', markerDates: ['2026-05-01', '2026-05-10'] },
      ]);
      genStore.applyRange(bound);

      expect(component.plottedChartSeries()).toEqual([]);
      expect([...component.boundHiddenIds()]).toEqual([QQQ_PUT]);
    });

    it('position mode clips at the in-bound pick — the out-of-bound position does not render', async () => {
      const getHistorical = jest.fn((_s: string, cid: string) =>
        of(contractResponse(cid, ['2026-05-01', '2026-06-05', '2026-06-10', '2026-06-20'])),
      );
      const { store, component, genStore } = setup(getHistorical);
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: '2026-05-01', markerDates: ['2026-05-01', '2026-06-10'] },
      ]);
      store.setDisplayWindow('position');
      genStore.applyRange(bound);

      // The upstream clip already cut at the earliest pick (05-01); the
      // bound moves the shown position's entry to 06-10 — its clip starts
      // there, so the 05-01 position's span does not render.
      expect(component.plottedChartSeries()[0].points.map((p) => p.date)).toEqual(['2026-06-10', '2026-06-20']);
    });

    it('the axis keeps the full plotted-set domain under a bound — bar trimming is follow-up work', async () => {
      const { store, component, genStore } = setup();
      await store.loadPlotted([
        { contractId: QQQ_PUT, openDate: '2026-05-01' },
        { contractId: QQQ_CALL, openDate: '2026-06-10' },
      ]);
      const before = component.chartAxisLabels();
      genStore.applyRange(bound);
      // Deliberate (review Q1): hidden contracts keep their axis dates —
      // the underlying-bar add/remove work lands next.
      expect(component.chartAxisLabels()).toEqual(before);
    });
  });
});

describe('OptionChartComponent — selection replay dropdown', () => {
  const REPLAY_COORDINATE: PickDocCoordinate = {
    type: OptionType.PUT,
    targetDelta: -0.2,
    expiry: { mode: 'nearestDte', dte: 18 },
  };

  /** 1-option-leg position row — what every v1 pick narrows to (#1890). */
  const pickRow = (entryDate: string, contractId: string): ContractListPositionRow => ({
    kind: 'position',
    entryDate,
    legs: [
      {
        kind: 'option',
        side: TradeSide.SHORT,
        coordinate: REPLAY_COORDINATE,
        contractId,
        expiration: '2026-06-19',
        dte: 18,
        strike: 470,
        delta: -0.2,
        iv: 0.25,
        mark: 1.5,
        bid: 1.4,
        ask: 1.6,
        volume: 10,
        openInterest: 100,
        underlyingClose: 500,
      },
    ],
    repeatsPrevious: false,
  });

  // Under single-symbol runs (#1430) listId IS the runId and the id ends
  // with `_{SYMBOL}` — fixtures model the real keying.
  const listFor = (symbol: string, rows: ContractListRow[]): OptionsContractListUi => ({
    listId: `run1_${symbol}`,
    runId: `run1_${symbol}`,
    symbol,
    templateId: 'csp-45-20',
    status: 'success',
    rows,
    legMetas: [
      {
        coordinate: REPLAY_COORDINATE,
        gridVersion: 1,
        pickCount: rows.filter((r) => r.kind === 'position').length,
        missCount: rows.filter((r) => r.kind === 'no-selection').length,
        firstDate: rows[0]?.entryDate ?? '',
        lastDate: rows[rows.length - 1]?.entryDate ?? '',
      },
    ],
  });

  const WEDNESDAYS = [
    '2026-06-03', '2026-06-10', '2026-06-17', '2026-06-24',
    '2026-07-01', '2026-07-08', '2026-07-15', '2026-07-22',
    '2026-07-29', '2026-08-05', '2026-08-12', '2026-08-19',
  ];

  it('plots the first 10 Wednesday pick rows on replay selection', async () => {
    const rows: ContractListRow[] = [
      pickRow('2026-06-01', 'QQQ260619P00470000'), // Monday — excluded
      pickRow('2026-06-02', 'QQQ260619P00470000'), // Tuesday — excluded
      ...WEDNESDAYS.map((d, i) => pickRow(d, `QQQ260619P00${470 + i}000`)),
      {
        kind: 'no-selection',
        entryDate: '2026-08-26',
        reason: 'miss',
        legMisses: [{ legIndex: 0, coordinate: REPLAY_COORDINATE, reason: 'miss' }],
      },
    ];
    const { store, component } = setup(undefined, true, [], [listFor('QQQ', rows)]);

    await component.onReplaySelected('run1_QQQ');

    const plotted = store.plottedList();
    expect(plotted).toHaveLength(10);
    expect(plotted.map((p) => p.entry.openDate)).toEqual(WEDNESDAYS.slice(0, 10));
    expect(plotted.every((p) => p.entry.markerDates?.length === 1)).toBe(true);
    expect(component.replayError()).toBeNull();
  });

  it('switches the page symbol to the run\'s symbol and plots (#1430)', async () => {
    const rows = WEDNESDAYS.slice(0, 2).map((d, i) => pickRow(d, `SPY260619P00${580 + i}000`));
    const { store, component } = setup(undefined, true, [], [listFor('SPY', rows)]);
    expect(component.symbol()).toBe('QQQ'); // fixture default
    await component.onReplaySelected('run1_SPY');
    expect(component.symbol()).toBe('SPY');
    expect(component.replayError()).toBeNull();
    expect(store.plottedList()).toHaveLength(2);
  });

  it('errors when the run has no successful list', async () => {
    const { store, component } = setup(undefined, true, [], [
      { ...listFor('SPY', []), status: 'failed' },
    ]);
    await component.onReplaySelected('run1_SPY');
    expect(component.replayError()).toContain('successful');
    expect(component.symbol()).toBe('QQQ'); // never switched
    expect(store.plottedList()).toHaveLength(0);
  });

  it('errors when the list has no Wednesday picks', async () => {
    const rows = [pickRow('2026-06-01', 'QQQ260619P00470000')]; // Monday only
    const { store, component } = setup(undefined, true, [], [listFor('QQQ', rows)]);
    await component.onReplaySelected('run1_QQQ');
    expect(component.replayError()).toContain('Wednesday');
    expect(store.plottedList()).toHaveLength(0);
  });

  it('a cross-symbol run that errors does NOT switch the page symbol (#1430 R3)', async () => {
    // SPY list with only non-Wednesday picks — the page must stay on QQQ:
    // the symbol switch happens only after every bail path passes.
    const rows = [pickRow('2026-06-01', 'SPY260619P00580000')]; // Monday only
    const { store, component } = setup(undefined, true, [], [listFor('SPY', rows)]);
    await component.onReplaySelected('run1_SPY');
    expect(component.replayError()).toContain('Wednesday');
    expect(component.symbol()).toBe('QQQ');
    expect(store.plottedList()).toHaveLength(0);
  });
});
