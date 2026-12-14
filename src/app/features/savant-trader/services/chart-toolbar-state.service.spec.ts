/**
 * ChartToolbarStateService specs (#1232/#1255).
 *
 * The service owns the chart-toolbar view state hoisted out of
 * SignalDetailComponent so the page-level merged toolbar (chart-view) and the
 * detail component share one source. These specs pin the semantics the
 * refactor must preserve: defaults, interval coupling, indicator-selection
 * scope rules, and atomic selection writes.
 */
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';

import { ChartToolbarStateService } from './chart-toolbar-state.service';
import { UiStateService, ChartLayout } from '../../../core/services/ui-state.service';
import { BarsInterval } from '../../../core/models/partner.types';
import { ChartIntervalKey, StIndicator } from '../../shared/components/flex-chart/flex-chart.types';
import { ST_SIGNAL_DOTS_INDICATOR } from '../../shared/components/flex-chart/indicators/st-signal-dots.indicator';
import { ST_TRIGGER_BANDS_INDICATOR } from '../../shared/components/flex-chart/indicators/st-trigger-bands.indicator';

describe('ChartToolbarStateService', () => {
  let service: ChartToolbarStateService;
  const mockUiState = {
    chartLayout: signal(ChartLayout.TRIPLE),
  };

  beforeEach(() => {
    mockUiState.chartLayout.set(ChartLayout.TRIPLE);
    TestBed.configureTestingModule({
      providers: [
        ChartToolbarStateService,
        { provide: UiStateService, useValue: mockUiState },
      ],
    });
    service = TestBed.inject(ChartToolbarStateService);
  });

  describe('defaults', () => {
    it('starts on daily interval, per-chart bar-count defaults, log scale, zoom hidden', () => {
      expect(service.selectedInterval()).toBe(BarsInterval.DAILY);
      expect(service.rangesByInterval()).toEqual({
        [ChartIntervalKey.DAILY]: '50',
        [ChartIntervalKey.WEEKLY]: '50',
        [ChartIntervalKey.MONTHLY]: '50',
        [ChartIntervalKey.TWO_DAY]: '50',
      });
      expect(service.activeRange()).toBe('50');
      expect(service.activeChartInterval()).toBe(BarsInterval.DAILY);
      expect(service.showZoomToolbar()).toBe(false);
      expect(service.logScale()).toBe(true);
    });

    it('seeds every interval with its default selection minus opt-in indicators', () => {
      const sel = service.selectedIdsByInterval();
      // Trigger Bands are opt-in — never on by default.
      expect(sel[ChartIntervalKey.DAILY].has(ST_TRIGGER_BANDS_INDICATOR.id)).toBe(false);
      expect(sel[ChartIntervalKey.WEEKLY].has(ST_TRIGGER_BANDS_INDICATOR.id)).toBe(false);
      // A standard indicator IS on by default.
      expect(sel[ChartIntervalKey.DAILY].has(StIndicator.TREND_BANDS)).toBe(true);
      expect(sel[ChartIntervalKey.MONTHLY].has(StIndicator.ZONE)).toBe(true);
    });
  });

  describe('page scope', () => {
    it('a fresh page-scoped instance resets prefs — nothing leaks across visits', () => {
      service.setInterval(BarsInterval.WEEKLY);
      service.setRange('5y');
      service.toggleLogScale();
      service.applyIndicatorToggle([ST_SIGNAL_DOTS_INDICATOR.id]);

      const fresh = TestBed.inject(ChartToolbarStateService, null, { optional: true });
      expect(fresh).toBe(service); // same injector → same instance
      // Simulate a new page visit: a new injector produces default state.
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          ChartToolbarStateService,
          { provide: UiStateService, useValue: mockUiState },
        ],
      });
      const revisit = TestBed.inject(ChartToolbarStateService);
      expect(revisit.selectedInterval()).toBe(BarsInterval.DAILY);
      expect(revisit.activeRange()).toBe('50');
      expect(revisit.logScale()).toBe(true);
      expect(revisit.selectedIdsByInterval()[ChartIntervalKey.DAILY].has(ST_SIGNAL_DOTS_INDICATOR.id)).toBe(true);
    });
  });

  describe('setInterval', () => {
    it('updates both selectedInterval (single-mode data) and activeChartInterval (badge)', () => {
      service.setInterval(BarsInterval.WEEKLY);
      expect(service.selectedInterval()).toBe(BarsInterval.WEEKLY);
      expect(service.activeChartInterval()).toBe(BarsInterval.WEEKLY);
    });

    it('#1826 — TWO_DAY flows through: both signals take the client-folded key', () => {
      service.setInterval('TWO_DAY');
      expect(service.selectedInterval()).toBe('TWO_DAY');
      expect(service.activeChartInterval()).toBe('TWO_DAY');
    });
  });

  describe('TWO_DAY (#1826)', () => {
    it('single mode: scope is [TWO_DAY] and range writes land in the TWO_DAY slot', () => {
      mockUiState.chartLayout.set(ChartLayout.SINGLE);
      service.setInterval('TWO_DAY');
      service.setRange('100');
      expect(service.indicatorScope()).toEqual([ChartIntervalKey.TWO_DAY]);
      expect(service.rangesByInterval()[ChartIntervalKey.TWO_DAY]).toBe('100');
      expect(service.activeRange()).toBe('100');
    });

    it('menu offers only the base 4 on 2D — dots/HTF/opt-ins wait for #1827', () => {
      mockUiState.chartLayout.set(ChartLayout.SINGLE);
      service.setInterval('TWO_DAY');
      const ids = service.activeChartIndicatorOptions().map((o) => o.id);
      expect(ids).toEqual([
        StIndicator.TREND_BANDS, StIndicator.TREND_STRENGTH, StIndicator.ZONE, StIndicator.ZONE_V2,
      ]);
      expect(ids).not.toContain(ST_SIGNAL_DOTS_INDICATOR.id);
    });

    it('an indicator toggled on 2D stays off the other intervals', () => {
      mockUiState.chartLayout.set(ChartLayout.SINGLE);
      service.setInterval('TWO_DAY');
      service.applyIndicatorToggle([StIndicator.ZONE]);
      const sel = service.selectedIdsByInterval();
      expect(sel[ChartIntervalKey.TWO_DAY].has(StIndicator.ZONE)).toBe(false);
      expect(sel[ChartIntervalKey.DAILY].has(StIndicator.ZONE)).toBe(true);
    });

    it('clicking 2D in TRIPLE switches to SINGLE — 2D has no triple cell (#1826)', () => {
      mockUiState.chartLayout.set(ChartLayout.TRIPLE);
      service.setInterval('TWO_DAY');
      expect(mockUiState.chartLayout()).toBe(ChartLayout.SINGLE);
      expect(service.activeChartInterval()).toBe('TWO_DAY');
    });

    it('clicking a cell-mapped interval in TRIPLE keeps TRIPLE — pills act as cell selects', () => {
      mockUiState.chartLayout.set(ChartLayout.TRIPLE);
      service.setInterval(BarsInterval.WEEKLY);
      expect(mockUiState.chartLayout()).toBe(ChartLayout.TRIPLE);
    });

    it('clicking 2D while already SINGLE stays SINGLE — no accidental flip', () => {
      mockUiState.chartLayout.set(ChartLayout.SINGLE);
      service.setInterval('TWO_DAY');
      expect(mockUiState.chartLayout()).toBe(ChartLayout.SINGLE);
    });
  });

  describe('setActiveChart', () => {
    it('moves the badge without touching selectedInterval', () => {
      service.setActiveChart(BarsInterval.MONTHLY);
      expect(service.activeChartInterval()).toBe(BarsInterval.MONTHLY);
      expect(service.selectedInterval()).toBe(BarsInterval.DAILY);
    });
  });

  describe('activeInterval — the pill/badge display key (#1826 QA)', () => {
    it('triple mode: a cell click moves the interval the pills highlight', () => {
      mockUiState.chartLayout.set(ChartLayout.TRIPLE);
      service.setActiveChart(BarsInterval.WEEKLY);
      expect(service.activeInterval()).toBe(BarsInterval.WEEKLY);
      service.setActiveChart(BarsInterval.MONTHLY);
      expect(service.activeInterval()).toBe(BarsInterval.MONTHLY);
    });

    it('single mode: the pills follow the rendered chart even after a diverged cell click', () => {
      // Cell-click M in triple (selectedInterval stays DAILY), toggle to
      // single — the D chart renders, so the D pill must be the active one.
      mockUiState.chartLayout.set(ChartLayout.TRIPLE);
      service.setActiveChart(BarsInterval.MONTHLY);
      mockUiState.chartLayout.set(ChartLayout.SINGLE);
      expect(service.activeInterval()).toBe(BarsInterval.DAILY);
      // ...and the menu scopes to the rendered chart too, not the stale cell.
      expect(service.indicatorScope()).toEqual([ChartIntervalKey.DAILY]);
    });

    it('triple→single→triple keeps single-mode memory intact', () => {
      service.setInterval(BarsInterval.WEEKLY); // W becomes the single-mode pick
      mockUiState.chartLayout.set(ChartLayout.TRIPLE);
      service.setActiveChart(BarsInterval.MONTHLY);
      mockUiState.chartLayout.set(ChartLayout.SINGLE);
      expect(service.activeInterval()).toBe(BarsInterval.WEEKLY);
    });
  });

  describe('toggles', () => {
    it('toggleLogScale flips the price-axis mode', () => {
      service.toggleLogScale();
      expect(service.logScale()).toBe(false);
      service.toggleLogScale();
      expect(service.logScale()).toBe(true);
    });

    it('toggleZoomToolbar flips zoom visibility', () => {
      service.toggleZoomToolbar();
      expect(service.showZoomToolbar()).toBe(true);
    });

    it('setRange writes only the active chart’s slot', () => {
      service.setRange('5y');
      expect(service.rangesByInterval()[ChartIntervalKey.DAILY]).toBe('5y');
      expect(service.rangesByInterval()[ChartIntervalKey.WEEKLY]).toBe('50');
      expect(service.rangesByInterval()[ChartIntervalKey.MONTHLY]).toBe('50');
      expect(service.activeRange()).toBe('5y');
    });
  });

  describe('per-chart range', () => {
    it('single mode: setInterval moves the active chart; setRange writes that slot', () => {
      mockUiState.chartLayout.set(ChartLayout.SINGLE);
      service.setInterval(BarsInterval.WEEKLY);
      service.setRange('25');
      expect(service.rangesByInterval()[ChartIntervalKey.WEEKLY]).toBe('25');
      expect(service.rangesByInterval()[ChartIntervalKey.DAILY]).toBe('50');
      expect(service.activeRange()).toBe('25');
    });

    it('single mode targets selectedInterval even after a triple-mode cell click', () => {
      // A cell click in triple moves activeChartInterval without touching
      // selectedInterval; toggling to single renders selectedInterval —
      // the pills must follow the rendered chart, not the stale cell.
      // Monthly gets a non-default range so the read can't pass on coincidence.
      service.setActiveChart(BarsInterval.MONTHLY);
      service.setRange('1y');
      mockUiState.chartLayout.set(ChartLayout.SINGLE);
      expect(service.activeRange()).toBe('50'); // daily's slot, not monthly's '1y'
      service.setRange('25');
      expect(service.rangesByInterval()[ChartIntervalKey.DAILY]).toBe('25');
      expect(service.rangesByInterval()[ChartIntervalKey.MONTHLY]).toBe('1y');
    });

    it('triple mode: setActiveChart retargets setRange and activeRange', () => {
      service.setActiveChart(BarsInterval.MONTHLY);
      service.setRange('1y');
      expect(service.rangesByInterval()[ChartIntervalKey.MONTHLY]).toBe('1y');
      expect(service.rangesByInterval()[ChartIntervalKey.DAILY]).toBe('50');
      expect(service.activeRange()).toBe('1y');

      // Highlight follows the active chart back to its own selection.
      service.setActiveChart(BarsInterval.DAILY);
      expect(service.activeRange()).toBe('50');
    });

    it('each chart keeps its selection independently', () => {
      service.setActiveChart(BarsInterval.DAILY);
      service.setRange('25'); // non-default — '50' would be a coincidence-proof write
      service.setActiveChart(BarsInterval.WEEKLY);
      service.setRange('6m');
      service.setActiveChart(BarsInterval.MONTHLY);
      service.setRange('all');

      const map = service.rangesByInterval();
      expect(map[ChartIntervalKey.DAILY]).toBe('25');
      expect(map[ChartIntervalKey.WEEKLY]).toBe('6m');
      expect(map[ChartIntervalKey.MONTHLY]).toBe('all');
      expect(service.activeRange()).toBe('all');
    });
  });

  describe('indicatorScope', () => {
    it('is all three intervals in triple layout', () => {
      expect(service.indicatorScope()).toEqual([
        ChartIntervalKey.DAILY,
        ChartIntervalKey.WEEKLY,
        ChartIntervalKey.MONTHLY,
      ]);
    });

    it('is only the active interval in single layout', () => {
      mockUiState.chartLayout.set(ChartLayout.SINGLE);
      service.setInterval(BarsInterval.WEEKLY);
      expect(service.indicatorScope()).toEqual([ChartIntervalKey.WEEKLY]);
    });
  });

  describe('applyIndicatorToggle', () => {
    it('toggles an id on every in-scope interval that supports it (triple)', () => {
      // Signal dots are supported on D+W, not monthly — triple scope covers all.
      service.applyIndicatorToggle([ST_SIGNAL_DOTS_INDICATOR.id]);
      const sel = service.selectedIdsByInterval();
      expect(sel[ChartIntervalKey.DAILY].has(ST_SIGNAL_DOTS_INDICATOR.id)).toBe(false);
      expect(sel[ChartIntervalKey.WEEKLY].has(ST_SIGNAL_DOTS_INDICATOR.id)).toBe(false);
      expect(sel[ChartIntervalKey.MONTHLY].has(ST_SIGNAL_DOTS_INDICATOR.id)).toBe(false);
    });

    it('does not touch intervals outside the scope (single layout)', () => {
      mockUiState.chartLayout.set(ChartLayout.SINGLE);
      service.setInterval(BarsInterval.DAILY);
      service.applyIndicatorToggle([StIndicator.ZONE]);
      const sel = service.selectedIdsByInterval();
      expect(sel[ChartIntervalKey.DAILY].has(StIndicator.ZONE)).toBe(false);
      // Weekly/monthly untouched — still on (default selection).
      expect(sel[ChartIntervalKey.WEEKLY].has(StIndicator.ZONE)).toBe(true);
      expect(sel[ChartIntervalKey.MONTHLY].has(StIndicator.ZONE)).toBe(true);
    });

    it('ignores ids no in-scope interval supports — a no-op write', () => {
      const before = service.selectedIdsByInterval();
      service.applyIndicatorToggle(['not-a-real-indicator']);
      const after = service.selectedIdsByInterval();
      // Every interval's Set is untouched — the unknown id matched nothing.
      for (const key of Object.values(ChartIntervalKey)) {
        expect(after[key]).toBe(before[key]);
      }
    });

    it('applies a multi-id batch in one update', () => {
      service.applyIndicatorToggle([StIndicator.ZONE, StIndicator.TREND_BANDS]);
      const sel = service.selectedIdsByInterval();
      expect(sel[ChartIntervalKey.DAILY].has(StIndicator.ZONE)).toBe(false);
      expect(sel[ChartIntervalKey.WEEKLY].has(StIndicator.ZONE)).toBe(false);
      expect(sel[ChartIntervalKey.MONTHLY].has(StIndicator.ZONE)).toBe(false);
      expect(sel[ChartIntervalKey.DAILY].has(StIndicator.TREND_BANDS)).toBe(false);
    });

    it('toggles back on with a second call', () => {
      service.applyIndicatorToggle([StIndicator.ZONE]);
      service.applyIndicatorToggle([StIndicator.ZONE]);
      expect(service.selectedIdsByInterval()[ChartIntervalKey.DAILY].has(StIndicator.ZONE)).toBe(true);
    });
  });

  describe('activeSelectedIndicatorIds', () => {
    it('reports an id checked only when on in ALL in-scope intervals that support it', () => {
      // Turn ZONE off on daily only by narrowing scope first.
      mockUiState.chartLayout.set(ChartLayout.SINGLE);
      service.setInterval(BarsInterval.DAILY);
      service.applyIndicatorToggle([StIndicator.ZONE]);
      mockUiState.chartLayout.set(ChartLayout.TRIPLE);

      // ZONE is off on daily → not checked in the triple-scope menu.
      expect(service.activeSelectedIndicatorIds().has(StIndicator.ZONE)).toBe(false);
    });

    it('excludes ids unsupported by every in-scope interval', () => {
      // Monthly-only scope can't surface signal dots (not in monthly's list).
      mockUiState.chartLayout.set(ChartLayout.SINGLE);
      service.setInterval(BarsInterval.MONTHLY);
      expect(service.activeSelectedIndicatorIds().has(ST_SIGNAL_DOTS_INDICATOR.id)).toBe(false);
    });
  });
});
