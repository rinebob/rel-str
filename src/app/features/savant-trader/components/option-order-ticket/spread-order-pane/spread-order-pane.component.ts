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
 * The legs|params sub-mode switch (F2, #2033): params mode shows the
 * param form (type + DTE + Δ pair) whose edits debounce into
 * SpreadResolutionService — resolved legs land in the same list and
 * stay editable. Templates (F3, #2034) pick a cds/pds variant which
 * resolves through the same orchestrator into the same list.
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
  untracked,
} from '@angular/core';
import { CommonModule } from '@angular/common';

import { OptionType, buildOccContractId } from '@options-contract/contracts';
import { RobinhoodMcpClient } from '../../../../../core/robinhood-mcp/robinhood-mcp-client.service';
import { OptionInstrument } from '../../../../../core/robinhood-mcp/types/robinhood-mcp.types';
import { DsToastService } from '../../../../../shared/ds/ds-toast.service';
import { SpreadOrderStore } from '../../../stores/spread-order.store';
import type { SpreadParamInputs } from '../../../stores/spread-order.store';
import { SpreadResolutionService } from '../../../services/spread-resolution.service';
import { SpreadParamsFormComponent } from './spread-params-form/spread-params-form.component';
import { SpreadTemplateListComponent } from './spread-template-list/spread-template-list.component';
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
import {
  PARAM_DELTA_OPTIONS,
  PARAM_DTE_OPTIONS,
  snapToOptions,
} from '../../../utils/spread-leg.util';
import { formatLocalDate } from '../../../utils/utils';

/** Sub-modes the pane switches between — legs (manual rows), params
 *  (F2 builder), templates (F3 variant list). */
type SubMode = 'legs' | 'params' | 'templates';

/** Per-row resolution status — one entry per leg index. `delta` is the
 *  resolved contract's observed Black-Scholes delta (fetched with the
 *  quote so the legs UI + param sync show actuals, #2033 QA). */
interface LegResolveState {
  loading: boolean;
  error: string | null;
  delta: number | null;
}

@Component({
  selector: 'app-spread-order-pane',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [SpreadOrderStore, SpreadResolutionService],
  imports: [CommonModule, SpreadParamsFormComponent, SpreadTemplateListComponent],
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
  protected readonly resolution = inject(SpreadResolutionService);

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
  // Sub-mode — legs = manual row picks; params = the param form whose
  // edits debounce into the resolver; templates = the cds/pds variant
  // list (F3, #2034).
  // ------------------------------------------------------------------

  protected readonly subMode = signal<SubMode>('legs');

  onSubMode(mode: SubMode): void {
    this.subMode.set(mode);
  }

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
      this.resolution.reset();
      this.instrumentsByExp.set({});
      for (const k of Object.keys(this.instrumentsSeq)) delete this.instrumentsSeq[k];
      this.legResolve.set({});
      this.stageError.set(null);
      this.loadChains(sym);
    });

    // Param resolution can land an expiration the manual rows haven't
    // fetched — load its instruments so the legs-mode selects show the
    // resolved strike instead of an empty pick list.
    effect(() => {
      for (const r of this.resolution.resolution().results ?? []) {
        if (r.kind === 'resolved' && !this.instrumentsByExp()[r.expiration]) {
          void this.loadInstruments(r.expiration);
        }
      }
    });

    // Legs → params sync (#2033 QA): both UIs stay visible together, so
    // a manual leg edit rewrites the param inputs (type/DTE/Δ snapped
    // to the offered grid) — syncParamInputs stays silent on `stale`.
    effect(() => {
      const legs = this.store.legs();
      const patch: Partial<SpreadParamInputs> = {};
      const typedLeg = legs.find((l) => l.side === 'buy' && l.optionType)
        ?? legs.find((l) => l.optionType);
      if (typedLeg?.optionType) patch.type = typedLeg.optionType;
      const exp = legs.find((l) => l.expiration)?.expiration;
      if (exp) patch.dte = snapToOptions(this.daysToExp(exp), PARAM_DTE_OPTIONS);
      const longD = this.observedDelta(legs.findIndex((l) => l.side === 'buy'));
      const shortD = this.observedDelta(legs.findIndex((l) => l.side === 'sell'));
      if (longD != null) patch.longDelta = snapToOptions(Math.abs(longD), PARAM_DELTA_OPTIONS);
      if (shortD != null) patch.shortDelta = snapToOptions(Math.abs(shortD), PARAM_DELTA_OPTIONS);
      // `cur` must be UNTRACKED — reading paramInputs as a dep re-runs
      // this effect on the user's own param edits and clobbers them
      // with legs-derived values (#2033 QA: the sync fought both ways).
      const cur = untracked(() => this.store.paramInputs());
      const changed = (Object.keys(patch) as (keyof SpreadParamInputs)[])
        .some((k) => patch[k] !== cur[k]);
      if (changed) this.store.syncParamInputs(patch);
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
    this.resolution.cancelPending();
  }

  /** Expiration option label — date plus calendar days-to-expiry so the
   *  builder can eyeball DTE without a calendar (#2032 QA refinement). */
  protected expLabel(exp: string): string {
    return `${exp} · ${this.daysToExp(exp)}d`;
  }

  /** Calendar days from today to an expiration — local date (same
   *  convention as the resolver's marketDate). */
  private daysToExp(exp: string): number {
    return Math.round(
      (Date.parse(exp) - Date.parse(formatLocalDate(new Date()))) / 86_400_000,
    );
  }

  /** The leg's observed delta — a per-pick resolve state wins by
   *  PRESENCE (even mid-flight delta:null) so a stale resolution result
   *  can't masquerade as the new pick's delta (#2033 QA). The result
   *  fallback only applies when the slot was never manually resolved. */
  private observedDelta(i: number): number | null {
    if (i < 0) return null;
    const entry = this.legResolve()[i];
    if (entry) return entry.delta;
    const r = this.resolution.resolution().results?.[i];
    return r?.kind === 'resolved' ? (r.delta ?? null) : null;
  }

  /** Per-leg actuals under the pick controls (#2033 QA): DTE derives
   *  from the picked expiration; Δ is the resolved contract's observed
   *  value — '—' until either is known. */
  protected legDteText(i: number): string {
    const exp = this.store.legs()[i]?.expiration;
    return exp ? `${this.daysToExp(exp)}d` : '—';
  }

  protected legDeltaText(i: number): string {
    const d = this.observedDelta(i);
    return d == null ? '—' : `${(Math.abs(d) * 100).toFixed(0)}Δ`;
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
          [0]: { loading: false, error: formatError(err), delta: null },
          [1]: { loading: false, error: formatError(err), delta: null },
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
    this.legResolve.update((m) => ({
      ...m,
      [i]: { loading: true, error: null, delta: null },
    }));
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
          [i]: {
            loading: false,
            error: 'Contract not found or not currently tradable',
            delta: null,
          },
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
      // Quote fetch supplies the observed delta (per-leg actuals +
      // legs→params sync) — a quote miss must not fail the resolve.
      let delta: number | null = null;
      try {
        const quotes = await this.mcpClient.getOptionQuotes([instrument.instrumentId]);
        delta = quotes.get(instrument.instrumentId)?.delta ?? null;
      } catch {
        delta = null;
      }
      if (seq !== this.legResolveSeq[i]) return;
      this.legResolve.update((m) => ({ ...m, [i]: { loading: false, error: null, delta } }));
    } catch (err) {
      if (seq !== this.legResolveSeq[i]) return;
      this.store.setLegContract(i, null);
      this.legResolve.update((m) => ({
        ...m,
        [i]: { loading: false, error: formatError(err), delta: null },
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
