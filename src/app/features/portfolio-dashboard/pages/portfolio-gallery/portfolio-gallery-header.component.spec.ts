/**
 * PortfolioGalleryHeaderComponent spec — derived-filter dropdown coverage
 * (#1992). The header's other controls are exercised through the
 * portfolio-gallery facade spec.
 */
import { Component, input, output } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { By } from '@angular/platform-browser';

import { PortfolioGalleryHeaderComponent } from './portfolio-gallery-header.component';
import { DERIVED_ANY, type DerivedListFilter } from '../../../savant-trader/common/constants';
import { RhSelectMenuComponent } from '../../../savant-trader/components/rh-select-menu/rh-select-menu.component';
import type { RhSelectOptionGroup } from '../../../savant-trader/components/rh-select-menu/rh-select-menu.component';
import { PositionGroupDimension } from './utils/position-cards.util';
import type { PortfolioGallerySummary } from './portfolio-gallery.facade';

@Component({ selector: 'app-rh-select-menu', standalone: true, template: '' })
class RhSelectMenuStub {
  label = input<string>();
  options = input<unknown[]>();
  optionGroups = input();
  value = input<unknown>();
  valueChange = output<unknown>();
}

const SUMMARY: PortfolioGallerySummary = {
  totalValue: null,
  equityValue: null,
  cash: null,
  buyingPower: null,
  dayPnl: null,
  unrealizedPnl: null,
  unprotectedCount: 0,
};

const DERIVED_GROUPS: RhSelectOptionGroup<DerivedListFilter>[] = [
  {
    label: 'Zone window (W)',
    options: [
      { value: 'zw:w-long', label: 'Long window open' },
      { value: 'zw:w-short', label: 'Short window open' },
    ],
  },
];

describe('PortfolioGalleryHeaderComponent', () => {
  let fixture: ComponentFixture<PortfolioGalleryHeaderComponent>;

  const menuByLabel = (label: string): RhSelectMenuStub =>
    fixture.debugElement
      .queryAll(By.directive(RhSelectMenuStub))
      .map((d) => d.componentInstance as RhSelectMenuStub)
      .find((s) => s.label() === label)!;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PortfolioGalleryHeaderComponent],
      providers: [provideNoopAnimations()],
    })
      .overrideComponent(PortfolioGalleryHeaderComponent, {
        remove: { imports: [RhSelectMenuComponent] },
        add: { imports: [RhSelectMenuStub] },
      })
      .compileComponents();

    fixture = TestBed.createComponent(PortfolioGalleryHeaderComponent);
    fixture.componentRef.setInput('summary', SUMMARY);
    fixture.componentRef.setInput('groupDimension', PositionGroupDimension.NONE);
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
