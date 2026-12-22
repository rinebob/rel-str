/**
 * Spread Order Pane — the spread half of the Option tab's mode switch
 * (Topic #942 / task #2032, IMPL-FE Phase A / F1).
 *
 * A two-row leg builder: each row picks side/type/expiration/strike and
 * resolves to a tradable contract through the same
 * get_option_instruments plumbing the single-leg ticket uses (#961).
 * The leg list lives in the component-scoped SpreadOrderStore — the
 * param builder (F2) and templates (F3) write into the same list.
 * Structure validation blocks staging with named messages; a valid
 * pair mints a STAGED OptionOrderTicket (legs [long, short],
 * legIn.phase='pending') persisted via OrderTicketStore.
 *
 * Param/template sub-modes land in F2/F3 — F1 ships the manual leg
 * builder only.
 */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  OnDestroy,
  output,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';

import { OptionType, buildOccContractId } from '@options-contract/contracts';
import { RobinhoodMcpClient } from '../../../../../core/robinhood-mcp/robinhood-mcp-client.service';
import { OptionInstrument } from '../../../../../core/robinhood-mcp/types/robinhood-mcp.types';
import { DsToastService } from '../../../../../shared/ds/ds-toast.service';
import { SpreadOrderStore } from '../../../stores/spread-order.store';
import { OrderTicketStore } from '../../../stores/order-ticket.store';
import { TradingConfig } from '../../../services/order-ticket.types';
import type { SignalOccurrenceLike } from '../../../utils/computed-occurrences';
import {
  chainsToExpirations,
  selectsToInstrumentArgs,
} from '../../../utils/option-contract.util';
import { formatError } from '../../../utils/format-error.util';
import {
  findCardOptionTickets,
  LIVE_OPTION_TICKET_STATUSES,
} from '../../../utils/option-ticket-lookup.util';
import { buildSpreadTicket } from '../../../utils/spread-ticket-staging.util';

/** Per-row resolution status — one entry per leg index. */
interface LegResolveState {
  loading: boolean;
  error: string | null;
}

@Component({
  selector: 'app-spread-order-pane',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [SpreadOrderStore],
  imports: [CommonModule],
  templateUrl: './spread-order-pane.component.html',
  styleUrl: './spread-order-pane.component.scss',
})
export class SpreadOrderPaneComponent implements OnDestroy {
  /** Set when the component is destroyed — a stage that resolves
   *  post-destroy must discard its persisted STAGED doc (same guard
   *  as the single-leg stage, #1017 r2). */
  private destroyed = false;
  private readonly mcpClient = inject(RobinhoodMcpClient);
  private readonly ticketStore = inject(OrderTicketStore);
  private readonly snackBar = inject(DsToastService);
  protected readonly store = inject(SpreadOrderStore);

  /** Underlying ticker the spread trades on. */
  readonly symbol = input.required<string>();

  /** The viewed run id — '' means manual staging (no card provenance). */
  readonly runId = input<string>('');

  /** The card's occurrence set — decisionIds land on a card-staged
   *  spread ticket with the same semantics as the single-leg ticket. */
  readonly signals = input<SignalOccurrenceLike[]>([]);

  /** Live trading config — supplies the account number. */
  readonly tradingConfig = input<TradingConfig | null>(null);

  /** Same payload shape as the single-leg ticket's `staged` — the host
   *  binds both identically. */
  readonly staged = output<{ ticketId: string; created: boolean }>();

  protected readonly manual = computed(() => !this.runId());

  // ------------------------------------------------------------------
  // Chain/instrument data — shared across both rows (a shared expiration
  // fetches once; the strike lists filter per leg type in memory).
  // ------------------------------------------------------------------

  protected readonly expirations = signal<string[]>([]);
  protected readonly chainsLoading = signal(false);
  protected readonly chainsError = signal<string | null>(null);
  private chainsSeq = 0;

  /** Instruments per expiration — the rows' strike pick lists. */
  private readonly instrumentsByExp = signal<Record<string, OptionInstrument[]>>({});
  /** Stale-load guard keyed per expiration — a second load of exp B
   *  must not orphan an in-flight exp A fetch. */
  private readonly instrumentsSeq: Record<string, number> = {};

  /** Per-leg resolution status. */
  protected readonly legResolve = signal<Record<number, LegResolveState>>({});
  private readonly legResolveSeq = [0, 0];

  protected readonly stageError = signal<string | null>(null);
  protected readonly staging = signal(false);

  /** Strike-width readout (display only — not an input, per PRD). */
  protected readonly strikeWidth = computed(() => {
    const [a, b] = this.store.legs();
    if (a?.strike == null || b?.strike == null) return null;
    return Math.abs(a.strike - b.strike);
  });

  constructor() {
    // Symbol change = a different underlying — the whole draft is
    // invalid, so reset (not just stale-flag) and reload the chain.
    effect(() => {
      const sym = this.symbol();
      this.store.reset();
      this.instrumentsByExp.set({});
      for (const k of Object.keys(this.instrumentsSeq)) delete this.instrumentsSeq[k];
      this.legResolve.set({});
      this.stageError.set(null);
      this.loadChains(sym);
    });
  }

  // ------------------------------------------------------------------
  // Leg-row edits
  // ------------------------------------------------------------------

  onLegSide(i: number, side: 'buy' | 'sell'): void {
    this.store.editLeg(i, { side });
  }

  onLegType(i: number, optionType: 'call' | 'put'): void {
    this.store.editLeg(i, { optionType });
    void this.maybeResolve(i);
  }

  onLegExpiration(i: number, event: Event): void {
    const expiration = (event.target as HTMLSelectElement).value;
    this.store.editLeg(i, { expiration: expiration || null });
    if (expiration) void this.loadInstruments(expiration);
    void this.maybeResolve(i);
  }

  onLegStrike(i: number, event: Event): void {
    const raw = (event.target as HTMLSelectElement).value;
    this.store.editLeg(i, { strike: raw === '' ? null : Number(raw) });
    void this.maybeResolve(i);
  }

  ngOnDestroy(): void {
    this.destroyed = true;
  }

  /** Expiration option label — date plus calendar days-to-expiry so the
   *  builder can eyeball DTE without a calendar (#2032 QA refinement). */
  protected expLabel(exp: string): string {
    const today = new Date().toISOString().slice(0, 10);
    const days = Math.round((Date.parse(exp) - Date.parse(today)) / 86_400_000);
    return `${exp} · ${days}d`;
  }

  /** Strikes at the leg's expiration, filtered to its option type —
   *  same single-expiration page-size assumption as the single-leg
   *  ticket (IMPL-948). */
  protected legStrikes(i: number): number[] {
    const leg = this.store.legs()[i];
    if (!leg?.expiration || !leg.optionType) return [];
    const rows = this.instrumentsByExp()[leg.expiration] ?? [];
    return [
      ...new Set(
        rows
          .filter((r) => r.type === leg.optionType && r.strikePrice != null)
          .map((r) => r.strikePrice as number),
      ),
    ].sort((a, b) => a - b);
  }

  // ------------------------------------------------------------------
  // Loads + contract resolution
  // ------------------------------------------------------------------

  private async loadChains(symbol: string): Promise<void> {
    const seq = ++this.chainsSeq;
    this.chainsLoading.set(true);
    this.chainsError.set(null);
    try {
      const chains = await this.mcpClient.getOptionChains(symbol.toUpperCase());
      if (seq === this.chainsSeq) this.expirations.set(chainsToExpirations(chains));
    } catch (err) {
      if (seq === this.chainsSeq) this.chainsError.set(formatError(err));
    } finally {
      if (seq === this.chainsSeq) this.chainsLoading.set(false);
    }
  }

  retryChains(): void {
    void this.loadChains(this.symbol());
  }

  private async loadInstruments(expiration: string): Promise<void> {
    const seq = (this.instrumentsSeq[expiration] = (this.instrumentsSeq[expiration] ?? 0) + 1);
    try {
      const list = await this.mcpClient.getOptionInstruments({
        chainSymbol: this.symbol().toUpperCase(),
        expirationDates: [expiration],
      });
      if (seq !== this.instrumentsSeq[expiration]) return;
      this.instrumentsByExp.update((m) => ({ ...m, [expiration]: list }));
    } catch (err) {
      // Instruments are the strike pick list — surface on both rows'
      // resolve state rather than a third channel.
      if (seq !== this.instrumentsSeq[expiration]) {
        this.legResolve.update((m) => ({
          ...m,
          [0]: { loading: false, error: formatError(err) },
          [1]: { loading: false, error: formatError(err) },
        }));
      }
    }
  }

  /** Resolve a fully-picked row to its contract — mirrors the
   *  single-leg ticket's resolve (first match; v1 has no
   *  adjusted-contract discriminator). The narrowed refetch is the
   *  deliberate tradability probe — the cached instrumentsByExp list
   *  already holds the strike, but a contract absent from the live
   *  instrument response isn't stageable (same as the single-leg
   *  ticket's resolve). */
  private async maybeResolve(i: number): Promise<void> {
    const leg = this.store.legs()[i];
    if (!leg?.optionType || !leg.expiration || leg.strike == null) return;
    const seq = ++this.legResolveSeq[i];
    this.legResolve.update((m) => ({ ...m, [i]: { loading: true, error: null } }));
    try {
      const instruments = await this.mcpClient.getOptionInstruments(
        selectsToInstrumentArgs(
          this.symbol(),
          leg.expiration,
          leg.strike,
          leg.optionType,
        ),
      );
      if (seq !== this.legResolveSeq[i]) return;
      const instrument = instruments[0];
      if (!instrument) {
        this.store.setLegContract(i, null);
        this.legResolve.update((m) => ({
          ...m,
          [i]: { loading: false, error: 'Contract not found or not currently tradable' },
        }));
        return;
      }
      const occSymbol = buildOccContractId(
        this.symbol(),
        leg.expiration,
        leg.optionType === 'call' ? OptionType.CALL : OptionType.PUT,
        leg.strike,
      );
      this.store.setLegContract(i, { occSymbol, optionId: instrument.instrumentId });
      this.legResolve.update((m) => ({ ...m, [i]: { loading: false, error: null } }));
    } catch (err) {
      if (seq !== this.legResolveSeq[i]) return;
      this.store.setLegContract(i, null);
      this.legResolve.update((m) => ({
        ...m,
        [i]: { loading: false, error: formatError(err) },
      }));
    }
  }

  // ------------------------------------------------------------------
  // Staging
  // ------------------------------------------------------------------

  protected readonly accountNumber = computed(
    () => this.tradingConfig()?.accountNumber ?? '',
  );

  async stage(): Promise<void> {
    if (!this.store.stageable()) return;
    this.stageError.set(null);
    const accountNumber = this.accountNumber();
    if (!accountNumber) {
      const msg = 'No trading account configured';
      this.stageError.set(msg);
      this.snackBar.open(msg, 'Dismiss', { duration: 5000 });
      return;
    }
    // Card-mode block — one open option order per card, same rule the
    // single-leg signal lane enforces. Manual mode never blocks
    // (parallel orders are user intent).
    if (!this.manual()) {
      const blocker = findCardOptionTickets({
        symbol: this.symbol(),
        signals: this.signals(),
        runId: this.runId(),
        ticketsBySymbol: this.ticketStore.ticketsBySymbol(),
      }).find((t) => LIVE_OPTION_TICKET_STATUSES.has(t.status));
      if (blocker) {
        const msg = `${this.symbol()}: a live option order already exists for this card`;
        this.stageError.set(msg);
        this.snackBar.open(msg, 'Dismiss', { duration: 5000 });
        return;
      }
    }
    const ticket = buildSpreadTicket(this.symbol(), this.store.legs(), {
      accountNumber,
      now: new Date(),
      buildRefId: () => crypto.randomUUID(),
      runId: this.runId() || undefined,
      signals: this.signals(),
    });
    if (!ticket) {
      const msg = 'Spread is not stageable — resolve both legs first';
      this.stageError.set(msg);
      return;
    }
    this.staging.set(true);
    try {
      const ok = await this.ticketStore.stageTicketAndWait(ticket);
      if (!ok) {
        this.stageError.set('Failed to stage the spread ticket');
        return;
      }
      if (this.destroyed) {
        // Dialog closed mid-stage — the emit would land on a destroyed
        // binding; discard the persisted STAGED doc rather than leak it.
        this.ticketStore.discardIfStaged(ticket.id);
        return;
      }
      this.staged.emit({ ticketId: ticket.id, created: true });
      this.snackBar.open(
        `${this.symbol()} spread staged — ${ticket.legs[0].symbol} / ${ticket.legs[1].symbol}`,
        'Dismiss',
        { duration: 4000 },
      );
    } finally {
      this.staging.set(false);
    }
  }
}
