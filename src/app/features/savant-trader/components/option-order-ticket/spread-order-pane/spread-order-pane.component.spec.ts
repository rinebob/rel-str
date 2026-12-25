/**
 * SpreadOrderPaneComponent (Topic #942 / task #2032) — thin DOM-level
 * coverage: the two-row builder renders, named validation messages
 * surface, resolution lands contracts per row, and a stageable pair
 * mints a STAGED two-leg ticket with legIn pending. Logic coverage
 * lives in the store + util specs (TEST-FE seam).
 */
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection, signal, computed } from '@angular/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';

import { SpreadOrderPaneComponent } from './spread-order-pane.component';
import { RobinhoodMcpClient } from '../../../../../core/robinhood-mcp/robinhood-mcp-client.service';
import { OrderTicketStore } from '../../../stores/order-ticket.store';
import { StrategyManageStore } from '../../../stores/strategy-manage.store';
import { getManageVariant } from '@manage/variant-catalog';
import { DsToastService } from '../../../../../shared/ds/ds-toast.service';
import type {
  OptionChain,
  OptionInstrument,
  OptionInstrumentFilters,
  OptionQuote,
} from '../../../../../core/robinhood-mcp/types/robinhood-mcp.types';
import {
  InstrumentType,
  OrderSource,
  OrderTicket,
  OptionOrderTicket,
  OrderTicketStatus,
  TradingConfig,
} from '../../../services/order-ticket.types';
import { SignalDirection, SignalTimeframe } from '../../../common/constants';
import { buildStOccurrenceDecisionId } from '../../../services/firestore-helpers';
import type { SignalOccurrenceLike } from '../../../utils/computed-occurrences';
import {
  PARAM_DTE_OPTIONS,
  snapToOptions,
} from '../../../utils/spread-leg.util';
import { formatLocalDate } from '../../../utils/utils';

const SYMBOL = 'QQQ';
const EXP = '2027-01-15';

const config: TradingConfig = {
  accountNumber: 'agentic-account',
  defaultDollarAmount: 100,
  updatedAt: '2026-12-19T12:00:00Z',
};

function signalOccurrence(): SignalOccurrenceLike {
  return {
    symbol: SYMBOL,
    direction: SignalDirection.LONG,
    timeframe: SignalTimeframe.DAILY,
    signalType: 'D_ZONE_V1_UPTICK',
    barDate: '2026-12-19',
    closePrice: 601.5,
  };
}

function chains(): OptionChain[] {
  return [{ chainId: 'chain-1', symbol: SYMBOL, expirationDates: [EXP, '2027-02-19'] }];
}

function instrument(over: Partial<OptionInstrument> = {}): OptionInstrument {
  return {
    instrumentId: 'inst-x',
    chainId: 'chain-1',
    chainSymbol: SYMBOL,
    expirationDate: EXP,
    strikePrice: 560,
    type: 'call',
    ...over,
  };
}

/** Instruments at EXP — the strike pick list; a filtered call resolves
 *  to the matching contract. */
const AT_EXP: OptionInstrument[] = [
  instrument({ instrumentId: 'inst-560c', strikePrice: 560, type: 'call' }),
  instrument({ instrumentId: 'inst-580c', strikePrice: 580, type: 'call' }),
  instrument({ instrumentId: 'inst-560p', strikePrice: 560, type: 'put' }),
  instrument({ instrumentId: 'inst-580p', strikePrice: 580, type: 'put' }),
];

describe('SpreadOrderPaneComponent', () => {
  let fixture: ComponentFixture<SpreadOrderPaneComponent>;
  let component: SpreadOrderPaneComponent;
  let el: HTMLElement;

  let mcp: {
    getOptionChains: jest.Mock<Promise<OptionChain[]>, [string]>;
    getOptionInstruments: jest.Mock<Promise<OptionInstrument[]>, [OptionInstrumentFilters]>;
    getOptionQuotes: jest.Mock<Promise<Map<string, OptionQuote>>, [string[]]>;
  };
  let tickets: ReturnType<typeof signal<Record<string, OrderTicket>>>;
  let ticketsBySymbol: ReturnType<typeof computed<Record<string, OrderTicket[]>>>;
  let store: {
    tickets: typeof tickets;
    ticketsBySymbol: typeof ticketsBySymbol;
    stageTicketAndWait: jest.Mock<Promise<boolean>, [OrderTicket]>;
    discardIfStaged: jest.Mock;
  };
  let snackBar: { open: jest.Mock };
  let stagedEvents: Array<{ ticketId: string; created: boolean }>;

  const flush = () => new Promise<void>((r) => setTimeout(r, 0));

  const q = <T extends HTMLElement = HTMLElement>(testid: string): T | null =>
    el.querySelector(`[data-testid="${testid}"]`);

  function select(testid: string, value: string): void {
    const sel = q<HTMLSelectElement>(testid)!;
    sel.value = value;
    sel.dispatchEvent(new Event('change'));
  }

  async function render(opts: { manual?: boolean } = {}): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [SpreadOrderPaneComponent],
      providers: [
        provideZonelessChangeDetection(),
        provideNoopAnimations(),
        { provide: RobinhoodMcpClient, useValue: mcp },
        { provide: OrderTicketStore, useValue: store },
        { provide: DsToastService, useValue: snackBar },
        { provide: StrategyManageStore, useValue: { variants: signal([getManageVariant('cds-30-50-40')!]) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SpreadOrderPaneComponent);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    stagedEvents = [];
    component.staged.subscribe((e) => stagedEvents.push(e));
    fixture.componentRef.setInput('symbol', SYMBOL);
    fixture.componentRef.setInput('tradingConfig', config);
    if (!opts.manual) {
      fixture.componentRef.setInput('runId', 'run-1');
      fixture.componentRef.setInput('signals', [signalOccurrence()]);
    }
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
  }

  /** Drive a full row: type pill → expiration select → strike select. */
  async function pickLeg(
    i: number,
    type: 'call' | 'put',
    strike: number,
  ): Promise<void> {
    q<HTMLButtonElement>(`leg-${i}-${type}`)!.click();
    fixture.detectChanges();
    select(`leg-${i}-exp`, EXP);
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
    select(`leg-${i}-strike`, String(strike));
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();
  }

  beforeEach(() => {
    mcp = {
      getOptionChains: jest.fn(async (_s: string) => chains()),
      getOptionInstruments: jest.fn(async (f: OptionInstrumentFilters) =>
        f.strikePrice != null
          ? AT_EXP.filter(
              (r) => r.strikePrice === f.strikePrice && r.type === f.type,
            )
          : AT_EXP,
      ),
      getOptionQuotes: jest.fn(
        async (ids: string[]) =>
          new Map<string, OptionQuote>(
            ids.map((id) => [
              id,
              {
                instrumentId: id,
                lastTradePrice: 2.4,
                previousClose: 2.4,
                delta: 0.52,
              },
            ]),
          ),
      ),
    };
    tickets = signal<Record<string, OrderTicket>>({});
    ticketsBySymbol = computed(() => {
      const grouped: Record<string, OrderTicket[]> = {};
      for (const t of Object.values(tickets())) {
        (grouped[t.symbol] ??= []).push(t);
      }
      return grouped;
    });
    store = {
      tickets,
      ticketsBySymbol,
      stageTicketAndWait: jest.fn(async (t: OrderTicket) => {
        tickets.update((m) => ({ ...m, [t.id]: t }));
        return true;
      }),
      discardIfStaged: jest.fn(),
    };
    snackBar = { open: jest.fn() };
  });

  it('renders two leg rows with named pick-missing violations', async () => {
    await render();

    expect(q('leg-card-0')).toBeTruthy();
    expect(q('leg-card-1')).toBeTruthy();
    expect(q('leg-title-0')!.textContent).toContain('Long');
    expect(q('leg-title-1')!.textContent).toContain('Short');
    const errors = q('spread-errors')!;
    expect(errors.textContent).toContain('Leg 1: pick call or put');
    expect(errors.textContent).toContain('Leg 2: pick a strike');
    expect(q('stage-spread-btn')!.hasAttribute('disabled')).toBe(true);
  });

  it('labels each expiration option with calendar days-to-expiry', async () => {
    await render();

    const options = Array.from(
      q<HTMLSelectElement>('leg-0-exp')!.querySelectorAll('option'),
    ).map((o) => o.textContent!.trim());
    expect(options.some((o) => /^2027-01-15 · \d+d$/.test(o))).toBe(true);
    expect(options.some((o) => /^2027-02-19 · \d+d$/.test(o))).toBe(true);
  });

  it('populates the strike list per row after an expiration pick', async () => {
    await render();

    q<HTMLButtonElement>('leg-0-call')!.click();
    select('leg-0-exp', EXP);
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();

    const options = Array.from(
      q<HTMLSelectElement>('leg-0-strike')!.querySelectorAll('option'),
    ).map((o) => o.value);
    expect(options).toContain('560');
    expect(options).toContain('580');
  });

  it('resolves a picked row to its contract and stages a two-leg ticket', async () => {
    await render();

    await pickLeg(0, 'call', 560);
    await pickLeg(1, 'call', 580);

    expect(q('leg-0-contract')!.textContent).toContain('C00560000');
    expect(q('leg-1-contract')!.textContent).toContain('C00580000');
    expect(q('spread-kind')!.textContent).toContain('Call debit spread');
    expect(q('spread-width')!.textContent).toContain('20');
    expect(q('spread-errors')).toBeNull();
    expect(q('stage-spread-btn')!.hasAttribute('disabled')).toBe(false);

    q('stage-spread-btn')!.click();
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();

    expect(store.stageTicketAndWait).toHaveBeenCalledTimes(1);
    const ticket = store.stageTicketAndWait.mock.calls[0][0] as OptionOrderTicket;
    expect(ticket.status).toBe(OrderTicketStatus.STAGED);
    expect(ticket.legs).toHaveLength(2);
    expect(ticket.legs.map((l) => l.side)).toEqual(['buy', 'sell']);
    expect(ticket.legIn).toEqual({
      phase: 'pending', legs: { long: {} }, attempts: 0,
    });
    expect(stagedEvents).toEqual([{ ticketId: ticket.id, created: true }]);
  });

  it('keeps staging blocked on an inverted strike order', async () => {
    await render();

    // Long 580 / short 560 — a credit shape; validation names it.
    await pickLeg(0, 'call', 580);
    await pickLeg(1, 'call', 560);

    const errors = q('spread-errors')!;
    expect(errors.textContent).toContain(
      'the long strike must be below the short strike',
    );
    expect(q('stage-spread-btn')!.hasAttribute('disabled')).toBe(true);
    expect(store.stageTicketAndWait).not.toHaveBeenCalled();
  });

  it('blocks staging on a live card option ticket', async () => {
    await render();
    // Seed the store map with a live single-leg card ticket — the
    // one-open-option-order-per-card rule mirrors the single-leg lane.
    const liveCardTicket: OptionOrderTicket = {
      id: 'liv_t1',
      refId: 'ref-1',
      source: OrderSource.SIGNAL_PIPELINE,
      status: OrderTicketStatus.SUBMITTED,
      accountNumber: 'agentic-account',
      side: 'buy',
      orderType: 'limit',
      timeInForce: 'gfd',
      marketHours: 'regular_hours',
      createdAt: '2026-12-19T18:30:00Z',
      updatedAt: '2026-12-19T18:30:00Z',
      instrumentType: InstrumentType.OPTION,
      symbol: SYMBOL,
      legs: [
        { side: 'buy', symbol: 'QQQ270115C00560000', optionId: 'inst-560c', positionEffect: 'open' },
      ],
      quantity: '1',
      signalContext: {
        signalType: 'D_ZONE_V1_UPTICK',
        barDate: '2026-12-19',
        timeframe: SignalTimeframe.DAILY,
        direction: SignalDirection.LONG,
        decisionId: buildStOccurrenceDecisionId(
          'run-1', SYMBOL, SignalTimeframe.DAILY, 'D_ZONE_V1_UPTICK',
        ),
      },
    };
    tickets.update((m) => ({ ...m, [liveCardTicket.id]: liveCardTicket }));

    await pickLeg(0, 'call', 560);
    await pickLeg(1, 'call', 580);
    q('stage-spread-btn')!.click();
    fixture.detectChanges();
    await flush();

    expect(store.stageTicketAndWait).not.toHaveBeenCalled();
    expect(q('spread-stage-error')!.textContent).toContain('live option order already exists');
  });

  it('discards the persisted ticket when the dialog closes mid-stage', async () => {
    await render({ manual: true });
    await pickLeg(0, 'call', 560);
    await pickLeg(1, 'call', 580);

    // Hold the stage write open, destroy the host, then let it land —
    // the post-destroy guard must discard the STAGED doc, not emit.
    let resolveStage!: (ok: boolean) => void;
    store.stageTicketAndWait.mockReturnValue(
      new Promise<boolean>((r) => { resolveStage = r; }),
    );
    q('stage-spread-btn')!.click();
    fixture.destroy();
    resolveStage(true);
    await flush();

    expect(store.discardIfStaged).toHaveBeenCalledTimes(1);
    expect(stagedEvents).toHaveLength(0);
  });

  it('shows the swap-sides control in manual mode and flips both rows', async () => {
    await render({ manual: true });
    const swap = q('swap-sides-btn')!;
    expect(swap).toBeTruthy();

    swap.click();
    fixture.detectChanges();

    expect(q('leg-title-0')!.textContent).toContain('Short');
    expect(q('leg-title-1')!.textContent).toContain('Long');
  });

  it('hides the swap-sides control on a card-seeded pane', async () => {
    await render();

    expect(q('swap-sides-btn')).toBeNull();
  });

  // ------------------------------------------------------------------
  // Params sub-mode (F2, #2033)
  // ------------------------------------------------------------------

  it('switches to params mode and shows the param form', async () => {
    await render();

    q<HTMLButtonElement>('submode-params')!.click();
    fixture.detectChanges();

    expect(q('param-form')).toBeTruthy();
    expect(q('param-type-call')).toBeTruthy();
    expect(q('param-dte')).toBeTruthy();
    expect(q('param-long-delta')).toBeTruthy();
    expect(q('param-short-delta')).toBeTruthy();
    expect(q('param-resolve-btn')).toBeTruthy();
    // The leg list stays rendered — resolution lands in it.
    expect(q('leg-card-0')).toBeTruthy();
  });

  // ------------------------------------------------------------------
  // Templates sub-mode (F3, #2034) — dark-launched: the pill is hidden
  // (QA #2098, variant-model rethink), the wiring stays live.
  // ------------------------------------------------------------------

  it('hides the templates pill — legs and params only', async () => {
    await render();

    expect(q('submode-legs')).toBeTruthy();
    expect(q('submode-params')).toBeTruthy();
    expect(q('submode-templates')).toBeNull();
  });

  it('still mounts the variant list when templates mode is entered programmatically', async () => {
    await render();

    fixture.componentInstance.onSubMode('templates');
    fixture.detectChanges();

    expect(q('template-list')).toBeTruthy();
    expect(q('template-picker')).toBeTruthy();
    // The leg list stays rendered — a pick resolves into it.
    expect(q('leg-card-0')).toBeTruthy();
  });

  // ------------------------------------------------------------------
  // Legs → params sync + per-leg actuals (#2033 QA)
  // ------------------------------------------------------------------

  it('syncs the params UI with manual leg picks — type, snapped DTE, observed Δs', async () => {
    await render({ manual: true });
    await pickLeg(0, 'call', 560);
    await pickLeg(1, 'call', 580);

    const params = (component as any).store.paramInputs();
    expect(params.type).toBe('call');
    const days = Math.round(
      (Date.parse(EXP) - Date.parse(formatLocalDate(new Date()))) / 86_400_000,
    );
    expect(params.dte).toBe(snapToOptions(days, PARAM_DTE_OPTIONS));
    // Quotes mock yields observed 0.52 → snaps onto the 0.50 grid cell.
    expect(params.longDelta).toBe(0.5);
    expect(params.shortDelta).toBe(0.5);
  });

  it('shows actual DTE + observed delta under each leg', async () => {
    await render({ manual: true });
    await pickLeg(0, 'call', 560);

    const facts = q('leg-0-facts')!.textContent!;
    expect(facts).toMatch(/DTE \d+d/);
    expect(facts).toContain('52Δ');
    // An unpicked row reports unknowns, not fabricated values.
    expect(q('leg-1-facts')!.textContent).toContain('DTE —');
    expect(q('leg-1-facts')!.textContent).toContain('Δ —');
  });

  it('a param edit is not clobbered by the legs→params sync effect', async () => {
    await render({ manual: true });
    // A picked leg lands an observed delta (0.52 → param snaps to 0.50).
    await pickLeg(0, 'call', 560);
    const store = (component as any).store;
    expect(store.paramInputs().longDelta).toBe(0.5);

    // The user's own param pick must survive — the effect fires only
    // on leg-side changes, never on the paramInputs it reads/writes.
    store.setParam({ longDelta: 0.7 });
    fixture.detectChanges();
    await flush();
    fixture.detectChanges();

    expect(store.paramInputs().longDelta).toBe(0.7);
  });
});
