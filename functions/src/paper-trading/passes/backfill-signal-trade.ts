/**
 * @topic #553 — Paper Trading Infra (task #1575)
 *
 * Historical signal mint: a picked signal occurrence becomes a REAL
 * PaperTrade — entry fill at the signal-bar close (SDS_BARS provenance),
 * marks backfilled from stored bars, the full curated variant set walked
 * forward day-by-day in memory with the same evaluator + governing
 * policy the nightly pass runs, the real ledger close (applyExitFill)
 * when a run fires, then one atomic commit of marks + final run state +
 * mirror. Same ledger, same math as live trades — the mint is a time
 * machine, not a parallel analysis universe.
 *
 * Intentional divergences from the nightly eval pass (same evaluators +
 * policy, different substrate):
 * - Entry-day eval is skipped (walk starts at the bar AFTER the signal
 *   bar) — mirrors `replaySignalToRow`'s convention, not the nightly
 *   pass's "evaluate today's mark" (a live trade exists before the pass;
 *   a backfill's entry already IS that bar's close).
 * - The walk BREAKS at the first real close — nightly keeps shadow runs
 *   evaluating on closed trades only while marks land, and mark-pass
 *   coverage for closed trades is deferred, so this is equivalent today.
 * - Unusable bars (non-finite close, defined non-final `barStatus`) are
 *   SKIPPED as marks rather than counted — the nightly convention adapted
 *   to a summary-less walk. The SIGNAL entry bar only refuses a corrupt
 *   close: interim flags admit (#1754 — stale flags must not strand
 *   mintable signals).
 * - Missing-SMA `ma-close` skips warn once per run (expected for
 *   early-history picks) instead of accumulating summary errors.
 * - Fills carry `SDS_BARS` provenance (bars, not a quote provider).
 *
 * Failure model — every partial state is self-healing:
 * - `applyEntryFill` committed but walk/commit never ran → an OPEN doc
 *   missing the marks the walk owns (one per usable stored bar after
 *   entry); a re-mint RESUMES it — but only a mint-seeded doc (entry
 *   fill at the signal-bar date via `SDS_BARS`): live auto-ingest
 *   shares the deterministic tradeId and a foreign doc must dedupe,
 *   never replay pre-entry history. The audit is mark-derived rather
 *   than `lastMarkedAt`-based because the nightly mark-pass stamps that
 *   field on every OPEN signal trade — it must not mask a crashed mint.
 * - `applyExitFill` runs BEFORE the backfill commit — nightly's
 *   close→annotate order: a missed commit leaves a CLOSED trade the
 *   nightly repair path annotates from the exit fill; a failed exit
 *   leaves an unwalked OPEN trade the next mint resumes.
 * - Ticket staged then mint fails BEFORE the ledger entry lands →
 *   `markFailed`; after the entry exists the ticket stays filled — the
 *   ledger is the truth. An `already exists` race does no transition at
 *   all (the winning mint owns markFilled).
 *
 * Signal-expression fan-out (task #1843): the accept mints the whole
 * cohort, not just the equity leg —
 * - ONE `st-position-groups` doc minted BEFORE the emits
 *   (`groups.create` self-dedupes on sameOrigin + membersCovered, so a
 *   resume/re-accept adopts the existing id); member tickets carry
 *   `origin.positionGroupId`, the trade `dims.positionGroupId`.
 * - Equity size is `$1000 / signalBarClose` fractional shares.
 * - One STAGED `pap_` ticket per `SIGNAL_EXPRESSION_VARIANT_LISTS[side]`
 *   entry — terms carry the frozen `expressionLegs` recipe +
 *   `dollarAmount: 1000` + `signalDate`; emitted post-entry so a
 *   pre-entry failure strands no option tickets. Seeded
 *   `{signalDedupeKey}:{variantId}` ids make re-emit a dedupe.
 * - `signalBarDate < today` (PT) → `fillSignalExpressionTickets` drains
 *   the just-staged ids inline, best-effort — failures leave them staged
 *   and the accept still succeeds. Same-day signals stay staged for the
 *   noon-PT `expressionFillPass`.
 */

import { createLogger } from '../engine/logging';
import type { OhlcBar } from '../../common/market-data-types';
import { TradeSide } from '@common';
import { OptionQuoteSource } from '@options/common';
import {
  AUTO_PAPER_USER_ID,
  CURATED_GOVERNING_POLICY,
  CURATED_VARIANT_KEYS,
  DEFAULT_TRAILING_STOP_KEY,
  PaperTradeSource,
  PaperTradeStatus,
  type MintResult,
  type PaperFill,
  type PaperMark,
  type PaperTrade,
  type SignalPick,
  type VariantExitEvent,
  type VariantRun,
} from '@paper-trading/contracts';
import {
  buildAccountId,
  buildTradeId,
  signalDedupeKey,
  signalTradeDesc,
  EQUITY_TRADE_DESC,
  MINTABLE_SIGNAL_TYPE_RE,
} from '@paper-trading/ids';
import { stSignalOccurrenceId, stTicketId } from '@st/ids';
import { normalizeStSignalDirection, type StSignal } from '@st/signals';
import {
  SIGNAL_EXPRESSION_VARIANT_LISTS,
  getReplayVariant,
} from '@options-replay/templates';
import type { OptionLeg } from '@options-replay/contracts';
import type { StOrderTicketEmitter } from '../../order-tickets/st-order-ticket-writer';
import type { StPositionGroupEmitter } from '../../position-groups/st-position-group-writer';
import { calendarDaysBetween, getMarketDatePT } from '../../common/pt-date-utils';
import {
  computeExitPnl,
  type ApplyFillResult,
  type EntryFillInput,
  type ExitFillInput,
} from '../ledger';
import type { CommitBackfilledTradeUpdate } from '../repository';
import {
  evaluateVariant,
  isIndependentCloser,
  parseVariantKey,
} from '../exits/registry';
import { selectGoverningRun, smaIndicatorsFor } from '../exits/governing-policy';

const logger = createLogger('BackfillSignalTrade');

// ── Types ─────────────────────────────────────────────────────────────────

export interface BackfillSignalTradeDeps {
  /** Read the canonical `st-signals` occurrence doc. */
  getSignal(occurrenceId: string): Promise<StSignal | null>;
  /** Stored daily bars for the symbol — must be `d`-ascending (the
   *  `getCachedBarsFromSymbolData` loader sorts; the walk is
   *  order-sensitive). */
  getBars(symbol: string): Promise<OhlcBar[]>;
  /** Mint dedupe + resume check — the deterministic tradeId exists? */
  getTrade(tradeId: string): Promise<PaperTrade | null>;
  applyEntryFill(input: EntryFillInput): Promise<ApplyFillResult>;
  applyExitFill(input: ExitFillInput): Promise<ApplyFillResult>;
  /** One atomic write of the walk state onto the committed trade. */
  commitBackfill(tradeId: string, update: CommitBackfilledTradeUpdate): Promise<void>;
  /** Canonical `st-order-tickets` emitter — fail-soft like live ingest. */
  tickets?: Pick<StOrderTicketEmitter, 'emit' | 'markFilled' | 'markFailed'>;
  /** Position-group emitter — one group per accept fans the equity +
   *  staged expression members out under a shared id (#1843). `create()`
   *  self-dedupes (sameOrigin + membersCovered → adopts the existing id),
   *  so a resume/re-accept never spawns a sibling group. */
  groups?: Pick<StPositionGroupEmitter, 'create'>;
  /** Expression-fill seam (#1844): drains just-staged tickets when the
   *  signal date predates today. Optional — an absent dep leaves tickets
   *  staged for the noon-PT pass; the call itself is best-effort. */
  fillSignalExpressionTickets?(ticketIds: string[], marketDate: string): Promise<unknown>;
  /** Options-enabled gate (#1950): false → Stock-Only Mint — the cohort
   *  emits zero expression tickets (they would only go `unfillable` at
   *  fill). Absent dep preserves legacy behavior (every symbol treated
   *  as enabled). */
  isOptionsEnabledSymbol?(symbol: string): Promise<boolean>;
  now(): Date;
}

/** A bar whose close can honestly stand in as a mark: finite, and not a
 *  flagged interim bar when the source carries `barStatus` (absent = treat
 *  as final — the stored corpus predates the flag). Interim marks are
 *  skipped mid-walk so a developing bar's mark is written on its final
 *  print; the ENTRY gate deliberately admits interim bars (#1754 — stale
 *  flags on old dates must not strand mintable signals). */
function isUsableBar(b: OhlcBar): boolean {
  return Number.isFinite(b.c) && (b.barStatus === undefined || b.barStatus === 1);
}

/** Index of the last stored bar on/before `date` (d-ascending corpus) —
 *  the action-day mint's entry bar; -1 when nothing is old enough. */
function lastBarIdxOnOrBefore(bars: OhlcBar[], date: string): number {
  for (let i = bars.length - 1; i >= 0; i--) {
    if (bars[i].d <= date) return i;
  }
  return -1;
}

// ── Mint ──────────────────────────────────────────────────────────────────

/**
 * Mint one picked signal occurrence into a real PaperTrade — backdated at
 * the signal bar by default, or entered at the last trading day's marks
 * when the pick carries `entryAsOf: 'action-day'` (#2005). Returns a
 * MintResult — per-item failures never throw to the caller.
 */
export async function backfillSignalTrade(
  item: SignalPick,
  deps: BackfillSignalTradeDeps,
): Promise<MintResult> {
  const signalId = signalDedupeKey(item.symbol, item.signalType, item.signalBarDate);
  let tradeId = '';
  let ticketId: string | null = null;
  // Tracks whether a ledger entry exists — a failed mint may only
  // markFailed a ticket when the entry never landed; once the trade
  // exists the ticket's "filled" is the truth.
  let entryCommitted = false;
  const nowDate = deps.now();
  const now = nowDate.toISOString();
  const marketDate = getMarketDatePT(nowDate);
  // #2005 entry basis — one named predicate for the basis branch.
  const actionDayEntry = item.entryAsOf === 'action-day';
  try {
    const desc = signalTradeDesc(item.signalType); // throws on unsupported type
    tradeId = buildTradeId(
      new Date(`${item.signalBarDate}T12:00:00Z`),
      'sig',
      item.symbol,
      desc,
    );

    const existing = await deps.getTrade(tradeId);
    // Terminal states are complete — dedupe without a bars read.
    if (existing && existing.status !== PaperTradeStatus.OPEN) {
      return { signalId, tradeId, status: 'deduped' };
    }
    // Only a doc THIS mint seeded is resumable. The deterministic
    // tradeId also collides with live auto-ingest for the same signal —
    // that doc filled on its dispatch date from a live quote (RH_MCP),
    // not at the signal-bar close from SDS_BARS. Resuming it would walk
    // bars before the real entry and could mint an exit dated before the
    // entry fill — foreign docs dedupe, never resume.
    // 'action-day' mints fill at the last trading day ≤ marketDate —
    // unknowable before the bars read, so the resume check admits any
    // mint-priced entry on/before the market date.
    const seededEntry = existing?.fills.find(
      (f) =>
        f.role === 'entry' &&
        f.quoteSource === OptionQuoteSource.SDS_BARS &&
        (actionDayEntry ? f.date <= marketDate : f.date === item.signalBarDate),
    );
    const mintSeeded = existing !== null && seededEntry !== undefined;
    // An OPEN doc needs the marks audit below: the walk owns one mark
    // per usable stored bar after entry, so any missing mark means a
    // crashed mint (entry-only or nightly-marked) the re-mint resumes
    // idempotently. Auditing marks — not lastMarkedAt — because the
    // nightly mark-pass stamps that field on every OPEN signal trade.
    // (Date-keyed audit limit: a nightly EOD mark is indistinguishable
    // from a walk mark — PaperMark carries no provenance — so a crashed
    // mint fully covered by nightly stamps reads as walked. Near-
    // equivalent outcome: nightly ran the same evaluator on the same
    // closes.)
    if (existing && !mintSeeded) {
      return { signalId, tradeId, status: 'deduped' };
    }

    const bars = await deps.getBars(item.symbol);
    for (let i = 1; i < bars.length; i++) {
      if (bars[i].d <= bars[i - 1].d) {
        return {
          signalId,
          tradeId,
          status: 'error',
          error: `${item.symbol} bars not d-ascending at index ${i} — refusing to walk unordered history`,
        };
      }
    }
    // #2005 entry basis — 'action-day' enters at the last stored bar on or
    // before the action day's market date (a weekend/holiday click lands on
    // Friday's close); absent/'signal-bar' enters at the signal's own bar.
    // Every entry-side read keys on entryDate; provenance ids, ticket
    // contexts, and trade.signalBarDate keep the signal's date. A resume
    // keys on the STORED entry fill — ledger truth — so re-mints audit
    // bars since the real entry, not since today's action-day resolution.
    const entryIdx = seededEntry
      ? bars.findIndex((b) => b.d === seededEntry.date)
      : actionDayEntry
        ? lastBarIdxOnOrBefore(bars, marketDate)
        : bars.findIndex((b) => b.d === item.signalBarDate);
    if (entryIdx < 0) {
      return {
        signalId,
        tradeId,
        status: 'error',
        error:
          actionDayEntry
            ? `no stored bar on/before ${marketDate} for ${item.symbol}`
            : `no stored bar on ${item.signalBarDate} for ${item.symbol}`,
      };
    }
    const entryBar = bars[entryIdx];
    const entryDate = entryBar.d;
    // Never mint an entry before the signal existed — a future-dated
    // pick or a stale corpus (last stored bar predates the firing) is a
    // caller/data bug, not a mintable shape.
    if (actionDayEntry && entryDate < item.signalBarDate) {
      return {
        signalId,
        tradeId,
        status: 'error',
        error: `action-day entry ${entryDate} predates signal bar ${item.signalBarDate} for ${item.symbol}`,
      };
    }
    // #1754 decision: interim-flagged bars mint — stored barStatus flags go
    // stale (finalize misses some docs), and the close is real stored data.
    // A genuinely-developing bar enters at its latest print, the honest
    // fill at accept time. Only corrupt closes refuse.
    if (!Number.isFinite(entryBar.c) || entryBar.c <= 0) {
      return {
        signalId,
        tradeId,
        status: 'error',
        error: `entry bar ${entryDate} unusable (non-finite/non-positive close)`,
      };
    }
    // $1000 fractional-share sizing (#1843) — RH supports fractional equity.
    const qty = 1000 / entryBar.c;

    // Post-entry bars the walk may mark — for action-day entry the
    // corpus tail IS the entry; anything after is past the action day,
    // mints no mark, and can't count as "missing" on the resume audit.
    const postEntryBars = bars
      .slice(entryIdx + 1)
      .filter((b) => !actionDayEntry || b.d <= marketDate);
    if (
      existing &&
      !postEntryBars.some((b) => isUsableBar(b) && existing.marks?.[b.d] === undefined)
    ) {
      return { signalId, tradeId, status: 'deduped' };
    }

    const occurrenceId = stSignalOccurrenceId(item.symbol, item.signalBarDate, item.signalType);
    const persisted = await deps.getSignal(occurrenceId);
    let signal: StSignal;
    if (persisted) {
      // A doc whose identity fields disagree with the pick is corrupt —
      // minting from it would stamp a side/type that contradicts the id.
      if (
        persisted.symbol !== item.symbol ||
        persisted.barDate !== item.signalBarDate ||
        persisted.signalType !== item.signalType
      ) {
        return {
          signalId,
          tradeId,
          status: 'error',
          error: `signal doc ${occurrenceId} identity mismatch (${persisted.symbol}/${persisted.signalType}/${persisted.barDate})`,
        };
      }
      signal = persisted;
    } else {
      // Doc-free mint (#1767): the symbol-review pane curates COMPUTED
      // candidates — no st-signals doc backs them (the ledger persists
      // only what a nightly run happens to detect). Every field the mint
      // stamps on the trade is derivable from the pick itself.
      signal = synthesizeComputedSignal(item);
    }
    // Legacy docs persist 'LONG'/'SHORT' — normalize; an unparseable
    // direction is corrupt data, not a long.
    const side = normalizeStSignalDirection(signal.direction);
    if (!side) {
      return {
        signalId,
        tradeId,
        status: 'error',
        error: `signal ${occurrenceId} has unparseable direction '${signal.direction}'`,
      };
    }

    // Fan-out anchors BEFORE the emits so member tickets carry
    // origin.positionGroupId (#1661 convention). Deterministic member ids
    // mean a resume/re-accept re-mints the same list — create() adopts the
    // existing doc rather than spawning a sibling grp-02. Fail-soft: a
    // create miss mints the cohort ungrouped rather than blocking it.
    // Options-enabled gate (#1950): a symbol outside the enabled set gets
    // a Stock-Only Mint — no expression seeds → empty member list → zero
    // staged tickets (they could only die `unfillable` at fill). Absent
    // dep = legacy full emission. The check is live: a resume after the
    // set shrank emits no expressions while the existing group keeps its
    // earlier member claims — the member list can name tickets that were
    // never emitted (phantom claims; informational only — nothing reads
    // them back to mint).
    const optionsEnabled = deps.isOptionsEnabledSymbol
      ? await deps.isOptionsEnabledSymbol(item.symbol)
      : true;
    const variantIds = optionsEnabled ? SIGNAL_EXPRESSION_VARIANT_LISTS[side] : [];
    const expressionSeeds = variantIds.map((v) => `${signalId}:${v}`);
    const positionGroupId =
      existing?.positionGroupId ??
      (await createPositionGroup(deps, item, occurrenceId, tradeId, expressionSeeds, entryDate, now));

    // Canonical pick ticket BEFORE the ledger write (live-ingest order);
    // auto:false marks a manual pick, idSeed dedupes a retried emit.
    // Fail-soft — a ticket miss never blocks the mint. Runs on the resume
    // path too: a prior mint may have crashed before its emit landed.
    ticketId = await emitPickTicket({
      deps, item, tradeId, occurrenceId, side, signal, now, qty, positionGroupId,
    });

    let trade: PaperTrade;
    if (existing) {
      trade = existing;
      entryCommitted = true;
    } else {
      const entry = await deps.applyEntryFill({
        userId: AUTO_PAPER_USER_ID,
        tradeId,
        order: { side, type: 'MARKET', quantity: qty },
        legs: [
          {
            kind: 'share',
            side,
            quantity: qty,
            multiplier: 1,
            entryMark: entryBar.c,
            lastMark: entryBar.c,
          },
        ],
        fill: {
          fillId: `entry-${tradeId}`,
          role: 'entry',
          date: entryDate,
          price: entryBar.c,
          quantity: qty,
          quoteSource: OptionQuoteSource.SDS_BARS,
        },
        underlyingClose: entryBar.c,
        dims: {
          source: PaperTradeSource.SIGNAL,
          symbol: item.symbol,
          expression: EQUITY_TRADE_DESC,
          governingVariant: DEFAULT_TRAILING_STOP_KEY, // policy fallback seed
          variantKeys: [...CURATED_VARIANT_KEYS],
          signalId,
          governingPolicy: CURATED_GOVERNING_POLICY,
          ...(positionGroupId ? { positionGroupId } : {}),
        },
        tradeOverrides: {
          signalType: item.signalType,
          signalTimeframe: signal.timeframe,
          signalBarDate: item.signalBarDate,
          signalStatus: signal.status,
          signalRunId: signal.sourceRunId,
          signalIndicators: signal.indicators,
        },
        now,
      });
      trade = entry.trade;
      entryCommitted = true;
    }
    // Stored ledger truth — on a resume this can disagree with today's
    // bars (a corrected close), and the ticket + walk must follow what
    // the ledger actually filled at. The mint is single-leg by contract;
    // a doc that doesn't match is corrupt, not resumable.
    const entryFill = trade.fills.find((f) => f.role === 'entry');
    if (!entryFill || trade.legs.length !== 1) {
      return {
        signalId,
        tradeId,
        status: 'error',
        error: `${tradeId} is missing its entry fill or has != 1 leg — corrupt ledger doc`,
      };
    }
    if (ticketId && deps.tickets) {
      await deps.tickets
        .markFilled(
          ticketId,
          { averagePrice: entryFill.price, filledQty: entryFill.quantity, filledAt: now },
          now,
        )
        .catch((err) =>
          logger.warn(
            `pick ticket markFilled failed ${ticketId}: ${err instanceof Error ? err.message : String(err)}`,
          ),
        );
    }

    // Staged expression tickets — post-entry so a pre-entry failure strands
    // no option tickets; the seeded ids dedupe on resume. The noon-PT
    // expression-fill pass (or the inline drain below) resolves each frozen
    // recipe into a contract-sized option order.
    const exprTicketIds = await emitExpressionTickets({
      deps, item, side, occurrenceId, signal, positionGroupId, variantIds, expressionSeeds, entryDate, now,
    });

    // ── In-memory forward walk (see header for intentional divergences) ──
    // A resume RE-SEEDS runs rather than continuing the doc's state —
    // the nightly eval pass may have advanced watermarks on an unwalked
    // doc, and replaying old bars against advanced state can
    // false-trigger exits. The walk is a deterministic replay from
    // entry; the doc's keys carry its seeded set.
    const runs: VariantRun[] = trade.variantRuns.map((r) => ({
      variantKey: r.variantKey,
      governing: r.variantKey === DEFAULT_TRAILING_STOP_KEY,
      state: 'ACTIVE',
      workingState: {},
    }));
    const marks: Record<string, PaperMark> = { ...trade.marks };
    const skippedSma = new Set<string>();
    let mirror = trade.governingVariant;
    let exitFill: PaperFill | undefined;
    let closed = false;
    let lastMark = entryBar.c;
    let lastMarkDate = entryBar.d;

    for (const b of postEntryBars) {
      if (!isUsableBar(b)) continue; // never mint a corrupt/interim mark
      marks[b.d] = { mark: b.c, underlyingClose: b.c };
      lastMark = b.c;
      lastMarkDate = b.d;
      const actives = runs.filter((r) => r.state === 'ACTIVE');
      const indicators = smaIndicatorsFor(actives, bars, b.d);
      const pick = selectGoverningRun(actives, {
        trade,
        mark: b.c,
        ...(indicators ? { indicators } : {}),
      });
      for (const r of runs) {
        r.governing = r.state === 'ACTIVE' && r.variantKey === pick?.variantKey;
      }
      if (pick) mirror = pick.variantKey;

      const daysHeld = calendarDaysBetween(entryDate, b.d);
      for (const run of runs) {
        if (run.state !== 'ACTIVE') continue;
        const def = parseVariantKey(run.variantKey);
        // Never fire blind — missing SMA history skips the ma-close run.
        if (
          def?.family === 'ma-close' &&
          indicators?.sma?.[def.params.period] === undefined
        ) {
          if (!skippedSma.has(run.variantKey)) {
            skippedSma.add(run.variantKey);
            logger.warn(
              `${tradeId}: ${run.variantKey} skipped — SMA window incomplete for part of the walk`,
            );
          }
          continue;
        }
        let out;
        try {
          out = evaluateVariant({
            trade,
            mark: b.c,
            date: b.d,
            daysHeld,
            run,
            underlyingClose: b.c,
            ...(indicators ? { indicators } : {}),
          });
        } catch (err) {
          // Per-run isolation — mirror the nightly pass.
          logger.warn(
            `${tradeId}/${run.variantKey}@${b.d}: ${err instanceof Error ? err.message : String(err)}`,
          );
          continue;
        }
        if (!out.trigger) {
          if (out.workingState) run.workingState = out.workingState;
          continue;
        }
        const evt: VariantExitEvent = {
          date: b.d,
          price: b.c,
          pnl: computeExitPnl(entryFill, b.c, trade.order.side, trade.legs),
          daysHeld,
        };
        run.state = 'EXITED';
        run.exitEvent = evt;
        if (!closed && (run.governing || isIndependentCloser(run.variantKey))) {
          exitFill = {
            fillId: `exit-${tradeId}-${run.variantKey}-${b.d}`,
            role: 'exit',
            date: b.d,
            price: b.c,
            quantity: trade.order.quantity,
            quoteSource: OptionQuoteSource.SDS_BARS,
          };
          mirror = run.variantKey; // attribution names the actual closer
          closed = true;
        }
      }
      if (closed) break;
    }

    // Ledger close BEFORE the state commit (nightly's close→annotate
    // order — a missed commit leaves a CLOSED trade the nightly repair
    // path annotates from the exit fill, not an OPEN one with a dead
    // governing run).
    if (exitFill) {
      await deps.applyExitFill({
        userId: AUTO_PAPER_USER_ID,
        tradeId,
        fill: exitFill,
        now,
      });
    }
    await deps.commitBackfill(tradeId, {
      marks,
      // Single-leg mint — the leg mark walks with the last close (the
      // exit bar's close when closed, matching what applyExitFill wrote).
      legs: [{ ...trade.legs[0], lastMark }],
      variantRuns: runs,
      governingVariant: mirror,
      lastMarkedAt: lastMarkDate,
      // Resume-stamp: a pre-#1843 minted doc gains its group id here.
      ...(positionGroupId ? { positionGroupId } : {}),
      ...(closed
        ? {}
        : { unrealizedPnl: computeExitPnl(entryFill, lastMark, trade.order.side, trade.legs) }),
    });

    // Backdated accept → the entry date already passed; drain the
    // just-staged tickets inline rather than wait for the noon-PT pass.
    // Best-effort: a fill failure leaves them staged (accept unaffected);
    // the fill module dedupes re-runs on the same ids. Same-day entries
    // stay staged — the noon pass owns today. The comparison keys on the
    // ENTRY date: an action-day pick on a trading day resolves to today's
    // bar and stays staged even when the signal itself is older.
    if (
      deps.fillSignalExpressionTickets &&
      exprTicketIds.length > 0 &&
      entryDate < marketDate
    ) {
      try {
        await deps.fillSignalExpressionTickets(exprTicketIds, marketDate);
      } catch (err) {
        logger.warn(
          `signal-expr drain failed ${signalId}: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    return { signalId, tradeId, status: 'created' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // A concurrent mint's ledger dedupe ('already exists') reads as a
    // deduped result. No ticket transition here — the winning mint
    // already stamped markFilled with the real fill price; a second
    // markFilled would overwrite it (filled←filled is a legal
    // transition).
    if (/already exists/i.test(msg)) {
      return { signalId, tradeId: tradeId || undefined, status: 'deduped' };
    }
    if (ticketId && deps.tickets && !entryCommitted) {
      await deps.tickets
        .markFailed(ticketId, { category: 'paper-fill', message: msg }, now)
        .catch(() => {});
    }
    logger.warn(`backfill ${signalId}: ${msg}`);
    return { signalId, tradeId: tradeId || undefined, status: 'error', error: msg };
  }
}

/**
 * Build the StSignal-shaped payload a doc-free mint stamps on the trade —
 * the symbol-review pane's contract is that a computed candidate IS the
 * signal (#1767). Every field the mint consumes is derivable from the
 * pick: direction from the `_LONG|_SHORT` suffix, timeframe from the
 * `D_`/`2D_` prefix (MINTABLE_SIGNAL_TYPE_RE already gates both), status CONFIRMED
 * (stored-bar mints are closed-period by construction), and the
 * 'symbol-review' runId marks pane provenance — it can't collide with a
 * real run id. The pick's ibs carries through to signalIndicators when
 * the candidate payload supplied it.
 */
function synthesizeComputedSignal(item: SignalPick): StSignal {
  const m = MINTABLE_SIGNAL_TYPE_RE.exec(item.signalType);
  // signalTradeDesc threw upstream on the same regex — unreachable, but a
  // synthesized direction must never guess.
  if (!m) {
    throw new Error(`synthesizeComputedSignal: unsupported signal type '${item.signalType}'`);
  }
  return {
    symbol: item.symbol,
    signalType: item.signalType,
    barDate: item.signalBarDate,
    marketDate: item.signalBarDate,
    direction: m[3] === 'LONG' ? TradeSide.LONG : TradeSide.SHORT,
    // m[1] is 'D' | '2D' — the #1825 regex carries the timeframe group.
    timeframe: m[1] as StSignal['timeframe'],
    indicators: item.ibs != null ? { ibs: item.ibs } : {},
    status: 'CONFIRMED',
    sourceRunId: 'symbol-review',
    runIds: [],
    ticketIds: [],
    positionGroupIds: [],
    createdAt: '',
    updatedAt: '',
  };
}

/**
 * Mint `st-position-groups/{SYM}-{YYMMDD}-grp-{NN}` covering the equity
 * trade + every staged expression ticket. Null when the dep is absent or
 * the write fails — the cohort mints ungrouped rather than blocking.
 */
async function createPositionGroup(
  deps: BackfillSignalTradeDeps,
  item: SignalPick,
  occurrenceId: string,
  tradeId: string,
  expressionSeeds: string[],
  entryDate: string,
  now: string,
): Promise<string | null> {
  if (!deps.groups) return null;
  try {
    return await deps.groups.create({
      symbol: item.symbol,
      // The group documents the action — {SYM}-{YYMMDD}-grp-{NN} dates at
      // the ENTRY day (the action date for action-day mints; the signal
      // bar otherwise, byte-identical to before).
      idDate: new Date(`${entryDate}T12:00:00Z`),
      origin: { type: 'signal', signalId: occurrenceId },
      mode: 'paper',
      userId: AUTO_PAPER_USER_ID,
      memberTicketIds: [
        stTicketId('paper', tradeId),
        ...expressionSeeds.map((seed) => stTicketId('paper', seed)),
      ],
      memberTradeIds: [tradeId],
      rollups: { openCount: 1, closedCount: 0 },
      now,
    });
  } catch (err) {
    logger.warn(
      `position-group create failed ${tradeId}: ${err instanceof Error ? err.message : String(err)}`,
    );
    return null;
  }
}

/**
 * One staged `pap_` ticket per `SIGNAL_EXPRESSION_VARIANT_LISTS[side]`
 * entry — the frozen recipe (`expressionLegs` verbatim, never re-derived)
 * + $1000 notional the fill path resolves to contracts at fill time.
 * Debit structures only (the lists' drift guard pins that), so every
 * ticket is `side: 'buy'`. Per-ticket fail-soft — a failed emit warns and
 * the id stays out of the returned list (the drain only sees landed ids).
 */
async function emitExpressionTickets(args: {
  deps: BackfillSignalTradeDeps;
  item: SignalPick;
  side: TradeSide;
  occurrenceId: string;
  signal: StSignal;
  positionGroupId: string | null;
  variantIds: readonly string[];
  expressionSeeds: string[];
  entryDate: string;
  now: string;
}): Promise<string[]> {
  const { deps, item, occurrenceId, signal, positionGroupId, variantIds, expressionSeeds, entryDate, now } = args;
  if (!deps.tickets) return [];
  const ids: string[] = [];
  for (const [i, variantId] of variantIds.entries()) {
    const variant = getReplayVariant(variantId);
    if (!variant) {
      // Unreachable — validateSignalExpressionLists pins every listed id.
      logger.warn(`signal-expr variant '${variantId}' missing from registry — skipped`);
      continue;
    }
    try {
      const id = await deps.tickets.emit({
        mode: 'paper',
        idSeed: expressionSeeds[i],
        origin: {
          type: 'signal',
          signalId: occurrenceId,
          runId: signal.sourceRunId,
          ...(positionGroupId ? { positionGroupId } : {}),
        },
        auto: false, // curated accept, not an automated capture
        terms: {
          symbol: item.symbol,
          side: 'buy', // buy-to-open the debit structure
          instrument: 'option',
          dollarAmount: 1000,
          orderType: 'market',
          timeInForce: 'gfd',
          marketHours: 'regular_hours',
          // The drift guard pins option-only legs — the filter just
          // narrows the VariantLeg union for the terms type.
          expressionLegs: variant.legs.filter((l): l is OptionLeg => l.kind === 'option'),
          expressionVariantId: variantId,
          // The resolution coordinate, not provenance — the fill branch
          // keys on signalDate vs marketDate. The cohort resolves at the
          // ENTRY day so the option legs share the equity fill's basis
          // (signalContext.barDate below keeps the signal's date).
          signalDate: entryDate,
        },
        accountTarget: buildAccountId(AUTO_PAPER_USER_ID),
        userId: AUTO_PAPER_USER_ID,
        signalContext: {
          signalType: item.signalType,
          barDate: item.signalBarDate,
          timeframe: signal.timeframe,
          direction: signal.direction,
        },
        now,
      });
      if (id) ids.push(id);
    } catch (err) {
      logger.warn(
        `expression ticket emit failed ${variantId}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  return ids;
}

async function emitPickTicket(args: {
  deps: BackfillSignalTradeDeps;
  item: SignalPick;
  tradeId: string;
  occurrenceId: string;
  side: TradeSide;
  signal: StSignal;
  now: string;
  qty: number;
  positionGroupId: string | null;
}): Promise<string | null> {
  const { deps, item, tradeId, occurrenceId, side, signal, now, qty, positionGroupId } = args;
  if (!deps.tickets) return null;
  try {
    return await deps.tickets.emit({
      mode: 'paper',
      idSeed: tradeId,
      origin: {
        type: 'signal',
        signalId: occurrenceId,
        runId: signal.sourceRunId,
        ...(positionGroupId ? { positionGroupId } : {}),
      },
      auto: false, // manual pick, not an automated capture
      terms: {
        symbol: item.symbol,
        side: side === TradeSide.SHORT ? 'sell' : 'buy',
        instrument: 'equity',
        quantity: qty,
        orderType: 'market',
        timeInForce: 'gfd',
        marketHours: 'regular_hours',
      },
      accountTarget: buildAccountId(AUTO_PAPER_USER_ID),
      userId: AUTO_PAPER_USER_ID,
      signalContext: {
        signalType: item.signalType,
        barDate: item.signalBarDate,
        timeframe: signal.timeframe,
        direction: signal.direction,
      },
      now,
    });
  } catch (err) {
    logger.warn(
      `pick ticket emit failed ${tradeId}: ${err instanceof Error ? err.message : String(err)}`,
    );
    return null;
  }
}
