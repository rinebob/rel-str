/// <reference types="jest" />
/**
 * ChartViewToolbarComponent — the merged page-top toolbar for chart-view
 * (#1232/#1256). Scan + list source dropdowns, indicator menu, symbol
 * identity, chart controls, and the right action group — bound to the
 * page-scoped ChartToolbarStateService.
 */
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { By } from '@angular/platform-browser';

import { IndicatorMenuComponent } from '../indicator-menu/indicator-menu.component';
import { LogScalePillComponent } from '../log-scale-pill/log-scale-pill.component';

import { ChartViewToolbarComponent } from './chart-view-toolbar.component';
import { ChartToolbarStateService } from '../../services/chart-toolbar-state.service';
import { UiStateService, ChartLayout } from '../../../../core/services/ui-state.service';
import { BarsInterval } from '../../../../core/models/partner.types';
import { DERIVED_ANY, NO_MEMBERSHIP, type DerivedListFilter } from '../../common/constants';
import { RhSelectMenuComponent } from '../rh-select-menu/rh-select-menu.component';
import type { RhSelectOption, RhSelectOptionGroup } from '../rh-select-menu/rh-select-menu.component';
import type { SymbolListFilter } from '../../common/constants';
import type { SymbolListDef } from '../../common/symbol-list-defs';

const LIST_GROUPS: RhSelectOptionGroup<SymbolListFilter>[] = [
  {
    label: 'Triage',
    options: [
      { value: 'PRIMARY', label: 'Primary' },
      { value: NO_MEMBERSHIP, label: 'Not triaged' },
    ],
  },
];

const CATALOG: SymbolListDef[] = [
  { key: 'PRIMARY', label: 'Primary', order: 0, role: 'exclusive', hidden: false, symbols: ['AAPL'] },
];

const SCAN_OPTIONS: RhSelectOption<SymbolListFilter>[] = [
  { value: 'scan:quality-large', label: 'Quality Large · ran 14:03' },
  { value: 'scan:gainers', label: 'Gainers · ran 14:00' },
];

const DERIVED_GROUPS: RhSelectOptionGroup<DerivedListFilter>[] = [
  {
    label: 'Zone window (W)',
    options: [
      { value: 'zw:w-long', label: 'Long window open' },
      { value: 'zw:w-short', label: 'Short window open' },
    ],
  },
];

describe('ChartViewToolbarComponent', () => {
  let fixture: ComponentFixture<ChartViewToolbarComponent>;
  let component: ChartViewToolbarComponent;
  let toolbarState: ChartToolbarStateService;

  const mockUiState = {
    chartLayout: signal(ChartLayout.TRIPLE),
    fullscreen: signal(false),
    toggleChartLayout: jest.fn(),
    toggleFullscreen: jest.fn(),
  };

  beforeEach(async () => {
    mockUiState.chartLayout.set(ChartLayout.TRIPLE);
    await TestBed.configureTestingModule({
      imports: [ChartViewToolbarComponent],
      providers: [
        provideZonelessChangeDetection(),
        ChartToolbarStateService,
        { provide: UiStateService, useValue: mockUiState },
      ],
    }).compileComponents();

    toolbarState = TestBed.inject(ChartToolbarStateService);
    fixture = TestBed.createComponent(ChartViewToolbarComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('activeList', 'ALL');
    fixture.componentRef.setInput('listGroups', LIST_GROUPS);
    fixture.detectChanges();
  });

  const el = (): HTMLElement => fixture.nativeElement;
  const pill = (text: string): HTMLButtonElement | null =>
    Array.from(el().querySelectorAll<HTMLButtonElement>('.pill'))
      .find((b) => b.textContent?.trim() === text) ?? null;
  const menuByLabel = <T>(label: string): RhSelectMenuComponent<T> =>
    fixture.debugElement
      .queryAll(By.directive(RhSelectMenuComponent))
      .map((d) => d.componentInstance as RhSelectMenuComponent<T>)
      .find((m) => m.label() === label)!;
  const scanMenu = (): RhSelectMenuComponent<SymbolListFilter> => menuByLabel('Scan');
  const listMenu = (): RhSelectMenuComponent<SymbolListFilter> => menuByLabel('List');
  const derivedMenu = (): RhSelectMenuComponent<DerivedListFilter> =>
    menuByLabel<DerivedListFilter>('Window');

  it('renders controls in spec order: scan | list | indicators | symbol | chart controls | right group', () => {
    fixture.componentRef.setInput('symbol', 'AAPL');
    fixture.componentRef.setInput('tracked', true);
    fixture.componentRef.setInput('listCatalog', CATALOG);
    fixture.detectChanges();

    // Collect DOM order via TreeWalker of tagged landmarks.
    const landmarks: string[] = [];
    const walker = document.createTreeWalker(el(), NodeFilter.SHOW_ELEMENT);
    const wanted = new Map<Element, string>();
    for (const [name, sel] of [
      ['scan', 'app-rh-select-menu.scan-menu'],
      ['list', 'app-rh-select-menu.list-menu'],
      ['window', 'app-rh-select-menu.derived-menu'],
      ['indicators', 'app-indicator-menu'],
      ['symbol', '.symbol-block'],
      ['controls', '.chart-controls'],
      ['chips', 'app-symbol-list-actions'],
      ['right', '.right-group'],
    ] as const) {
      const node = el().querySelector(sel);
      if (!node) throw new Error(`missing landmark ${sel}`);
      wanted.set(node, name);
    }
    let node = walker.nextNode();
    while (node) {
      if (wanted.has(node as Element)) landmarks.push(wanted.get(node as Element)!);
      node = walker.nextNode();
    }
    expect(landmarks).toEqual(['scan', 'list', 'window', 'indicators', 'symbol', 'controls', 'chips', 'right']);
  });

  it('renders no review-header elements — back/history/observation/reason are gone', () => {
    expect(el().querySelector('.back-btn')).toBeNull();
    expect(el().querySelector('.history-btn')).toBeNull();
    expect(el().querySelector('.observation-btn')).toBeNull();
    expect(el().querySelector('.reason')).toBeNull();
    expect(el().querySelector('app-run-metrics-strip')).toBeNull();
  });

  it('scan dropdown is live — `—` clear option leads the cache options and the active scan is bound (#1258)', () => {
    fixture.componentRef.setInput('scanOptions', SCAN_OPTIONS);
    fixture.componentRef.setInput('activeList', 'scan:gainers');
    fixture.detectChanges();
    const menu = scanMenu();
    expect(menu.disabled()).toBe(false);
    expect(menu.value()).toBe('scan:gainers');
    expect(menu.options()).toEqual([{ value: '—', label: '—' }, ...SCAN_OPTIONS]);
  });

  it('neither trigger renders blank — `—` on Scan under a list source, `All` on List under a scan (#1258)', () => {
    fixture.componentRef.setInput('scanOptions', SCAN_OPTIONS);
    fixture.componentRef.setInput('activeList', 'PRIMARY');
    fixture.detectChanges();
    expect(scanMenu().value()).toBe('—');
    expect(scanMenu().activeLabel()).toBe('—');
    expect(listMenu().value()).toBe('PRIMARY');

    fixture.componentRef.setInput('activeList', 'scan:gainers');
    fixture.detectChanges();
    expect(scanMenu().value()).toBe('scan:gainers');
    expect(listMenu().value()).toBe('ALL');
    expect(listMenu().activeLabel()).toBe('All');
  });

  it('picking a scan emits scanChange; `—` clears an active scan back to ALL but is a no-op on list sources (#1258)', () => {
    const picked: SymbolListFilter[] = [];
    component.scanChange.subscribe((v) => picked.push(v));
    const menu = scanMenu();
    menu.valueChange.emit('scan:quality-large');
    fixture.componentRef.setInput('activeList', 'scan:quality-large');
    fixture.detectChanges();
    menu.valueChange.emit('—');
    expect(picked).toEqual(['scan:quality-large', 'ALL']);
    // `—` shown as the idle display on a list source must not emit —
    // clearing a source that isn't set would silently reset the list.
    picked.length = 0;
    fixture.componentRef.setInput('activeList', 'PRIMARY');
    fixture.detectChanges();
    menu.valueChange.emit('—');
    expect(picked).toEqual([]);
  });

  it('the Scan menu is disabled when no cache docs exist (#1258)', () => {
    fixture.componentRef.setInput('scanOptions', []);
    fixture.detectChanges();
    expect(scanMenu().disabled()).toBe(true);
    expect(scanMenu().value()).toBe('—');
  });

  it('an active scan whose cache doc disappeared still resolves a label and keeps the `—` escape (#1258)', () => {
    fixture.componentRef.setInput('scanOptions', []);
    fixture.componentRef.setInput('activeList', 'scan:ghost');
    fixture.detectChanges();
    // The raw key is appended as a fallback option — no blank trigger —
    // and the menu stays enabled so `—` can clear the dead source
    // (the List menu works too, but the user shouldn't have to know that).
    const menu = scanMenu();
    expect(menu.value()).toBe('scan:ghost');
    expect(menu.activeLabel()).toBe('scan:ghost');
    expect(menu.disabled()).toBe(false);
    const cleared: SymbolListFilter[] = [];
    component.scanChange.subscribe((v) => cleared.push(v));
    menu.valueChange.emit('—');
    expect(cleared).toEqual(['ALL']);
  });

  it('the New-only pill is enabled + active on scan sources and emits newOnlyChange (#1258)', () => {
    fixture.componentRef.setInput('activeList', 'scan:gainers');
    fixture.componentRef.setInput('newOnly', true);
    fixture.detectChanges();
    const btn = el().querySelector<HTMLButtonElement>('.new-only-pill')!;
    expect(btn.disabled).toBe(false);
    expect(btn.classList.contains('active')).toBe(true);
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    const emitted: boolean[] = [];
    component.newOnlyChange.subscribe((v) => emitted.push(v));
    btn.click();
    expect(emitted).toEqual([false]);
  });

  it('the New-only pill is inert + inactive on list sources (#1258)', () => {
    fixture.componentRef.setInput('activeList', 'ALL');
    fixture.componentRef.setInput('newOnly', true);
    fixture.detectChanges();
    const btn = el().querySelector<HTMLButtonElement>('.new-only-pill')!;
    expect(btn.disabled).toBe(true);
    expect(btn.classList.contains('active')).toBe(false);
    expect(btn.getAttribute('aria-pressed')).toBe('false');
  });

  it('list dropdown emits the picked filter', () => {
    const picked: SymbolListFilter[] = [];
    component.listChange.subscribe((v) => picked.push(v));
    (el().querySelector('app-rh-select-menu.list-menu button') as HTMLButtonElement).click();
    fixture.detectChanges();
    const item = Array.from(document.querySelectorAll<HTMLElement>('.menu-item'))
      .find((i) => i.textContent?.includes('Primary'));
    item?.click();
    expect(picked).toEqual(['PRIMARY']);
  });

  // #1992 — the second dropdown: derived (zone-window) groups beside the
  // list picker; the 'Any window' sentinel means no narrowing.
  it('derived dropdown renders the zone-window groups behind the Any window sentinel, bound to derivedFilter (#1992)', () => {
    fixture.componentRef.setInput('derivedGroups', DERIVED_GROUPS);
    fixture.componentRef.setInput('derivedFilter', 'zw:w-long');
    fixture.detectChanges();
    const menu = derivedMenu();
    expect(menu.options()).toEqual([{ value: DERIVED_ANY, label: 'Any window' }]);
    expect(menu.optionGroups()).toEqual(DERIVED_GROUPS);
    expect(menu.value()).toBe('zw:w-long');
    expect(menu.activeLabel()).toBe('Long window open');
  });

  it('picking a derived filter emits derivedChange — key or the DERIVED_ANY sentinel (#1992)', () => {
    const picked: DerivedListFilter[] = [];
    component.derivedChange.subscribe((v) => picked.push(v));
    const menu = derivedMenu();
    menu.valueChange.emit('zw:w-short');
    menu.valueChange.emit(DERIVED_ANY);
    expect(picked).toEqual(['zw:w-short', DERIVED_ANY]);
  });

  it('D/W/M pills write the service; interval state drives active styling', () => {
    pill('W')?.click();
    fixture.detectChanges();
    expect(toolbarState.selectedInterval()).toBe(BarsInterval.WEEKLY);
    expect(pill('W')?.classList.contains('active')).toBe(true);
  });

  it('the 2D pill selects TWO_DAY through the service and lights while active (#1826)', () => {
    const btn = pill('2D');
    expect(btn).not.toBeNull();
    btn!.click();
    fixture.detectChanges();
    expect(toolbarState.selectedInterval()).toBe('TWO_DAY');
    expect(toolbarState.activeChartInterval()).toBe('TWO_DAY');
    expect(pill('2D')?.classList.contains('active')).toBe(true);
    expect(pill('D')?.classList.contains('active')).toBe(false);
  });

  it('the indicator-menu badge reads 2D while the active chart is TWO_DAY (#1826)', () => {
    toolbarState.setInterval('TWO_DAY');
    fixture.detectChanges();
    const menu = fixture.debugElement.query(By.directive(IndicatorMenuComponent));
    expect(menu.componentInstance.activeChartBadge()).toBe('2D');
  });

  it('indicator menu toggles apply through the service', () => {
    const spy = jest.spyOn(toolbarState, 'applyIndicatorToggle');
    const menu = fixture.debugElement.query(By.directive(IndicatorMenuComponent));
    menu.componentInstance.toggle.emit(['some-id']);
    expect(spy).toHaveBeenCalledWith(['some-id']);
  });

  // #1680 — the zone-marker visibility pills live on the toolbar itself
  // (QA #1770 — not inside the indicator menu). They reflect the service
  // state and write picks back through it.
  it('zone-visibility pills: reflect service state; picks write back', () => {
    fixture.detectChanges();
    const pill = (v: string) =>
      el().querySelector(`[data-testid="zone-vis-${v}"]`) as HTMLButtonElement | null;
    expect(pill('emitted')).toBeTruthy();
    expect(pill('suppressed')).toBeTruthy();
    expect(pill('both')).toBeTruthy();
    expect(pill('emitted')!.classList.contains('active')).toBe(true);
    pill('suppressed')!.click();
    fixture.detectChanges();
    expect(toolbarState.zoneMarkerVisibility()).toBe('suppressed');
    expect(pill('suppressed')!.classList.contains('active')).toBe(true);
    expect(pill('emitted')!.classList.contains('active')).toBe(false);
  });

  it('range pill group renders exactly 25 50 100 6M 1Y 5Y All — Recent is gone', () => {
    const group = el().querySelectorAll('.chart-controls .pill-group.flat')[1];
    const labels = Array.from(group.querySelectorAll<HTMLButtonElement>('.pill'))
      .map((b) => b.textContent?.trim());
    expect(labels).toEqual(['25', '50', '100', '6M', '1Y', '5Y', 'All']);
    expect(pill('Recent')).toBeNull();
  });

  it('range pill highlight follows the active chart\'s own selection', () => {
    // Every chart defaults to '50' — its pill is lit on the default daily chart.
    expect(pill('50')?.classList.contains('active')).toBe(true);

    // Non-default markers on both charts — with every slot at '50', a
    // mis-keyed read can't pass on coincidence.
    toolbarState.setActiveChart(BarsInterval.MONTHLY);
    toolbarState.setRange('1y');
    toolbarState.setActiveChart(BarsInterval.DAILY);
    toolbarState.setRange('25');
    fixture.detectChanges();
    expect(pill('25')?.classList.contains('active')).toBe(true);

    // Activating monthly's cell flips the highlight to monthly's own '1y'.
    toolbarState.setActiveChart(BarsInterval.MONTHLY);
    fixture.detectChanges();
    expect(pill('1Y')?.classList.contains('active')).toBe(true);
    expect(pill('25')?.classList.contains('active')).toBe(false);
    expect(toolbarState.activeRange()).toBe('1y');
  });

  it('every range pill writes its token to the active chart via setRange', () => {
    const spy = jest.spyOn(toolbarState, 'setRange');
    for (const [label, token] of [
      ['25', '25'], ['50', '50'], ['100', '100'],
      ['6M', '6m'], ['1Y', '1y'], ['5Y', '5y'], ['All', 'all'],
    ] as const) {
      spy.mockClear();
      pill(label)?.click();
      expect(spy).toHaveBeenCalledWith(token);
    }
  });

  it('chart controls write through: range pills, zoom, log scale, layout, fullscreen', () => {
    pill('1Y')?.click();
    expect(toolbarState.activeRange()).toBe('1y');

    // Direct icon-button children of .chart-controls: zoom, layout, fullscreen.
    const [zoom, layout, fullscreen] = Array.from(
      el().querySelectorAll<HTMLButtonElement>('.chart-controls > button.icon-btn'),
    );
    const zoomSpy = jest.spyOn(toolbarState, 'toggleZoomToolbar');
    zoom.click();
    expect(zoomSpy).toHaveBeenCalled();
    layout.click();
    expect(mockUiState.toggleChartLayout).toHaveBeenCalled();
    fullscreen.click();
    expect(mockUiState.toggleFullscreen).toHaveBeenCalled();

    const logSpy = jest.spyOn(toolbarState, 'toggleLogScale');
    fixture.debugElement.query(By.directive(LogScalePillComponent)).componentInstance.toggle.emit();
    expect(logSpy).toHaveBeenCalled();
  });

  it('Enter in the symbol input emits loadSymbol', () => {
    const loaded: string[] = [];
    component.loadSymbol.subscribe((s) => loaded.push(s));
    const input = el().querySelector<HTMLInputElement>('.symbol-field')!;
    input.value = 'nvda';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(loaded).toEqual(['nvda']);
  });

  it('Trade emits only when a symbol is selected', () => {
    const emitted: number[] = [];
    component.trade.subscribe(() => emitted.push(1));
    const btn = el().querySelector('.trade-btn') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    btn.click();
    expect(emitted.length).toBe(0);
    fixture.componentRef.setInput('symbol', 'AAPL');
    fixture.detectChanges();
    btn.click();
    expect(emitted.length).toBe(1);
  });

  it('Order pill is gated on count only and emits goToOrder', () => {
    const emitted: number[] = [];
    component.goToOrder.subscribe(() => emitted.push(1));
    const btn = el().querySelector('.order-queue-btn') as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    fixture.componentRef.setInput('orderCount', 2);
    fixture.detectChanges();
    expect(btn.disabled).toBe(false);
    btn.click();
    expect(emitted.length).toBe(1);
    expect(btn.textContent).toContain('2');
  });

  it('Add emits addToTracked; Load emits the typed symbol', () => {
    const added: number[] = [];
    const loaded: string[] = [];
    component.addToTracked.subscribe(() => added.push(1));
    component.loadSymbol.subscribe((s) => loaded.push(s));
    fixture.componentRef.setInput('symbol', 'AAPL');
    fixture.detectChanges();
    (el().querySelector('.add-btn') as HTMLButtonElement).click();
    expect(added.length).toBe(1);

    const input = el().querySelector<HTMLInputElement>('.symbol-field')!;
    input.value = 'nvda';
    (el().querySelector('.load-btn') as HTMLButtonElement).click();
    expect(loaded).toEqual(['nvda']);
  });

  it('prev/next nav emits; filing chips render only for tracked symbols', () => {
    const nav: string[] = [];
    component.prevSymbol.subscribe(() => nav.push('prev'));
    component.nextSymbol.subscribe(() => nav.push('next'));
    fixture.componentRef.setInput('symbol', 'AAPL');
    fixture.componentRef.setInput('symbolIndex', 1);
    fixture.componentRef.setInput('symbolCount', 3);
    fixture.detectChanges();

    const [prev, next] = Array.from(el().querySelectorAll<HTMLButtonElement>('.nav-btn'));
    prev.click(); next.click();
    expect(nav).toEqual(['prev', 'next']);
    // &nbsp; renders as   — normalize before asserting.
    const navText = el().querySelector('.nav-position')?.textContent?.replace(/ /g, ' ');
    expect(navText).toBe('2 / 3');

    // Chips hidden for untracked symbols, shown when tracked.
    fixture.componentRef.setInput('listCatalog', CATALOG);
    fixture.componentRef.setInput('tracked', false);
    fixture.detectChanges();
    expect(el().querySelector('app-symbol-list-actions')).toBeNull();
    fixture.componentRef.setInput('tracked', true);
    fixture.detectChanges();
    expect(el().querySelector('app-symbol-list-actions')).toBeTruthy();
  });
});
