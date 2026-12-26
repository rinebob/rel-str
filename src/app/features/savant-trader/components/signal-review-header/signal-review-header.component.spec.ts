/**
 * SignalReviewHeaderComponent spec — derived-filter dropdown coverage
 * (#1992). The header's other controls are exercised end-to-end through
 * the signal-review facade spec.
 */
import { Component, input, output } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';

import { SignalReviewHeaderComponent } from './signal-review-header.component';
import { DERIVED_ANY, type DerivedListFilter } from '../../common/constants';
import { SignalFilterPillsComponent } from '../signal-filter-pills/signal-filter-pills.component';
import { RhSelectMenuComponent } from '../rh-select-menu/rh-select-menu.component';
import type { RhSelectOptionGroup } from '../rh-select-menu/rh-select-menu.component';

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

describe('SignalReviewHeaderComponent', () => {
  let fixture: ComponentFixture<SignalReviewHeaderComponent>;

  const menuByLabel = (label: string): RhSelectMenuStub =>
    fixture.debugElement
      .queryAll(By.directive(RhSelectMenuStub))
      .map((d) => d.componentInstance as RhSelectMenuStub)
      .find((s) => s.label() === label)!;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SignalReviewHeaderComponent],
      providers: [provideNoopAnimations(), provideRouter([])],
    })
      .overrideComponent(SignalReviewHeaderComponent, {
        remove: { imports: [SignalFilterPillsComponent, RhSelectMenuComponent] },
        add: { imports: [SignalFilterPillsStub, RhSelectMenuStub] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(SignalReviewHeaderComponent);
    fixture.detectChanges();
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
});
