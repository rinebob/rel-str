/**
 * SpreadTemplateListComponent specs (Topic #942 / task #2034, IMPL-FE §3
 * / F3). The templates sub-mode is ONE grouped dropdown of the cds/pds
 * variant family — "Call debit spreads" / "Put debit spreads", seeded
 * catalog first then session variants folded into their family — and a
 * pick resolves through the same live path the param builder uses.
 *
 * Specs provide the real pane-scoped store + resolution service with a
 * stubbed MCP client, and a stub StrategyManageStore `variants` signal —
 * the merge/session-behavior contract is asserted through it (TEST-FE:
 * highest seam).
 */
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { OptionType } from '@options/common';
import { TradeSide } from '@common';
import { getManageVariant } from '@manage/variant-catalog';
import type { ManageVariant } from '@manage/variant-contracts';
import { RobinhoodMcpClient } from '../../../../../../core/robinhood-mcp/robinhood-mcp-client.service';
import type {
  OptionChain,
  OptionInstrument,
  OptionInstrumentFilters,
  OptionQuote,
} from '../../../../../../core/robinhood-mcp/types/robinhood-mcp.types';
import { StrategyManageStore } from '../../../../stores/strategy-manage.store';
import { SpreadOrderStore } from '../../../../stores/spread-order.store';
import { SpreadResolutionService } from '../../../../services/spread-resolution.service';
import { SpreadTemplateListComponent } from './spread-template-list.component';

const SYMBOL = 'QQQ';
const EXPIRATION = '2027-01-15';

function chain(): OptionChain[] {
  return [{ chainId: 'chain-1', symbol: SYMBOL, expirationDates: [EXPIRATION] }];
}

function instrument(id: string, strike: number, type: 'call' | 'put' = 'call'): OptionInstrument {
  return {
    instrumentId: id,
    chainId: 'chain-1',
    chainSymbol: SYMBOL,
    expirationDate: EXPIRATION,
    strikePrice: strike,
    type,
  };
}

function quote(id: string, delta: number, mark: number): OptionQuote {
  return { instrumentId: id, lastTradePrice: mark, markPrice: mark, previousClose: null, bidPrice: mark - 0.05, askPrice: mark + 0.05, delta };
}

interface McpStub {
  getOptionChains: jest.Mock<Promise<OptionChain[]>, [string]>;
  getOptionInstruments: jest.Mock<Promise<OptionInstrument[]>, [OptionInstrumentFilters]>;
  getOptionQuotes: jest.Mock<Promise<Map<string, OptionQuote>>, [string[]]>;
}

function stubCallChain(mcp: McpStub): void {
  mcp.getOptionChains.mockResolvedValue(chain());
  mcp.getOptionInstruments.mockResolvedValue([
    instrument('opt-700', 700),
    instrument('opt-710', 710),
    instrument('opt-715', 715),
    instrument('opt-720', 720),
  ]);
  mcp.getOptionQuotes.mockResolvedValue(
    new Map<string, OptionQuote>([
      ['opt-700', quote('opt-700', 0.55, 6.1)],
      ['opt-710', quote('opt-710', 0.47, 4.8)],
      ['opt-715', quote('opt-715', 0.39, 4.05)],
      ['opt-720', quote('opt-720', 0.3, 3.3)],
    ]),
  );
}

describe('SpreadTemplateListComponent', () => {
  let fixture: ComponentFixture<SpreadTemplateListComponent>;
  let el: HTMLElement;
  let store: InstanceType<typeof SpreadOrderStore>;
  let manageVariants: ReturnType<typeof signal<ManageVariant[]>>;

  const mcp: McpStub = {
    getOptionChains: jest.fn(),
    getOptionInstruments: jest.fn(),
    getOptionQuotes: jest.fn(),
  };

  const flush = () => new Promise<void>((r) => setTimeout(r, 0));
  const q = <T extends HTMLElement = HTMLElement>(testid: string): T | null =>
    el.querySelector(`[data-testid="${testid}"]`);

  /** Opens the picker dropdown — returns nothing; callers then assert
   *  against the rendered panel. */
  const openMenu = (): void => {
    (el.querySelector('.rh-select-btn') as HTMLButtonElement).click();
    fixture.detectChanges();
  };
  /** Option `title` carries the variant id (description passthrough) —
   *  the assertable per-option hook. */
  const optionIds = (): string[] =>
    Array.from(el.querySelectorAll<HTMLElement>('.rh-dropdown-menu-item'))
      .map((n) => n.title)
      .filter((t) => t !== '');
  const groupHeaders = (): string[] =>
    Array.from(el.querySelectorAll<HTMLElement>('.rh-menu-group-header')).map(
      (n) => n.textContent!.trim(),
    );
  const optionById = (id: string): HTMLButtonElement =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('.rh-dropdown-menu-item'))
      .find((n) => n.title === id)!;

  async function render(): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [SpreadTemplateListComponent],
      providers: [
        provideZonelessChangeDetection(),
        SpreadOrderStore,
        SpreadResolutionService,
        { provide: RobinhoodMcpClient, useValue: mcp },
        { provide: StrategyManageStore, useValue: { variants: manageVariants } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SpreadTemplateListComponent);
    store = TestBed.inject(SpreadOrderStore);
    el = fixture.nativeElement;
    fixture.componentRef.setInput('symbol', SYMBOL);
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
  }

  beforeEach(() => {
    jest.clearAllMocks();
    manageVariants = signal([getManageVariant('cds-30-50-40')!, getManageVariant('pds-30-50-40')!, getManageVariant('ccs-30-10-20')!]);
  });

  it('groups the cds/pds family under call/put headers in catalog order (AC1)', async () => {
    await render();
    openMenu();
    expect(groupHeaders()).toEqual(['Call debit spreads', 'Put debit spreads']);
    expect(optionIds()).toEqual(['cds-30-50-40', 'pds-30-50-40']);
    // ccs (credit) is a different template family — filtered out.
    expect(optionIds()).not.toContain('ccs-30-10-20');
  });

  it('each option shows the variant name + its Δ/DTE coordinate badge', async () => {
    await render();
    openMenu();
    const opt = optionById('cds-30-50-40');
    expect(opt.textContent).toContain('call debit spread 30 50-40');
    expect(opt.querySelector('.rh-menu-badge')!.textContent).toContain('30d · 50/40Δ');
  });

  it('a session variant pushed mid-dialog folds into its family group — not appended at the bottom (AC2 + QA #2098 F3)', async () => {
    await render();
    const session: ManageVariant = {
      id: 'session-cds-45-55-45',
      name: 'call debit spread 45 55-45',
      templateId: 'cds',
      dte: 45,
      legs: [
        { kind: 'option', type: OptionType.CALL, side: TradeSide.LONG, targetDelta: 0.55, dte: 45 },
        { kind: 'option', type: OptionType.CALL, side: TradeSide.SHORT, targetDelta: 0.45, dte: 45 },
      ],
    };
    manageVariants.set([...manageVariants(), session]);
    fixture.detectChanges();
    openMenu();
    // Lands INSIDE the call group — after the catalog cds row, before
    // the put group's header — not below the pds block.
    expect(optionIds()).toEqual(['cds-30-50-40', 'session-cds-45-55-45', 'pds-30-50-40']);
    expect(groupHeaders()).toEqual(['Call debit spreads', 'Put debit spreads']);
  });

  it('picking a template records the id and resolves the same leg list as the param builder (AC3)', async () => {
    stubCallChain(mcp);
    await render();
    openMenu();
    optionById('cds-30-50-40').click();
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();

    expect(store.templateId()).toBe('cds-30-50-40');
    const [long, short] = store.legs();
    expect(long).toMatchObject({ side: 'buy', optionType: 'call', strike: 710, source: 'resolved' });
    expect(short).toMatchObject({ side: 'sell', optionType: 'call', strike: 715, source: 'resolved' });
    expect(store.stageable()).toBe(true);
  });

  it('the trigger shows the picked variant; the sentinel re-pick clears provenance only', async () => {
    stubCallChain(mcp);
    await render();
    openMenu();
    optionById('cds-30-50-40').click();
    await flush();
    fixture.detectChanges();
    expect(el.querySelector('.rh-select-value')!.textContent).toContain('call debit spread 30 50-40');

    // Sentinel pick → provenance clears, legs are the trader's to keep.
    openMenu();
    Array.from(el.querySelectorAll<HTMLButtonElement>('.rh-dropdown-menu-item'))
      .find((n) => n.textContent!.includes('pick a template'))!
      .click();
    fixture.detectChanges();
    expect(store.templateId()).toBeNull();
    expect(store.legs()[0].strike).toBe(710);
  });

  it('an empty family renders the hint and no picker', async () => {
    manageVariants.set([getManageVariant('ccs-30-10-20')!]);
    await render();
    expect(el.textContent).toContain('No spread templates yet');
    expect(el.querySelector('.rh-select-btn')).toBeNull();
  });
});
