/**
 * SpreadParamsFormComponent (Topic #942 / task #2033) — thin DOM-level
 * coverage: param edits mark the store + schedule a debounced resolve,
 * the Resolve button fires immediately, and the resolved readout /
 * no_contract reasons render. Resolution logic lives in
 * spread-resolution.service.spec.ts (TEST-FE seam).
 */
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { OptionType } from '@options/common';
import { TradeSide } from '@common';
import type { OptionLeg } from '@options-replay/contracts';
import { SpreadParamsFormComponent } from './spread-params-form.component';
import { SpreadOrderStore } from '../../../../stores/spread-order.store';
import { SpreadResolutionService } from '../../../../services/spread-resolution.service';
import { RobinhoodMcpClient } from '../../../../../../core/robinhood-mcp/robinhood-mcp-client.service';

const SYMBOL = 'QQQ';
const EXP = '2027-01-15';

const PARAM_LEG: OptionLeg = {
  kind: 'option',
  type: OptionType.CALL,
  targetDelta: 0.5,
  dte: 30,
  side: TradeSide.LONG,
};

describe('SpreadParamsFormComponent', () => {
  let fixture: ComponentFixture<SpreadParamsFormComponent>;
  let el: HTMLElement;
  let store: InstanceType<typeof SpreadOrderStore>;
  let svc: SpreadResolutionService;
  const mcp = {
    getOptionChains: jest.fn(async () => []),
    getOptionInstruments: jest.fn(async () => []),
    getOptionQuotes: jest.fn(async () => new Map()),
  };

  const q = <T extends HTMLElement = HTMLElement>(testid: string): T | null =>
    el.querySelector(`[data-testid="${testid}"]`);

  beforeEach(async () => {
    jest.clearAllMocks();
    await TestBed.configureTestingModule({
      imports: [SpreadParamsFormComponent],
      providers: [
        provideZonelessChangeDetection(),
        provideNoopAnimations(),
        SpreadOrderStore,
        SpreadResolutionService,
        { provide: RobinhoodMcpClient, useValue: mcp },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(SpreadParamsFormComponent);
    el = fixture.nativeElement;
    store = TestBed.inject(SpreadOrderStore);
    svc = TestBed.inject(SpreadResolutionService);
    fixture.componentRef.setInput('symbol', SYMBOL);
    fixture.detectChanges();
  });

  it('renders the param form — type pills, DTE + Δ selects, resolve button', () => {
    expect(q('param-form')).toBeTruthy();
    expect(q('param-type-call')).toBeTruthy();
    expect(q('param-type-put')).toBeTruthy();
    expect(q('param-dte')).toBeTruthy();
    expect(q('param-long-delta')).toBeTruthy();
    expect(q('param-short-delta')).toBeTruthy();
    expect(q('param-resolve-btn')).toBeTruthy();
  });

  it('a param edit marks inputs on the store and schedules a debounced resolve', () => {
    jest.spyOn(svc, 'scheduleResolveFromParams').mockResolvedValue();
    q<HTMLButtonElement>('param-type-put')!.click();

    expect(store.paramInputs().type).toBe('put');
    expect(svc.scheduleResolveFromParams).toHaveBeenCalledWith(SYMBOL);
  });

  it('a select edit (DTE / delta) schedules the same debounced resolve', () => {
    jest.spyOn(svc, 'scheduleResolveFromParams').mockResolvedValue();
    const dte = q<HTMLSelectElement>('param-dte')!;
    dte.value = '45';
    dte.dispatchEvent(new Event('change'));

    expect(store.paramInputs().dte).toBe(45);
    expect(svc.scheduleResolveFromParams).toHaveBeenCalledWith(SYMBOL);
  });

  it('the resolve button triggers an immediate resolve', () => {
    jest.spyOn(svc, 'resolveFromParams').mockResolvedValue([]);
    q<HTMLButtonElement>('param-resolve-btn')!.click();
    expect(svc.resolveFromParams).toHaveBeenCalledWith(SYMBOL);
  });

  it('renders the resolved readout — observed deltas, strikes, width', () => {
    store.applyResolved([
      {
        side: 'buy', optionType: 'call', expiration: EXP, strike: 560,
        positionEffect: 'open', source: 'manual',
        contract: { occSymbol: 'QQQ270115C00560000', optionId: 'opt-560' },
      },
      {
        side: 'sell', optionType: 'call', expiration: EXP, strike: 565,
        positionEffect: 'open', source: 'manual',
        contract: { occSymbol: 'QQQ270115C00565000', optionId: 'opt-565' },
      },
    ]);
    svc.resolution.set({
      loading: false,
      errors: [null, null],
      results: [
        { kind: 'resolved', leg: PARAM_LEG, contractId: 'QQQ270115C00560000', optionId: 'opt-560', strike: 560, expiration: EXP, mark: 4.8, delta: 0.47 },
        { kind: 'resolved', leg: PARAM_LEG, contractId: 'QQQ270115C00565000', optionId: 'opt-565', strike: 565, expiration: EXP, mark: 4.05, delta: 0.39 },
      ],
    });
    fixture.detectChanges();

    const readout = q('resolved-readout')!;
    expect(readout.textContent).toContain('560');
    expect(readout.textContent).toContain('565');
    expect(readout.textContent).toContain('47Δ');
    expect(readout.textContent).toContain('39Δ');
    expect(readout.textContent).toContain('Width 5');
  });

  it('surfaces a no_contract leg reason', () => {
    svc.resolution.set({
      loading: false,
      errors: [null, 'no selectable contract (0 candidates)'],
      results: [
        { kind: 'resolved', leg: PARAM_LEG, contractId: 'QQQ270115C00560000', optionId: 'opt-560', strike: 560, expiration: EXP, mark: 4.8, delta: 0.47 },
        { kind: 'no_contract', reason: 'no selectable contract (0 candidates)' },
      ],
    });
    fixture.detectChanges();

    expect(q('param-resolve-error')!.textContent).toContain('no selectable contract');
  });
});
