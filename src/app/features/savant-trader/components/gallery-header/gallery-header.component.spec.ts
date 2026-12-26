/**
 * GalleryHeaderComponent spec (#754/#819) — the header's chart-interval
 * toggle is the page-level D/W switch for every card chart (decoupled from
 * the signal-timeframe pills), plus the refresh button (#misc).
 */
import { Component, input, output } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { By } from '@angular/platform-browser';

import { GalleryHeaderComponent } from './gallery-header.component';
import { DERIVED_ANY, GroupDimension, SignalTimeframe, type DerivedListFilter } from '../../common/constants';
import type { RhSelectOptionGroup } from '../rh-select-menu/rh-select-menu.component';
import { SignalFilterPillsComponent } from '../signal-filter-pills/signal-filter-pills.component';
import { RhSelectMenuComponent } from '../rh-select-menu/rh-select-menu.component';

@Component({ selector: 'app-signal-filter-pills', standalone: true, template: '' })
class SignalFilterPillsStub {
  timeframe = input();
  direction = input();
  timeframeChange = output();
  directionChange = output();
}

@Component({ selector: 'app-rh-select-menu', standalone: true, template: '' })
class RhSelectMenuStub {
  label = input<string>();
  options = input<unknown[]>();
  optionGroups = input();
  value = input<unknown>();
  valueChange = output<unknown>();
}

const DERIVED_GROUPS: RhSelectOptionGroup<DerivedListFilter>[] = [
  {
    label: 'Zone window (W)',
    options: [
      { value: 'zw:w-long', label: 'Long window open' },
      { value: 'zw:w-short', label: 'Short window open' },
    ],
  },
];

describe('GalleryHeaderComponent', () => {
  let fixture: ComponentFixture<GalleryHeaderComponent>;

  const menuByLabel = (label: string): RhSelectMenuStub =>
    fixture.debugElement
      .queryAll(By.directive(RhSelectMenuStub))
      .map((d) => d.componentInstance as RhSelectMenuStub)
      .find((s) => s.label() === label)!;

  const chartButtons = (): NodeListOf<HTMLButtonElement> =>
    fixture.nativeElement.querySelectorAll('.gh-chart-pills button');

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GalleryHeaderComponent],
      providers: [provideNoopAnimations()],
    })
      .overrideComponent(GalleryHeaderComponent, {
        remove: { imports: [SignalFilterPillsComponent, RhSelectMenuComponent] },
        add: { imports: [SignalFilterPillsStub, RhSelectMenuStub] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(GalleryHeaderComponent);
    fixture.componentRef.setInput('groupDimension', GroupDimension.SECTOR);
    fixture.detectChanges();
  });

  it('marks the active chart interval on the D/2D/W pills (#1827)', () => {
    expect(chartButtons()).toHaveLength(3);
    expect(chartButtons()[0].classList.contains('active')).toBe(true); // D default
    expect(chartButtons()[1].classList.contains('active')).toBe(false);

    fixture.componentRef.setInput('chartTimeframe', SignalTimeframe.TWO_DAY);
    fixture.detectChanges();
    expect(chartButtons()[0].classList.contains('active')).toBe(false);
    expect(chartButtons()[1].classList.contains('active')).toBe(true); // 2D

    fixture.componentRef.setInput('chartTimeframe', SignalTimeframe.WEEKLY);
    fixture.detectChanges();
    expect(chartButtons()[2].classList.contains('active')).toBe(true); // W
  });

  it('emits chartTimeframeChange on D, 2D and W clicks — including the active pill', () => {
    const emitted: unknown[] = [];
    fixture.componentInstance.chartTimeframeChange.subscribe((v) => emitted.push(v));

    chartButtons()[2].click(); // W
    chartButtons()[2].click(); // W again — same-value click still emits
    chartButtons()[1].click(); // 2D
    chartButtons()[0].click(); // D

    expect(emitted).toEqual([
      SignalTimeframe.WEEKLY,
      SignalTimeframe.WEEKLY,
      SignalTimeframe.TWO_DAY,
      SignalTimeframe.DAILY,
    ]);
  });

  it('renders the market date and run-completion timestamp', () => {
    fixture.componentRef.setInput('marketDate', '2026-10-03');
    fixture.componentRef.setInput('runCompletedAt', '2026-10-04T04:47:00.000Z');
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('2026-10-03');
    expect(text).toContain('PT');
  });

  it('offers the None flat-mode option in the Group dropdown (#820)', () => {
    expect(
      fixture.componentInstance.dimensionOptions.map((o) => o.value),
    ).toContain(GroupDimension.NONE);
  });

  it('renders the lookback select bound to the lookbackDays input (#2006)', () => {
    const select = fixture.debugElement
      .queryAll(By.directive(RhSelectMenuStub))
      .map((d) => d.componentInstance as RhSelectMenuStub)
      .find((s) => s.label() === 'Lookback');
    expect(select).toBeTruthy();
    expect((select!.options() as { value: number }[]).map((o) => o.value)).toEqual([1, 2, 3, 4, 5]);
    expect(select!.value()).toBe(5); // default

    fixture.componentRef.setInput('lookbackDays', 3);
    fixture.detectChanges();
    expect(select!.value()).toBe(3);
  });

  it('emits lookbackChange with the picked day count when the select changes (#2006)', () => {
    const emitted: number[] = [];
    fixture.componentInstance.lookbackChange.subscribe((v) => emitted.push(v));

    const select = fixture.debugElement
      .queryAll(By.directive(RhSelectMenuStub))
      .map((d) => d.componentInstance as RhSelectMenuStub)
      .find((s) => s.label() === 'Lookback')!;
    (select.valueChange as { emit: (v: number) => void }).emit(2);

    expect(emitted).toEqual([2]);
  });

  // #1992 — the second dropdown: derived (zone-window) groups beside the
  // list picker; the 'Any window' sentinel means no narrowing.
  it('renders the derived-filter menu with the Any window sentinel + groups, bound to derivedFilter (#1992)', () => {
    fixture.componentRef.setInput('derivedGroups', DERIVED_GROUPS);
    fixture.componentRef.setInput('derivedFilter', 'zw:w-long');
    fixture.detectChanges();
    const menu = menuByLabel('Window');
    expect(menu.options()).toEqual([{ value: DERIVED_ANY, label: 'Any window' }]);
    expect(menu.optionGroups()).toEqual(DERIVED_GROUPS);
    expect(menu.value()).toBe('zw:w-long');
  });

  it('emits derivedChange on a derived pick — key or the DERIVED_ANY sentinel (#1992)', () => {
    const picked: DerivedListFilter[] = [];
    fixture.componentInstance.derivedChange.subscribe((v) => picked.push(v));
    const menu = menuByLabel('Window');
    (menu.valueChange as { emit: (v: DerivedListFilter) => void }).emit('zw:w-short');
    (menu.valueChange as { emit: (v: DerivedListFilter) => void }).emit(DERIVED_ANY);
    expect(picked).toEqual(['zw:w-short', DERIVED_ANY]);
  });

  // #2094 — the selection panel: count on the Selected pill, engaged
  // mode carries .active, Selected/Clear disable on an empty set.
  const selBtn = (testid: string): HTMLButtonElement =>
    fixture.nativeElement.querySelector(`[data-testid="${testid}"]`);

  it('renders the selection panel with the count on the Selected pill (#2094)', () => {
    fixture.componentRef.setInput('selectionCount', 3);
    fixture.detectChanges();
    expect(selBtn('select-selected-btn').textContent).toContain('Selected (3)');
    expect(selBtn('select-view-all-btn').textContent).toContain('View all');
    expect(selBtn('select-clear-btn').textContent).toContain('Clear');
  });

  it('disables Selected and Clear at count 0; View all stays enabled (#2094)', () => {
    expect(selBtn('select-selected-btn').disabled).toBe(true);
    expect(selBtn('select-clear-btn').disabled).toBe(true);
    expect(selBtn('select-view-all-btn').disabled).toBe(false);

    fixture.componentRef.setInput('selectionCount', 2);
    fixture.detectChanges();
    expect(selBtn('select-selected-btn').disabled).toBe(false);
    expect(selBtn('select-clear-btn').disabled).toBe(false);
  });

  it('marks the engaged mode active — all by default, selected when engaged (#2094)', () => {
    expect(selBtn('select-view-all-btn').classList.contains('active')).toBe(true);
    expect(selBtn('select-selected-btn').classList.contains('active')).toBe(false);

    fixture.componentRef.setInput('selectionMode', 'selected');
    fixture.componentRef.setInput('selectionCount', 1);
    fixture.detectChanges();
    expect(selBtn('select-selected-btn').classList.contains('active')).toBe(true);
    expect(selBtn('select-view-all-btn').classList.contains('active')).toBe(false);
  });

  it('emits selectionModeChange on Selected/View all and selectionClear on Clear (#2094)', () => {
    const modes: string[] = [];
    let clears = 0;
    fixture.componentInstance.selectionModeChange.subscribe((v) => modes.push(v));
    fixture.componentInstance.selectionClear.subscribe(() => clears++);

    fixture.componentRef.setInput('selectionCount', 2);
    fixture.detectChanges();

    selBtn('select-selected-btn').click();
    selBtn('select-view-all-btn').click();
    selBtn('select-clear-btn').click();

    expect(modes).toEqual(['selected', 'all']);
    expect(clears).toBe(1);
  });

  it('emits refresh and disables the button while refreshing', () => {
    let count = 0;
    fixture.componentInstance.refresh.subscribe(() => count++);

    const btn: HTMLButtonElement = fixture.nativeElement.querySelector('button[title^="Refresh"]');
    btn.click();
    expect(count).toBe(1);

    fixture.componentRef.setInput('refreshing', true);
    fixture.detectChanges();
    expect(btn.disabled).toBe(true);
  });
});
