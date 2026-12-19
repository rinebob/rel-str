/**
 * @topic #553 — Paper Trading Infra (task #1575)
 *
 * Integration tests for the historical backfill mint: a picked signal
 * occurrence becomes a real PaperTrade — entry fill at the signal-bar
 * close (SDS_BARS), marks backfilled over stored bars, all curated
 * variant runs walked forward in memory, committed once, then the real
 * ledger close when the walk fires. Deps are injected; the ledger runs
 * REAL applyEntryFill/applyExitFill over an in-memory txn store so the
 * consistency pin against replaySignalToRow is honest.
 */

import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { TradeSide } from '../../../shared/common';
import { OptionQuoteSource } from '../../../shared/options-common';
import {
  AUTO_PAPER_USER_ID,
  CURATED_GOVERNING_POLICY,
  CURATED_VARIANT_KEYS,
  DEFAULT_TRAILING_STOP_KEY,
  PaperTradeSource,
  PaperTradeStatus,
  type PaperAccount,
  type PaperTrade,
  type SignalPick,
} from '../../../shared/paper-trading-contracts';
import {
  buildAccountId,
  buildTradeId,
  EQUITY_TRADE_DESC,
  signalDedupeKey,
  signalTradeDesc,
} from '../../../shared/paper-trading-ids';
import { stSignalOccurrenceId } from '../../../shared/st-ids';
import type { OhlcBar } from '../../../functions/src/common/market-data-types';
import type { StSignal } from '../../../shared/st-signals';
import { StSignalDirection } from '../../../functions/src/st-cloud-function/signals';
import { applyEntryFill, applyExitFill, type EntryFillInput, type ExitFillInput } from '../../../functions/src/paper-trading/ledger';
import { backfillSignalTrade, type BackfillSignalTradeDeps } from '../../../functions/src/paper-trading/passes/backfill-signal-trade';
import { handleGeneratePaperSignalTrades, type GeneratePaperSignalTradesDeps } from '../../../functions/src/paper-trading/signal-trade-callables';
import { replaySignalToRow } from '../../../functions/src/paper-trading/analysis/replay';
import { SIGNAL_EXPRESSION_VARIANT_LISTS, getReplayVariant } from '../../../shared/options-replay-templates';
import type { EmitPositionGroupInput } from '../../../functions/src/position-groups/st-position-group-writer';

// ── Fixtures ─────────────────────────────────────────────────────────────────

const SYM = 'QQQM';
const BAR_DATE = '2026-01-05'; // entry (signal) bar
const SIG_TYPE = 'D_ST_TREND_RIDER_V2_LONG';
const PICK: SignalPick = { symbol: SYM, signalBarDate: BAR_DATE, signalType: SIG_TYPE };

function bar(d: string, c: number): OhlcBar {
  return { d, o: c, h: c, l: c, c };
}

function makeSignal(overrides: Partial<StSignal> = {}): StSignal {
  return {
    symbol: SYM,
    signalType: SIG_TYPE,
    barDate: BAR_DATE,
    marketDate: BAR_DATE,
    direction: TradeSide.LONG,
    timeframe: 'D' as StSignal['timeframe'],
    indicators: { zoneV1: 3 },
    status: 'CONFIRMED' as StSignal['status'],
    sourceRunId: 'run-1',
    runIds: ['run-1'],
    ticketIds: [],
    positionGroupIds: [],
    createdAt: '2026-01-05T00:00:00Z',
    updatedAt: '2026-01-05T00:00:00Z',
    ...overrides,
  };
}

// ── Faithful in-memory ledger (real applyEntryFill/applyExitFill) ────────────

interface Store {
  trades: Map<string, PaperTrade>;
  accounts: Map<string, PaperAccount>;
  backfillCommits: { tradeId: string; update: Record<string, unknown> }[];
  ticketsEmitted: Record<string, unknown>[];
  ticketsFilled: { ticketId: string; fill: { filledQty?: number } }[];
  ticketsFailed: string[];
  groupsCreated: EmitPositionGroupInput[];
  fillCalls: { ticketIds: string[]; marketDate: string }[];
  entryInputs: EntryFillInput[];
  exitInputs: ExitFillInput[];
  /** Symbols passed to isOptionsEnabledSymbol — pins the dep-arg contract. */
  enabledChecks: string[];
}

function makeDeps(opts: {
  signal?: StSignal | null;
  bars?: OhlcBar[];
  ticketsFail?: boolean;
  groupsFail?: boolean;
  noGroups?: boolean;
  fillThrows?: boolean;
  noFill?: boolean;
  /** Options-enabled gate (#1950) — undefined wires NO dep (legacy full
   *  emission); true/false pins the check's verdict per symbol; 'throw'
   *  makes the dep reject (transient read failure). */
  optionsEnabled?: boolean | 'throw';
  now?: string;
}) {
  const store: Store = {
    trades: new Map(),
    accounts: new Map(),
    backfillCommits: [],
    ticketsEmitted: [],
    ticketsFilled: [],
    ticketsFailed: [],
    groupsCreated: [],
    fillCalls: [],
    entryInputs: [],
    exitInputs: [],
    enabledChecks: [],
  };

  const txn = {
    getTrade: async (id: string) => store.trades.get(id) ?? null,
    getAccount: async (uid: string) => store.accounts.get(buildAccountId(uid)) ?? null,
    write: async (plan: { accountId: string; account: PaperAccount; tradeId: string; trade: PaperTrade }) => {
      store.accounts.set(plan.accountId, plan.account);
      store.trades.set(plan.tradeId, plan.trade);
    },
  };
  const ledger = { transact: async <T>(cb: (t: typeof txn) => Promise<T>) => cb(txn) };

  const deps: BackfillSignalTradeDeps = {
    getSignal: async () => opts.signal === undefined ? makeSignal() : opts.signal,
    getBars: async () => opts.bars ?? [],
    getTrade: async (id) => store.trades.get(id) ?? null,
    applyEntryFill: async (input) => {
      store.entryInputs.push(input);
      return applyEntryFill(input, ledger);
    },
    applyExitFill: async (input) => {
      store.exitInputs.push(input);
      return applyExitFill(input, ledger);
    },
    commitBackfill: async (tradeId, update) => {
      store.backfillCommits.push({ tradeId, update: update as Record<string, unknown> });
      const t = store.trades.get(tradeId)!;
      store.trades.set(tradeId, { ...t, ...update });
    },
    tickets: {
      emit: async (input) => {
        if (opts.ticketsFail) throw new Error('tickets down');
        store.ticketsEmitted.push(input as unknown as Record<string, unknown>);
        return `pap_${input.idSeed}`;
      },
      markFilled: async (ticketId: string, fill: { filledQty?: number }) => {
        store.ticketsFilled.push({ ticketId, fill });
        return { applied: true, ticketId, to: 'filled' as const };
      },
      markFailed: async (ticketId: string) => {
        store.ticketsFailed.push(ticketId);
        return { applied: true, ticketId, to: 'failed' as const };
      },
    } satisfies NonNullable<BackfillSignalTradeDeps['tickets']>,
    ...(opts.noGroups
      ? {}
      : {
          groups: {
            create: async (input: EmitPositionGroupInput) => {
              store.groupsCreated.push(input);
              return opts.groupsFail ? null : 'QQQM-260105-grp-01';
            },
          },
        }),
    ...(opts.noFill
      ? {}
      : {
          fillSignalExpressionTickets: async (ticketIds: string[], marketDate: string) => {
            store.fillCalls.push({ ticketIds, marketDate });
            if (opts.fillThrows) throw new Error('fill module down');
          },
        }),
    ...(opts.optionsEnabled === undefined
      ? {}
      : {
          isOptionsEnabledSymbol: async (symbol: string) => {
            store.enabledChecks.push(symbol);
            if (opts.optionsEnabled === 'throw') throw new Error('st-config read failed');
            return opts.optionsEnabled as boolean;
          },
        }),
    now: () => new Date(opts.now ?? '2026-02-01T12:00:00Z'),
  };
  return { deps, store };
}

function tradeIdFor(pick: SignalPick = PICK): string {
  return buildTradeId(
    new Date(`${pick.signalBarDate}T12:00:00Z`),
    'sig',
    pick.symbol,
    signalTradeDesc(pick.signalType),
  );
}

// ── backfillSignalTrade ──────────────────────────────────────────────────────

describe('backfillSignalTrade', () => {
  it('mints entry at signal-bar close via SDS_BARS with the curated set + policy marker', async () => {
    // 30 prior flat bars (SMA-20 = 100), entry at 100, then a rising tape.
    const bars = [
      ...Array.from({ length: 30 }, (_, i) => bar(`2025-12-${String(i + 1).padStart(2, '0')}`, 100)),
      bar(BAR_DATE, 100),
      bar('2026-01-06', 110),
      bar('2026-01-07', 120),
      bar('2026-01-08', 130),
      bar('2026-01-09', 140),
      bar('2026-01-12', 155), // target-50 (150) fires here
      bar('2026-01-13', 160),
    ];
    const { deps, store } = makeDeps({ bars });
    const res = await backfillSignalTrade(PICK, deps);

    assert.equal(res.status, 'created');
    assert.equal(res.tradeId, tradeIdFor());
    assert.equal(res.signalId, signalDedupeKey(SYM, SIG_TYPE, BAR_DATE));

    const entry = store.entryInputs[0];
    assert.equal(entry.tradeId, tradeIdFor());
    assert.equal(entry.userId, AUTO_PAPER_USER_ID);
    assert.equal(entry.fill.role, 'entry');
    assert.equal(entry.fill.price, 100); // signal-bar close
    assert.equal(entry.fill.date, BAR_DATE);
    assert.equal(entry.fill.quoteSource, OptionQuoteSource.SDS_BARS);
    assert.equal(entry.fill.rawQuoteRef, undefined);
    assert.equal(entry.underlyingClose, 100);
    assert.deepEqual(entry.dims.variantKeys, [...CURATED_VARIANT_KEYS]);
    assert.equal(entry.dims.governingVariant, 'trailing-8'); // policy fallback seed
    assert.equal(entry.dims.governingPolicy, CURATED_GOVERNING_POLICY);
    assert.equal(entry.dims.source, PaperTradeSource.SIGNAL);
    assert.equal(entry.dims.signalId, signalDedupeKey(SYM, SIG_TYPE, BAR_DATE));
    assert.equal(entry.order.side, TradeSide.LONG);
    assert.equal(entry.legs[0].kind, 'share');

    const minted = store.trades.get(tradeIdFor())!;
    assert.equal(minted.governingPolicy, CURATED_GOVERNING_POLICY); // marker on the doc
    assert.equal(minted.status, PaperTradeStatus.CLOSED); // target-50 fired
    const exitFill = minted.fills.find((f) => f.role === 'exit')!;
    assert.equal(exitFill.date, '2026-01-12');
    assert.equal(exitFill.price, 155);
    assert.equal(exitFill.quoteSource, OptionQuoteSource.SDS_BARS);
    assert.equal(minted.governingVariant, 'target-50'); // closer attribution mirror

    const target = minted.variantRuns.find((r) => r.variantKey === 'target-50')!;
    assert.equal(target.state, 'EXITED');
    assert.equal(target.exitEvent?.date, '2026-01-12');
    assert.equal(target.exitEvent?.price, 155);

    // Walk stopped at the firing bar — later bar's mark never lands.
    assert.equal(minted.marks['2026-01-13'], undefined);
    assert.equal(minted.marks['2026-01-12'].mark, 155);
  });

  it('governing trailing-8 closes on breach day; same-day triggers shadow-record', async () => {
    // 30 prior flat 100 bars → sma20=100. Entry 100, then gap to 90.
    const bars = [
      ...Array.from({ length: 30 }, (_, i) => bar(`2025-12-${String(i + 1).padStart(2, '0')}`, 100)),
      bar(BAR_DATE, 100),
      bar('2026-01-06', 90),
      bar('2026-01-07', 91),
    ];
    const { deps, store } = makeDeps({ bars });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'created');

    const minted = store.trades.get(tradeIdFor())!;
    assert.equal(minted.status, PaperTradeStatus.CLOSED);
    // Policy picked trailing-8 (deepest 92 < entry → fallback trailing-8):
    // trailing-5 fired first in array order → shadow; trailing-8 closes;
    // ma-close-20 (sma=100, mark 90 < 100) fires same-day → shadow.
    assert.equal(store.exitInputs.length, 1);
    assert.equal(store.exitInputs[0].fill.price, 90);
    assert.equal(store.exitInputs[0].fill.date, '2026-01-06');
    assert.equal(minted.governingVariant, 'trailing-8');

    const byKey = Object.fromEntries(minted.variantRuns.map((r) => [r.variantKey, r]));
    assert.equal(byKey['trailing-5'].state, 'EXITED');
    assert.equal(byKey['trailing-5'].exitEvent?.price, 90);
    assert.equal(byKey['trailing-8'].state, 'EXITED');
    assert.equal(byKey['ma-close-20'].state, 'EXITED');
    // Insufficient history → these runs stayed ACTIVE (no blind fire).
    assert.equal(byKey['ma-close-50'].state, 'ACTIVE');
    assert.equal(byKey['ma-close-100'].state, 'ACTIVE');
    assert.equal(byKey['target-50'].state, 'ACTIVE');
    // Only ONE commit carrying marks + final runs, before the exit fill.
    assert.equal(store.backfillCommits.length, 1);
    assert.equal(minted.marks['2026-01-07'], undefined);
  });

  it('never-fires stays OPEN with all marks committed and ratcheted runs', async () => {
    const bars = [
      ...Array.from({ length: 30 }, (_, i) => bar(`2025-12-${String(i + 1).padStart(2, '0')}`, 100)),
      bar(BAR_DATE, 100),
      bar('2026-01-06', 102),
      bar('2026-01-07', 104),
      bar('2026-01-08', 103),
      bar('2026-01-09', 106),
    ];
    const { deps, store } = makeDeps({ bars });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'created');

    const minted = store.trades.get(tradeIdFor())!;
    assert.equal(minted.status, PaperTradeStatus.OPEN);
    assert.equal(store.exitInputs.length, 0);
    assert.equal(store.backfillCommits.length, 1);
    // Every post-entry bar landed a mark.
    assert.deepEqual(Object.keys(minted.marks).sort(), [
      BAR_DATE, '2026-01-06', '2026-01-07', '2026-01-08', '2026-01-09',
    ]);
    // Trailing runs ratcheted the high watermark to the 106 peak.
    const t8 = minted.variantRuns.find((r) => r.variantKey === 'trailing-8')!;
    assert.equal(t8.state, 'ACTIVE');
    assert.equal(t8.workingState.highWaterMark, 106);
    // unrealizedPnl stamped from the last mark: (106 - 100) * 10 shares ($1000/close).
    assert.equal(minted.unrealizedPnl, 60);
    // Leg mark + lastMarkedAt walked to the final bar (the resume seam's
    // walked discriminator lives on lastMarkedAt).
    assert.equal(minted.legs[0].lastMark, 106);
    assert.equal(minted.lastMarkedAt, '2026-01-09');
    // The mirror tracks the last policy pick, not a stale seed.
    assert.equal(typeof minted.governingVariant, 'string');
  });

  it('signal bar is the last stored bar → OPEN immediately, entry mark only', async () => {
    const bars = [bar(BAR_DATE, 100)];
    const { deps, store } = makeDeps({ bars });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'created');
    const minted = store.trades.get(tradeIdFor())!;
    assert.equal(minted.status, PaperTradeStatus.OPEN);
    assert.deepEqual(Object.keys(minted.marks), [BAR_DATE]);
    assert.equal(minted.unrealizedPnl, 0);
    assert.equal(minted.lastMarkedAt, BAR_DATE);
  });

  it('interim-flagged signal bar mints at its stored close (#1754 — stale flags must not strand signals)', async () => {
    const bars = [{ ...bar(BAR_DATE, 100), barStatus: 0 as const }];
    const { deps, store } = makeDeps({ bars });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'created');
    const minted = store.trades.get(tradeIdFor())!;
    assert.equal(minted.fills.find((f) => f.role === 'entry')!.price, 100);
    assert.deepEqual(Object.keys(minted.marks), [BAR_DATE]);
  });

  it('dedupes a re-minted pick — no second entry', async () => {
    const bars = [bar(BAR_DATE, 100), bar('2026-01-06', 101)];
    const { deps, store } = makeDeps({ bars });
    const first = await backfillSignalTrade(PICK, deps);
    assert.equal(first.status, 'created');
    const second = await backfillSignalTrade(PICK, deps);
    assert.equal(second.status, 'deduped');
    assert.equal(second.tradeId, first.tradeId);
    assert.equal(store.entryInputs.length, 1);
  });

  it('dedupes a live auto-ingested trade sharing the id — never resumes foreign docs', async () => {
    // Live ingest fills on the dispatch date (after the signal bar)
    // with live-quote provenance. The marks audit alone would resume it
    // (bars between signal bar and fill date are unmarked) and replay
    // pre-entry history — possibly minting an exit dated before the
    // entry fill. The provenance gate must dedupe instead.
    const bars = [
      bar(BAR_DATE, 100),
      bar('2026-01-06', 102),
      bar('2026-01-07', 103),
      bar('2026-01-08', 104),
    ];
    const { deps, store } = makeDeps({ bars });
    // Seed the doc the way live ingest does — fill on the dispatch date.
    await deps.applyEntryFill({
      userId: AUTO_PAPER_USER_ID,
      tradeId: tradeIdFor(),
      order: { side: TradeSide.LONG, type: 'MARKET', quantity: 1 },
      legs: [
        {
          kind: 'share',
          side: TradeSide.LONG,
          quantity: 1,
          multiplier: 1,
          entryMark: 103,
          lastMark: 103,
        },
      ],
      fill: {
        fillId: `entry-${tradeIdFor()}`,
        role: 'entry',
        date: '2026-01-07', // dispatch date ≠ signalBarDate
        price: 103,
        quantity: 1,
        quoteSource: OptionQuoteSource.RH_MCP,
      },
      underlyingClose: 103,
      dims: {
        source: PaperTradeSource.SIGNAL,
        symbol: SYM,
        expression: EQUITY_TRADE_DESC,
        governingVariant: DEFAULT_TRAILING_STOP_KEY,
        variantKeys: [...CURATED_VARIANT_KEYS],
        signalId: signalDedupeKey(SYM, SIG_TYPE, BAR_DATE),
        governingPolicy: CURATED_GOVERNING_POLICY,
      },
      now: '2026-01-07T21:00:00Z',
    });
    assert.equal(store.entryInputs.length, 1); // the seed

    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'deduped');
    const doc = store.trades.get(tradeIdFor())!;
    assert.equal(doc.status, PaperTradeStatus.OPEN);
    assert.equal(doc.fills.length, 1); // no fabricated exit
    assert.equal(store.entryInputs.length, 1); // no second entry
    assert.equal(store.exitInputs.length, 0);
    assert.equal(store.backfillCommits.length, 0); // no walk commit
    assert.equal(store.ticketsEmitted.length, 0); // no pick ticket
  });

  it('resumes a crashed mint — commit throw leaves an unwalked doc a retry completes', async () => {
    // Never-fire tape: the commit throw strands an OPEN entry-only doc.
    const bars = [bar(BAR_DATE, 100), bar('2026-01-06', 102), bar('2026-01-07', 103)];
    const { deps, store } = makeDeps({ bars });
    const realCommit = deps.commitBackfill;
    deps.commitBackfill = async () => {
      throw new Error('quota exceeded');
    };
    const first = await backfillSignalTrade(PICK, deps);
    assert.equal(first.status, 'error');
    // Entry committed, walk state never did — no lastMarkedAt.
    const half = store.trades.get(tradeIdFor())!;
    assert.equal(half.status, PaperTradeStatus.OPEN);
    assert.equal(half.lastMarkedAt, undefined);

    deps.commitBackfill = realCommit;
    const second = await backfillSignalTrade(PICK, deps);
    assert.equal(second.status, 'created');
    const minted = store.trades.get(tradeIdFor())!;
    assert.equal(minted.status, PaperTradeStatus.OPEN);
    assert.equal(minted.lastMarkedAt, '2026-01-07');
    assert.deepEqual(
      Object.keys(minted.marks).sort(),
      [BAR_DATE, '2026-01-06', '2026-01-07'].sort(),
    );
    assert.equal(store.entryInputs.length, 1); // no second entry fill
  });

  it('resumes a crashed mint even after the nightly mark-pass stamped it', async () => {
    // NEW-2 pin: lastMarkedAt is NOT the discriminator — the nightly
    // mark-pass stamps it on every OPEN signal trade. A crashed mint
    // that survived a nightly still misses the walk-owned marks.
    const bars = [bar(BAR_DATE, 100), bar('2026-01-06', 102), bar('2026-01-07', 103)];
    const { deps, store } = makeDeps({ bars });
    const realCommit = deps.commitBackfill;
    deps.commitBackfill = async () => {
      throw new Error('quota exceeded');
    };
    await backfillSignalTrade(PICK, deps);
    // Simulate a nightly mark-pass on the unwalked doc.
    const half = store.trades.get(tradeIdFor())!;
    store.trades.set(tradeIdFor(), {
      ...half,
      lastMarkedAt: '2026-01-07',
      marks: { ...half.marks, '2026-01-07': { mark: 103, underlyingClose: 103 } },
    });

    deps.commitBackfill = realCommit;
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'created');
    const minted = store.trades.get(tradeIdFor())!;
    assert.equal(minted.status, PaperTradeStatus.OPEN);
    assert.deepEqual(
      Object.keys(minted.marks).sort(),
      [BAR_DATE, '2026-01-06', '2026-01-07'].sort(),
    );
    assert.equal(store.entryInputs.length, 1);
  });

  it('dedupes a mint that closed before its commit threw (nightly heals runs)', async () => {
    // Under the close→annotate order a commit throw AFTER the ledger
    // close leaves a CLOSED doc — correct to dedupe, not re-mint.
    const bars = [bar(BAR_DATE, 100), bar('2026-01-06', 90)];
    const { deps, store } = makeDeps({ bars });
    deps.commitBackfill = async () => {
      throw new Error('quota exceeded');
    };
    const first = await backfillSignalTrade(PICK, deps);
    assert.equal(first.status, 'error');
    assert.equal(store.trades.get(tradeIdFor())?.status, PaperTradeStatus.CLOSED);
    const second = await backfillSignalTrade(PICK, deps);
    assert.equal(second.status, 'deduped');
    assert.equal(store.entryInputs.length, 1);
  });

  it('resumes after an exit-fill failure — OPEN seed walks to CLOSED on retry', async () => {
    const bars = [bar(BAR_DATE, 100), bar('2026-01-06', 90)];
    const { deps, store } = makeDeps({ bars });
    const realExit = deps.applyExitFill;
    deps.applyExitFill = async () => {
      throw new Error('ledger busy');
    };
    const first = await backfillSignalTrade(PICK, deps);
    assert.equal(first.status, 'error');
    assert.equal(store.trades.get(tradeIdFor())?.status, PaperTradeStatus.OPEN);

    deps.applyExitFill = realExit;
    const second = await backfillSignalTrade(PICK, deps);
    assert.equal(second.status, 'created');
    assert.equal(store.trades.get(tradeIdFor())?.status, PaperTradeStatus.CLOSED);
    assert.equal(store.exitInputs.length, 1);
  });

  it('marks the staged ticket failed when the mint dies after emit', async () => {
    const bars = [bar(BAR_DATE, 100), bar('2026-01-06', 101)];
    const { deps, store } = makeDeps({ bars });
    deps.applyEntryFill = async () => {
      throw new Error('ledger quota');
    };
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'error');
    assert.deepEqual(store.ticketsFailed, [`pap_${tradeIdFor()}`]);
    assert.equal(store.ticketsFilled.length, 0);
  });

  it('leaves the ticket filled when the mint dies AFTER the entry lands', async () => {
    // A failure past the ledger entry is a resumable mint, not a failed
    // order — the ticket's "filled" stays the truth.
    const bars = [bar(BAR_DATE, 100), bar('2026-01-06', 102)];
    const { deps, store } = makeDeps({ bars });
    deps.commitBackfill = async () => {
      throw new Error('quota exceeded');
    };
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'error');
    assert.equal(store.ticketsEmitted.length, 3); // pick + 2 staged expression
    assert.equal(store.ticketsFilled.length, 1);
    assert.equal(store.ticketsFailed.length, 0);
  });

  it('errors on a non-finite signal-bar close', async () => {
    const { deps, store } = makeDeps({ bars: [bar(BAR_DATE, NaN)] });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'error');
    assert.equal(store.entryInputs.length, 0);
  });

  it('skips non-finite/interim bars mid-history instead of minting NaN marks', async () => {
    const bars = [
      bar(BAR_DATE, 100),
      { ...bar('2026-01-06', NaN) },
      { ...bar('2026-01-07', 103), barStatus: 0 as const },
      bar('2026-01-08', 104),
    ];
    const { deps, store } = makeDeps({ bars });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'created');
    const minted = store.trades.get(tradeIdFor())!;
    assert.equal(minted.marks['2026-01-06'], undefined);
    assert.equal(minted.marks['2026-01-07'], undefined);
    assert.equal(minted.marks['2026-01-08'].mark, 104);
    assert.equal(minted.lastMarkedAt, '2026-01-08');
  });

  it('errors when stored bars are not d-ascending', async () => {
    const { deps, store } = makeDeps({ bars: [bar(BAR_DATE, 100), bar('2026-01-03', 99)] });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'error');
    assert.equal(store.entryInputs.length, 0);
  });

  it('errors when the signal doc identity disagrees with the pick', async () => {
    const { deps, store } = makeDeps({
      signal: makeSignal({ barDate: '2026-01-04' }),
      bars: [bar(BAR_DATE, 100)],
    });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'error');
    assert.equal(store.entryInputs.length, 0);
  });

  it('mints doc-free when the signal doc is missing — computed candidate is the signal (#1767)', async () => {
    const { deps, store } = makeDeps({ signal: null, bars: [bar(BAR_DATE, 100), bar('2026-01-06', 101)] });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'created');
    assert.equal(store.trades.size, 1);
    const trade = store.trades.get(tradeIdFor())!;
    // Synthesized provenance: derived direction/timeframe/status, pane runId.
    assert.equal(trade.signalTimeframe, 'D');
    assert.equal(trade.signalStatus, 'CONFIRMED');
    assert.equal(trade.signalRunId, 'symbol-review');
    assert.deepEqual(trade.signalIndicators, {});
    assert.equal(trade.order?.side, TradeSide.LONG);
    assert.equal(trade.fills[0].price, 100); // entry at signal-bar close
  });

  it('doc-free mint derives side from the signalType suffix — _SHORT mints short', async () => {
    const pick: SignalPick = { symbol: SYM, signalBarDate: BAR_DATE, signalType: 'D_ST_TREND_RIDER_V1_SHORT' };
    const { deps, store } = makeDeps({ signal: null, bars: [bar(BAR_DATE, 100), bar('2026-01-06', 101)] });
    const res = await backfillSignalTrade(pick, deps);
    assert.equal(res.status, 'created');
    const trade = store.trades.get(tradeIdFor(pick))!;
    assert.equal(trade.order?.side, TradeSide.SHORT);
  });

  it('doc-free mint derives timeframe from the signalType prefix — 2D pick stamps 2D (#1825)', async () => {
    const pick: SignalPick = { symbol: SYM, signalBarDate: BAR_DATE, signalType: '2D_ST_TREND_RIDER_V1_LONG' };
    const { deps, store } = makeDeps({ signal: null, bars: [bar(BAR_DATE, 100), bar('2026-01-06', 101)] });
    const res = await backfillSignalTrade(pick, deps);
    assert.equal(res.status, 'created');
    const trade = store.trades.get(tradeIdFor(pick))!;
    assert.equal(trade.signalTimeframe, '2D');
    assert.equal(trade.order?.side, TradeSide.LONG);
    // Desc stays distinct from the D twin — same barDate, different tradeId.
    assert.equal(trade.id!.endsWith('-EQV1L2D'), true, `got ${trade.id}`);
  });

  it('doc-free mint threads pick.ibs into signalIndicators', async () => {
    const pick: SignalPick = { ...PICK, ibs: 0.42 };
    const { deps, store } = makeDeps({ signal: null, bars: [bar(BAR_DATE, 100), bar('2026-01-06', 101)] });
    const res = await backfillSignalTrade(pick, deps);
    assert.equal(res.status, 'created');
    const trade = store.trades.get(tradeIdFor())!;
    assert.deepEqual(trade.signalIndicators, { ibs: 0.42 });
  });

  it('a persisted doc still wins over synthesis — doc fields stamp the trade', async () => {
    const { deps, store } = makeDeps({
      signal: makeSignal({ direction: TradeSide.SHORT, status: 'INTERIM', sourceRunId: 'run-9', indicators: { zoneV1: 7 } }),
      bars: [bar(BAR_DATE, 100), bar('2026-01-06', 101)],
    });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'created');
    const trade = store.trades.get(tradeIdFor())!;
    assert.equal(trade.order?.side, TradeSide.SHORT);
    assert.equal(trade.signalStatus, 'INTERIM');
    assert.equal(trade.signalRunId, 'run-9');
    assert.deepEqual(trade.signalIndicators, { zoneV1: 7 });
  });

  it('errors when the signal bar is absent from stored bars', async () => {
    const { deps, store } = makeDeps({ bars: [bar('2026-01-04', 99), bar('2026-01-06', 101)] });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'error');
    assert.equal(store.entryInputs.length, 0);
  });

  it('emits the pick ticket auto:false + idSeed:tradeId and marks it filled', async () => {
    const bars = [bar(BAR_DATE, 100), bar('2026-01-06', 101)];
    const { deps, store } = makeDeps({ bars });
    await backfillSignalTrade(PICK, deps);
    assert.equal(store.ticketsEmitted.length, 3); // pick + 2 staged expression
    const t = store.ticketsEmitted[0] as {
      auto: boolean; idSeed: string; origin: { type: string; signalId: string };
    };
    assert.equal(t.auto, false);
    assert.equal(t.idSeed, tradeIdFor());
    assert.equal(t.origin.type, 'signal');
    assert.equal(t.origin.signalId, stSignalOccurrenceId(SYM, BAR_DATE, SIG_TYPE));
    assert.deepEqual(store.ticketsFilled.map((x) => x.ticketId), [`pap_${tradeIdFor()}`]);
  });

  it('still mints when the ticket emit fails (fail-soft)', async () => {
    const bars = [bar(BAR_DATE, 100), bar('2026-01-06', 101)];
    const { deps, store } = makeDeps({ bars, ticketsFail: true });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'created');
    assert.equal(store.trades.get(tradeIdFor())?.status, PaperTradeStatus.OPEN);
  });

  it('short-side mirror: a SHORT signal mints a SHORT trade', async () => {
    const pick: SignalPick = {
      symbol: SYM,
      signalBarDate: BAR_DATE,
      signalType: 'D_ST_TREND_RIDER_V2_SHORT',
    };
    const bars = [bar(BAR_DATE, 100), bar('2026-01-06', 99)];
    const { deps, store } = makeDeps({
      signal: makeSignal({ signalType: pick.signalType, direction: TradeSide.SHORT }),
      bars,
    });
    const res = await backfillSignalTrade(pick, deps);
    assert.equal(res.status, 'created');
    const minted = store.trades.get(res.tradeId!)!;
    assert.equal(minted.order.side, TradeSide.SHORT);
    assert.equal(minted.legs[0].side, TradeSide.SHORT);
  });

  it('consistency pin: minted outcome equals replaySignalToRow for the closing variant', async () => {
    const bars = [
      ...Array.from({ length: 30 }, (_, i) => bar(`2025-12-${String(i + 1).padStart(2, '0')}`, 100)),
      bar(BAR_DATE, 100),
      bar('2026-01-06', 90),
      bar('2026-01-07', 91),
    ];
    const { deps, store } = makeDeps({ bars });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'created');
    const minted = store.trades.get(res.tradeId!)!;

    const i0 = bars.findIndex((b) => b.d === BAR_DATE);
    const row = replaySignalToRow(
      { action: StSignalDirection.LONG, signalType: SIG_TYPE, reason: '', index: i0, indicators: {} },
      SYM,
      bars.slice(0, i0 + 2), // replay slices at barRange.to
      null,
      {
        origin: 'replay',
        symbolScope: [SYM],
        signalTypes: [SIG_TYPE],
        exitRule: 'trailing-8',
        barRange: { from: '2025-12-01', to: '2026-01-07' },
        entryConvention: 'signal-bar-close',
      },
      'ds-1',
    );
    const exitFill = minted.fills.find((f) => f.role === 'exit')!;
    assert.equal(exitFill.date, row.exitDate);
    assert.equal(exitFill.price, row.exitPrice);
    // Same return, same exit reason (the mirror names the closer).
    assert.equal(minted.governingVariant, row.exitReason);
    const expectedRet = ((90 - 100) / 100) * 100;
    const qty = 1000 / 100; // $1000 fractional sizing
    assert.ok(Math.abs(minted.realizedPnl - (90 - 100) * qty) < 1e-9);
    assert.ok(Math.abs((row.tradeRetPct ?? 0) - expectedRet) < 1e-9);
  });
});

// ── signal-expression fan-out (task #1843) ──────────────────────────────────

describe('backfillSignalTrade — signal-expression fan-out (#1843)', () => {
  const SIG_ID = signalDedupeKey(SYM, SIG_TYPE, BAR_DATE);
  const OCC_ID = stSignalOccurrenceId(SYM, BAR_DATE, SIG_TYPE);
  const GROUP_ID = 'QQQM-260105-grp-01';
  const EXPR_IDS = SIGNAL_EXPRESSION_VARIANT_LISTS[TradeSide.LONG].map(
    (v) => `pap_${SIG_ID}:${v}`,
  );
  const BARS = [bar(BAR_DATE, 100), bar('2026-01-06', 101)];

  const exprTickets = (store: Store) =>
    store.ticketsEmitted.filter(
      (t) => (t.terms as { expressionVariantId?: string })?.expressionVariantId,
    );

  it('mints one position group covering equity + expression members', async () => {
    const { deps, store } = makeDeps({ bars: BARS });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'created');
    assert.equal(store.groupsCreated.length, 1);
    const g = store.groupsCreated[0];
    assert.equal(g.symbol, SYM);
    assert.equal(g.mode, 'paper');
    assert.equal(g.userId, AUTO_PAPER_USER_ID);
    assert.deepEqual(g.origin, { type: 'signal', signalId: OCC_ID });
    assert.deepEqual(g.memberTicketIds, [`pap_${tradeIdFor()}`, ...EXPR_IDS]);
    assert.deepEqual(g.memberTradeIds, [tradeIdFor()]);
    assert.deepEqual(g.rollups, { openCount: 1, closedCount: 0 });
    assert.equal(g.idDate.getTime(), new Date(`${BAR_DATE}T12:00:00Z`).getTime());
  });

  it('links members to the group — origin.positionGroupId on tickets, dims/trade carry the id', async () => {
    const { deps, store } = makeDeps({ bars: BARS });
    await backfillSignalTrade(PICK, deps);
    assert.equal(store.ticketsEmitted.length, 3);
    for (const t of store.ticketsEmitted) {
      assert.equal((t.origin as { positionGroupId?: string }).positionGroupId, GROUP_ID);
    }
    assert.equal(
      (store.entryInputs[0].dims as { positionGroupId?: string }).positionGroupId,
      GROUP_ID,
    );
    assert.equal(store.trades.get(tradeIdFor())!.positionGroupId, GROUP_ID);
  });

  it('mints fractional equity qty — 1000 / signal-bar close', async () => {
    const { deps, store } = makeDeps({ bars: [bar(BAR_DATE, 102), bar('2026-01-06', 103)] });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'created');
    const qty = 1000 / 102;
    const entry = store.entryInputs[0];
    assert.ok(Math.abs(entry.order.quantity - qty) < 1e-9);
    assert.ok(Math.abs(entry.legs[0].quantity - qty) < 1e-9);
    assert.ok(Math.abs(entry.fill.quantity - qty) < 1e-9);
    const pick = store.ticketsEmitted[0] as { terms: { quantity: number } };
    assert.ok(Math.abs(pick.terms.quantity - qty) < 1e-9);
    // markFilled follows the ledger quantity, not the recomputed one.
    assert.ok(Math.abs(store.ticketsFilled[0].fill.filledQty! - qty) < 1e-9);
  });

  it('stages one expression ticket per LONG list entry — frozen recipe terms', async () => {
    const { deps, store } = makeDeps({ bars: BARS });
    await backfillSignalTrade(PICK, deps);
    const staged = exprTickets(store);
    assert.equal(staged.length, 2);
    SIGNAL_EXPRESSION_VARIANT_LISTS[TradeSide.LONG].forEach((variantId, i) => {
      const t = staged[i] as {
        idSeed: string;
        auto: boolean;
        terms: Record<string, unknown>;
        signalContext?: { signalType: string; barDate: string };
      };
      assert.equal(t.idSeed, `${SIG_ID}:${variantId}`);
      assert.equal(t.auto, false); // curated accept, not an automated capture
      assert.equal(t.terms.symbol, SYM);
      assert.equal(t.terms.side, 'buy'); // signal lists are debit structures
      assert.equal(t.terms.instrument, 'option');
      assert.equal(t.terms.dollarAmount, 1000);
      assert.equal(t.terms.quantity, undefined);
      assert.equal(t.terms.expressionVariantId, variantId);
      assert.equal(t.terms.signalDate, BAR_DATE);
      // The fill path resolves legs verbatim — stamped as stored in the registry.
      assert.deepEqual(t.terms.expressionLegs, getReplayVariant(variantId)!.legs);
      assert.equal(t.signalContext?.signalType, SIG_TYPE);
      assert.equal(t.signalContext?.barDate, BAR_DATE);
    });
    // Staged, never filled inline — only the equity pick ticket fills.
    assert.deepEqual(store.ticketsFilled.map((x) => x.ticketId), [`pap_${tradeIdFor()}`]);
  });

  it('SHORT mirror — pds-45-40-15 + lp-45-30 stage under the SHORT list', async () => {
    const pick: SignalPick = {
      symbol: SYM,
      signalBarDate: BAR_DATE,
      signalType: 'D_ST_TREND_RIDER_V2_SHORT',
    };
    const { deps, store } = makeDeps({
      signal: makeSignal({ signalType: pick.signalType, direction: TradeSide.SHORT }),
      bars: [bar(BAR_DATE, 100), bar('2026-01-06', 99)],
    });
    const res = await backfillSignalTrade(pick, deps);
    assert.equal(res.status, 'created');
    const sigId = signalDedupeKey(SYM, pick.signalType, BAR_DATE);
    assert.deepEqual(
      exprTickets(store).map((t) => (t.terms as { expressionVariantId: string }).expressionVariantId),
      [...SIGNAL_EXPRESSION_VARIANT_LISTS[TradeSide.SHORT]],
    );
    assert.deepEqual(store.groupsCreated[0].memberTicketIds, [
      `pap_${tradeIdFor(pick)}`,
      ...SIGNAL_EXPRESSION_VARIANT_LISTS[TradeSide.SHORT].map((v) => `pap_${sigId}:${v}`),
    ]);
  });

  it('drains just-staged ids inline when signalDate < today', async () => {
    const { deps, store } = makeDeps({ bars: BARS });
    await backfillSignalTrade(PICK, deps);
    assert.equal(store.fillCalls.length, 1);
    assert.deepEqual(store.fillCalls[0].ticketIds, EXPR_IDS);
    assert.equal(store.fillCalls[0].marketDate, '2026-02-01'); // PT market date, not UTC
  });

  it('same-day signals stay staged — the noon-PT pass owns today', async () => {
    const { deps, store } = makeDeps({
      bars: [bar(BAR_DATE, 100)],
      now: `${BAR_DATE}T20:00:00Z`, // PT market date == signalBarDate
    });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'created');
    assert.equal(store.fillCalls.length, 0);
  });

  it('drain failure is best-effort — accept stays created, tickets stay staged', async () => {
    const { deps, store } = makeDeps({ bars: BARS, fillThrows: true });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'created');
    assert.equal(store.fillCalls.length, 1); // invoked, then threw
    assert.equal(store.ticketsFailed.length, 0);
    assert.equal(store.trades.get(tradeIdFor())!.status, PaperTradeStatus.OPEN);
  });

  it('group create failure is fail-soft — the mint succeeds ungrouped', async () => {
    const { deps, store } = makeDeps({ bars: BARS, groupsFail: true });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'created');
    assert.equal(store.ticketsEmitted.length, 3);
    for (const t of store.ticketsEmitted) {
      assert.equal((t.origin as { positionGroupId?: string }).positionGroupId, undefined);
    }
    assert.equal(store.trades.get(tradeIdFor())!.positionGroupId, undefined);
    // Staged ids don't depend on the group — the drain still runs.
    assert.equal(store.fillCalls.length, 1);
  });

  it('no groups dep — pre-#1843 callers mint ungrouped', async () => {
    const { deps, store } = makeDeps({ bars: BARS, noGroups: true });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'created');
    assert.equal(store.groupsCreated.length, 0);
    assert.equal(store.ticketsEmitted.length, 3);
  });

  it('resume re-supplies identical member ids — create() adopts, emits dedupe', async () => {
    const bars = [bar(BAR_DATE, 100), bar('2026-01-06', 102), bar('2026-01-07', 103)];
    const { deps, store } = makeDeps({ bars });
    const realCommit = deps.commitBackfill;
    deps.commitBackfill = async () => {
      throw new Error('quota exceeded');
    };
    const first = await backfillSignalTrade(PICK, deps);
    assert.equal(first.status, 'error');
    assert.equal(store.fillCalls.length, 0); // drain only runs past the commit

    deps.commitBackfill = realCommit;
    const second = await backfillSignalTrade(PICK, deps);
    assert.equal(second.status, 'created');

    // Run 1 already minted the group + stamped dims.positionGroupId — the
    // resume adopts the trade's stored id rather than re-creating.
    assert.equal(store.groupsCreated.length, 1);
    // Re-emitted under the same idSeeds — the writer dedupes on the doc id.
    const seeds = (emitted: Record<string, unknown>[]) => emitted.map((t) => t.idSeed).sort();
    assert.deepEqual(seeds(store.ticketsEmitted.slice(3)), seeds(store.ticketsEmitted.slice(0, 3)));
    assert.equal(store.fillCalls.length, 1); // only the completed run drains
  });

  it('pre-#1843 doc resume — group minted on resume, id stamped via commitBackfill', async () => {
    // A mint-seeded doc from before the fan-out shipped: entry fill at the
    // signal bar (SDS_BARS) but no dims.positionGroupId.
    const bars = [bar(BAR_DATE, 100), bar('2026-01-06', 101)];
    const { deps, store } = makeDeps({ bars });
    await deps.applyEntryFill({
      userId: AUTO_PAPER_USER_ID,
      tradeId: tradeIdFor(),
      order: { side: TradeSide.LONG, type: 'MARKET', quantity: 10 },
      legs: [
        {
          kind: 'share',
          side: TradeSide.LONG,
          quantity: 10,
          multiplier: 1,
          entryMark: 100,
          lastMark: 100,
        },
      ],
      fill: {
        fillId: `entry-${tradeIdFor()}`,
        role: 'entry',
        date: BAR_DATE,
        price: 100,
        quantity: 10,
        quoteSource: OptionQuoteSource.SDS_BARS,
      },
      underlyingClose: 100,
      dims: {
        source: PaperTradeSource.SIGNAL,
        symbol: SYM,
        expression: EQUITY_TRADE_DESC,
        governingVariant: DEFAULT_TRAILING_STOP_KEY,
        variantKeys: [...CURATED_VARIANT_KEYS],
        signalId: SIG_ID,
        governingPolicy: CURATED_GOVERNING_POLICY,
      },
      now: '2026-01-05T21:00:00Z',
    });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'created');
    // The group mint ran on resume (no stored id to adopt).
    assert.equal(store.groupsCreated.length, 1);
    // …and the commit stamped the id onto the pre-existing doc.
    assert.equal(store.trades.get(tradeIdFor())!.positionGroupId, GROUP_ID);
  });
});

// ── generatePaperSignalTrades callable ───────────────────────────────────────

function callableDeps(overrides: Partial<GeneratePaperSignalTradesDeps> = {}) {
  const mints: SignalPick[] = [];
  const barLoads: string[] = [];
  const deps: GeneratePaperSignalTradesDeps = {
    mint: async (item, shared) => {
      mints.push(item);
      // Mirror the real mint — bars come through the call-scoped cache.
      await shared.getBars(item.symbol);
      return { signalId: signalDedupeKey(item.symbol, item.signalType, item.signalBarDate), tradeId: `t-${item.symbol}`, status: 'created' };
    },
    getBars: async (symbol) => {
      barLoads.push(symbol);
      return [];
    },
    ...overrides,
  };
  return { deps, mints, barLoads };
}

const REQ = (items: unknown, auth = { uid: 'u-1' }) => ({ data: { items }, auth });

describe('generatePaperSignalTrades callable', () => {
  it('requires auth', async () => {
    const { deps } = callableDeps();
    await assert.rejects(
      handleGeneratePaperSignalTrades({ data: { items: [PICK] } }, deps),
      (e: { code?: string }) => e.code === 'unauthenticated',
    );
  });

  it('rejects a non-array items payload', async () => {
    const { deps } = callableDeps();
    await assert.rejects(handleGeneratePaperSignalTrades(REQ('x'), deps), (e: { code?: string }) => e.code === 'invalid-argument');
  });

  it('rejects a batch over 50 items', async () => {
    const { deps } = callableDeps();
    const items = Array.from({ length: 51 }, () => PICK);
    await assert.rejects(handleGeneratePaperSignalTrades(REQ(items), deps), (e: { code?: string }) => e.code === 'invalid-argument');
  });

  it('rejects malformed item shapes', async () => {
    const { deps } = callableDeps();
    await assert.rejects(
      handleGeneratePaperSignalTrades(REQ([{ symbol: '', signalBarDate: '2026-01-05', signalType: 'X' }]), deps),
      (e: { code?: string }) => e.code === 'invalid-argument',
    );
    await assert.rejects(
      handleGeneratePaperSignalTrades(REQ([{ symbol: 'A', signalBarDate: 'bad', signalType: 'X' }]), deps),
      (e: { code?: string }) => e.code === 'invalid-argument',
    );
    // A MISSING signalBarDate must reject with invalid-argument, not a
    // TypeError escaping as internal.
    await assert.rejects(
      handleGeneratePaperSignalTrades(REQ([{ symbol: 'A', signalType: 'X' }]), deps),
      (e: { code?: string }) => e.code === 'invalid-argument',
    );
  });

  it('normalizes symbol casing before minting', async () => {
    const { deps, mints } = callableDeps();
    await handleGeneratePaperSignalTrades(
      REQ([{ symbol: ' qqqm ', signalBarDate: BAR_DATE, signalType: SIG_TYPE }]),
      deps,
    );
    assert.equal(mints[0].symbol, 'QQQM');
  });

  it('collects per-item results without failing the call', async () => {
    const { deps } = callableDeps({
      mint: async (item) =>
        item.symbol === 'BAD'
          ? { signalId: 'x', status: 'error' as const, error: 'no signal doc' }
          : { signalId: 'y', tradeId: 't', status: 'created' as const },
    });
    const res = await handleGeneratePaperSignalTrades(
      REQ([PICK, { ...PICK, symbol: 'BAD' }]),
      deps,
    );
    assert.equal(res.results.length, 2);
    assert.equal(res.results[0].status, 'created');
    assert.equal(res.results[1].status, 'error');
  });

  it('caches bars per symbol across items', async () => {
    const { deps, barLoads } = callableDeps();
    const p2: SignalPick = { symbol: SYM, signalBarDate: '2026-01-06', signalType: SIG_TYPE };
    const p3: SignalPick = { symbol: 'OTHER', signalBarDate: '2026-01-05', signalType: SIG_TYPE };
    await handleGeneratePaperSignalTrades(REQ([PICK, p2, p3]), deps);
    assert.deepEqual(barLoads.sort(), ['OTHER', SYM]);
  });

  it('propagates entryAsOf through normalization — a dropped basis silently reverts the mint (#2005)', async () => {
    const { deps, mints } = callableDeps();
    await handleGeneratePaperSignalTrades(
      REQ([
        { ...PICK, entryAsOf: 'action-day' },
        { ...PICK, signalBarDate: '2026-01-06' }, // absent stays absent
      ]),
      deps,
    );
    assert.equal(mints[0].entryAsOf, 'action-day');
    assert.equal(mints[1].entryAsOf, undefined);
  });

  it('rejects an unknown entryAsOf value', async () => {
    const { deps } = callableDeps();
    await assert.rejects(
      handleGeneratePaperSignalTrades(REQ([{ ...PICK, entryAsOf: 'tomorrow' }]), deps),
      (e: { code?: string }) => e.code === 'invalid-argument',
    );
  });
});

// ── Options-enabled gate (#1950) — Stock-Only Mint ───────────────────────────

describe('backfillSignalTrade — options-enabled gate (#1950)', () => {
  const BARS = [bar(BAR_DATE, 100), bar('2026-01-06', 101)];

  it('non-enabled symbol mints stock-only — equity ticket + group, zero expression tickets', async () => {
    const { deps, store } = makeDeps({ bars: BARS, optionsEnabled: false });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'created');

    // Equity pick ticket only — no instrument:'option' emits.
    assert.equal(store.ticketsEmitted.length, 1);
    assert.equal((store.ticketsEmitted[0].terms as { instrument?: string }).instrument, 'equity');

    // Group covers only the equity member.
    assert.equal(store.groupsCreated.length, 1);
    assert.deepEqual(store.groupsCreated[0].memberTicketIds, [`pap_${tradeIdFor()}`]);
    assert.deepEqual(store.groupsCreated[0].memberTradeIds, [tradeIdFor()]);

    // Nothing staged → inline drain never invoked.
    assert.equal(store.fillCalls.length, 0);

    // The dep receives the pick's symbol (not the signal doc's, not the
    // occurrence id) — the verdict keys on the normalized pick symbol.
    assert.deepEqual(store.enabledChecks, [SYM]);

    // The stock leg still mints — fractional qty at the signal-bar close.
    const entry = store.entryInputs[0];
    assert.equal(entry.tradeId, tradeIdFor());
    assert.equal(entry.fill.price, 100);
    assert.equal(entry.dims.governingVariant, 'trailing-8');
  });

  it('enabled symbol (dep true) emits the full expression fan-out — identical to legacy', async () => {
    const { deps, store } = makeDeps({ bars: BARS, optionsEnabled: true });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'created');
    const sigId = signalDedupeKey(SYM, SIG_TYPE, BAR_DATE);
    const exprIds = SIGNAL_EXPRESSION_VARIANT_LISTS[TradeSide.LONG].map(
      (v) => `pap_${sigId}:${v}`,
    );
    assert.equal(store.ticketsEmitted.length, 3); // pick + 2 staged expression
    assert.deepEqual(store.groupsCreated[0].memberTicketIds, [
      `pap_${tradeIdFor()}`,
      ...exprIds,
    ]);
    assert.equal(store.fillCalls.length, 1);
    assert.deepEqual(store.fillCalls[0].ticketIds, exprIds);
  });

  it('SHORT mirror — non-enabled gates the SHORT list too', async () => {
    const pick: SignalPick = {
      symbol: SYM,
      signalBarDate: BAR_DATE,
      signalType: 'D_ST_TREND_RIDER_V2_SHORT',
    };
    const { deps, store } = makeDeps({
      signal: makeSignal({ signalType: pick.signalType, direction: TradeSide.SHORT }),
      bars: [bar(BAR_DATE, 100), bar('2026-01-06', 99)],
      optionsEnabled: false,
    });
    const res = await backfillSignalTrade(pick, deps);
    assert.equal(res.status, 'created');
    assert.equal(store.ticketsEmitted.length, 1);
    assert.equal((store.ticketsEmitted[0].terms as { instrument?: string }).instrument, 'equity');
    assert.deepEqual(store.groupsCreated[0].memberTicketIds, [`pap_${tradeIdFor(pick)}`]);
    assert.equal(store.fillCalls.length, 0);
  });

  it('dep throw → pick errors, never mints a wrong-shaped cohort (retryable)', async () => {
    const { deps, store } = makeDeps({ bars: BARS, optionsEnabled: 'throw' });
    const res = await backfillSignalTrade(PICK, deps);
    assert.equal(res.status, 'error');
    assert.equal(store.ticketsEmitted.length, 0);
    assert.equal(store.groupsCreated.length, 0);
    assert.equal(store.trades.size, 0);
  });
});

// ── Action-day entry basis (#2005) — SignalPick.entryAsOf ────────────────────

describe('backfillSignalTrade — action-day entry basis (#2005)', () => {
  // Signal fired Wed 12-09; the stored corpus runs through Fri 12-11; the
  // click lands Sat 12-12 (PT) — the action day has no bar of its own.
  const SIG_BAR = '2026-12-09';
  const FRI = '2026-12-11';
  const SAT_NOW = '2026-12-12T20:00:00Z'; // PT marketDate = 2026-12-12
  const ACTION_PICK: SignalPick = {
    symbol: SYM,
    signalBarDate: SIG_BAR,
    signalType: SIG_TYPE,
    entryAsOf: 'action-day',
  };
  const SIG_PICK: SignalPick = { symbol: SYM, signalBarDate: SIG_BAR, signalType: SIG_TYPE };
  const TAPE = [bar(SIG_BAR, 100), bar('2026-12-10', 102), bar(FRI, 106)];
  const sig = () => makeSignal({ barDate: SIG_BAR, marketDate: SIG_BAR });

  it('action-day pick enters at the last stored bar ≤ the action day — weekend click lands on Friday\'s close', async () => {
    const { deps, store } = makeDeps({ signal: sig(), bars: TAPE, now: SAT_NOW });
    const res = await backfillSignalTrade(ACTION_PICK, deps);
    assert.equal(res.status, 'created');
    // Same tradeId — entryAsOf is in no id/dedupe key.
    const minted = store.trades.get(tradeIdFor(ACTION_PICK))!;
    const entry = minted.fills.find((f) => f.role === 'entry')!;
    assert.equal(entry.date, FRI); // action-day basis — NOT the signal bar
    assert.equal(entry.price, 106); // Friday's stored close
    assert.equal(entry.quoteSource, OptionQuoteSource.SDS_BARS);
    // daysHeld 0 — the marks map begins at entry; no back-marks.
    assert.deepEqual(Object.keys(minted.marks), [FRI]);
    assert.equal(minted.lastMarkedAt, FRI);
    assert.equal(minted.unrealizedPnl, 0);
  });

  it('provenance keeps the signal\'s date — signalBarDate/occurrence ids still key on the pick', async () => {
    const { deps, store } = makeDeps({ signal: sig(), bars: TAPE, now: SAT_NOW });
    await backfillSignalTrade(ACTION_PICK, deps);
    const occ = stSignalOccurrenceId(SYM, SIG_BAR, SIG_TYPE);
    const sigId = signalDedupeKey(SYM, SIG_TYPE, SIG_BAR);
    const minted = store.trades.get(tradeIdFor(ACTION_PICK))!;
    assert.equal(minted.signalBarDate, SIG_BAR);
    assert.equal((store.entryInputs[0].dims as { signalId: string }).signalId, sigId);
    assert.equal((store.groupsCreated[0].origin as { signalId: string }).signalId, occ);
    for (const t of store.ticketsEmitted) {
      assert.equal((t.origin as { signalId?: string }).signalId, occ);
      assert.equal((t.signalContext as { barDate?: string }).barDate, SIG_BAR);
    }
  });

  it('cohort keys on the ENTRY date — group idDate + expression terms.signalDate, not the signal', async () => {
    const { deps, store } = makeDeps({ signal: sig(), bars: TAPE, now: SAT_NOW });
    await backfillSignalTrade(ACTION_PICK, deps);
    // PRD: {SYM}-{YYMMDD}-grp-{NN} dates at the action date.
    assert.equal(
      store.groupsCreated[0].idDate.getTime(),
      new Date(`${FRI}T12:00:00Z`).getTime(),
    );
    // The fill branch keys contract resolution on terms.signalDate vs
    // marketDate — the option legs must share the equity fill's basis.
    const exprTickets = store.ticketsEmitted.filter(
      (t) => (t.terms as { expressionVariantId?: string }).expressionVariantId,
    );
    assert.ok(exprTickets.length > 0);
    for (const t of exprTickets) {
      assert.equal((t.terms as { signalDate: string }).signalDate, FRI);
    }
  });

  it('entry date < market date drains staged tickets inline — weekend click resolves them now', async () => {
    const { deps, store } = makeDeps({ signal: sig(), bars: TAPE, now: SAT_NOW });
    await backfillSignalTrade(ACTION_PICK, deps);
    assert.equal(store.fillCalls.length, 1);
    assert.equal(store.fillCalls[0].marketDate, '2026-12-12');
  });

  it('a trading-day action mint keeps tickets staged — the noon-PT pass owns today', async () => {
    const { deps, store } = makeDeps({ signal: sig(), bars: TAPE, now: `${FRI}T20:00:00Z` });
    const res = await backfillSignalTrade(ACTION_PICK, deps);
    assert.equal(res.status, 'created');
    // Entry resolves to today's stored bar (12-11 == marketDate) → stays staged.
    const entry = store.trades.get(tradeIdFor(ACTION_PICK))!.fills.find((f) => f.role === 'entry')!;
    assert.equal(entry.date, FRI);
    assert.equal(store.fillCalls.length, 0);
  });

  it('a stray future-dated bar mints no post-action-day mark — and never counts as missing on re-mint', async () => {
    const { deps, store } = makeDeps({
      signal: sig(),
      bars: [...TAPE, bar('2026-12-14', 120)],
      now: SAT_NOW,
    });
    await backfillSignalTrade(ACTION_PICK, deps);
    const minted = store.trades.get(tradeIdFor(ACTION_PICK))!;
    assert.equal(minted.marks['2026-12-14'], undefined);
    assert.equal(minted.lastMarkedAt, FRI);
    // The unmarkable future bar must not read as a crashed mint.
    assert.equal((await backfillSignalTrade(ACTION_PICK, deps)).status, 'deduped');
  });

  it('no stored bar on/before the action day → same no-stored-bar error shape', async () => {
    const { deps, store } = makeDeps({ signal: sig(), bars: [], now: SAT_NOW });
    const res = await backfillSignalTrade(ACTION_PICK, deps);
    assert.equal(res.status, 'error');
    assert.match(res.error!, /no stored bar/);
    assert.equal(store.trades.size, 0);
  });

  it('a future-dated pick refuses — the action-day entry would precede the signal', async () => {
    const future: SignalPick = { ...ACTION_PICK, signalBarDate: '2026-12-15' };
    const { deps, store } = makeDeps({
      signal: makeSignal({ barDate: '2026-12-15', marketDate: '2026-12-15' }),
      bars: TAPE,
      now: SAT_NOW,
    });
    const res = await backfillSignalTrade(future, deps);
    assert.equal(res.status, 'error');
    assert.match(res.error!, /predates signal bar/);
    assert.equal(store.trades.size, 0);
  });

  it('a stale corpus refuses — last stored bar predates the firing', async () => {
    const { deps, store } = makeDeps({
      signal: sig(),
      bars: [bar('2026-12-08', 99)], // corpus lags — nothing on/after the 12-09 firing
      now: '2026-12-10T20:00:00Z',
    });
    const res = await backfillSignalTrade(ACTION_PICK, deps);
    assert.equal(res.status, 'error');
    assert.match(res.error!, /predates signal bar/);
    assert.equal(store.trades.size, 0);
  });

  it('explicit \'signal-bar\' ≡ absent — backdated entry at the signal bar, marks walk forward', async () => {
    const explicit: SignalPick = { ...SIG_PICK, entryAsOf: 'signal-bar' };
    const { deps, store } = makeDeps({ signal: sig(), bars: TAPE, now: SAT_NOW });
    const res = await backfillSignalTrade(explicit, deps);
    assert.equal(res.status, 'created');
    const minted = store.trades.get(tradeIdFor(explicit))!;
    const entry = minted.fills.find((f) => f.role === 'entry')!;
    assert.equal(entry.date, SIG_BAR);
    assert.equal(entry.price, 100);
    assert.ok(minted.marks['2026-12-10']); // back-marks minted — prior behavior
    assert.ok(minted.marks[FRI]);
  });

  it('re-mint of the same action-day pick dedupes — the stored doc satisfies the mint', async () => {
    const { deps, store } = makeDeps({ signal: sig(), bars: TAPE, now: SAT_NOW });
    assert.equal((await backfillSignalTrade(ACTION_PICK, deps)).status, 'created');
    assert.equal((await backfillSignalTrade(ACTION_PICK, deps)).status, 'deduped');
    assert.equal(store.trades.get(tradeIdFor(ACTION_PICK))!.fills.filter((f) => f.role === 'entry').length, 1);
  });

  it('a later re-mint resumes from the STORED entry fill — bars since Friday walk, ledger truth wins', async () => {
    const MON = '2026-12-14';
    const { deps, store } = makeDeps({
      signal: sig(),
      bars: TAPE,
      now: SAT_NOW,
    });
    assert.equal((await backfillSignalTrade(ACTION_PICK, deps)).status, 'created');
    // Monday arrives — a new bar landed and now() moved forward. The
    // re-mint must key entry on the stored fill (Friday), not today's
    // action-day resolution, or the Monday bar never marks.
    deps.getBars = async () => [...TAPE, bar(MON, 110)];
    deps.now = () => new Date(`${MON}T20:00:00Z`);
    const res = await backfillSignalTrade(ACTION_PICK, deps);
    assert.equal(res.status, 'created');
    const minted = store.trades.get(tradeIdFor(ACTION_PICK))!;
    assert.deepEqual(Object.keys(minted.marks).sort(), [FRI, MON]);
    assert.equal(minted.lastMarkedAt, MON);
  });

  it('a signal-bar-basis mint dedupes an action-day re-pick — basis never forks a cohort', async () => {
    const { deps, store } = makeDeps({ signal: sig(), bars: TAPE, now: SAT_NOW });
    await backfillSignalTrade(SIG_PICK, deps);
    assert.equal((await backfillSignalTrade(ACTION_PICK, deps)).status, 'deduped');
  });

  it('an action-day-basis mint dedupes a signal-bar re-pick — symmetric', async () => {
    const { deps, store } = makeDeps({ signal: sig(), bars: TAPE, now: SAT_NOW });
    await backfillSignalTrade(ACTION_PICK, deps);
    assert.equal((await backfillSignalTrade(SIG_PICK, deps)).status, 'deduped');
  });

  it('action-day on a same-day pick ≡ the same-day mint — entry resolves to the signal bar', async () => {
    const { deps, store } = makeDeps({
      signal: sig(),
      bars: TAPE.slice(0, 1),
      now: `${SIG_BAR}T20:00:00Z`,
    });
    const res = await backfillSignalTrade(ACTION_PICK, deps);
    assert.equal(res.status, 'created');
    const entry = store.trades.get(tradeIdFor(ACTION_PICK))!.fills.find((f) => f.role === 'entry')!;
    assert.equal(entry.date, SIG_BAR);
    assert.equal(store.fillCalls.length, 0);
  });
});
