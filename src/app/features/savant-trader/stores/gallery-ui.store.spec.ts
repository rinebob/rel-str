/**
 * GalleryUiStore unit tests (#754/#783) — page-local filter/group state.
 */
import { TestBed } from '@angular/core/testing';
import { GalleryUiStore } from './gallery-ui.store';
import { DERIVED_ANY, GroupDimension, SignalDirection, SignalTimeframe } from '../common/constants';

describe('GalleryUiStore', () => {
  let store: InstanceType<typeof GalleryUiStore>;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    store = TestBed.inject(GalleryUiStore);
  });

  it('defaults to daily longs on PRIMARY, ungrouped flat grid (#762)', () => {
    expect(store.timeframe()).toBe(SignalTimeframe.DAILY);
    expect(store.direction()).toBe(SignalDirection.LONG);
    expect(store.listFilter()).toBe('PRIMARY');
    expect(store.groupDimension()).toBe(GroupDimension.NONE);
    expect(store.chartTimeframe()).toBe(SignalTimeframe.DAILY);
    expect(store.lookbackDays()).toBe(1); // #2006 — current day is the working view; lookback is retrospection (#2054 UAT)
    expect(store.expandedGroups()).toEqual({});
  });

  it('setters update individual filter parts', () => {
    store.setTimeframe(SignalTimeframe.WEEKLY);
    store.setDirection(SignalDirection.SHORT);
    store.setListFilter('MONITOR');

    expect(store.timeframe()).toBe(SignalTimeframe.WEEKLY);
    expect(store.direction()).toBe(SignalDirection.SHORT);
    expect(store.listFilter()).toBe('MONITOR');
  });

  it('resetForPage restores page-entry defaults', () => {
    store.setTimeframe(SignalTimeframe.ALL);
    store.setListFilter('ALL');
    store.setDirection(SignalDirection.ALL);
    store.setGroupDimension(GroupDimension.MARKET_CAP_TIER);
    store.resetForPage();

    expect(store.timeframe()).toBe(SignalTimeframe.DAILY);
    expect(store.direction()).toBe(SignalDirection.LONG);
    expect(store.listFilter()).toBe('PRIMARY');
    expect(store.groupDimension()).toBe(GroupDimension.NONE);
  });

  // #783 — grouped expando layout state
  it('setGroupDimension switches the grouping dimension', () => {
    store.setGroupDimension(GroupDimension.MARKET_CAP_TIER);
    expect(store.groupDimension()).toBe(GroupDimension.MARKET_CAP_TIER);
    store.setGroupDimension(GroupDimension.NONE); // flat mode (#820)
    expect(store.groupDimension()).toBe(GroupDimension.NONE);
  });

  it('setGroupExpanded records per-group expansion', () => {
    store.setGroupExpanded('sector:Tech', false);
    store.setGroupExpanded('sector:Energy', true);
    expect(store.expandedGroups()).toEqual({ 'sector:Tech': false, 'sector:Energy': true });
  });

  it('setAllGroupsExpanded collapses or expands every group at once', () => {
    store.setAllGroupsExpanded(['sector:Tech', 'sector:Energy'], false);
    expect(store.expandedGroups()).toEqual({ 'sector:Tech': false, 'sector:Energy': false });
    store.setAllGroupsExpanded(['sector:Tech'], true);
    expect(store.expandedGroups()['sector:Tech']).toBe(true);
  });

  it('resetForPage clears expansion overrides', () => {
    store.setGroupDimension(GroupDimension.MARKET_CAP_TIER);
    store.setGroupExpanded('sector:Tech', false);
    store.resetForPage();
    expect(store.groupDimension()).toBe(GroupDimension.NONE);
    expect(store.expandedGroups()).toEqual({});
  });

  // #819 — chart interval state (decoupled from the signal filter)

  it('setChartTimeframe switches the chart interval and bumps the reset tick', () => {
    expect(store.chartTimeframe()).toBe(SignalTimeframe.DAILY);
    const seq = store.chartTimeframeSeq();

    store.setChartTimeframe(SignalTimeframe.WEEKLY);
    expect(store.chartTimeframe()).toBe(SignalTimeframe.WEEKLY);
    expect(store.chartTimeframeSeq()).toBe(seq + 1);
  });

  it('a same-value Chart click still bumps the tick — "D" while daily means "sync all cards"', () => {
    const seq = store.chartTimeframeSeq();
    store.setChartTimeframe(SignalTimeframe.DAILY);
    expect(store.chartTimeframe()).toBe(SignalTimeframe.DAILY);
    expect(store.chartTimeframeSeq()).toBe(seq + 1);
  });

  it('resetForPage restores the chart interval to daily', () => {
    store.setChartTimeframe(SignalTimeframe.WEEKLY);
    store.resetForPage();
    expect(store.chartTimeframe()).toBe(SignalTimeframe.DAILY);
  });

  // #2006 — lookback window pick (session-scoped, a day count not an enum)

  it('setLookbackDays stores the picked day count', () => {
    store.setLookbackDays(1);
    expect(store.lookbackDays()).toBe(1);
    store.setLookbackDays(3);
    expect(store.lookbackDays()).toBe(3);
  });

  it('lookbackDays is a plain count — values beyond the initial 1–5 picker range are legal', () => {
    store.setLookbackDays(10);
    expect(store.lookbackDays()).toBe(10);
  });

  it('resetForPage restores the lookback default', () => {
    store.setLookbackDays(3);
    store.resetForPage();
    expect(store.lookbackDays()).toBe(1);
  });

  // #1990 — derived-filter pick (list ∩ derived seam)

  it('derivedFilter defaults to DERIVED_ANY — the list pick alone decides the cards', () => {
    expect(store.derivedFilter()).toBe(DERIVED_ANY);
  });

  it('setDerivedFilter stores the pick', () => {
    store.setDerivedFilter('zw:w-long');
    expect(store.derivedFilter()).toBe('zw:w-long');
    store.setDerivedFilter(DERIVED_ANY);
    expect(store.derivedFilter()).toBe(DERIVED_ANY);
  });

  it('resetForPage restores the derived pick to DERIVED_ANY', () => {
    store.setDerivedFilter('zw:w-short');
    store.resetForPage();
    expect(store.derivedFilter()).toBe(DERIVED_ANY);
  });

  // #2093 — session-scoped card selection ('select and compare')

  it('defaults to an empty selection in all mode', () => {
    expect(store.selectedCards()).toEqual({});
    expect(store.selectionMode()).toBe('all');
  });

  it('toggleCardSelected adds then deletes the key — sparse record, no false values', () => {
    store.toggleCardSelected('AAPL');
    store.toggleCardSelected('TSLA');
    expect(store.selectedCards()).toEqual({ AAPL: true, TSLA: true });
    store.toggleCardSelected('AAPL');
    expect(store.selectedCards()).toEqual({ TSLA: true });
  });

  it('setSelectionMode round-trips', () => {
    store.setSelectionMode('selected');
    expect(store.selectionMode()).toBe('selected');
    store.setSelectionMode('all');
    expect(store.selectionMode()).toBe('all');
  });

  it('unchecking the last card while in selected mode snaps back to all — same invariant as clearSelection (#2094 review)', () => {
    store.toggleCardSelected('AAPL');
    store.toggleCardSelected('TSLA');
    store.setSelectionMode('selected');
    // Unchecking a non-last card keeps the narrowed view.
    store.toggleCardSelected('TSLA');
    expect(store.selectedCards()).toEqual({ AAPL: true });
    expect(store.selectionMode()).toBe('selected');
    // Emptying the set snaps to all — no disabled "Selected (0)" pill
    // over a grid with nothing left to check.
    store.toggleCardSelected('AAPL');
    expect(store.selectedCards()).toEqual({});
    expect(store.selectionMode()).toBe('all');
  });

  it('clearSelection empties the record AND snaps mode back to all — no stranded empty view', () => {
    store.toggleCardSelected('AAPL');
    store.setSelectionMode('selected');
    store.clearSelection();
    expect(store.selectedCards()).toEqual({});
    expect(store.selectionMode()).toBe('all');
  });

  it('resetForPage preserves the selection — session-scoped, exempt from the page reset', () => {
    store.toggleCardSelected('AAPL');
    store.setSelectionMode('selected');
    store.setTimeframe(SignalTimeframe.ALL);
    store.setListFilter('ALL');
    store.resetForPage();
    expect(store.selectedCards()).toEqual({ AAPL: true });
    expect(store.selectionMode()).toBe('selected');
    // The exemption carves out exactly the two selection fields — every
    // other field still reverts to page-entry defaults.
    expect(store.timeframe()).toBe(SignalTimeframe.DAILY);
    expect(store.listFilter()).toBe('PRIMARY');
  });
});
